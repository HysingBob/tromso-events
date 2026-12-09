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
  const nowIso = osloNow();
  /* Oversikten viser éi side per produksjon, ikkje éi per framsyning: same
     kilde_url = same side, og kortet står under kvar dag produksjonen spelar.
     (Henrik 2026-12-10) */
  const { all: grouped } = prepareEvents(events);
  const upcoming = grouped.filter(e => (e.slutt || e.start).slice(0, 16) >= nowIso);
  const list = html('no/hva-skjer/');
  for (const e of upcoming) {
    assert.ok(list.includes(`href="/no/hendelse/${e.id}/"`), `manglar i oversikten: ${e.id}`);
  }
  assert.ok(upcoming.length > 0, 'ingen kommande arrangement å vise');
  // Kvar framsyning som spelte fleire dagar skal stå under kvar av dei.
  for (const e of upcoming) {
    for (const day of (e.datoer || []).filter(d => d >= nowIso.slice(0, 10))) {
      assert.ok(list.includes(`data-day="${day}"`), `dag ${day} manglar i lista (${e.id})`);
    }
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

test('cinema cards and detail pages show all verified same-day showtimes', () => {
  const event = { id:'2026-11-10-test-film', start:'2026-11-10T20:15', sted:'Aurora kino Fokus', kategori:['Film'], malgruppe:['18+'], gratis:false, visningstider:['17:30','20:15'], no:{tittel:'Testfilm',ingress:'',tekst:''}, en:{title:'Test Film',lead:'',text:''} };
  const cardHtml = render.card(event,'no');
  assert.match(cardHtml,/17:30, 20:15/);
  const pageHtml = render.eventPage('no',event,[event]);
  assert.match(pageHtml,/17:30, 20:15/);
});

// Fleirdagars sceneproduksjonar lagrar fulle ISO-verdiar i visningstider. Dei skal
// aldri hamne rå i Tid-feltet, og datoen skal med når visningane ligg på ulike dagar.
test('ISO showtimes render as date + time, never raw timestamps', () => {
  const event = { id:'2027-05-20-test-scene', start:'2027-05-20T18:00', sted:'Kulturhuset', kategori:['Scene'], gratis:false,
    visningstider:['2027-05-20T18:00','2027-05-21T18:00','2027-05-22T13:00','2027-05-22T18:00'],
    no:{tittel:'Testscene',ingress:'',tekst:''}, en:{title:'Test Stage',lead:'',text:''} };
  const cardHtml = render.card(event,'no');
  assert.match(cardHtml,/20\/05 18:00, 21\/05 18:00, 22\/05 13:00, 22\/05 18:00/);
  assert.doesNotMatch(cardHtml,/card-meta">[^<]*T\d{2}:/);
  const pageHtml = render.eventPage('no',event,[event]);
  assert.match(pageHtml,/20\/05 18:00/);
  assert.doesNotMatch(pageHtml,/<dt>Tid<\/dt><dd>[^<]*T\d{2}:/);
});

test('single-day ISO showtimes drop the redundant date', () => {
  const event = { id:'2027-05-20-test-scene2', start:'2027-05-20T18:00', sted:'Kulturhuset', kategori:['Scene'], gratis:false,
    visningstider:['2027-05-20T18:00','2027-05-20T21:00'],
    no:{tittel:'Testscene 2',ingress:'',tekst:''}, en:{title:'Test Stage 2',lead:'',text:''} };
  assert.match(render.card(event,'no'),/card-meta">18:00, 21:00/);
});

/* Eitt arrangement = éi side (Henrik 2026-12-10). Kjeldearkivet har eitt kort
   per framsyning; sida skal vere produksjonen, med heile speleplanen, og dei
   andre framsynings-id-ane skal videresende dit i staden for å bli eigne sider. */
test('one page per production: showings merge into a schedule, aliases redirect', () => {
  const { groupEvents } = require('../lib/events');
  const base = { status:'publisert', sted:'Aurora kino', sted_kort:'Aurora kino', kategori:['Film'], gratis:false,
    kilde_url:'https://example.test/f/merket-film', no:{tittel:'Merket film',ingress:'',tekst:'Ein film.'},
    en:{title:'Marked film',lead:'',text:'A film.'} };
  const mk = (id,start) => ({...base, id, start});
  const groups = groupEvents([
    mk('2026-12-11-merket-film','2026-12-11T11:00'),
    mk('2026-12-12-merket-film','2026-12-12T11:00'),
    mk('2026-12-15-merket-film','2026-12-15T12:00')
  ]);
  assert.equal(groups.length, 1, 'same kilde_url skal gje éi side');
  assert.equal(groups[0].id, '2026-12-11-merket-film', 'fyrste framsyning er side-id');
  assert.deepEqual(groups[0].datoer, ['2026-12-11','2026-12-12','2026-12-15']);
  assert.equal(groups[0]._ids.length, 3);

  const page = render.eventPage('no', groups[0], groups);
  assert.match(page, /Alle tider/, 'speleplanen manglar');
  assert.equal((page.match(/<time datetime="2026-12-1[125]">/g) || []).length, 3, 'alle tre dagane skal stå i speleplanen');
  // Kortet står under ein vald dag, med berre den dagen sine tider og eit merke.
  const card = render.card(groups[0], 'no', new Date('2026-12-01T08:00:00Z'), {day:'2026-12-12'});
  assert.match(card, /data-start="2026-12-12T11:00"/);
  assert.match(card, /card-days[^>]*>spelar 3 dagar/);
  assert.match(card, /card-meta">11:00/);
  // Merket tel berre dagar ein kan nå: midt i speleperioden er dei attverande talet.
  const late = render.card(groups[0], 'no', new Date('2026-12-12T08:00:00Z'), {day:'2026-12-12'});
  assert.match(late, /card-days[^>]*>spelar 2 dagar/);

  const Redirect = require('../src/redirect.11ty.js');
  const r = new Redirect();
  assert.match(r.data().permalink({item:{lang:'no',id:'2026-12-12-merket-film'}}), /^\/no\/hendelse\/2026-12-12-merket-film\/index\.html$/);
  const out = r.render({item:{lang:'no', id:'2026-12-12-merket-film', to:'2026-12-11-merket-film'}});
  assert.match(out, /rel="canonical" href="\/no\/hendelse\/2026-12-11-merket-film\/"/);
  assert.match(out, /http-equiv="refresh" content="0; url=\/no\/hendelse\/2026-12-11-merket-film\/"/);
});
