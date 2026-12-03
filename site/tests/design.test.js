const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
test('leather-map revision keeps familiar cards, weekday line and filters while darkening the paper',()=>{
  const css=['style.css','leather.css'].map(f=>fs.readFileSync(path.join(root,'src/assets',f),'utf8')).join('\n');
  const render=fs.readFileSync(path.join(root,'lib/render.js'),'utf8');
  assert.match(css,/--leather:\s*#[0-9a-fA-F]{6}/);
  assert.match(css,/\.masthead\s*\{[^}]*var\(--leather\)/);
  assert.match(css,/\.page-shell\s*\{[^}]*background:/);
  assert.match(css,/\.event-card\s*\{[^}]*background:/);
  assert.match(css,/\.card-art img\s*\{[^}]*sepia\(/);
  assert.match(css,/\.detail-art img\s*\{[^}]*filter:\s*none/);
  // Datostempelet er fjerna frå kort og hero (sjå design/v7.2-minimal.md runde 7 og 12).
  // Kortet viser no vekedag + dato i kickeren; over biletet kjem berre ein merkelapp
  // (t.d. «Premiere») når arrangementet har feltet «merke».
  assert.doesNotMatch(render,/class="date-stamp"/);
  assert.match(render,/class="card-kicker"/);
  assert.match(render,/class="card-stamp"/);
  // Klynga med filterknappar har erstatta tidsfaner og radoverskrifter.
  assert.match(render,/filter-cluster/);
});

// Kortbileta (Henrik 2026-12-03): same dempa farge på telefon som på
// datamaskin. Full farge berre ved hover/fokus på peikar, og eit kort
// fargeglimt (:active) medan fingeren er nede på touch.
test('kortbileta er dempa som standard òg på touch, med fargeglimt ved trykk',()=>{
  const v8=fs.readFileSync(path.join(root,'design','style-v8.css'),'utf8');
  assert.match(v8, /\.page-front \.event-card \.card-art img\{filter:sepia\(\.5\) saturate\(\.7\) contrast\(\.92\);transition:filter/,
    'dempa standardfilter manglar');
  assert.match(v8, /@media \(hover:hover\)\{[^}]*\.event-card:hover \.card-art img,[^}]*\.event-card:focus-visible \.card-art img\{filter:none/,
    'hover/fokus skal gje full farge');
  assert.match(v8, /@media \(hover:none\)\{[^}]*\.event-card:hover \.card-art img\{filter:sepia\(\.5\) saturate\(\.7\)/,
    'iOS-held :hover må nullstillast på touch');
  assert.match(v8, /@media \(hover:none\)\{[\s\S]*?\.event-card:active \.card-art img\{filter:none/,
    'fargeglimtet ved trykk manglar');
});
