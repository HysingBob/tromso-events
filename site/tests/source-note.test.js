// Kjeldenotatet må seie kven som eig biletet (Editor-ratifisert 10.12.2026:
// A = arrangørbilete, B = vårt eige). `bilde_opphav` på eventet er autoriteten;
// manglar feltet fell renderen tilbake på filsystemet.
const test = require('node:test');
const assert = require('node:assert');
const { sourceNote } = require('../lib/render.js');

const base = { id: '2026-01-01-test', kilde_navn: 'Bryggeriet Scene', kilde_url: 'https://example.no/event' };

test('kjeldenotat A: arrangørbilete', () => {
  const no = sourceNote({ ...base, bilde_opphav: 'arrangor', bilde: 'https://cdn.example.no/a.jpg' }, 'no');
  assert.ok(no.includes('Tekst: tromsø.net. Bilde: arrangøren. Kilde:'), no);
  assert.ok(!no.includes('Tekst og bilde'), no);
  const en = sourceNote({ ...base, bilde_opphav: 'arrangor', bilde: 'https://cdn.example.no/a.jpg' }, 'en');
  assert.ok(en.includes('Text: tromsø.net. Image: the organiser. Source:'), en);
});

test('kjeldenotat B: eige bilete, òg når lokal .webp finst utan kjeldefil', () => {
  const no = sourceNote({ ...base, bilde_opphav: 'egen', bilde: 'https://cdn.example.no/a.jpg' }, 'no');
  assert.ok(no.includes('Tekst og bilde: tromsø.net. Kilde:'), no);
  const en = sourceNote({ ...base, bilde_opphav: 'egen', bilde: 'https://cdn.example.no/a.jpg' }, 'en');
  assert.ok(en.includes('Text and image: tromsø.net. Source:'), en);
});

test('kjeldenotat: den gamle samanslåtte påstanden finst ikkje', () => {
  for (const opphav of ['egen', 'arrangor']) {
    const no = sourceNote({ ...base, bilde_opphav: opphav }, 'no');
    assert.ok(!no.includes('laget av tromsø.net'), no);
  }
});

test('kjeldenotat: utan kilde_navn kjem inga linje', () => {
  assert.strictEqual(sourceNote({ id: 'x', bilde_opphav: 'egen' }, 'no'), '');
});

test('kjeldenotat: lokal bildefil utan opphavsfelt reknast som vårt bilete', () => {
  const no = sourceNote({ ...base, bilde: 'images/2026-01-01-test.webp' }, 'no');
  assert.ok(no.includes('Tekst og bilde: tromsø.net'), no);
});
