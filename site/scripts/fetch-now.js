#!/usr/bin/env node
/* Hentar server-sidedata til framsida: MET Locationforecast (noverande time) og
 * SSB-folkemengd. Sol- og månedata vart fjerna 2026-12-12 — Henrik slutta å
 * bruke det, og linja viste feil («Sola går ned igjen om 34 dagar» midt i
 * mørketida). Køyrast frå build-site.yml, ikkje av eigen cron.
 * Reglane i briefen: aldri fabrikkerie tal — feila kjelder behald sist kjende
 * verdi frå now.json, elles gøymst kortet. Skriv site/src/_data/now.json.
 */
const fs = require('node:fs');
const path = require('node:path');
const UA = 'tromso.net/1.0 (https://xn--troms-zua.net; kontakt: hysinghenrik@gmail.com)';
const LAT = 69.649, LON = 18.956;
const ZONE = 'Europe/Oslo';
const HERE = path.join(__dirname, '..');
const OUT = path.join(HERE, 'src/_data/now.json');
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function metGet(url, tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' } });
      if (res.status === 429 || res.status >= 500) { await sleep(1500 * (i + 1)); continue; }
      if (!res.ok) throw new Error(`MET ${res.status} ${url}`);
      return await res.json();
    } catch (e) { if (i === tries - 1) throw e; await sleep(1500 * (i + 1)); }
  }
}

/* Oslo-lokal dato utan sekund/i såkalla ISO-format: 2026-11-10T14:30 */
const osloFmt = new Intl.DateTimeFormat('sv-SE', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const osloNow = (d = new Date()) => osloFmt.format(d).replace(' ', 'T');

/* ---- Locationforecast compact: symbol_code + temperatur for current hour ---- */
async function weatherNow() {
  const j = await metGet(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${LAT}&lon=${LON}`);
  const times = j.properties.timeseries.map(t => ({ time: t.time, data: t.data }));
  const nowMs = Date.now();
  let best = null;
  for (const t of times) {
    const ms = Date.parse(t.time);
    if (ms <= nowMs && (!best || ms > Date.parse(best.time))) best = t;
  }
  const d = best?.data || times[0]?.data || {};
  const next = d.next_1_hours || d.next_6_hours || d.next_12_hours || {};
  return {
    symbol_code: next?.summary?.symbol_code || null,
    temperature: d.instant?.details?.air_temperature ?? null,
    wind: d.instant?.details?.wind_speed ?? null,
    series_time: best?.time || null,
  };
}

/* ---- SSB: folketal for Tromsø, tabell 01222 (same kjelde som Kommunefakta) ---- */
async function ssbPopulation() {
  // Region 5501 = Tromsø kommune (1902 er den gamle koden, «Tromsø (-2019)»).
  // ContentsCode Folketallet11 = «Befolkning ved utgangen av kvartalet».
  // Tid top:1 = siste kvartal. Svar: json-stat, value[0] = folketalet.
  const url = 'https://data.ssb.no/api/v0/no/table/01222';
  const body = JSON.stringify({
    query: [
      { code: 'Region', selection: { filter: 'item', values: ['5501'] } },
      { code: 'ContentsCode', selection: { filter: 'item', values: ['Folketallet11'] } },
      { code: 'Tid', selection: { filter: 'top', values: ['1'] } },
    ],
    response: { format: 'json-stat' },
  });
  const res = await fetch(url, { method: 'POST', headers: { 'User-Agent': UA, 'Content-Type': 'application/json', Accept: 'application/json' }, body });
  if (!res.ok) throw new Error(`SSB ${res.status} ${url}`);
  const d = (await res.json()).dataset;
  const value = Number(d.value[0]);
  if (!Number.isFinite(value) || value <= 0) throw new Error(`SSB: urimeleg folketal ${d.value[0]}`);
  const quarter = Object.keys(d.dimension.Tid.category.index)[0]; // t.d. «2026K2»
  const [year, q] = [quarter.slice(0, 4), Number(quarter.slice(-1))];
  return {
    value: value.toLocaleString('nb-NO'), // 79 932
    note: `Q${q} ${year}`,                // språknøytralt: «Q2 2026»
    source: 'SSB · Kommunefakta',
    url: 'https://www.ssb.no/kommunefakta/tromso',
    updated: new Date().toISOString(),
  };
}

async function main() {
  const prev = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};
  // Berre dei nytta nøklane — sol/måne er ute (2026-12-12) og skal ikkje bli med att.
  const next = { fetched_at: new Date().toISOString(), fetched_at_oslo: osloNow() };
  let failures = [];
  // Vêret: ved feil behold sist kjende (brief-regel).
  try {
    const w = await weatherNow();
    next.weather = { ...w, source: 'MET Norway', updated: new Date().toISOString() };
  } catch (e) { failures.push('weather'); if (prev.weather) next.weather = prev.weather; }
  // SSB-folketal: ved feil behold sist kjende (same regel som vêret).
  try {
    const folk = await ssbPopulation();
    next.stats = { ...(prev.stats || {}), people: folk };
  } catch (e) { failures.push('ssb-people'); if (prev.stats?.people) next.stats = { ...prev.stats }; }
  fs.writeFileSync(OUT, JSON.stringify(next, null, 2) + '\n');
  console.log('now.json oppdatert:', JSON.stringify({ weather: next.weather?.symbol_code, temp: next.weather?.temperature, people: next.stats?.people?.value, failures }));
  if (failures.length) console.log('FEILA KJELDER (held gammal verdi):', failures.join(','));
}
main().catch(e => { console.error('Kritisk feil, now.json ikkje endra:', e.message); process.exit(1); });
