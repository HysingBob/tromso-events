const fs = require('node:fs');
const path = require('node:path');
const {ordinaryPrice, commonTierPrice} = require('./price');
const zone = 'Europe/Oslo';
const fmt = new Intl.DateTimeFormat('sv-SE', {timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
function osloNow(date = new Date()) { return fmt.format(date).replace(' ','T'); }
/* «slutt» finst berre når kjelda oppgir han (2026-12-11). Slutten av ein
   speleperiode er noko anna: han er siste framsyning i gruppa og ligg i det
   interne feltet «siste». Status og datofilter må bruke «siste», elles ville
   ein fleirdagars produksjon bli «past» så snart fyrste framsyning er over. */
function eventStatus(event, now = new Date()) { return (event.siste || event.slutt || event.start) > osloNow(now) ? 'upcoming' : 'past'; }

/* Ei framsyning er ein dato pluss eit klokkeslett. «visningstider» kan halde
   reine klokkeslett («17:30», kinopresedensen) eller fulle ISO-verdiar
   («2027-05-22T18:00», fleirdagars sceneproduksjonar). Begge blir normaliserte
   til ISO her, slik at resten av koden berre treng å sjå på éin form. */
function showingsOf(event) {
  const raw = (Array.isArray(event.visningstider) && event.visningstider.length
    ? event.visningstider : [event.start]).filter(Boolean).map(String);
  const day0 = String(event.start).slice(0, 10);
  const out = [];
  for (const v of raw) {
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v)) out.push({day:v.slice(0,10), start:v.slice(0,16), end:null});
    else if (/^\d{2}:\d{2}/.test(v)) out.push({day:day0, start:`${day0}T${v.slice(0,5)}`, end:null});
  }
  if (!out.length) out.push({day:day0, start:String(event.start).slice(0,16), end:event.slutt||null});
  // Same framsyning kan dukke opp både som start og i visningstider — ta henne éin gong.
  const seen = new Set();
  return out
    .filter(s => { if (seen.has(s.start)) return false; seen.add(s.start); return true; })
    .sort((a,b)=>a.start.localeCompare(b.start));
}

/* Eitt arrangement = éi side, uansett kor mange gonger det spelar.
   Kjeldearkivet er korta: Scout/Publisher lagar eitt kort per framsyning, alle
   med same «kilde_url». Sida er produksjonen. Grupperer vi på kilde_url får
   Moby Dick 25 kort og éi side, ikkje 25 sider med same tekst.
   Eit arrangement kan overstyre nøkkelen med feltet «serie» (t.d. to
   produksjonar som deler éi arrangørsida). */
