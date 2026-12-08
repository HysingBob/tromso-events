const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { loadEvents,osloNow } = require('../lib/events');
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
  const upcoming = published.filter(e=>(e.slutt||e.start).slice(0,16) >= nowIso);
  for (const e of upcoming) {
    assert.ok(html('no/hva-skjer/').includes(`href="/no/hendelse/${e.id}/"`), `manglar i oversikten: ${e.id}`);
  }
  assert.ok(upcoming.length > 0, 'ingen kommande arrangement å vise');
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
