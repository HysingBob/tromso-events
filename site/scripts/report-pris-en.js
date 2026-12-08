#!/usr/bin/env node
// Through-fall-rapport for prisfritekst på EN-sida (Editor-spec 08.12, punkt 5).
//
// Listar kvar prisverdi der eit segment hadde att ord som ikkje står i
// PRICE_PHRASES i lib/render.js. Dei verdiane står uendra på norsk i EN-sida
// (alt-eller-inkje), og Editor legg nye rader med norsk + engelsk ordlyd.
//
// Bruk:
//   node scripts/report-pris-en.js            # tabell, sortert på førekomst
//   node scripts/report-pris-en.js --json     # maskinlesbart
//   node scripts/report-pris-en.js --all      # ta med segment som alt er omsette
const fs = require('fs');
const path = require('path');
const { priceFalls, priceText } = require('../lib/render.js');

const ARGS = process.argv.slice(2);
const AS_JSON = ARGS.includes('--json');

// Kjelda er staging når ho finst: repo/events ligg alltid eit hakk bakover (ein
// venter-fil er enno ikkje synka), og rapporten skal seie kva som *kjem* på
// EN-sida, ikkje berre kva som alt står der. Fallback til repo/events.
const STAGING = path.join(__dirname, '..', '..', '..', 'staging', 'events');
const dir = fs.existsSync(STAGING) ? STAGING : path.join(__dirname, '..', 'events');
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.json'));

const counts = new Map();   // prisverdi -> førekomst
for (const f of files) {
  let data;
  try { data = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { continue; }
  const pris = data && data.pris;
  if (!pris) continue;
  const key = String(pris).trim();
  counts.set(key, (counts.get(key) || 0) + 1);
}

const rows = [];
for (const [pris, n] of counts) {
  const falls = priceFalls(pris);
  if (!falls.length) continue;
  rows.push({
    pris, n,
    en: priceText(pris, 'en'),
    segment: falls.map((x) => x.segment),
    ukjente_ord: [...new Set(falls.flatMap((x) => x.rest))],
  });
}
rows.sort((a, b) => b.n - a.n || a.pris.localeCompare(b.pris, 'nb'));

if (AS_JSON) {
  console.log(JSON.stringify({ filer: files.length, verdiar: counts.size, gjennomfall: rows.length, rader: rows }, null, 1));
  process.exit(0);
}

console.log(`prisfiler: ${files.length} · unike verdiar: ${counts.size} · gjennomfall: ${rows.length}\n`);
for (const r of rows) {
  console.log(`${String(r.n).padStart(3)}×  ${r.pris}`);
  console.log(`      UKJENT: ${r.ukjente_ord.join(', ')}`);
  console.log(`      EN no:  ${r.en}\n`);
}
