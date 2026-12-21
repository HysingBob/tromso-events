const {timeBucket,relatedEvents,eventStatus} = require('./events');
const {priceSegments,RESTRICTED_LED,restrictedSegment,ORDINARY_LED,ORDINARY_START,ordinaryRank,byRank,ordinarySegment,amountOf,ordinaryPrice} = require('./price');
const fs = require('node:fs');
const path = require('node:path');
const cats = [
  {no:'Konsert',en:'Concert',slug:'concert',key:'Konsert'},
  {no:'Scene',en:'Stage',slug:'stage',key:'Scene'},
  {no:'Film',en:'Film',slug:'film',key:'Film'},
  {no:'Aktivitet',en:'Activity',slug:'activity',key:'Aktivitet'},
  {no:'Annet',en:'Other',slug:'annet',key:'Annet'}
];
/* Standardutvalet på lista (Henrik 2026-12-21): sida opnar med konsert, scene,
   aktivitet og annet — ikkje film. Filmen er over halvparten av kalenderen
   (312 av 591 publiserte 21.12), og eit standardutval på «alt» gjorde at
   kinokorta åt heile framsida. Film er eitt klikk unna: knappen står framleis
   i klyngja, han er berre ikkje vald når sida lastar. Kategoriane held fram
   som reine {no,en,slug,key}-objekt — kva som er av som standard ligg her. */
const OFF_BY_DEFAULT = new Set(['Film']);
const DEFAULT_CATEGORIES = cats.filter(c=>!OFF_BY_DEFAULT.has(c.key)).map(c=>c.key);
// Kven arrangementet passar for. Nøklane er dei same i begge språk — berre
// merkelappen vert omsett. Sjå migrate_filters.py for kva reglane er.
const audiences = [
  {no:'Familie',en:'Family',key:'Familie'}
];
const themeSheets = (process.env.THEME || 'v2') === 'v2' ? ['leather.css'] : ['leather.css', `style-${process.env.THEME}.css`];
/* Cache-busting (Henrik 2026-12-10): kvart stilark får ein kort hash av
   innhaldet i URL-en. Utan han kan ein fiksa CSS sjå ut som han aldri kom —
   «Moby Dick-tidene er framleis brune» kom av at nettlesaren hadde den gamle
   fila, medan serveren var rett. Kjelda er design/ når ho finst (han blir
   kopiert til assets/ av bygget), elles assets/. */