function groupEvents(list, now = new Date()) {
  const iDag = osloNow(now).slice(0, 10);
  const by = new Map();
  for (const e of list) {
    const key = e.serie || e.kilde_url || e.id;
    if (!by.has(key)) by.set(key, []);
    by.get(key).push(e);
  }
  const out = [];
  for (const [, group] of by) {
    group.sort((a,b)=>String(a.start).localeCompare(String(b.start)) || a.id.localeCompare(b.id));
    const first = group[0];
    const last = group[group.length - 1];
    /* To kort kan bere same framsyninga (t.d. to duplikatfiler med same
       kilde_url og same start). showingsOf dedupliserer berre innanfor eitt
       kort, så samanslåinga må deduplisere på nytt — elles tel kortet
       «21:00, 21:00» og «23 visninger» for 22 kveldar. (målt 2026-12-10) */
    const showings = [...new Map(group.flatMap(showingsOf).map(s=>[s.start,s])).values()]
      .sort((a,b)=>a.start.localeCompare(b.start));
    /* Tittelen kjem frå kortet med den kortaste tittelen: «Moby Dick» slår
       «Moby Dick – premiere» og «Moby Dick – siste forestilling». Elles ville
       heile speleperioden stått merkt som premiere. (Henrik 2026-12-10) */
    const head = [...group].sort((a,b)=>{
      const la=((a.no&&a.no.tittel)||'').length, lb=((b.no&&b.no.tittel)||'').length;
      return la-lb || String(a.start).localeCompare(String(b.start));
    })[0] || first;
    /* Prisen er eit felt som kan mangle på hovudkortet sjølv om produksjonen
       har han: hovudkortet er fyrste framsyning, og ei utgått framsyning kan
       ikkje kjeldeverifiserast (tom pris etter standarden). Då ville gruppesida
       rendra inga prisrad sjølv om 8 av 9 kort har kjeldebelagt pris (målt
       2026-12-11: markens-grøde 08.–17.12.).
       Vaktar berre mot TOM pris, ikkje mot UTGÅTT pris, var feilen: eit hovud
       som sjølv er passert, men som ber ein pris frå si eiga framsyning, vann
       over framtidige sysken — gruppesida synte prisen til ei framsyning ein
       ikkje kan kjøpe billett til (dune 15.12: 195/175/170/160 mot 185/165/160;
       viqueens 15.12: 185/165/160/155 mot 165/145/140; målt 16.12.2026).
       Difor: prisen kjem frå fyrste framsyning som er i dag eller seinare OG
       har pris. Rekkjefølgja er alt sortert på «start», so «fyrste framtidige
       med pris» er veldefinert. Teksten og resten av felta kjem framleis frå
       `head` — dette rører berre kva pris som vert rendra. (Editor-ruling 16.12:
       ein pris som er ulik mellom framtidige framsyningar kan éi rad ikkje seie
       sanninga om; presedensen er fyrste framtidige med pris + rapport.) */
    const harPris = e => String(e.pris || '').trim();
    const prisKort = group.find(e => harPris(e) && String(e.start).slice(0, 10) >= iDag)
      || group.find(harPris)
      || head;
    /* Editor-ruling 16.12: har framtidige framsyningar ulik ordinærpris, kan
       éi rad ikkje seie sanninga om alle. Gruppesida seier då «fra <lågaste
       ordinær>» og låner tier-strengen frå framsyninga med den lågaste
       ordinærprisen. Lik pris → dagens streng, inga «fra» (støy).
       Golvet er alltid ordinærpris: honnør/student/familie kan aldri bli
       «fra»-talet (krev bestemt kjøpar). Utgått framsyning er aldri kjelde og
       aldri golv, so kandidatane er berre framtidige (start >= iDag).
       Rein render-semantikk: staging, kort og per-framsyningsprisar er urørte. */
    const framtidigePrisar = [...new Map(group
      .filter(e => harPris(e) && String(e.start).slice(0, 10) >= iDag)
      .map(e => [String(e.start).slice(0, 10), e])).values()];
    const verdier = framtidigePrisar.map(e => ordinaryPrice(e.pris)).filter(v => v !== null);
    const ulikPris = verdier.length > 1 && new Set(verdier).size > 1;
    const billigaste = ulikPris
      ? framtidigePrisar.find(e => ordinaryPrice(e.pris) === Math.min(...verdier))
      : null;
    const prisVal = billigaste || prisKort;
    /* Editor-ruling 02.01.2027: lik ordinærpris men ulike rabatt-tiers mellom
       framsyningane → rada rendrar berre tiers som finst på ALLE framtidige
       framsyningar (eller ordinær). Ulik ordinærpris er framleis §729 («fra»).
       Rein render-semantikk: staging, kort og per-dato-prisar står urørte. */
    const snittPris = ulikPris ? null : commonTierPrice([
      prisVal.pris,
      ...framtidigePrisar.map(e => e.pris),
    ]);
    /* Aldersgrensa har same problem som prisen, og får same presedens
       (Editor 2026-12-29, målt): verdien sit ofte berre på eit framtidig kort —
       dei utgåtte vert tømde etter kjelde-standarden — medan `head` er fyrste
       framsyning. Då rendra gruppesida inga rad sjølv om JSON var rett:
       asterix (19 kort) og angry-birds-3 (8) hadde «Tillatt for alle» berre på
       2027-01-01, so aldersraden forsvann. Difor: fyrste framsyning i dag
       eller seinare som har aldersgrense, elles fyrste kort med aldersgrense,
       elles `head`. Målt over alle 282 gruppene 29.12.2026: 0 grupper med
       usemje blant framtidige verdiar, 4 grupper får rad, 0 mistar rad. */
    const harAlder = e => String(e.aldersgrense ?? '').trim();
    const aldersKort = group.find(e => harAlder(e) && String(e.start).slice(0, 10) >= iDag)
      || group.find(harAlder)
      || head;
    out.push({
      ...head,
      id: first.id,
      start: first.start,
      pris: snittPris || prisVal.pris || '',
      aldersgrense: aldersKort.aldersgrense ?? '',
      /* True berre når prisen rendrast som «fra X» — elles fråverande. */
      prisFra: !!ulikPris,
      /* Berre kjeldebelagt slutt. Syntetisk slutt (= starten på siste framsyning)
         gav «12:00–12:00» i Tid-feltet på sider som listar fleire dagar
         (pensjonskuppet, bitter-jul; målt 11.12.2026). Slutten av speleperioden
         ligg i «siste» og blir ikkje rendra som eit klokkespenn. */
      slutt: last.slutt || '',
      siste: last.slutt || last.start,
      visningstider: showings.map(s => s.start),
      datoer: [...new Set(showings.map(s => s.day))],
      _showings: showings,
      _ids: group.map(e => e.id)
    });
  }
  return out.sort((a,b)=>String(a.start).localeCompare(String(b.start)) || a.id.localeCompare(b.id));
}

