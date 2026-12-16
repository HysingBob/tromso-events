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
};