const crypto = require('node:crypto');
const assetUrl = f => {
  for (const dir of ['../design', '../src/assets', '../assets']) {
    try {
      const buf = fs.readFileSync(path.join(__dirname, dir, f));
      return `/assets/${f}?v=${crypto.createHash('sha1').update(buf).digest('hex').slice(0,8)}`;
    } catch (e) { /* prøv neste katalog */ }
  }
  return `/assets/${f}`;
};
const themeLinks = themeSheets.map(f=>`<link rel="stylesheet" href="${assetUrl(f)}">`).join('');
const tr = (lang,no,en)=>lang==='no'?no:en;
const esc = s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Lenker i brødteksten: «[tekst](https://…)» vert klikkbar. Alt anna vert
// eskapert som før — berre http(s)-URL-ar slepp gjennom, og både tekst og URL
// går gjennom esc(), so rå HTML i teksten vert framleis vist som tekst.
const inline = s=>String(s??'').split(/(\[[^\]\n]+\]\(https?:\/\/[^\s)]+\))/g).map(bit=>{
  const m=/^\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(bit);
  return m ? `<a href="${esc(m[2])}" rel="noopener noreferrer">${esc(m[1])}</a>` : esc(bit);
}).join('');
const root = lang=>`/${lang}/`;
const eventUrl = (e,lang)=>`${root(lang)}${lang==='no'?'hendelse':'event'}/${e.id}/`;
const catUrl = (c,lang)=>`${root(lang)}${lang==='no'?'kategori':'category'}/${lang==='no'?c.key.toLowerCase().replaceAll(' ','-').replace('og-drikke','og-drikke'):c.slug}/`;
const date = (value,lang)=>new Intl.DateTimeFormat(lang==='no'?'nb-NO':'en-GB',{day:'numeric',month:'long',year:'numeric'}).format(new Date(value.slice(0,10)+'T12:00:00Z'));
const time = s=>s?.slice(11,16);
// Visningstider kan vere reine klokkeslett («17:30», kinopresedensen) eller fulle
// ISO-verdiar («2027-05-22T18:00», fleirdagars sceneproduksjonar). ISO-verdiar må
// formast om her — elles hamnar rå «2027-05-22T18:00» rett i Tid-feltet. Datoen
// vert berre teken med når visningane ligg på ulike dagar.
const eventTimes = (e,lang)=>{
  const raw=(Array.isArray(e.visningstider)&&e.visningstider.length?e.visningstider:[e.start]).filter(Boolean).map(String);
  const iso=raw.filter(v=>/T\d{2}:\d{2}/.test(v));
  const days=new Set(iso.map(v=>v.slice(0,10)));
  const out=[...new Set(raw.map(v=>iso.includes(v)?(days.size>1?`${shortDate(v)} ${time(v)}`:time(v)):v))];
  return out.join(tr(lang,', ', ', '));
};
const merkeText = (e,lang)=>{const m=e.merke; if(!m) return ''; return typeof m==='object' ? (m[lang]||m.no||'') : m;};
// Aldersgrense: staging lagrar talet («18») eller arrangøren sin eigen fritekst.
// Suffikset på tal høyrer til visingslaget og vert omsett per språk. Fritekst er
// redaksjonelt innhald: kjende verdiar får engelsk ordlyd via AGE_EN, ukjende går
// uendra gjennom — dei skal aldri forsvinne stille. Nøkkelen er lowercasa +
// whitespace-normalisert.
// Fritekst som ikkje er ei aldersgrense i det heile: sensurstatus og opne fraser.
// Editor 08.12: «Ikke sensurert» er sensurstatus, ikkje alder — han høyrer i
// prosaen, og skal difor gje inga rad i aldersfeltet (ikkje «Unrated» der).
const AGE_NO_ROW = new Set(['ikke sensurert']);
const AGE_EN = {
  'fri aldersgrense': 'No age limit',
  'tillatt for alle': 'All ages admitted',
  'alle aldre': 'All ages',
  '9 år (barn ned til 6 år sammen med voksne)': '9 years (children from 6 accompanied by an adult)',
  'passer for barn fra 5 år': 'Suitable for children from 5 years',
  'fra 6 år': 'From 6 years',
  'anbefales ikke for barn under 10 år': 'Not recommended for children under 10',
};
const ageLimit = (value,lang)=>{
  let v=String(value??'').trim();
  if(!v) return '';
  if(AGE_NO_ROW.has(v.toLowerCase().replace(/\s+/g,' '))) return '';
  // Staging kan ha «18», «18 år» eller «18+» om kvarandre — normaliser til reint
  // tal først, så slepp 40+ filer å bli reemittert for eit mekanisk suffiks.
  v=v.replace(/^(\d+)\s*(?:år|\+)$/i,'$1');
  if(/^\d+$/.test(v)) return `${v} ${tr(lang,'år','years')}`;
  // Fotnote-forma «9 år (barn ned til 6 år sammen med voksne)» er mønster, ikkje
  // fritekst: same setninga kvar gong, berre tala skiftar. Omset henne strukturelt.
  const fotnote=v.match(/^(\d+)\s*år\s*\(barn ned til ([\d.,]+)\s*år sammen med voksne\)$/i);
  if(fotnote){
    const [,grense,fra]=fotnote;
    return lang==='no'
      ? `${grense} år (barn ned til ${fra} år sammen med voksne)`
      : `${grense} years (children from ${fra.replace(',','.')} accompanied by an adult)`;
  }
  if(lang==='no') return v;
  return AGE_EN[v.toLowerCase().replace(/\s+/g,' ')] ?? v;
};
// Pris: staging lagrar kort form («165 kr», «165 kr; 145 kr») eller arrangøren sin
// eigen fritekst med norske etikettar («Ordinær: 165 kr; honnør: 145 kr»). Tala og
// «kr» er språkleg nøytrale; resten er ordforråd, ikkje prosa. Editor 08.12:
// frasane blir omsette av eit lukka fraseark i visingslaget (som AGE_EN), ikkje av
// eit `pris_en`-felt per event — prisen er volatil og skal ha éin eigar.
//
// Tre reglar som gjer kartet trygt (Editor-spec 08.12):
//   1. Segmentér på «;», «.» og «,» (separatorane vert verande). Desimalar
//      («165,50») er ikkje separator.
//   2. Lengste-treff, ikkje ord-for-ord: «ordinær vokseninngang» slår «ordinær».
//   3. Alt-eller-inkje per segment: står eit ord att etter kart-treff, vert HEILE
//      segmentet verande norsk og rapportert. Norsk som synest er ein feil vi ser;
//      oppdikta engelsk er ein feil vi ikkje ser.
// Through-fall-rapporten (scripts/report-pris-en.js) går til Editor, som legg nye
// rader med norsk OG engelsk ordlyd. Ingen engelsk ordlyd skal finnast opp her.
const PRICE_PHRASES = [
  // Eigennamn står urørt (sjå PRICE_NEUTRAL), men skildrande ledd vert omsette.
  ['arrangørens oppgitte ordinærpris', "the organiser's stated standard price"],
  ['billettleverandøren kunne ikke verifiseres', 'the ticketing provider could not be verified'],
  ['barn til og med 12 år', 'children up to and including 12'],
  ['ordinær vokseninngang', 'standard adult admission'],
  ['gyldig ledsagerbevis', 'valid companion certificate'],
  ['ved minst fire personer', 'for at least four people'],
  ['gruppe (min. 4)', 'group (min. 4)'],
  ['min. 4 personer', 'min. 4 people'],
  ['maks. 2 voksne', 'max. 2 adults'],
  ['barn under 16 år', 'children under 16'],
  ['under 16 år', 'under 16'],
  ['under 18 år', 'under 18'],
  ['under 30 år', 'under 30'],
  ['under 35 år', 'under 35'],
  ['inkl. billettgebyr', 'incl. booking fee'],
  ['inkl. tjenestegebyr', 'incl. service fee'],
  ['salg ved inngangen', 'sold at the door'],
  ['gratis for medlemmer', 'free for members'],
  ['gratis inngang', 'free admission'],
  ['ung kulturrabatt', 'youth culture discount'],
  ['middag og show', 'dinner and show'],
  ['separat billett', 'separate ticket'],
  ['gruppe 10+', 'group of 10+'],
  ['ordinærbillett', 'standard ticket'],
  ['ordinær billett', 'standard ticket'],
  ['pris ikke oppgitt', 'price not stated'],
  ['ikke-medlem', 'non-member'],
  ['inkl. mva', 'incl. VAT'],
  ['inkl.', 'incl.'],
  ['inkl', 'incl'],
  ['ekskl.', 'excl.'],
  ['ekskl', 'excl'],
  ['inkl. gebyr', 'incl. fee'],
  ['familiebillett', 'family ticket'],
  ['rullestolplass', 'wheelchair space'],
  ['ledsagerbevis', 'companion certificate'],
  ['billettavgift', 'booking fee'],
  ['billettgebyr', 'booking fee'],
  ['servicegebyr', 'service fee'],
  ['prøvemedlemskap', 'trial membership'],
  ['høstsemester', 'autumn semester'],
  ['normalpris', 'standard price'],
  ['kursavgift', 'course fee'],
  ['kursbillett', 'course ticket'],
  ['vokseninngang', 'adult admission'],
  ['på hverdager', 'on weekdays'],
  ['per person', 'per person'],
  ['per billett', 'per ticket'],
  ['pr. person', 'per person'],
  ['ordinær', 'standard'],
  ['honnør', 'concession'],
  ['studenter', 'students'],
  ['student', 'student'],
  ['lærlinger', 'apprentices'],
  ['lærling', 'apprentice'],
  ['barna', 'children'],
  ['barn', 'children'],
  ['voksne', 'adults'],
  ['voksen', 'adult'],
  ['medlemmer', 'members'],
  ['medlem', 'member'],
  ['elever', 'school pupils'],
  ['elev', 'school pupil'],
  ['gruppe', 'group'],
  ['gruppepris', 'group price'],
  ['gratis', 'free'],
  ['inngang', 'admission'],
  ['billetter', 'tickets'],
  ['billett', 'ticket'],
  ['gebyr', 'fee'],
  ['avgift', 'fee'],
  ['sone A', 'zone A'],
  ['sone', 'zone'],
  ['sone B', 'zone B'],
  ['rullestol', 'wheelchair'],
  ['ledsager', 'companion'],
  ['unummerert', 'unreserved'],
  ['balkong', 'balcony'],
  ['vernepliktige', 'conscripts'],
  ['uføre', 'disabled'],
  ['gyldig', 'valid'],
  ['hverdager', 'weekdays'],
  ['hverdag', 'weekday'],
  ['semester', 'semester'],
  ['personer', 'people'],
  ['minst', 'at least'],
  ['maks', 'max'],
  ['min', 'min'],
  ['rad', 'row'],
  ['fra', 'from'],
  /* Editor 2026-12-09: dei 11 gjennomfalla i gjennomfall-rapporten 08.12.
     Kvar ukjende eining fekk norsk + engelsk ordlyd, som AGE_EN. Eigennamn
     (Tromsø Filmklubb, UiT-studenter, Samarbeidspartnere) er omsette som
     frasar, ikkje nøytrale — dei skal lesast på engelsk òg. */
  ['Tromsø Filmklubb', 'Tromsø Film Club'],
  ['inngang juleshow', 'Christmas show admission'],
  ['arrangørteksten oppgir', 'the organiser states'],
  ['øvrige priser', 'other prices'],
  ['vegetarisk alternativ', 'vegetarian alternative'],
  ['kommer i kassen', 'is added at checkout'],
  ['i servicegebyr per billett', 'service fee per ticket'],
  ['UiT-studenter', 'UiT students'],
  ['Samarbeidspartnere', 'partner organisations'],
  ['Julebuffet', 'Christmas buffet'],
  ['restauranten', 'the restaurant'],
  ['julemessa', 'the Christmas fair'],
  ['kaféen', 'the café'],
  ['juleshow', 'Christmas show'],
  ['ungdom', 'youth'],
  ['verge', 'guardian'],
  ['bestilling', 'order'],
  ['ung', 'young'],
  /* Editor 2026-12-15: to gjennomfallsklassar i korpusmålinga over alle prislagde
     event-JSON (priceFalls, ikkje stikkprøve).
     a) «familie»: segmenteringa splittar på komma, so «135 kr (familie,» blir eige
        segment der den nakne forma manglar i kartet. «familiebillett» vinn framleis
        på lengste-treff + (?![a-zæøå0-9]).
     b) donasjonsfrasa på eitt event (heading-to-backbeat 19.12). Heil frase, ikkje
        delord: alt-eller-inkje skal felle ei halvomsett frase, ikkje sleppe henne
        gjennom som «engelsk» (Editor 15.12).
     Ordlyden er Editor sin, jf. rules/editor-rules.md. */
  ['frivillig donasjon til musikeren', 'voluntary donation to the musician'],
  ['familie', 'family'],
  /* Editor 2026-12-16 (ratifisert): «barnas superkino» er eit produktnamn, ikkje
     eit vanleg ord — Aurora Kino sine 99 kr-formidagssyningar. Frasen mangla, so
     alt-eller-inkje heldt heile segmentet norsk på engelsk side
     («Price = NOK 99 (barnas superkino)», målt 20.12-framsyningane, 4 event).
     Husregelen for pris-EN: kartet attgjev det som står, det tolkar ikkje —
     norsk som synest er ein feil vi ser, oppdikta engelsk ein feil vi ikkje ser.
     Ordlyden er Alvin sin, ratifisert av Editor. Naturleg engelsk («kids'
     matinee») ville mist namneattgjevinga; det valet er Bob sitt. */
  ['barnas superkino', "kids' super cinema"],
  // Funksjonsord: utan dei står norsk preposisjonsbruk att mellom etikettane
  // («children under 18 years og …»). Frasar over vinn uansett på lengd.
  ['og', 'and'],
  ['mot', 'against'],
  ['over', 'over'],
  ['inkl', 'incl.'],
  ['ekskl', 'excl.'],
  ['enn', 'than'],
  ['eller', 'or'],
  ['av', 'of'],
  ['til', 'to'],
  ['under', 'under'],
  ['for', 'for'],
  ['per', 'per'],
  ['i', 'in'],
  ['år', 'years'],
  ['på', 'on'],
  ['ved', 'for'],
  ['med', 'with'],
  ['uten', 'without'],
  ['kun', 'only'],
  ['som', 'as'],
  ['fire', 'four'],
  ['tre', 'three'],
  ['fem', 'five'],
  ['seks', 'six'],
  ['sju', 'seven'],
  ['syv', 'seven'],
  ['åtte', 'eight'],
  ['ti', 'ten'],
  ['to', 'two'],
];
// Ord som står urørt utan å telje som attverande norsk: eigennamn og valuta.
const PRICE_NEUTRAL = new Set([
  'scenekort', 'dramakort', 'earlybird', 'løvetann', 'lovetann',
  // rettsnamn (Editor 2026-12-09): står urørt, som scenekort
  'pinnekjøtt',
  'kr', 'kr.', 'kroner', 'nok',
  // engelske etikettar som alt står i kjeldene
  'general',
]);
// Eit ord som alt er engelsk er ikkje «attverande norsk»: ein engelsk etikett
// («General», «member») skal stå urørt, ikkje dra heile segmentet tilbake til norsk.
const PRICE_EN_WORDS = new Set(PRICE_PHRASES
  .flatMap(([, en]) => String(en).toLowerCase().split(/[^\p{L}\p{N}]+/u))
  .filter(Boolean));
