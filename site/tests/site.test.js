const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { loadEvents,osloNow,prepareEvents } = require('../lib/events');
const render = require('../lib/render');
const root = path.join(__dirname,'..');
const output = path.join(root,'_site');
const html = p=>fs.readFileSync(path.join(output,p,'index.html'),'utf8');
test('Eleventy builds both languages and all four page types without third-party assets', () => {
  /* Klokka må takast FØR bygget: elles kan eit arrangement som startar i det
     testen reknar «kommande» alt ha falle ut av den ferdige sida, og testen
     fell på eit minutt som ikkje har noko med koden å gjere (målt 10.12). */
  const builtAt = osloNow();
  execFileSync('npm',['run','build'],{cwd:root,stdio:'pipe'});
  for (const p of ['no/','en/','no/om/','en/about/','no/landing/','en/landing/','no/hva-skjer/','no/tall/','no/kategori/konsert/','en/category/concert/']) assert.match(html(p),/<html lang="(no|en)"/);
  assert.match(html('no/'),/<meta name="robots" content="noindex,nofollow">/);

  // Hovudsida er v8-framsida; heile lista står på /hva-skjer/ (Bob 2026-11-12).
  assert.match(html('no/'),/data-category-filter="Konsert"/);
  // Tidsfanene (I dag / Til helgen / Alt) er tekne bort — lista er kronologisk.
  assert.doesNotMatch(html('no/hva-skjer/'),/data-time-filter=/);
  assert.match(html('no/'),/href="\/en\/"[^>]*hreflang="en"/); // språkbytte i footeren
  assert.match(html('no/'),/data-filter-list/);
  assert.match(html(''),/href="\/no\/"/);
  assert.match(html('no/hva-skjer/'),/class="empty-art" src="\/assets\/quiet-waters.webp"/);
  // Utan JavaScript skal lista framleis visast — med ei forklarande line, ikkje
  // med «hent JavaScript»-vegg. Nota har vore i render.js sidan sync-commiten
  // 7ead4095; den gamle «ingen <noscript>»-vakta var skriven då noscript tydde
  // skjult innhald. No er han ei pliktig opplysning, so han vert kravd, ikkje forboden.
  assert.match(html('no/'),/<noscript>[^<]*Alle kommende arrangementer vises/);
  assert.match(html('en/'),/<noscript>[^<]*All upcoming events are shown/);
  // Ingen eksterne *ressursar* — skript, stilark, iframe, preconnect — på nokon
  // side. Arrangørens bilet-URL-ar og vanlege lenkjer er tillatne: Bobs regel er
  // at arrangørens eigen URL skal stå uendra (krediteringssetninga fylgjer med),
  // og dei vert difor trekte ut før kontrollen. Testen namngjev ingen vert —
  // kva som helst eksternt i <script>/<link>/<iframe> er feil, ikkje berre dei
  // vertane vi har sett til no. (Erstatta den gamle (fonts|google|unpkg|cdn.)-lista.)
  const withoutMedia = p => html(p)
    .replace(/<img\b[^>]*>/gi,'')
    .replace(/<a\b[^>]*>[\s\S]*?<\/a>/gi,'');
  for (const p of ['no/','no/hva-skjer/','no/kategori/konsert/','en/']) {
    const rest = withoutMedia(p);
    for (const tag of ['script','link','iframe','source','video','audio']) {
      const re = new RegExp(`<${tag}\\b[^>]*\\b(?:src|href)="https?://`,'i');
      assert.doesNotMatch(rest, re, `${p}: ekstern <${tag}>-ressurs`);
    }
  }
  assert.match(html('no/'),/style-v8.css/);

  const events=loadEvents();
  const published=events.filter(e=>e.status==='publisert');
  assert.equal(fs.readdirSync(path.join(output,'no/hendelse')).length,published.length);
  assert.equal(fs.readdirSync(path.join(output,'en/event')).length,published.length);
  // Vakt mot å publisere eit bygg som manglar oppslag: alle kommande, publiserte
  // arrangement skal finnast i oversikten (dette fanga at eit utdatert bygg la
  // seg over docs/ og sletta Alvins arrangement).
  // Merk: tidene i events/ er Oslo-lokal tid, så «no» må reknast i Oslo, ikkje UTC —
  // elles trur testen at eit arrangement som enda for under ein time sidan er komande.
  const nowIso = builtAt;
  /* Oversikten viser éi side og eitt kort per produksjon, ikkje éi per
     framsyning: same kilde_url = same side og same kort, og kortet ber alle
     dagane sine i data-datoer slik at datofilteret kan teste medlemskap.
     (Henrik 2026-12-10) */
  const { all: grouped } = prepareEvents(events);
  const upcoming = grouped.filter(e => (e.slutt || e.start).slice(0, 16) >= nowIso);
  const list = html('no/hva-skjer/');
  for (const e of upcoming) {
    assert.ok(list.includes(`href="/no/hendelse/${e.id}/"`), `manglar i oversikten: ${e.id}`);
  }
  assert.ok(upcoming.length > 0, 'ingen kommande arrangement å vise');
  // Nøyaktig éitt kort per produksjon — ikkje eit kort per speledag.
  for (const e of upcoming) {
    const hits = list.split(`href="/no/hendelse/${e.id}/"`).length - 1;
    assert.equal(hits, 1, `${e.id} skal stå éin gong i lista (fann ${hits})`);
  }
  // Eit fleirdagars arrangement må bere alle attverande dagar i data-datoer,
  // elles kan ikkje datofilteret finne det på rett dag.
  const multi = upcoming.find(e => (e.datoer || []).length > 1);
  if (multi) {
    const days = (multi.datoer || []).filter(d => d >= nowIso.slice(0, 10));
    assert.ok(list.includes(`data-datoer="${days.join(' ')}"`),
      `data-datoer manglar dagane til ${multi.id}`);
  }
  for (const event of published) {
    assert.ok(fs.existsSync(path.join(output,'no/hendelse',event.id,'index.html')));
    assert.ok(fs.existsSync(path.join(output,'en/event',event.id,'index.html')));
    if (event.eksempel) {
      assert.match(html('no/hendelse/'+event.id),/FIKTIVT EKSEMPEL/);
      assert.match(html('en/event/'+event.id),/FICTIONAL EXAMPLE/);
      assert.doesNotMatch(html('en/event/'+event.id),/Tickets and more information/);
    }
  }
  assert.equal(fs.readdirSync(path.join(output,'images')).filter(x=>x.endsWith('.webp')).length,
    fs.readdirSync(path.join(root,'images')).filter(x=>x.endsWith('.webp')).length);
  assert.equal(fs.readdirSync(path.join(output,'images/cards')).filter(x=>x.endsWith('.webp')).length,
    fs.readdirSync(path.join(root,'images/cards')).filter(x=>x.endsWith('.webp')).length);

});

