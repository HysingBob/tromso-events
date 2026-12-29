const { test } = require('node:test');
const assert = require('node:assert/strict');
const { groupEvents } = require('../lib/events');
const { eventPage } = require('../lib/render');

// Aldersgrensa er eit felt som kan mangle på hovudkortet sjølv om produksjonen
// har han. `head` er kortet med den kortaste tittelen, og på kinoproduksjonar
// er det fyrste framsyning — som alt er utgått og tømd etter kjelde-standarden.
// Verdien sit då berre på eit framtidig sysken, og gruppesida rendra inga rad
// sjølv om JSON var rett (målt 29.12.2026: asterix 19 kort, angry-birds-3 8
// kort, verdien berre på 2027-01-01). Presedensen er prisen sin: fyrste
// framsyning i dag eller seinare med verdi, elles fyrste kort med verdi.
const kort = (id, start, aldersgrense, kilde_url = 'https://example.org/x') => ({
  id, start, status: 'publisert', kilde_url, kategori: ['Film'],
  aldersgrense,
  no: { tittel: id === 'head' ? 'Asterix' : 'Asterix – framsyning', ingress: '', tekst: '' },
  en: { title: id === 'head' ? 'Asterix' : 'Asterix – showing', lead: '', text: '' },
});
const now = new Date('2026-12-29T08:00:00Z'); // 09:00 Oslo

test('aldersgrense kjem frå fyrste framtidige kort når hovudkortet er tømt', () => {
  const g = groupEvents([
    kort('head', '2026-12-04T18:00', null),
    kort('midt', '2026-12-20T18:00', ''),
    kort('framtid', '2027-01-01T16:45', 'Tillatt for alle'),
  ], now);
  assert.equal(g.length, 1);
  assert.equal(g[0].aldersgrense, 'Tillatt for alle');
});

test('hovudkortets verdi vinn når han finst — ingen endring for friske grupper', () => {
  const g = groupEvents([
    kort('head', '2027-01-09T18:00', 'Tillatt for alle'),
    kort('sein', '2027-01-20T18:00', 'Tillatt for alle'),
  ], now);
  assert.equal(g[0].aldersgrense, 'Tillatt for alle');
});

test('heilt utgått gruppe fell attende på fyrste kort som har ein verdi', () => {
  const g = groupEvents([
    kort('head', '2026-12-11T18:00', ''),
    kort('pres', '2026-12-11T19:00', '18'),
  ], now);
  assert.equal(g[0].aldersgrense, '18');
});

test('tom aldersgrense over alt gjev tomt felt, ikkje oppdikta verdi', () => {
  const g = groupEvents([
    kort('head', '2027-01-09T18:00', null),
    kort('sein', '2027-01-20T18:00', ''),
  ], now);
  assert.equal(g[0].aldersgrense, '');
});

test('gruppesida rendrar aldersrada når verdien berre står på eit framtidig kort', () => {
  const g = groupEvents([
    kort('head', '2026-12-04T18:00', null),
    kort('framtid', '2027-01-01T16:45', 'Tillatt for alle'),
  ], now);
  const no = eventPage('no', g[0], g, now);
  const en = eventPage('en', g[0], g, now);
  assert.match(no, /<dt>Aldersgrense<\/dt><dd>Tillatt for alle<\/dd>/);
  assert.match(en, /<dt>Age limit<\/dt><dd>All ages admitted<\/dd>/);
});