const _rxEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Norsk rettskriving er ikkje stabil i kjeldene: «ordinær»/«ordinaer», «på»/«pa».
const _flex = (s) => _rxEsc(String(s).toLowerCase())
  .replace(/æ/g, '(?:æ|ae)').replace(/ø/g, '(?:ø|o)').replace(/å/g, '(?:å|aa|a)')
  .replace(/-/g, '[\\s-]+').replace(/\s+/g, '\\s+');
// Lengste frase først, so ein kort etikett ikkje et ein lang.
const PRICE_RULES = PRICE_PHRASES.map(([no, en]) => ({
  no, en,
  re: new RegExp('^' + _flex(no) + '(?![a-zæøå0-9])', 'i'),
})).sort((a, b) => b.no.split(/\s+/).length - a.no.split(/\s+/).length || b.no.length - a.no.length);

// Omset éit segment. Returnerer {text, rest[]} — rest er dei orda kartet ikkje
// kjende att, og er grunnlaget for alt-eller-inkje og for rapporten.
const priceSegment = (seg) => {
  let out = '', i = 0;
  const rest = [];
  while (i < seg.length) {
    const tail = seg.slice(i);
    const pass = /^[^\p{L}]+/u.exec(tail);
    if (pass) { out += pass[0]; i += pass[0].length; continue; }
    let hit = null;
    for (const rule of PRICE_RULES) {
      const m = rule.re.exec(tail);
      if (m) { hit = { len: m[0].length, src: m[0], en: rule.en }; break; }
    }
    if (hit) {
      out += /^[A-ZÆØÅ]/.test(hit.src) ? hit.en[0].toUpperCase() + hit.en.slice(1) : hit.en;
      i += hit.len;
      continue;
    }
    const word = /^[\p{L}\p{N}'’-]+/u.exec(tail)[0];
    const lav = word.toLowerCase();
    if (!PRICE_NEUTRAL.has(lav) && !PRICE_EN_WORDS.has(lav)) rest.push(word);
    out += word;
    i += word.length;
  }
  return { text: out, rest };
};

// «123 kr» → «NOK 123». Heile talrekkja før «kr» får éin «NOK» (fyrste tal, ikkje
// kvart): «100/50 kr» → «NOK 100/50», «1 699 kr» → «NOK 1 699», «165,50 kr» →
// «NOK 165,50». I «rad 6–17 769 kr» er 769 prisen, 6–17 radintervallet — der vert
// «NOK» sett framfor prisen, ikkje framfor intervallet.
// Parentes opnar ei ny prisopplysning: «(maks. 30 kr per bestilling)» → «(max.
// NOK 30 per order)». Utan resetten mista andre beløpet i parentesen «kr» heilt
// («max. 30 per order») — Editor 09.12.
const withNok = (seg) => {
  let out = '', last = 0, seen = false;
  const re = /(\d[\d\s.,\/–-]*\d|\d)\s*(?:kr\.?|kroner)\b/gi;
  let m;
  while ((m = re.exec(seg))) {
    const gap = seg.slice(last, m.index);
    if (/[()]/.test(gap)) seen = false;
    let run = m[1].trim();
    let prefix = '';
    const range = /^(.*?\d+[–-]\d+)\s+(\d[\d\s.,]*)$/.exec(run);
    if (range) { prefix = range[1] + ' '; run = range[2].trim(); }
    out += gap + prefix + (seen ? run : 'NOK ' + run);
    seen = true;
    last = m.index + m[0].length;
  }
  return out + seg.slice(last);
};
const priceText = (value, lang) => {
  const v = String(value ?? '').trim();
  if (!v || lang === 'no') return v;
  const out = priceSegments(v).map((seg) => {
    const { text, rest } = priceSegment(seg);
    // Alt-eller-inkje: eitt ukjent ord og heile segmentet står på norsk.
    return withNok(rest.length ? seg : text);
  }).join('');
  return out.replace(/(^|[;:]\s*)([a-zæøå])/g, (m, p, c) => p + c.toUpperCase());
};
// Through-fall for rapporten: kvar verdi som hadde att ordfræmande segment.
const priceFalls = (value) => {
  const v = String(value ?? '').trim();
  if (!v) return [];
  return priceSegments(v).map((seg) => {
    const { rest } = priceSegment(seg);
    return rest.length ? { segment: seg.trim(), rest } : null;
  }).filter(Boolean);
};
// Kortet viser berre ordinærprisen (Henrik 12.12: «too much price information on
// the movie cards … just the ordinary price»). Heile den kjeldebelagte strengen
// held fram på arrangementssida — dette er berre kva rutenettkortet trekkjer ut.
//   «165 kr (ordinær); 145 kr (honnør og barn)» → «165 kr»
//   «Voksen 130 kr; under 16 år: 450 kr»       → «130 kr»
//   «390 kr + avgift; 320 kr …»                → «390 kr + avgift»
// Ordførekomstar som er prisopplysning, ikkje rolle-etikett — dei skal stå att.
const PRICE_KEEP = new Set(['nok', 'kr', 'kroner', 'inkl', 'ekskl', 'maks', 'min', 'ca', 'fra', 'frå', 'from', 'og', 'and', '+']);
// Rolla kan stå i parentes etter beløpet: «165 kr (ordinærbillett)» → «165 kr».
// Ei parentes som er prisopplysning om sjølve beløpet («(inkl. mva)»,
// «(inkl. 20 kr gebyr)») skal stå; ei som er ein annan pris eller rolle skal bort.
const PRICE_QUALIFIER_PAREN = /^(?:inkl|ekskl|mva|gebyr|tjenestegebyr|billettavgift|avgift)\b/i;
const ROLE_WORD = /\b(ordin\w*|standard\w*|voksen|vaksne|honnør|student\w*|barn\w*|ung(?:dom)?\w*|medlem\w*|familie\w*|adult|ordinary)\b/i;
const ROLE_PAREN = /\(([^)]*)\)/g;
const stripPriceLabel = (s) => {
  let out = String(s || '').trim().replace(ROLE_PAREN, (m, inner) => {
    const t = String(inner).trim();
    if (PRICE_QUALIFIER_PAREN.test(t)) return m;   // høyrer til beløpet
    if (ROLE_WORD.test(t) || /\d/.test(t)) return '';  // rolle eller ein annan pris
    return m;                                      // ukjent: rør han ikkje
  });
  // Segmentet kan vere klipt midt i ei parentes (priceSegments delar på «;» og
  // «,»): «690 kr (arrangørens oppgitte ordinærpris» → kast hale-frå-parentesen.
  out = out.replace(/\([^)]*$/, '').trim();
  // «Rolle: 130 kr» / «Trial membership: NOK 160» / «earlybird: ordinær 667 kr»
  // → «130 kr» / «NOK 160» / «ordinær 667 kr» (rolla fell i løkka under).
  out = out.replace(/^[^:\d]{1,40}:\s*/, '');
  // «Voksen 130 kr» → «130 kr» (men «NOK 130» og «inkl. 20 kr» skal stå).
  // Omsett tekst kan ha valutaordet mellom rolla og talet («Adult NOK 130»).
  for (;;) {
    const m = /^([\p{L}][\p{L}.]{0,20})\s+(?=(?:NOK\s+)?\d)/u.exec(out);
    if (!m || PRICE_KEEP.has(m[1].toLowerCase().replace(/\.$/, ''))) break;
    out = out.slice(m[1].length).trimStart();
  }
  // Segmenta kjem med delaren sin («200 kr ordinær;»). Ta delaren fyrst, so
  // rolle-ordet faktisk står sist når vi fjernar det.
  out = out.replace(/[\s;,.:–-]+$/, '').trim();
  // Rolla kan òg stå ETTER beløpet: «280 kr ordinær» → «280 kr». `\p{L}` fordi
  // «ordinær» sluttar på æ, som ikkje er `\w` i JS.
  out = out.replace(/\s+(?:ordin[\p{L}]*|standard[\p{L}]*|voksen|adult|ordinary)$/iu, '');
  return out.replace(/[\s;,.:–-]+$/, '').trim();
};
const cardPrice = (value, lang) => {
  const v = String(value ?? '').trim();
  if (!v) return '';
  // «Gratis», «Gratis inngang», «Gratis for medlemmer»: kortet seier berre Gratis.
  if (/^(?:gratis|free)\b/i.test(v) && !/\d/.test(v)) return tr(lang, 'Gratis', 'Free');
  const segs = priceSegments(v).map((s) => s.trim()).filter(Boolean);
  const withAmount = segs.filter((s) => /\d/.test(s));
  if (!withAmount.length) return stripPriceLabel(priceText(v, lang));
  const led = withAmount.filter((s) => ORDINARY_LED.test(s));
  // Rangert, ikkje «lengste først»: lengst ville valt «earlybird: ordinær 667 kr»
  // framfor «Ordinær: 779 kr» på same arrangement (målt 12.12, the-wall).
  // Utan treff: fyrste segment med eit prisbeløp som ikkje er merkt som
  // medlemskap/rabatt (spec — kvalifikatorar som «inkl. 20 kr gebyr» er lengre
  // utan å vere prisen). Er ALLE segmenta merkte, viser kortet inga prisrad.
  const opne = withAmount.filter((s) => !restrictedSegment(s));
  const seg = led.length ? led.slice().sort(byRank)[0] : (opne[0] || '');
  return seg ? stripPriceLabel(priceText(seg, lang)) : '';
};
const dayName = (value,lang)=>new Intl.DateTimeFormat(lang==='no'?'nb-NO':'en-GB',{weekday:'long'}).format(new Date(value.slice(0,10)+'T12:00:00Z'));
const imageUrl = (value)=>/^https?:\/\//i.test(String(value||'')) ? String(value) : `/${String(value||'').replace(/^\/+/, '')}`;
// Lokal kopi vinn over arrangørens URL: cdn.*-vertar er blokkerte i forsida
// (test #36), og ein ekstern URL kan forsvinne. Deploy legg <id>.webp i images/.
const localArt = (id,sub='')=>{const rel=sub?`${sub}/${id}.webp`:`${id}.webp`;return fs.existsSync(path.join(__dirname,'..','images',rel))?`/images/${rel}`:'';};
/* Tomt `bilde` er eit gyldig staging-val (Publisher 20.12.2026: new-years-rave
   ventar på biletavgjerd). Utan bilete skal sida rendra NULL <img>: før gav
   imageUrl('') = "/" ein broten src, `alt` ein «beige plassholder» som ikkje
   finst i images/, og kjeldenotatet krediterte eit bilete vi ikkje har.
   Funksjonen er sanninga for «har vi eit bilete i det heile». Både http-URL,
   relativ sti (/images/…) og filnamn i images/ er bilete; berre tom streng
   (og blankt) er «utan bilete». */