// Henrik 2026-12-10: spelar produksjonen på éin dag, skal datoen stå i
// kickeren («fredag, 11.12») — då er klokkesletta eintydige og kan stå i meta.
test('same-day showings: the date stays in the kicker, all times in meta', () => {
  const event = { id:'2026-11-10-test-film', start:'2026-11-10T20:15', sted:'Aurora kino Fokus', kategori:['Film'], malgruppe:['18+'], gratis:false, visningstider:['17:30','20:15'], no:{tittel:'Testfilm',ingress:'',tekst:''}, en:{title:'Test Film',lead:'',text:''} };
  // Fast «no» 1.11 på kortet òg: `card()` fell tilbake til alle visningar når
  // ingen er framtidige, so dette kallet er stabilt — `now` er symmetri, ikkje
  // eit symptom (sjå meldinga i commiten).
  const cardHtml = render.card(event,'no',new Date('2026-11-01T08:00:00Z'));
  assert.match(cardHtml,/, 10\/11/, 'datoen manglar i kickeren');
  assert.match(cardHtml,/card-meta">17:30, 20:15/, 'alle tidene same dag skal stå i meta');
  assert.doesNotMatch(cardHtml,/visning/);
  // Fast «no» 10.11 slik at framsyninga er attverande uansett køyrédato.
  const pageHtml = render.eventPage('no',event,[event],new Date('2026-11-01T08:00:00Z'));
  assert.match(pageHtml,/17:30, 20:15/);
});

// Fleirdagars sceneproduksjonar lagrar fulle ISO-verdiar i visningstider. Dei skal
// aldri hamne rå på kortet; kortet tel visningane og sida viser speleplanen.
test('ISO showtimes never land raw on the card', () => {
  const event = { id:'2027-05-20-test-scene', start:'2027-05-20T18:00', sted:'Kulturhuset', kategori:['Scene'], gratis:false,
    visningstider:['2027-05-20T18:00','2027-05-21T18:00','2027-05-22T13:00','2027-05-22T18:00'],
    no:{tittel:'Testscene',ingress:'',tekst:''}, en:{title:'Test Stage',lead:'',text:''} };
  // Dette er det einaste kortkallet som faktisk er datofesta: i vindauget
  // 21.–22.05.2027 tel `card()` berre attverande visningar (3, so 2) og «4
  // visninger» blir raudt; etter 22.05 slår fallbacken inn og testen er grøn att.
  const cardHtml = render.card(event,'no',new Date('2027-05-01T08:00:00Z'));
  assert.match(cardHtml,/4 visninger/);
  assert.doesNotMatch(cardHtml,/card-meta">[^<]*T\d{2}:/);
  assert.doesNotMatch(cardHtml,/\d\d\/\d\d/, 'fleire dagar: ingen dato på kortet');
  // Fast «no» 1.5.2027 (før fyrste framsyning) so alle tre dagane er attverande.
  const pageHtml = render.eventPage('no',event,[event],new Date('2027-05-01T08:00:00Z'));
  // Fleirdagars produksjon: Dato er eit spenn, Tid er fyrste attverande dag
  // (datoveljaren ligg i speleplanen), og ingen rå ISO-verdi kjem ut.
  assert.match(pageHtml,/Dato<\/dt><dd>20\. mai 2027 – 22\. mai 2027/, 'fleirdagars Dato skal vere eit spenn');
  assert.match(pageHtml,/Tid<\/dt><dd>18:00/, 'Tid skal vise fyrste attverande dag sine tider');
  assert.doesNotMatch(pageHtml,/<dt>Tid<\/dt><dd>[^<]*T\d{2}:/);
  assert.doesNotMatch(pageHtml,/<dt>Tid<\/dt><dd>[^<]*\d\d\/\d\d/, 'fleirdagars Tid skal ikkje liste datoar');
  assert.equal((pageHtml.match(/<time datetime="2027-05-2[012]">/g)||[]).length,3,'speleplanen skal liste alle tre dagane');
});

test('one showing: the time stays on the card', () => {
  const event = { id:'2027-05-20-test-scene2', start:'2027-05-20T18:00', sted:'Kulturhuset', kategori:['Scene'], gratis:false,
    visningstider:['2027-05-20T18:00'],
    no:{tittel:'Testscene 2',ingress:'',tekst:''}, en:{title:'Test Stage 2',lead:'',text:''} };
  // Same klasse som over, men utan symptom: éi framsyning fell tilbake til seg
  // sjølv, so kortet er identisk før og etter 20.05.2027. `now` er symmetri.
  const cardHtml = render.card(event,'no',new Date('2027-05-01T08:00:00Z'));
  assert.match(cardHtml,/, 20\/05/, 'datoen manglar i kickeren');
  assert.match(cardHtml,/card-meta">18:00/);
  assert.doesNotMatch(cardHtml,/visning/);
});

/* Eitt arrangement = éi side (Henrik 2026-12-10). Kjeldearkivet har eitt kort
   per framsyning; sida skal vere produksjonen, med heile speleplanen, og dei
   andre framsynings-id-ane skal videresende dit i staden for å bli eigne sider. */
/* Hovudkortet kan mangle pris: fyrste framsyning kan vere utgått og dermed
   uverifiserbar, medan dei seinare framsyningane har kjeldebelagt pris. Då skal
   gruppesida ta prisen frå fyrste kort som har han — elles forsvinn prisrada
   sjølv om nesten alle korta har pris. (målt 2026-12-11, markens-grøde 08.–17.12.) */
test('group price falls back to the first card that has one', () => {
  const { groupEvents } = require('../lib/events');
  const base = { status:'publisert', sted:'Aurora kino', kategori:['Film'], gratis:false,
    kilde_url:'https://example.test/f/utan-pris-film', no:{tittel:'Utan pris',ingress:'',tekst:'Ein film.'},
    en:{title:'Without price',lead:'',text:'A film.'} };
  const groups = groupEvents([
    {...base, id:'2026-12-08-utan-pris', start:'2026-12-08T12:00', pris:''},
    {...base, id:'2026-12-11-utan-pris', start:'2026-12-11T12:00', pris:'165 kr (ordinær); 145 kr (honnør)'}
  ]);
  assert.equal(groups.length, 1, 'same kilde_url skal gje éi side');
  assert.equal(groups[0].id, '2026-12-08-utan-pris', 'fyrste framsyning er framleis side-id');
  assert.match(groups[0].pris, /^165 kr/, 'prisen skal kome frå fyrste kort som har han');
  // Fast «no» 1.12 (før fyrste framsyning 8.12).
  const page = render.eventPage('no', groups[0], groups, new Date('2026-12-01T08:00:00Z'));
  assert.match(page, /Pris<\/dt><dd>165 kr/, 'prisrada manglar på gruppesida');
  // Ingen kort i gruppa har pris → framleis inga prisrad.
  const uten = groupEvents([{...base, id:'2026-12-09-utan-pris', start:'2026-12-09T12:00', pris:''}]);
  assert.equal(String(uten[0].pris || '').trim(), '', 'tom pris skal bli ståande tom');
});

/* Editor-ruling 16.12: eit hovudkort som sjølv er passert, men som ber prisen
   frå si eiga utgåtte framsyning, skal IKKJE vinne over framtidige sysken —
   den regelen vakta berre mot tom pris, ikkje mot utgått pris. Prisen kjem frå
   fyrste framsyning som er i dag eller seinare og har pris. Målt 16.12:
   dune 15.12 (hovud) 195/175/170/160 mot 16.–20.12 185/165/160, viqueens
   15.12 185/165/160/155 mot 19.12 165/145/140. */
test('group price prefers the first upcoming occurrence over an expired head price', () => {
  const { groupEvents } = require('../lib/events');
  const base = { status:'publisert', sted:'Aurora kino', kategori:['Film'], gratis:false,
    kilde_url:'https://example.test/f/utgatt-pris-film',
    no:{tittel:'Utgått pris',ingress:'',tekst:'Ein film.'},
    en:{title:'Expired price',lead:'',text:'A film.'} };
  const cards = [
    {...base, id:'2026-12-15-utgatt-pris', start:'2026-12-15T20:00', pris:'195 kr (ordinær); 175 kr (honnør)'},
    {...base, id:'2026-12-16-utgatt-pris', start:'2026-12-16T20:00', pris:'185 kr (ordinær); 165 kr (honnør)'},
    {...base, id:'2026-12-19-utgatt-pris', start:'2026-12-19T20:00', pris:'165 kr (ordinær); 145 kr (honnør)'}
  ];
  // Fast «no» 16.12 kl. 09: hovudkortet (15.12) er utgått, 16.12 og 19.12 er att.
  const now = new Date('2026-12-16T08:00:00Z');
  const groups = groupEvents(cards, now);
  assert.equal(groups[0].id, '2026-12-15-utgatt-pris', 'side-id er framleis fyrste framsyning');
  /* 16.12-ruling (gruppepris): framtidige 185 og 165 er ulike, so sida seier
     «fra 165» og låner tier-strengen frå 19.12. Det utgåtte hovudet (195) er
     framleis aldri kjelde. */
  assert.match(groups[0].pris, /^165 kr/, 'lågaste framtidige ordinærpris (185 mot 165), ikkje det utgåtte hovudet');
  assert.equal(groups[0].prisFra, true, 'ulik framtidig ordinærpris skal gje «fra»');
  const page = render.eventPage('no', groups[0], groups, now);
  assert.match(page, /Pris<\/dt><dd>fra 165 kr/, 'detaljsida skal vise «fra» + lågaste framtidige pris');
  assert.doesNotMatch(page, /195 kr/, 'utgått pris skal ikkje på sida');

  // Ingen framtidig framsyning har pris → fall tilbake til fyrste kort som har pris.
  const bareUtgatt = groupEvents([
    {...base, id:'2026-12-10-utgatt-pris', start:'2026-12-10T20:00', pris:'195 kr (ordinær)'},
    {...base, id:'2026-12-17-utgatt-pris', start:'2026-12-17T20:00', pris:''}
  ], now);
  assert.match(bareUtgatt[0].pris, /^195 kr/, 'fallback: fyrste kort som har pris når ingen framtidig har det');

  // Heilt utan pris → framleis tom rad.
  const tom = groupEvents([
    {...base, id:'2026-12-15-utgatt-pris', start:'2026-12-15T20:00', pris:''},
    {...base, id:'2026-12-18-utgatt-pris', start:'2026-12-18T20:00', pris:'', kilde_url:'https://example.test/f/utgatt-pris-film'}
  ], now);
  assert.equal(String(tom[0].pris || '').trim(), '', 'tom pris skal bli ståande tom');
});

/* Editor-ruling 16.12: har framtidige framsyningar ulik ORDINÆRpris, kan éi rad
   ikkje seie sanninga om alle — då skal gruppesida seie «fra <lågaste ordinær>»
   og låne tier-strengen frå framsyninga med den lågaste ordinærprisen. Lik pris
   → dagens streng, inga «fra». Golvet er ordinærpris (aldri honnør/familie), og
   utgått framsyning er aldri kjelde eller golv. Målt 16.12: avengers 195→175,
   dune 185→165, hexe 165→99, julenissens 165→99. */
test('gruppepris: ulik ordinærpris mellom framsyningar blir «fra» + lågaste ordinære', () => {
  const { groupEvents } = require('../lib/events');
  const base = { status:'publisert', sted:'Aurora kino', kategori:['Film'], gratis:false,
    kilde_url:'https://example.test/f/fra-pris-film',
    no:{tittel:'Fra-pris',ingress:'',tekst:'Ein film.'},
    en:{title:'From price',lead:'',text:'A film.'} };
  // Fast «no» 16.12: to framtidige framsyningar med 195 og 175 ordinært.
  const now = new Date('2026-12-16T08:00:00Z');
  const gruppe = groupEvents([
    {...base, id:'2026-12-16-fra-pris', start:'2026-12-16T20:00', pris:'195 kr (ordinær); 100 kr (honnør)'},
    {...base, id:'2026-12-21-fra-pris', start:'2026-12-21T20:00', pris:'175 kr (ordinær); 155 kr (honnør)'}
  ], now);
  assert.equal(gruppe[0].prisFra, true, 'ulik ordinærpris skal gje «fra»');
  assert.match(gruppe[0].pris, /^175 kr/, 'tier-strengen kjem frå framsyninga med lågast ORDINÆRpris');
  const sida = render.eventPage('no', gruppe[0], gruppe, now);
  assert.match(sida, /Pris<\/dt><dd>fra 175 kr/, 'gruppesida skal rendra «fra 175 kr»');
  assert.doesNotMatch(sida, /fra 100 kr/, 'honnørpris kan aldri bli golvet');
  const engelsk = render.eventPage('en', gruppe[0], gruppe, now);
  assert.match(engelsk, /Price<\/dt><dd>from NOK 175/, 'EN: «from NOK 175», inga norsk lekkasje');

  // Lik ordinærpris (ulike tier-strengar) → dagens streng, inga «fra».
  const lik = groupEvents([
    {...base, id:'2026-12-16-fra-pris', start:'2026-12-16T20:00', pris:'175 kr (ordinær); 155 kr (honnør)'},
    {...base, id:'2026-12-21-fra-pris', start:'2026-12-21T20:00', pris:'175 kr (ordinær); 145 kr (ung kulturrabatt 13–19 år)'}
  ], now);
  assert.equal(lik[0].prisFra, false, 'lik ordinærpris skal ikkje gje «fra»');
  assert.doesNotMatch(render.eventPage('no', lik[0], lik, now), /Pris<\/dt><dd>fra /);

  // Utgått framsyning med lågast pris er aldri golv.
  const medUtgatt = groupEvents([
    {...base, id:'2026-12-10-fra-pris', start:'2026-12-10T20:00', pris:'99 kr (ordinær)'},
    {...base, id:'2026-12-16-fra-pris', start:'2026-12-16T20:00', pris:'195 kr (ordinær)'},
    {...base, id:'2026-12-21-fra-pris', start:'2026-12-21T20:00', pris:'175 kr (ordinær)'}
  ], now);
  assert.match(medUtgatt[0].pris, /^175 kr/, 'utgått 99 kr skal ikkje bli golv');
  assert.doesNotMatch(render.eventPage('no', medUtgatt[0], medUtgatt, now), /99 kr/);
});

/* Editor-ruling 15.12: på detaljsida skal `priceText` rå, og `gratis` berre vere
   fallback når `pris` er tom. Kortet i listinga held fram med brevheit («Free»).
   Målt 15.12: heading-to-backbeat 19.12 rendra «Pris Gratis» / «Price Free» og
   mista arrangørens donasjonsforklaring heilt. */
test('prisrada på detaljsida: gratis med forklaring viser priceText, kortet held breve forma', () => {
  const { groupEvents } = require('../lib/events');
  const base = { status:'publisert', sted:'Backbeat', kategori:['Konsert'], gratis:true,
    kilde_url:'https://example.test/f/donasjon',
    no:{tittel:'Mini-konsert',ingress:'',tekst:'Ein konsert.'},
    en:{title:'Mini-concert',lead:'',text:'A concert.'} };
  const groups = groupEvents([
    {...base, id:'2026-12-19-mini-konsert', start:'2026-12-19T19:00',
     pris:'Gratis — frivillig donasjon til musikeren'}
  ]);
  const no = render.eventPage('no', groups[0], groups, new Date('2026-12-01T08:00:00Z'));
  const en = render.eventPage('en', groups[0], groups, new Date('2026-12-01T08:00:00Z'));
  assert.match(no, /Pris<\/dt><dd>Gratis — frivillig donasjon til musikeren/);
  assert.match(en, /Price<\/dt><dd>Free — voluntary donation to the musician/);
  // Kortet held fram med breve forma — forklaringa skal ikkje inn i rutenettet.
  const kort = render.card(groups[0], 'en', new Date('2026-12-01T08:00:00Z'));
  assert.match(kort, />Free</);
  assert.doesNotMatch(kort, /voluntary/);
  // Tom pris + gratis → flagget er fallback, ikkje hovudkjelda.
  const tom = groupEvents([
    {...base, id:'2026-12-20-mini-konsert', start:'2026-12-20T19:00', pris:'',
     kilde_url:'https://example.test/f/donasjon-tom'}
  ]);
  const tomNo = render.eventPage('no', tom[0], tom, new Date('2026-12-01T08:00:00Z'));
  assert.match(tomNo, /Pris<\/dt><dd>Gratis/);
});

/* Syntetisk slutt er fjerna (2026-12-11): eit gruppe-samandrag sette slutt =
   starten på siste framsyning, og Tid-feltet rendra «12:00–12:00» på sider som
   listar fleire dagar (pensjonskuppet, bitter-jul). Slutt skal berre finnast når
   kjelda oppgir han; slutten av speleperioden ligg i det interne feltet «siste». */
test('no synthetic end time: slutt only from source, Tid without dash across days', () => {
  const { groupEvents, eventStatus } = require('../lib/events');
  const base = { status:'publisert', sted:'Aurora kino', kategori:['Film'], gratis:false,
    kilde_url:'https://example.test/f/utan-slutt', no:{tittel:'Utan slutt',ingress:'',tekst:'Ein film.'},
    en:{title:'Without end',lead:'',text:'A film.'} };
  const groups = groupEvents([
    {...base, id:'2026-12-08-utan-slutt', start:'2026-12-08T12:00', visningstider:['2026-12-08T12:00']},
    {...base, id:'2026-12-11-utan-slutt', start:'2026-12-11T12:00', visningstider:['2026-12-11T12:00']}
  ]);
  assert.equal(String(groups[0].slutt || ''), '', 'kjelda oppgir ingen slutt → feltet skal vere tomt');
  assert.equal(groups[0].siste, '2026-12-11T12:00', 'siste framsyning er slutten av speleperioden');
  assert.equal(eventStatus(groups[0], new Date('2026-12-10T08:00:00Z')), 'upcoming',
    'gruppa er framleis kommande sjølv om fyrste framsyning er over');
  // Fast «no» 1.12 (før fyrste framsyning 8.12).
  const page = render.eventPage('no', groups[0], groups, new Date('2026-12-01T08:00:00Z'));
  assert.doesNotMatch(page, /Tid<\/dt><dd>[^<]*–/, 'fleirdagars Tid skal ikkje ha strek');

  // Kjeldebelagt slutt på éin dag skal framleis gje strek.
  const ein = {...base, id:'2026-12-20-ein-kveld', start:'2026-12-20T18:00', slutt:'2026-12-20T19:00',
    datoer:['2026-12-20'], visningstider:['2026-12-20T18:00']};
  // Fast «no» 1.12 (før framsyninga 20.12).
  const single = render.eventPage('no', ein, [ein], new Date('2026-12-01T08:00:00Z'));
  assert.match(single, /Tid<\/dt><dd>18:00–19:00/, 'kjeldebelagt slutt skal framleis gje strek');
});

/* Fleire framsyningstider same dag: slutt-klokka kan ikkje henge på éi av dei.
   2027-02-14-nordlysfestivalen-ad-astra har visningstider [16:00, 18:00] og
   slutt 17:00; Tid rendra «16:00, 18:00–17:00» — eit spenn som ikkje finst
   (målt 17.12.2026). Streken skal berre kome når kjelda oppgir éi tid. */
test('Tid utan strek når kjelda oppgir fleire framsyningstider same dag', () => {
  const base = { status:'publisert', sted:'Tromsø Kulturhus', kategori:['Scene'], gratis:false,
    kilde_url:'https://example.test/scene/ad-astra', no:{tittel:'Ad Astra',ingress:'',tekst:'Danseframsyning.'},
    en:{title:'Ad Astra',lead:'',text:'Dance performance.'} };
  const fleire = {...base, id:'2027-02-14-ad-astra', start:'2027-02-14T16:00', slutt:'2027-02-14T17:00',
    datoer:['2027-02-14'], visningstider:['16:00','18:00']};
  const side = render.eventPage('no', fleire, [fleire], new Date('2026-12-01T08:00:00Z'));
  assert.match(side, /Tid<\/dt><dd>16:00, 18:00<\/dd>/, 'begge framsyningstidene skal stå, utan strek');
  assert.doesNotMatch(side, /Tid<\/dt><dd>[^<]*–/, 'fleire framsyningstider same dag skal ikkje ha strek');

  // Éi framsyning med ISO-verdi held fram med strek (kjelda oppgir éi tid).
  const ei = {...base, id:'2027-02-15-ei-framsyning', start:'2027-02-15T18:00', slutt:'2027-02-15T19:30',
    datoer:['2027-02-15'], visningstider:['2027-02-15T18:00']};
  const eiSide = render.eventPage('no', ei, [ei], new Date('2026-12-01T08:00:00Z'));
  assert.match(eiSide, /Tid<\/dt><dd>18:00–19:30/, 'éi framsyning med kjeldebelagt slutt skal ha strek');
});

/* Når berre éin framsyningdag står att, skal Dato og Tid handle om den dagen —
   ikkje om produksjonens fyrste (passerte) framsyning. Målt 11.12.2026:
   velkommen-til-familien viste Dato «24. november 2026» og Tid
   «24/11 14:30, 11/12 14:30»; pensjonskuppet viste Dato «9. november 2026» og
   tolv Tid-innslag med november med. */
test('Dato and Tid follow the remaining day, not the first showing', () => {
  const { groupEvents } = require('../lib/events');
  const base = { status:'publisert', sted:'Aurora kino', kategori:['Film'], gratis:false,
    kilde_url:'https://example.test/f/ein-dag-att', no:{tittel:'Ein dag att',ingress:'',tekst:'Ein film.'},
    en:{title:'One day left',lead:'',text:'A film.'} };
  const groups = groupEvents([
    {...base, id:'2026-11-24-ein-dag-att', start:'2026-11-24T14:30', visningstider:['2026-11-24T14:30','2026-11-24T20:00']},
    {...base, id:'2026-12-11-ein-dag-att', start:'2026-12-11T14:30', visningstider:['2026-12-11T14:30']}
  ]);
  const now = new Date('2026-12-11T07:00:00Z');
  const page = render.eventPage('no', groups[0], groups, now);
  assert.match(page, /Dato<\/dt><dd>11\. desember 2026/, 'Dato skal vere attverande dag');
  assert.match(page, /Tid<\/dt><dd>14:30/, 'Tid skal berre vise attverande dag sine tider');
  assert.doesNotMatch(page, /24\/11/, 'passerte framsyningar skal ikkje stå i Tid');
  const en = render.eventPage('en', groups[0], groups, now);
  assert.match(en, /Date<\/dt><dd>11 December 2026/, 'EN-dato skal òg følgje attverande dag');
  assert.doesNotMatch(en, /24\/11/, 'EN-Tid skal heller ikkje liste passerte framsyningar');
});

test('one page per production: showings merge into a schedule, aliases redirect', () => {
  const { groupEvents } = require('../lib/events');
  const base = { status:'publisert', sted:'Aurora kino', sted_kort:'Aurora kino', kategori:['Film'], gratis:false,
    kilde_url:'https://example.test/f/merket-film', no:{tittel:'Merket film',ingress:'',tekst:'Ein film.'},
    en:{title:'Marked film',lead:'',text:'A film.'} };
  const mk = (id,start) => ({...base, id, start});
  const groups = groupEvents([
    mk('2026-12-11-merket-film','2026-12-11T11:00'),
    mk('2026-12-12-merket-film','2026-12-12T11:00'),
    mk('2026-12-15-merket-film','2026-12-15T12:00'),
    // Duplikatkort med same start (Bigbang, målt 10.12): same framsyning skal
    // ikkje teljast to gonger når korta blir slått saman.
    mk('2026-12-15-merket-film-duplikat','2026-12-15T12:00')
  ]);
  assert.equal(groups.length, 1, 'same kilde_url skal gje éi side');
  assert.equal(groups[0].id, '2026-12-11-merket-film', 'fyrste framsyning er side-id');
  assert.deepEqual(groups[0].datoer, ['2026-12-11','2026-12-12','2026-12-15']);
  assert.equal(groups[0]._ids.length, 4, 'alle fire korta høyrer til gruppa');
  assert.equal(groups[0]._showings.length, 3, 'duplikat-start skal ikkje teljast to gonger');

  // Fast «no» før fyrste framsyning: utan han fell dagar ut når testen blir
  // køyrd etter 2026-12-11, fordi speleplanen (rettel) berre viser attverande dagar.
  const page = render.eventPage('no', groups[0], groups, new Date('2026-12-01T08:00:00Z'));
  assert.match(page, /Alle tider/, 'speleplanen manglar');
  assert.equal((page.match(/<time datetime="2026-12-1[125]">/g) || []).length, 3, 'alle tre dagane skal stå i speleplanen');
  // Kortet høyrer til produksjonen: ingen dato, berre staden og talet på
  // visningar. Klokkeslettet står berre når det finst éi visning.
  const card = render.card(groups[0], 'no', new Date('2026-12-01T08:00:00Z'));
  assert.match(card, /data-start="2026-12-11T11:00"/);
  assert.match(card, /data-datoer="2026-12-11 2026-12-12 2026-12-15"/);
  assert.match(card, /3 visninger/, 'talet på visningar manglar');
  assert.doesNotMatch(card, /card-meta/, 'fleire visningar skal ikkje vise eit einskilt klokkeslett');
  assert.doesNotMatch(card, /(januar|februar|mars|april|mai|juni|juli|august|september|oktober|november|desember)/i, 'ingen dato på kortet');
  // Midt i speleperioden tel kortet berre visningar ein kan nå.
  const late = render.card(groups[0], 'no', new Date('2026-12-12T08:00:00Z'));
  assert.match(late, /2 visninger/);
  assert.match(late, /data-datoer="2026-12-12 2026-12-15"/);
  // Éi visning: klokkeslettet står att, og det er ikkje noko tal å telje.
  const one = render.card({ id:'2026-12-20-ein', start:'2026-12-20T19:00', status:'publisert', sted:'Huset',
    no:{ tittel:'Ein kveld' }, datoer:['2026-12-20'],
    _showings:[{ day:'2026-12-20', start:'2026-12-20T19:00', end:null }] }, 'no', new Date('2026-12-01T08:00:00Z'));
  assert.match(one, /card-meta">19:00/);
  assert.doesNotMatch(one, /visning/);

  const Redirect = require('../src/redirect.11ty.js');
  const r = new Redirect();
  assert.match(r.data().permalink({item:{lang:'no',id:'2026-12-12-merket-film'}}), /^\/no\/hendelse\/2026-12-12-merket-film\/index\.html$/);
  const out = r.render({item:{lang:'no', id:'2026-12-12-merket-film', to:'2026-12-11-merket-film'}});
  assert.match(out, /rel="canonical" href="\/no\/hendelse\/2026-12-11-merket-film\/"/);
  assert.match(out, /http-equiv="refresh" content="0; url=\/no\/hendelse\/2026-12-11-merket-film\/"/);
});

/* Henrik 2026-12-12: «too much price information on the movie cards. I would
   like just the ordinary price, and then a sentence on what the movie is
   about. The more detailed price information can come on the event page.»
   Kortet trekkjer ut ordinærprisen; arrangementssida held heile strengen
   (priceText uendra — det er den same funksjonen, berre ikkje kalla her). */
test('card: berre ordinærprisen, aldri heile lista', () => {
  const base = { id:'2026-12-20-pris-kort', start:'2026-12-20T18:00', sted:'Huset', kategori:['Film'],
    gratis:false, no:{tittel:'Priskort',ingress:'Ein film om noko.',tekst:''},
    en:{title:'Price card',lead:'A film about something.',text:''} };
  const meta = (pris, lang='no') => {
    const html = render.card({ ...base, pris }, lang, new Date('2026-12-01T08:00:00Z'));
    const m = html.match(/card-meta">(.*?)<\/p>/);
    if (!m) return '';
    const parts = m[1].replace(/<[^>]*>/g, '').split('·').map((s) => s.trim()).filter(Boolean);
    const last = parts[parts.length - 1] || '';
    return /^\d\d:\d\d$/.test(last) ? '' : last;  // berre klokkeslett = inga prisrad
  };
  assert.equal(meta('165 kr (ordinær); 145 kr (honnør og barn); 140 kr (Ung kulturrabatt 13–19 år)'), '165 kr');
  assert.equal(meta('Ordinær: 190 kr; student: 130 kr'), '190 kr');
  assert.equal(meta('Student 130 kr; ordinær 190 kr'), '190 kr', 'ordinærleddet vinn over rekkjefølgja');
  assert.equal(meta('Voksen 130 kr; under 16 år: 450 kr'), '130 kr', 'rolla fell, beløpet står');
  assert.equal(meta('390 kr + avgift; 320 kr + avgift for studenter og honnør'), '390 kr + avgift',
    'utan rolleledd: fyrste beløp, kvalifikatoren står att');
  assert.equal(meta('650 kr; under 16 år: 450 kr'), '650 kr');
  // Medlemskap/sesong/rabatt er ikkje ein ordinærpris: er ALLE ledda merkte,
  // viser kortet inga prisrad (Publisher 12.12; twin-peaks-prisen 08.12).
  assert.equal(meta('Prøvemedlemskap: 160 kr; høstsemester: 400 kr; student/honnør: 200 kr'), '',
    'medlemskap/sesong/student er ikkje ordinærpris — tom rad, ikkje «160 kr»');
  assert.equal(meta('Medlemskap 200 kr; sesongkort 1200 kr'), '', 'berre medlemsledd gjev inga pris');
  assert.equal(meta('Voksen 130 kr; under 16 år: 450 kr'), '130 kr', 'voksen er ordinærpris');
  assert.equal(meta('Voksen 130 kr; medlem 100 kr'), '130 kr', 'ordinærleddet vinn over medlemsleddet');
  assert.equal(meta('Ikke-medlem: 1 699 kr'), '1 699 kr', 'ikkje-medlem ER den opne prisen');
  // Formene som faktisk står i repo-events (målt 12.12): «(ordinærbillett)» 52
  // gonger, «(ordinær)» 57 — begge er rolle, ikkje prisopplysning.
  assert.equal(meta('165 kr (ordinærbillett)'), '165 kr');
  assert.equal(meta('165 kr (ordinær)'), '165 kr');
  assert.equal(meta('165 kr (ordinær); 100 kr (under 30 år)'), '165 kr');
  // Kvalifikator som høyrer til beløpet skal stå.
  assert.equal(meta('479 kr (inkl. 30 kr gebyr)'), '479 kr (inkl. 30 kr gebyr)');
  assert.equal(meta('249 kr (inkl. tjenestegebyr)'), '249 kr (inkl. tjenestegebyr)');
  // Klipt parentes (priceSegments delar på «;» inne i han) skal ikkje leke ut.
  assert.equal(meta('690 kr (arrangørens oppgitte ordinærpris; billettleverandøren kunne ikke verifiseres)'), '690 kr');
  assert.equal(meta('440 kr (380 kr for studenter, honnør og uføre)'), '440 kr');
  // Pris som berre seier «gratis» skal bli ordet, ikkje ein tekst.
  assert.equal(meta('Gratis inngang'), 'Gratis');
  assert.equal(meta('Gratis for medlemmer'), 'Gratis');
  /* Døme målt i artefakten 12.12 (docs/no/index.html) der rolle-ordet sto på
     feil side av beløpet: «earlybird: ordinær 667 kr», «rullestol: ordinær
     480 kr», «280 kr ordinær». Kortet skal vise berre beløpet. */
  assert.equal(meta('Ordinær: 779 kr; rad 6–17: 899 kr; balkong: 659 kr; earlybird: ordinær 667 kr, rad 6–17 769 kr'), '779 kr',
    'ordinærleddet som står fyrst i etiketten slår earlybird-varianten');
  assert.equal(meta('Ordinær: 480 kr; honnør: 450 kr; ledsager: 0 kr; rullestol: ordinær 480 kr, honnør 450 kr'), '480 kr');
  assert.equal(meta('280 kr ordinær, 260 kr honnør, 150 kr under 30 år, 100 kr under 16 år'), '280 kr',
    'rolle-ordet etter beløpet skal fell');
  assert.equal(meta('165 kr ordinær; 145 kr honnør og barn'), '165 kr');
  // Ingen card-meta-rad med «;» — det var sjølve klaga.
  for (const pris of ['165 kr (ordinær); 145 kr (honnør)', '390 kr + avgift; 320 kr + avgift for studenter']) {
    const html = render.card({ ...base, pris }, 'no', new Date('2026-12-01T08:00:00Z'));
    const m = html.match(/card-meta">([^<]*)</);
    assert.doesNotMatch(m[1], /;/, `liste att i meta: ${m[1]}`);
  }
  // Engelsk: same segment, omsett og med valutaordet framfor talet.
  assert.equal(meta('165 kr (ordinær); 145 kr (honnør)', 'en'), 'NOK 165');
  assert.equal(meta('Voksen 130 kr; under 16 år: 450 kr', 'en'), 'NOK 130');
  // Gratis går framom pris, og tom pris gjev inga prisrad.
  assert.equal(meta(''), '', 'tom pris skal ikkje gje prisrad');
  const gratis = render.card({ ...base, gratis:true, pris:'165 kr (ordinær); 145 kr (honnør)' },
    'no', new Date('2026-12-01T08:00:00Z'));
  assert.match(gratis, /<span class="free">Gratis<\/span>/, 'Gratis skal framleis stå');
  assert.doesNotMatch(gratis, /165/);
  // Arrangementssida er «the event page»: heile den kjeldebelagte strengen skal stå der.
  const detalj = { ...base, pris:'165 kr (ordinær); 145 kr (honnør og barn)' };
  const side = render.eventPage('no', detalj, [detalj], new Date('2026-12-01T08:00:00Z'));
  assert.match(side, /<dt>Pris<\/dt><dd>165 kr \(ordinær\); 145 kr \(honnør og barn\)<\/dd>/,
    'detaljvisninga skal framleis vise alle prisleidda');
});

test('card: éi ingress-setning på filmkort, ikkje på andre', () => {
  const film = { id:'2026-12-20-lead-film', start:'2026-12-20T18:00', sted:'Huset', kategori:['Film'],
    no:{tittel:'Leadfilm',ingress:'Ein mann går langs elva og hugsar ein sommar.',tekst:''},
    en:{title:'Lead film',lead:'A man walks by the river, remembering a summer.',text:''} };
  const no = render.card(film, 'no', new Date('2026-12-01T08:00:00Z'));
  assert.match(no, /<\/h3><p class="card-lead">Ein mann går langs elva og hugsar ein sommar\.<\/p>/,
    'ingressen skal stå mellom tittel og meta');
  const en = render.card(film, 'en', new Date('2026-12-01T08:00:00Z'));
  assert.match(en, /<p class="card-lead">A man walks by the river, remembering a summer\.<\/p>/);
  const scene = render.card({ ...film, id:'2026-12-20-lead-scene', kategori:['Scene'] },
    'no', new Date('2026-12-01T08:00:00Z'));
  assert.doesNotMatch(scene, /card-lead/, 'berre filmkort får ingress på kortet');
  const tom = render.card({ ...film, id:'2026-12-20-lead-tom', no:{tittel:'Utan ingress',ingress:'',tekst:''} },
    'no', new Date('2026-12-01T08:00:00Z'));
  assert.doesNotMatch(tom, /card-lead/, 'tom ingress gjev inga tom linje');
});
