const { test } = require('node:test');
const assert = require('node:assert/strict');
const { eventPage } = require('../lib/render');

// Aldersgrense er berre ei grense. Tal vert «18 år» / «18 years»; fritekst som
// kjelda eig han, men på EN-sida skal kjende verdiar ha engelsk ordlyd — elles
// les ein norsk «Passer for barn fra 5 år» på /en/. Ukjend fritekst går uendra
// gjennom på begge språk (han skal aldri forsvinne stille).
const ev = (aldersgrense) => ({
  id: '2026-12-20-test', start: '2026-12-20T18:00', status: 'publisert',
  kategori: ['Konsert'], sted: 'Test', gratis: false,
  aldersgrense,
  no: { tittel: 'Test', ingress: '', tekst: '' },
  en: { title: 'Test', lead: '', text: '' },
});
const row = (lang, value) => {
  const html = eventPage(lang, ev(value), [], new Date('2026-12-01T12:00'));
  const m = html.match(/<dt>(?:Aldersgrense|Age limit)<\/dt><dd>([^<]*)<\/dd>/);
  return m ? m[1] : null;
};

test('reint tal vert aldersgrense på begge språk', () => {
  assert.equal(row('no', '18'), '18 år');
  assert.equal(row('en', '18'), '18 years');
  assert.equal(row('no', 6), '6 år');
  assert.equal(row('en', 6), '6 years');
});

test('tomt felt gjev inga rad i det heile', () => {
  assert.equal(row('no', ''), null);
  assert.equal(row('en', ''), null);
  assert.equal(row('no', null), null);
  assert.equal(row('en', undefined), null);
});

test('kjend fritekst har engelsk ordlyd på EN-sida og uendra norsk på NO-sida', () => {
  const cases = [
    ['Fri aldersgrense', 'No age limit'],
    ['Tillatt for alle', 'All ages admitted'],
    ['Alle aldre', 'All ages'],
    ['Passer for barn fra 5 år', 'Suitable for children from 5 years'],
    ['Fra 6 år', 'From 6 years'],
    ['9 år (barn ned til 6 år sammen med voksne)', '9 years (children from 6 accompanied by an adult)'],
  ];
  for (const [no, en] of cases) {
    assert.equal(row('no', no), no, `NO fekk feil for «${no}»`);
    assert.equal(row('en', no), en, `EN fekk feil for «${no}»`);
  }
});

test('nøkkelen er case- og whitespace-tolerant', () => {
  assert.equal(row('en', '  fri   ALDERSGRENSE '), 'No age limit');
});

test('suffikset «år» og «+» vert normalisert til reint tal', () => {
  assert.equal(row('no', '18 år'), '18 år');
  assert.equal(row('en', '18 år'), '18 years');
  assert.equal(row('no', '18+'), '18 år');
  assert.equal(row('en', '18+'), '18 years');
  assert.equal(row('en', '  15 ÅR  '), '15 years');
  assert.equal(row('en', '12+'), '12 years');
});

test('fotnote-forma vert omsett strukturelt, med komma → punktum i EN', () => {
  assert.equal(row('no', '12 år (barn ned til 9 år sammen med voksne)'), '12 år (barn ned til 9 år sammen med voksne)');
  assert.equal(row('en', '12 år (barn ned til 9 år sammen med voksne)'), '12 years (children from 9 accompanied by an adult)');
  assert.equal(row('en', '6 år (barn ned til 1,5 år sammen med voksne)'), '6 years (children from 1.5 accompanied by an adult)');
});

test('kjeldeformer med årstal i fritekst går framleis via kartet', () => {
  assert.equal(row('en', 'Fra 6 år'), 'From 6 years');
  assert.equal(row('en', '9 år (barn ned til 6 år sammen med voksne)'), '9 years (children from 6 accompanied by an adult)');
});

test('ukjend fritekst går uendra gjennom — aldri tomt', () => {
  assert.equal(row('en', 'Kun for voksne over 20'), 'Kun for voksne over 20');
  assert.equal(row('no', 'Kun for voksne over 20'), 'Kun for voksne over 20');
});

test('«Ikke sensurert» er sensurstatus, ikkje alder — inga rad i aldersfeltet', () => {
  assert.equal(row('no', 'Ikke sensurert'), null);
  assert.equal(row('en', 'Ikke sensurert'), null);
  assert.equal(row('en', '  ikke   SENSURERT '), null);
});