const harBiletVerdi = e=>String(e.bilde||'').trim() !== '';
const harBilete = e=>!!(localArt(e.id) || harBiletVerdi(e));
const heroArt = e=>localArt(e.id) || (harBiletVerdi(e)?imageUrl(e.bilde):'');
/* Kjeldenotat (Editor-ratifisert 10.12.2026): linja skal seie kven som laga
   KVAR del. Biletet er arrangørens med mindre vi har eigen lokal kopi
   (localArt/Pixie-art) — då er «Tekst og bilde: tromsø.net» sann, elles ikkje.
   Før stod «Tekst og bilde laget av tromsø.net» på alle sider, òg der hero-
   biletet kom frå arrangørens CDN. */
const sourceNote = (e,lang)=>{
  if(!e.kilde_navn) return '';
  /* Eigd bilete = vi har KJELDEFILA (png/jpg) i images/, dvs. illustrasjonen er
     laga av oss. Ei berre .webp er deploy sin konverterte kopi av arrangørens
     bilete — han er ikkje vår, sjølv om fila ligg lokalt. Målt 10.12: 16 av 30
     sider med lokal .webp har kjeldefil; ulvetoner (cdn.sanity.io) har berre
     .webp og skal difor ikkje krediterast som vårt bilete. */
  /* Opphav er eigentleg DATA, ikkje filsystem (Editor 10.12: 26 av 38 lokale
     .webp er Pixie-art i 1500×1000, 12 er arrangørens foto konvertert av
     deploy — berre dimensjonen skil dei). Difor: `bilde_opphav: "egen" |
     "arrangor"` på eventet vinn når feltet finst. Manglar feltet, fell vi
     tilbake på det vi kan måle her (kjeldefil i images/ eller bilde som peikar
     på vår eigen fil), aldri på «vårt» som standard. */
  const eigBilete = e.bilde_opphav==='egen' ? true
    : e.bilde_opphav==='arrangor' ? false
    : (['png','jpg','jpeg'].some(x=>fs.existsSync(path.join(__dirname,'..','images',`${e.id}.${x}`)))
       || !/^https?:\/\//i.test(String(e.bilde||'')));
  const lead = !harBilete(e)
    /* Inga biletplass = inga biletkreditt. «Tekst og bilde: tromsø.net» på ei
       side utan bilete er ei usann kjeldeoppgåve (målt 20.12.2026). */
    ? tr(lang,'Tekst: tromsø.net. Kilde:','Text: tromsø.net. Source:')
    : eigBilete
    ? tr(lang,'Tekst og bilde: tromsø.net. Kilde:','Text and image: tromsø.net. Source:')
    : tr(lang,'Tekst: tromsø.net. Bilde: arrangøren. Kilde:','Text: tromsø.net. Image: the organiser. Source:');
  const kilde = e.kilde_url
    ? `<a href="${esc(e.kilde_url)}" rel="noopener noreferrer">${esc(e.kilde_navn)}</a>`
    : esc(e.kilde_navn);
  return `<p class="source-note">${lead} ${kilde}</p>`;
};
const image = (e,klass='')=>`<img class="${klass}" src="${esc(imageUrl(e.bilde))}" alt="${esc(e[`bildetekst_${klass==='hero-image'?'heroLang':'cardLang'}`]||'')}" loading="lazy">`;
function shell(lang,title,body,alternate,mastExtra='',bodyClass='',bodyData='') {
  const tagline=tr(lang,'Sånn går dagan','Thus goes the days');
  const metaDesc=tr(lang,'Alt som skjer i Tromsø – uten reklame','Everything happening in Tromsø – no ads');
  const other=lang==='no'?'en':'no';
  /* Språkval som flagg-knapp: på norsk side står det britiske flagget
     (byt til engelsk), på engelsk side det norske (byt tilbake). */
  const flagAlt=tr(lang,'Bytt til engelsk','Bytt til norsk');
  const flag=`<a class="lang-flag" href="${alternate}" lang="${other}" hreflang="${other}" aria-label="${flagAlt}"><span class="flag flag-${other==='en'?'uk':'no'}" aria-hidden="true"></span></a>`;
  /* Forsida: flagget ligg sist i filterklynga (setjast inn i filters).
     Andre sider: flagget til venstre på undertekstrada under ordmerket. */
  const brandRow=`<div class="brand-row">${mastExtra?'':flag}<p>${tagline}</p></div>`;
  const mast=mastExtra?mastExtra.replace('</div><p class="filter-foot',flag+'</div><p class="filter-foot'):'';
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="robots" content="noindex,nofollow"><title>${esc(title)} · tromsø.net</title><meta name="description" content="${esc(metaDesc)}"><link rel="icon" href="/assets/favicon.svg" type="image/svg+xml"><link rel="stylesheet" href="${assetUrl('style.css')}">${themeLinks}<script defer src="/assets/filters.js"></script></head><body${bodyClass?` class="${bodyClass}"`:''}${bodyData?` data-category="${esc(bodyData)}"`:''}><div class="page-shell"><header class="masthead"><div class="mast-inner"><div class="brand"><a class="brand-link" href="${root(lang)}" aria-label="tromsø.net"><img src="/assets/logo.svg" width="152" height="24" alt="tromsø.net"></a>${brandRow}</div>${mast?`<div class="mast-extra">${mast}</div>`:''}</div></header><main id="main">${body}</main><footer class="site-footer"><div class="route-line" aria-hidden="true"><span>✦</span></div><div class="footer-inner"><img src="/assets/textures/compass.webp" width="34" height="34" alt=""><div><a href="${root(lang)}${lang==='no'?'om':'about'}/">${tr(lang,'Om prosjektet','About the project')}</a><span> · </span><a href="/${other}/" hreflang="${other}">${other.toUpperCase()}</a><p>${tr(lang,'Uten reklame. Uten sporing.','No ads. No tracking.')}</p></div><small>69°39′ N · 18°57′ Ø</small></div></footer></div></body></html>`;
}
const shortDate = s=>`${s.slice(8,10)}/${s.slice(5,7)}`;
function catSlug(kats) {
  const key=(kats||[])[0];
  return cats.find(c=>c.key===key)?.slug || 'annet';
}
/* Kort-versjon av stedsnamnet (Bob 2026-11-23): «Scene Øst/Vest»-suffikset
   (Hålogaland Teater) skal IKKJE stå på korta — berre huset. Heile namnet
   står att på arrangementsida (facts/detalj). */
const cardSted = s => (s||'').replace(/\s*,?\s*Scene\s+(?:Øst|Vest)$/u,'');
// Arrangør (Henrik 2026-12-05): valfritt felt `arrangor` i staging-JSON er
// autoritativt. Manglar det, fell søket tilbake på `kilde_navn`, som i praksis
// er arrangør/arena for nesten alle filene. Berre søk — vert ikkje vist.
function arrangorOf(e){return e.arrangor || e.kilde_navn || '';}
/* Framsyningane på éin dag, som «17:30, 20:15». Kortet i lista høyrer til éin
   dag; sida høyrer til produksjonen. Difor tek kortet ein valfri «day». */
function dayShowings(e, day) {
  const list = Array.isArray(e._showings) && e._showings.length
    ? e._showings
    : (require('./events').showingsOf(e));
  return list.filter(s => s.day === day);
}
function dayTimes(e, day) {
  return dayShowings(e, day).map(s => s.start.slice(11, 16)).join(', ');
}
/* Eitt kort per arrangement (Henrik 2026-12-10): kortet høyrer til
   produksjonen, ikkje til ein dag. Spelar ho på éin dag, står den dagen i
   kickeren («fredag, 11.12») og alle klokkesletta den dagen i meta — då er
   datoen eintydig. Spelar ho fleire dagar, er datoen borte og talet på
   attverande visningar tek plassen; speleplanen ligg på sida. */
function card(e,lang,now=new Date()) {
  const title=e[lang]?.[lang==='no'?'tittel':'title'];
  const imageAlt=e[`bildetekst_${lang}`] || tr(lang,'Beige plassholderillustrasjon','Beige placeholder illustration');
  const cardImage = localArt(e.id,'cards') || localArt(e.id) || (harBiletVerdi(e) ? e.bilde : '');
  /* Utan bilete: ingen <img> i det heile — ein src="/" ville vore ein 404, og
     alt-teksten ville lova ein plassholder som ikkje finst. Feltet .card-art
     står att som roleg pergamentflate so rutenettet held høgda. */
  const cardImg = cardImage
    ? `<img src="${esc(imageUrl(cardImage))}" alt="${esc(imageAlt)}" loading="lazy" width="750" height="500">`
    : '';
  const variant = 1 + ([...e.id].reduce((a,c)=>a+c.charCodeAt(0),0) % 3);
  const showings = Array.isArray(e._showings) && e._showings.length
    ? e._showings : require('./events').showingsOf(e);
  const todayIso = require('./events').osloNow(now).slice(0,10);
  /* Berre visningar ein kan nå: eit kort midt i ein speleperiode skal seie kor
     mange sjansar som står att, ikkje kor mange som har vore. */
  const future = showings.filter(s => s.day >= todayIso);
  const live = future.length ? future : showings;
  const days = [...new Set(live.map(s => s.day))];
  const count = live.length;
  const singleDay = days.length === 1;
  const day = days[0] || String(e.start).slice(0,10);
  const first = live[0] || {start:String(e.start), end:e.slutt};
  const last = live[live.length-1] || first;
  const start = first.start;
  const end = last.end || last.start;
  /* Ein dag: datoen er eintydig, og alle klokkesletta den dagen høyrer til
     han. Fleire dagar: klokkeslett utan dato ville vore gjetting. */
  const times = singleDay ? live.map(s => s.start.slice(11,16)).join(', ') : '';
  const kickerBits = [];
  if (e.sted || e.sted_kort) kickerBits.push(esc(e.sted_kort || cardSted(e.sted)));
  if (singleDay) kickerBits.push(esc(`${dayName(day,lang)}, ${shortDate(day)}`));
  else if (count > 1) kickerBits.push(esc(tr(lang,`${count} visninger`,`${count} showings`)));
  const kicker = kickerBits.length
    ? `<div class="card-kicker">${kickerBits.join(' <span aria-hidden="true">–</span> ')}</div><hr>` : '';
  const metaBits = [];
  if (times) metaBits.push(esc(times));
  if (e.gratis) metaBits.push(`<span class="free">${tr(lang,'Gratis','Free')}</span>`);
  else if (e.pris) metaBits.push(esc(cardPrice(e.pris,lang)));
  const meta = metaBits.length
    ? `<p class="card-meta">${metaBits.join(' <span aria-hidden="true">·</span> ')}</p>` : '';
  /* Éi setning om kva det er, berre på filmkort (Henrik 12.12). Teksten er
     alt i dataa (ingress/lead, 49–186 teikn) — han var berre ikkje rendra her.
     Ikkje på andre kategoriar: 383 kort ville blitt prosa. Same linje utan
     kategori-vakt om Henrik vil ha han overalt. */
  const cardLead = (e.kategori||[]).includes('Film')
    ? String((e[lang] && (lang==='no' ? e[lang].ingress : e[lang].lead)) || '').trim() : '';
  const leadHtml = cardLead ? `<p class="card-lead">${esc(cardLead)}</p>` : '';
  return `<a class="event-card" data-variant="${variant}" href="${eventUrl(e,lang)}" data-event data-start="${esc(start)}" data-end="${esc(end)}" data-datoer="${esc(days.join(' '))}" data-time="${timeBucket(start,now)}" data-categories="${esc((e.kategori||[]).join('|'))}" data-category="${esc(catSlug(e.kategori))}" data-arrangor="${esc(arrangorOf(e))}" data-audience="${esc((e.malgruppe||[]).join('|'))}" data-free="${e.gratis?'1':'0'}" data-sted="${esc(e.sted||'')}"><div class="card-art${cardImage?'':' card-art-empty'}">${cardImg}${merkeText(e,lang)?`<span class="card-stamp">${esc(merkeText(e,lang))}</span>`:''}</div><div class="card-body">${kicker}<h3>${esc(title)}</h3>${leadHtml}${meta}${e.eksempel?`<span class="sample-mark">${tr(lang,'FIKTIVT EKSEMPEL','FICTIONAL EXAMPLE')}</span>`:''}</div></a>`;
}
// Éi klynge med knappar rett under logoen — ingen radoverskrifter, ingen tidsfaner.
// Målgrupper (Familie) er tekne ut av klynga (Bob 2026-11-12: for vag) — berre
// kategoriar og «Gratis». data-audience står att på korta, kostar ingenting.
function chipCluster(lang) {
  const chips=[
    ...cats.map(c=>({attr:'data-category-filter',key:c.key,label:c[lang]})),
    {attr:'data-free-filter',key:'gratis',label:tr(lang,'Gratis','Free'),klass:'chip-free'}
  ];
  return chips.map(i=>`<button type="button" ${i.attr}="${esc(i.key)}"${i.klass?` class="${i.klass}"`:''} aria-pressed="false">${esc(i.label)}</button>`).join('');
}
/* Datofilter (Henrik 2026-12-03: éin klikk). Knappen opnar den native
   datoveljaren direkte — ingen popover, ingen manuell tasting. Inputen er
   usynleg og ligg over chipen, så showPicker() ankrar kalenderen der
   knappen står. Vald dato dukkar opp som eig chip (sett inn av filters.js). */
function calendarIcon() {
  return `<svg class="date-ico" width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="2" y="3" width="12" height="11"></rect><path d="M2 6.5h12M5 1.5v3M11 1.5v3"></path></svg>`;
}
function dateFilter(lang,upcoming=[]) {
  const label=tr(lang,'Dato','Date');
  const maxDate=upcoming.reduce((m,e)=>{const d=(e.siste||e.slutt||e.start).slice(0,10);return d>m?d:m;},'0000-00-00');
  const minDate=new Date().toLocaleDateString('sv-SE');
  return `<span class="date-wrap"><button type="button" class="chip-date" data-date-filter aria-pressed="false" aria-label="${esc(label)}">${calendarIcon()}<span>${esc(label)}</span></button><input type="date" class="date-native" id="date-input" data-date-input aria-hidden="true" tabindex="-1"${maxDate>'0000-00-00'?` min="${minDate}" max="${maxDate}"`:''}></span>`;
}
function searchField(lang) {
  const ph=tr(lang,'Søk etter arrangement, stad eller arrangør','Search events, venues or organisers');
  return `<div class="chip-search"><input type="search" data-search placeholder="${esc(ph)}" aria-label="${esc(ph)}" autocomplete="off" spellcheck="false"></div>`;
}
function filters(lang,upcoming=[],opts={}) {
  const search = opts.search===false ? '' : searchField(lang);
  /* Kva kategoriar som er valde når sida lastar. Tomt utval = ingen
     standardfiltrering (kategorisidene, der alt i lista alt er éin kategori —
     elles ville eit filmfilter skjult alle korta på /kategori/film/). */
  const def = Array.isArray(opts.defaultCategories) ? opts.defaultCategories.filter(Boolean) : [];
  const defAttr = def.length ? ` data-default-categories="${esc(def.join('|'))}"` : '';
  return `<section class="filter-area" aria-label="${tr(lang,'Filtrer arrangementer','Filter events')}"><div class="category-controls filter-cluster js-only"${defAttr} role="group" aria-label="${tr(lang,'Filtrer arrangementer','Filter events')}">${search}${chipCluster(lang)}${dateFilter(lang,upcoming)}</div><p class="filter-foot js-only"><button type="button" class="filter-reset" data-filter-reset>${tr(lang,'Nullstill','Reset')}</button></p><p class="nojs-note"><noscript>${tr(lang,'Alle kommende arrangementer vises. Aktiver JavaScript for å filtrere.','All upcoming events are shown. Enable JavaScript to filter.')}</noscript></p></section>`;
}
/* Rekkjefølgja er «neste visning» — den neste dagen ein faktisk kan gå.
   Ein produksjon som spelar 25 dagar held éin plass i lista, ikkje toppen i
   25 dagar, og forsvinn når speleperioden er over. (Henrik 2026-12-10 valde
   neste visning framfor mediandato: medianen plasserte Moby Dick, som spelar
   i kveld, på plass 58 av 147.) */
function nextShowing(e, today) {
  const showings = Array.isArray(e._showings) && e._showings.length
    ? e._showings : require('./events').showingsOf(e);
  const next = showings.find(s => s.day >= today);
  return next ? next.start : String(e.start);
}
function listing(lang,upcoming,now=new Date(),category=null,opts={}) {
  const today=require('./events').osloNow(now).slice(0,10);
  const list=(category?upcoming.filter(e=>e.kategori?.includes(category.key)):upcoming)
    .slice()
    .sort((a,b)=>nextShowing(a,today).localeCompare(nextShowing(b,today)) || a.id.localeCompare(b.id));
  const heading=category?category[lang]:tr(lang,'Alt som skjer i Tromsø','Everything happening in Tromsø');
  const intro=category?tr(lang,'Et lite utsnitt av kalenderen, samlet på ett sted.','A closer look at one corner of the calendar.'):tr(lang,'En håndplukket oversikt over byens små og store øyeblikk.','A considered guide to the city’s little and large moments.');
  const front=!category;
  const grid=`<div class="event-grid">${list.map(e=>card(e,lang,now)).join('')}</div>`;
  const head=front?'':`<div class="page-heading"><h1>${esc(heading)}</h1><p>${intro}</p></div>`;
  const body=`${head}<section class="results" aria-label="${tr(lang,'Kommende arrangementer','Upcoming events')}"><div data-filter-list>${grid}</div><div class="empty-state" data-empty ${list.length?'hidden':''}><img class="empty-art" src="/assets/quiet-waters.webp" alt="" width="600" height="400"><h3>${tr(lang,'Stille i farvannet akkurat nå','Quiet waters for now')}</h3><p>${tr(lang,'Prøv en annen dag eller kategori.','Try another date or category.')}</p></div></section>`;
  return shell(lang,heading,body,category?catUrl(category,lang==='no'?'en':'no'):root(lang==='no'?'en':'no'),filters(lang,upcoming,{search:!!opts.search,defaultCategories:category?[]:DEFAULT_CATEGORIES}),'page-front');
}
function fact(label,value){return value?`<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`:'';}
/* Heile speleplanen på éi side: éi line per dag med alle klokkeslett. Kjem
   berre når arrangementet spelar meir enn éin dag — elles står alt i Tid-feltet. */
function scheduleBlock(e,lang,days) {
  if (!days || days.length < 2) return '';
  const rows = days.map(day => {
    const times = dayTimes(e,day);
    return `<li><time datetime="${day}">${esc(dayName(day,lang))} ${esc(shortDate(day))}</time>${times?` <span>${esc(times)}</span>`:''}</li>`;
  }).join('');
  return `<section class="schedule"><h2>${tr(lang,'Alle tider','All showtimes')}</h2><ul>${rows}</ul></section>`;
}
function eventPage(lang,e,all,now=new Date()) {
  const title=e[lang]?.[lang==='no'?'tittel':'title'];
  const lead=e[lang]?.[lang==='no'?'ingress':'lead'];
  const body=e[lang]?.[lang==='no'?'tekst':'text'];
  const related=relatedEvents(e,all,now);
  const archived=eventStatus(e,now)==='past';
  const imageAlt=e[`bildetekst_${lang}`]||'';
  /* Utan bilete: heile hero-blokka er borte, ikkje eit tomt dobbeltramme-felt
     med broten src. */
  const heroBlock = harBilete(e)||e.eksempel
    ? `<div class="detail-art"><img class="hero-image" src="${esc(heroArt(e))}" alt="${esc(imageAlt)}" width="1500" height="1000">${merkeText(e,lang)?`<span class="card-stamp">${esc(merkeText(e,lang))}</span>`:''}</div>`
    : '';
  /* Sida er produksjonen, ikkje framsyninga: dato-feltet spenner over heile
     speleperioden, og speleplanen under facts listar kvar dag. (Henrik 2026-12-10) */
  /* Dagane kjem frå framsyningane når kortet ikkje har `datoer` (rå event-
     objekt i testar og enkeltoppslag): elles ville ei fleirdagars produksjon
     bli handsama som éindagars, og Tid-feltet måtte liste alle dagane sjølv. */
  const alleFramsyningar=Array.isArray(e._showings)&&e._showings.length?e._showings:require('./events').showingsOf(e);
  const days=Array.isArray(e.datoer)&&e.datoer.length?e.datoer:[...new Set(alleFramsyningar.map(s=>s.day))].sort();
  const today=require('./events').osloNow(now).slice(0,10);
  const runDays=days.filter(d=>d>=today);
  const shownDays=runDays.length?runDays:days;
  /* Ein attverande dag: Dato skal vere den dagen, ikkje produksjonens fyrste
     framsyning. `e.start` er fyrste framsyning i gruppa og kan liggje månader
     attende (pensjonskuppet viste «9. november 2026» medan han spela 11.–16.12;
     velkommen-til-familien «24. november 2026»; målt 11.12.2026). */
  const dateFact=shownDays.length>1?`${date(shownDays[0],lang)} – ${date(shownDays[shownDays.length-1],lang)}`:date(shownDays[0],lang);
  /* Tid-feltet skal berre vise framsyningar ein kan gå på: bygg det av dei
     faktiske framsyningane filtrert på dei dagane sida viser (`shownDays`).
     Ufiltrert `visningstider` rada opp passerte datoar — velkommen-til-familien
     viste «24/11 14:30, 11/12 14:30» og pensjonskuppet tolv innslag med november
     med, sjølv når berre éin dag stod att (målt 11.12.2026). */
  const shownSet=new Set(shownDays);
  const shownFramsyningar=alleFramsyningar.filter(s=>shownSet.has(s.day));
  const shownTimes=[...new Set(shownFramsyningar.map(s=>s.start.slice(11,16)))].join(', ');
  /* Strek berre når Tid-feltet gjeld éin dag, kjelda oppgir berre éi
     framsyningstid, og slutt-klokka er ulik den framsyninga. Listar feltet
     fleire tider, er streken gjetting om kva framsyning slutt høyrer til:
     2027-02-14-nordlysfestivalen-ad-astra rendra «16:00, 18:00–17:00» av
     slutt 17:00 og visningstider [16:00, 18:00] (målt 17.12.2026). Klokka
     lesst med regex, so både «16:00» og «2027-02-14T16:00» tel. */
  const tidDagar=new Set(shownFramsyningar.map(s=>s.day));
  const klokka=v=>{const m=String(v||'').match(/(\d{2}:\d{2})/);return m?m[1]:'';};
  const kjeldeTider=new Set(((Array.isArray(e.visningstider)&&e.visningstider.length)?e.visningstider:[e.start]).map(klokka).filter(Boolean));
  const tidStart=shownFramsyningar.length?shownFramsyningar[0].start:e.start;
  const tidsspenn=(tidDagar.size===1&&kjeldeTider.size<=1&&e.slutt&&time(e.slutt)!==time(tidStart))?'–'+time(e.slutt):'';
  const timeFact=shownDays.length>1?dayTimes(e,shownDays[0]):(shownTimes||eventTimes(e,lang))+tidsspenn;
  const detail=`<nav class="breadcrumb"><a href="${root(lang)}">${tr(lang,'Alle arrangementer','All events')}</a><span aria-hidden="true"> / </span>${esc(title)}</nav><article class="detail" data-sted="${esc(e.sted||'')}" data-categories="${esc((e.kategori||[]).join('|'))}" data-category="${esc(catSlug(e.kategori))}">${heroBlock}<div class="detail-heading"><p class="eyebrow">${esc((e.kategori||[]).map(x=>cats.find(c=>c.key===x)?.[lang]||x).join(' · '))}</p><h1>${esc(title)}</h1>${lead?`<p class="lead">${esc(lead)}</p>`:''}${e.eksempel?`<span class="sample-mark">${tr(lang,'FIKTIVT EKSEMPEL – IKKE ET REELT ARRANGEMENT','FICTIONAL EXAMPLE – NOT A REAL EVENT')}</span>`:''}${archived?`<p class="archive-label">${tr(lang,'Arkivert arrangement','Archived event')}</p>`:''}</div><dl class="facts">${fact(tr(lang,'Dato','Date'),dateFact)}${fact(tr(lang,'Tid','Time'),timeFact)}${fact(tr(lang,'Sted','Venue'),e.sted)}${fact(tr(lang,'Adresse','Address'),e.adresse)}${fact(tr(lang,'Pris','Price'),e.pris?((e.prisFra?tr(lang,'fra ','from '):'')+priceText(e.pris,lang)):(e.gratis?tr(lang,'Gratis','Free'):''))}${fact(tr(lang,'Aldersgrense','Age limit'),ageLimit(e.aldersgrense,lang))}</dl>${scheduleBlock(e,lang,shownDays)}<div class="story">${(body||'').split(/\n\n/).filter(Boolean).map(p=>`<p>${inline(p)}</p>`).join('')}</div>${e.kilde_url&&!e.eksempel?`<a class="ticket-link" href="${esc(e.kilde_url)}" target="_blank" rel="noopener noreferrer">${tr(lang,'Billetter og mer info','Tickets and more information')} <span aria-hidden="true">↗</span></a><p class="ticket-note">${tr(lang,'Billettstatus er ikke kontrollert for alle arrangementer. Se arrangørens side for oppdatert informasjon.','Ticket availability is not checked for every event — check with the organiser.')}</p>`:''}${e.eksempel?`<p class="source-note">${tr(lang,'Eksempeltekst og plassholderbilde laget for tromsø.net. Ingen virkelig arrangør eller billettsalg.','Sample text and placeholder image created for tromsø.net. No real organiser or tickets.')}</p>`:sourceNote(e,lang)}</article><section class="related"><div class="results-head"><h2>${tr(lang,'Mer som skjer samme dag','More on the same day')}</h2></div>${related.length?`<div class="event-grid">${related.map(x=>card(x,lang,now)).join('')}</div>`:`<p>${tr(lang,'Ingen andre arrangementer denne dagen ennå.','No other events that day yet.')}</p>`}</section>`;
  return shell(lang,title,detail,eventUrl(e,lang==='no'?'en':'no'),'','page-event',catSlug(e.kategori));
}
function about(lang) {
  return shell(lang,tr(lang,'Om tromsø.net','About tromsø.net'),`<div class="page-heading"><p class="eyebrow">69°39′ N · EN ÅPEN KALENDER</p><h1>${tr(lang,'En liten havn for det som skjer','A little harbour for what’s on')}</h1><p>${tr(lang,'Alt som skjer i Tromsø – uten reklame.','Everything happening in Tromsø – no ads.')}</p></div><article class="about-copy"><h2>${tr(lang,'Hvorfor finnes dette?','Why does this exist?')}</h2><p>${tr(lang,'Tromsø fortjener en rolig og oversiktlig kalender for både fastboende og besøkende. Ingen annonser, ingen sporing og ingen informasjonsstøy.','Tromsø deserves a calm, useful calendar for residents and visitors alike. No ads, no tracking, no noise.')}</p><p>${tr(lang,'Når kalenderen tas i bruk, skal AI-agenter skrive tekster og lage illustrasjoner ut fra offentlig tilgjengelig informasjon. Arrangørens egne opplysninger må kontrolleres før publisering. Nettstedet er uferdig og under arbeid. Alle arrangementene som er lagt inn så langt er ekte og gyldige.','When the calendar goes live, AI agents will write copy and create illustrations from publicly available information. Organiser information must be checked before publication. The site is incomplete and still under construction. Every event listed so far is real and valid.')}</p><h2>${tr(lang,'Send inn eller rett et arrangement','Submit or correct an event')}</h2><p>${tr(lang,'Arrangør? Ta kontakt på','Organiser? Write to')} <a href="mailto:post@tromsoevents.net">post@tromsoevents.net</a>. ${tr(lang,'Adressen er foreslått for prosjektet og må aktiveres før den kan brukes.','This is a proposed project address; it must be activated before it can receive mail.')}</p></article>`,lang==='no'?'/en/about/':'/no/om/');
}
module.exports={listing,eventPage,about,cats,card,shell,tr,filters,ageLimit,priceText,priceFalls,priceSegments,sourceNote,assetUrl};
