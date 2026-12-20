// Tomt `bilde` er eit lovleg staging-val (Publisher 20.12.2026: new-years-rave
// ventar på biletavgjerd). Renderen skal då ikkje produsere noko <img> i det
// heile: ingen broten src="/", ingen påstand om ein plassholder som ikkje finst,
// og inga biletkreditt. Målt før rettinga: `<img src="/" alt="Beige
// plassholderillustrasjon" …>` på kortet og «Tekst og bilde: tromsø.net» i
// kjeldenotatet.
const test = require('node:test');
const assert = require('node:assert');
const { card, eventPage, sourceNote } = require('../lib/render.js');

const utanBilete = {
  id: '2099-12-31-utan-bilete',
  start: '2099-12-31T21:00',
  sted: 'Bryggeriet Scene',
  bilde: '',
  kilde_navn: 'Tikkio',
  kilde_url: 'https://example.no/event',
  kategori: ['Konsert'],
  visningstider: ['21:00'],
  no: { tittel: 'Utan bilete', ingress: '', tekst: 'Ein tekst.' },
  en: { title: 'Without image', lead: '', text: 'A text.' },
};
const medBilete = { ...utanBilete, id: '2099-12-30-med-bilete', start: '2099-12-30T21:00', bilde: 'https://cdn.example.no/a.jpg', bildetekst_no: 'Scene', bilde_opphav: 'arrangor' };

test('kort utan bilde: ingen <img>, ingen plassholder-alt', () => {
  const html = card(utanBilete, 'no', new Date('2099-12-01T12:00:00Z'));
  assert.ok(!/<img/.test(html), html);
  assert.ok(!html.includes('Beige plassholderillustrasjon'), html);
  assert.ok(html.includes('card-art-empty'), html);
});

test('kort med bilde: <img> er der framleis, med alt-tekst', () => {
  const html = card(medBilete, 'no', new Date('2099-12-01T12:00:00Z'));
  assert.ok(html.includes('src="https://cdn.example.no/a.jpg"'), html);
  assert.ok(html.includes('alt="Scene"'), html);
  assert.ok(!html.includes('card-art-empty'), html);
});

test('arrangementsside utan bilde: ingen hero, ingen broten src', () => {
  const html = eventPage('no', utanBilete, [utanBilete], new Date('2099-12-01T12:00:00Z'));
  assert.ok(!html.includes('class="hero-image"'), html);
  assert.ok(!html.includes('detail-art'), html);
  assert.ok(!html.includes('src="/"'), html);
  assert.ok(!html.includes('src=""'), html);
});

test('kjeldenotat utan bilde: korkje arrangør- eller eigarkreditt', () => {
  const no = sourceNote(utanBilete, 'no');
  assert.ok(no.includes('Tekst: tromsø.net. Kilde:'), no);
  assert.ok(!no.includes('Bilde:'), no);
  assert.ok(!no.includes('Tekst og bilde'), no);
  const en = sourceNote(utanBilete, 'en');
  assert.ok(en.includes('Text: tromsø.net. Source:'), en);
  assert.ok(!en.includes('Image:'), en);
});

test('kjeldenotat med arrangørbilete: uendra', () => {
  const no = sourceNote(medBilete, 'no');
  assert.ok(no.includes('Bilde: arrangøren'), no);
});
