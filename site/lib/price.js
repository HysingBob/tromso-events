/* price.js — rein prissegment-logikk, delt av events.js og render.js.
 *
 * Kvifor eigen modul (16.12.2026): `events.js` må samanlikne ordinærprisen
 * mellom framsyningane i ei gruppe for å avgjere om gruppesida skal seie «fra
 * X», medan `render.js` må trekke ut same ledd for kortet. `render.js` krev
 * `events.js` (for showingsOf/osloNow), so logikken kan ikkje bu i render.js —
 * då ville han anten blitt kopiert eller laga ein import-syklus. Difor: éin
 * implementasjon her, utan avhengnader.
 *
 * Segmentdelinga er den same som har rendra prisseksjonane sidan 12.12:
 * «;», «.» og «,» delar — men ikkje når teiknet står mellom to siffer
 * («165,50 kr») eller når punktumet høyrer til ei forkorting («inkl. mva»).
 */
const PRICE_ABBREV = new Set(['inkl', 'ekskl', 'maks', 'min', 'pr', 'bl', 'ca', 'osv', 'dvs', 'evt', 'jf', 'nr', 'stk', 't.o.m', 'f.o.m', 'f.eks']);

const priceSegments = (value) => {
  const s = String(value ?? '');
  const parts = [];
  let cur = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === ';' || c === '.' || c === ',') {
      const desimal = /\d/.test(s[i - 1] || '') && /\d/.test(s[i + 1] || '');
      const ord = /([A-Za-zÆØÅæøå.]+)[\s(]*$/.exec(cur);
      const forkorting = c === '.' && ord && PRICE_ABBREV.has(ord[1].toLowerCase().replace(/\.$/, ''));
      cur += c;
      if (!desimal && !forkorting) { parts.push(cur); cur = ''; }
      continue;
    }
    cur += c;
  }
  if (cur) parts.push(cur);
  return parts.length ? parts : [''];
};

// Rolle-etikett som tyder «ikkje ordinærpris»: medlemskap, sesongkort, rabatt.
const RESTRICTED_LED = /medlem|sesong|semester|student|honn[øo]r|barn|familie|ungdom|\bung\b|under|pensjon|uf[øo]r|senior/i;
const restrictedSegment = (seg) => {
  const label = String(seg || '').split(/\d/)[0];   // berre det som står før beløpet
  // «Ikke-medlem: 1 699 kr» er den opne prisen, ikkje ein medlemspris.
  if (/(?:ikke|ikkje)[-\s]?medlem|non[-\s]?member/i.test(label)) return false;
  return RESTRICTED_LED.test(label);
};

const ORDINARY_LED = /\b(ordin(?:æ|ae)r|standard|voksen|vaksne|adult|ordinary)\b/i;
const ORDINARY_START = /^\s*(?:ordin\w*|standard\w*|voksen|vaksne|adult|ordinary|regular)\b/i;
// Rangeringsnøkkel: eit segment der rolle-ordet STÅR FØRST slår eit der det
// står inne i ein annan etikett; færrast ord i etiketten vinn.
const ordinaryRank = (seg) => {
  const label = String(seg).split(/\d/)[0].trim().toLowerCase();
  return [ORDINARY_START.test(label) ? 0 : 1, label.split(/\s+/).filter(Boolean).length, seg.length];
};
const byRank = (a, b) => {
  const ra = ordinaryRank(a), rb = ordinaryRank(b);
  return ra[0] - rb[0] || ra[1] - rb[1] || ra[2] - rb[2];
};

// Ordinærleddet slik kortet vel det: merkte ledd rangert, elles fyrste ledd som
// ikkje krev ein bestemt kjøpar. Tom streng når alle ledd er merkte.
const ordinarySegment = (value) => {
  const v = String(value ?? '').trim();
  if (!v || !/\d/.test(v)) return '';
  const segs = priceSegments(v).map((s) => s.trim()).filter(Boolean);
  const withAmount = segs.filter((s) => /\d/.test(s));
  if (!withAmount.length) return '';
  const led = withAmount.filter((s) => ORDINARY_LED.test(s));
  const opne = withAmount.filter((s) => !restrictedSegment(s));
  const seg = led.length ? led.slice().sort(byRank)[0] : (opne[0] || '');
  return seg || '';
};

// Fyrste prisbeløp i eit ledd som tal: «1 699 kr» → 1699, «165,50 kr» → 165.5.
// Tusenrom (vanleg og hardt) og desimalar blir handsama; «kr»/«NOK» ignorert.
const amountOf = (seg) => {
  const m = /(\d{1,3}(?:[ \u00a0]\d{3})+|\d+)(?:[.,](\d{1,2}))?/.exec(String(seg ?? ''));
  if (!m) return null;
  const heil = m[1].replace(/[ \u00a0]/g, '');
  const des = m[2] ? Number(`${heil}.${m[2]}`) : Number(heil);
  return Number.isFinite(des) ? des : null;
};

// Ordinærpris som tal, eller null når ho ikkje kan fastslåast (gratis, tomt,
// berre merkte ledd). Brukt til å samanlikne framsyningar i ei gruppe.
const ordinaryPrice = (value) => amountOf(ordinarySegment(value));