function prepareEvents(raw, now = new Date()) {
  const all = groupEvents(raw.filter(e => e.status === 'publisert'));
  return {all, upcoming:all.filter(e=>eventStatus(e,now)==='upcoming')};
}
/* «Mer som skjer samme dag» må samanlikne med den neste dagen arrangementet
   faktisk spelar — ikkje med fyrste framsyning i arkivet. (Henrik 2026-12-10) */
function relatedEvents(event, all, now = new Date()) {
  const today = osloNow(now).slice(0,10);
  const days = (event.datoer && event.datoer.length ? event.datoer : [String(event.start).slice(0,10)]);
  const focus = days.filter(d => d >= today)[0] || days[days.length-1];
  return all.filter(e => {
    if (e.id === event.id || e.status !== 'publisert' || eventStatus(e, now) !== 'upcoming') return false;
    const d = e.datoer && e.datoer.length ? e.datoer : [String(e.start).slice(0,10)];
    return d.includes(focus);
  }).slice(0,3);
}
function timeBucket(start, now = new Date()) {
  const today = osloNow(now).slice(0,10);
  const day = start.slice(0,10);
  if (day === today) return 'today';
  const d0 = Date.parse(today+'T00:00:00Z');
  const days = Math.round((Date.parse(day+'T00:00:00Z')-d0)/86400000);
  const weekday = new Date(d0).getUTCDay();
  const untilSunday = (7-weekday)%7;
  if (days > 0 && days <= untilSunday && ((weekday+days)%7===0 || (weekday+days)%7===6)) return 'weekend';
  if (days <= 7) return 'week';
  return 'later';
}
function _tzo(s) { return s.replace(/^(.*T\d{2}:\d{2}).*$/,'$1'); }
function loadEvents(directory = path.join(__dirname,'../events')) {
  return fs.readdirSync(directory).filter(f=>f.endsWith('.json')).map(file=>{
    const e = JSON.parse(fs.readFileSync(path.join(directory,file),'utf8'));
    if (file !== `${e.id}.json` || !/^\d{4}-\d{2}-\d{2}-[a-z0-9-]+$/.test(e.id) || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(e.start) || !['venter','publisert'].includes(e.status)) throw new Error(`Ugyldig eventfil: ${file}`);
    e.start = _tzo(e.start);
    if (e.slutt) e.slutt = _tzo(e.slutt);
    return e;
  });
}
module.exports = { osloNow,eventStatus,prepareEvents,relatedEvents,timeBucket,loadEvents,showingsOf,groupEvents };