/* ——— Editor-ruling 02.01.2027: snitt av tiers ———
 * Lik ordinærpris men ulike rabatt-tiers mellom framsyningane kan éi rad ikkje
 * låne frå éi framsyning: då påstår sida ein rabatt som ikkje finst på vald dato
 * (05.01 fekk 04.01 sine kategoriar, målt av Publisher). Denne funksjonen gjev
 * den eine sanninga som held for alle: berre tiers som finst på ALLE framsyningane,
 * samanlikna på verdi (beløp), med den kortaste etiketten som er felles. Ordinær
 * står alltid fyrst og blir aldri fjerna. Ingenting å endre → null (inga støy).
 * Kjelde: Vault/crew/bolt/inbox/2027-01-02-editor-gruppepris-tier-snitt.md.
 */
const CURRENCY = /(?:kr|kroner|nok|\b,-)/i;
const pricedSegments = (value) => priceSegments(value)
  .map((s) => s.trim()).filter(Boolean)
  .filter((s) => /\d/.test(s) && CURRENCY.test(s))
  .map((s) => { const amt = amountOf(s); return amt === null ? null : {amt, s}; })
  .filter(Boolean);
/* Etiketten i eit prissegment: «145 kr (honnør og barn)» → «honnør og barn»,
   «honnør: 145 kr» → «honnør», «Voksen 130 kr» → «Voksen». Tom når segmentet
   berre er eit beløp. */
const priceLabelOf = (seg) => {
  const paren = /\(([^)]*)\)/.exec(String(seg));
  if (paren) return paren[1].trim();
  const colon = /^([^:\d]{1,40}):\s*(?:NOK\s+)?\d/i.exec(String(seg));
  if (colon) return colon[1].trim();
  const leading = /^([\p{L}][\p{L}.]*(?:\s+[\p{L}.]+){0,3})\s+(?:NOK\s+)?\d/u.exec(String(seg));
  if (leading && !/^(?:nok|kr|kroner)$/i.test(leading[1].trim())) return leading[1].trim();
  return '';
};
/* Kortaste etikett som er felles for alle framsyningane med denne verdien:
   nokre seier «honnør og barn», andre «honnør» → «honnør». Inga felles
   forstaving → null (då står head-segmentet som det er; vi påstår ingenting). */
const commonLabel = (labels) => {
  const L = [...new Set(labels.map((l) => String(l || '').trim()).filter(Boolean))]
    .sort((a, b) => a.length - b.length);
  if (!L.length) return null;
  for (const cand of L) {
    if (L.every((o) => o.toLowerCase().startsWith(cand.toLowerCase()))) return cand;
  }
  return null;
};
const relabel = (raw, label) => {
  if (!label) return raw;
  const er = priceLabelOf(raw);
  if (!er || er === label) return raw;
  if (/\(([^)]*)\)/.test(raw)) return raw.replace(/\(([^)]*)\)/, `(${label})`);
  if (/^([^:\d]{1,40}):\s*/.test(raw)) return raw.replace(/^([^:\d]{1,40}):\s*/, `${label}: `);
  const m = /^([\p{L}][\p{L}.]*(?:\s+[\p{L}.]+){0,3})\s+(?:NOK\s+)?(?=\d)/u.exec(raw);
  if (m) return raw.replace(m[1], label);
  return raw;
};
const commonTierPrice = (prices) => {
  const list = (prices || []).map((p) => String(p ?? '').trim()).filter(Boolean);
  if (list.length < 2) return null;
  const per = list.map(pricedSegments);
  if (per.some((segs) => !segs.length)) return null;
  /* Ulik ordinærpris er §729 sitt bord («fra <lågaste>»), ikkje snittet. */
  const ordinary = list.map((p) => ordinaryPrice(p));
  if (ordinary.some((v) => v === null) || new Set(ordinary).size > 1) return null;
  const sets = per.map((segs) => new Set(segs.map((x) => x.amt)));
  const common = [...sets[0]].filter((amt) => sets.every((s) => s.has(amt)));
  const head = list[0];
  /* Bygg alltid, jamfør med head: like sett men ulik etikett («honnør og barn»
     mot «honnør») er òg ei endring. */
  const labelsFor = (amt) => per.flatMap((segs) => segs.filter((x) => x.amt === amt).map((x) => priceLabelOf(x.s)));
  const parts = priceSegments(head);
  const out = [];
  for (const raw of parts) {
    const seg = raw.trim();
    if (!seg) { out.push(raw); continue; }
    const priced = /\d/.test(seg) && CURRENCY.test(seg);
    const kept = out.join('');
    const open = (kept.match(/\(/g) || []).length > (kept.match(/\)/g) || []).length;
    if (priced) {
      const amt = amountOf(seg);
      if (amt !== null && (common.includes(amt) || amt === ordinary[0])) {
        out.push(relabel(raw, commonLabel(labelsFor(amt))));
      }
      continue;                                   // tier som ikkje finst på alle: ut
    }
    if (open) out.push(raw);                      // hale av ein klipt parentes
    else if (!/\d/.test(seg)) out.push(raw);      // tekst utan tal: står
  }
  /* Berre delaren som stod att etter eit droppa tier («;»), ikkje teikn som
     høyrer til kjelda («… 280 kr.» på nordlysfestivalen skal halde punktumet). */
  const res = out.join('').replace(/[\s;]+$/, '').trim();
  return res && res !== head ? res : null;
};

module.exports = {
  priceSegments,
  RESTRICTED_LED,
  restrictedSegment,
  ORDINARY_LED,
  ORDINARY_START,
  ordinaryRank,
  byRank,
  ordinarySegment,
  amountOf,
  ordinaryPrice,
  pricedSegments,
  priceLabelOf,
  commonLabel,
  commonTierPrice,
};
