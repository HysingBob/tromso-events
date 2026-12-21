(() => {
  document.documentElement.classList.add('js');
  const list = document.querySelector('[data-filter-list]');
  if (!list) return;
  const cards = [...list.querySelectorAll('[data-event]')];
  const groups = [...list.querySelectorAll('[data-day]')];
  const categoryButtons = [...document.querySelectorAll('[data-category-filter]')];
  const audienceButtons = [...document.querySelectorAll('[data-audience-filter]')];
  const freeButton = document.querySelector('[data-free-filter]');
  const reset = document.querySelector('[data-filter-reset]');
  const empty = document.querySelector('[data-empty]');
  const count = document.querySelector('[data-count]');
  const lang = document.documentElement.lang;
  /* Standardutval (Henrik 2026-12-21): klyngja kan seie kva kategoriar som er
     valde når sida lastar — framsida opnar utan film, kategorisidene utan
     standardutval. Ingen/ tom attributt = som før: alle kategoriar er med. */
  const defaultCats = (document.querySelector('[data-default-categories]')?.dataset.defaultCategories || '')
    .split('|').filter(Boolean);
  // Datofilter (Henrik 2026-12-03): knappen opnar den native datoveljaren
  // direkte — ingen manuell tasting. Vald dato blir ei chip i klynga og
  // filtrerer lista (start ≤ dato ≤ slutt).
  const dateBtn = document.querySelector('[data-date-filter]');
  const dateInput = document.querySelector('[data-date-input]');
  // Ingen tidsfaner: lista er kronologisk, så «i dag» står først av seg sjølv.
  // Då viser sida alltid alt som ikkje er ferdig — ho kan aldri sjå tom ut.
  const chosen = {category:new Set(defaultCats), audience:new Set(), free:false, date:null, q:''};
  // Søk (Henrik 2026-12-05): tittel + sted + kategori, diakritikk-folda, så
  // «halogaland» finn «Hålogaland». Kombinerast med dei andre filtera (OG).
  const searchInput = document.querySelector('[data-search]');
  const fold = s => String(s || '').toLowerCase()
    .replace(/æ/g,'a').replace(/ø/g,'o').replace(/å/g,'a').replace(/ä/g,'a').replace(/ö/g,'o')
    .normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  for (const card of cards) {
    const title = card.querySelector('h3');
    card.dataset.hay = fold((title ? title.textContent : '') + ' ' + (card.dataset.sted || '') + ' ' + (card.dataset.arrangor || '') + ' ' + (card.dataset.categories || '').replace(/\|/g,' '));
  }
  const okSearch = card => !chosen.q || chosen.q.split(/\s+/).filter(Boolean).every(w => card.dataset.hay.includes(w));
  function osloNow() {
    const parts = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Oslo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date());
    return parts.replace(' ','T');
  }
  // Fleire val innan éi gruppe gjev fleire treff (ELLER). Gruppene imellom må
  // alle vera oppfylte (OG): Konsert eller Film, og gratis, og på vald dato.
  const has = (value, set) => splits(value).some(part => set.has(part));
  const splits = value => String(value || '').split('|').filter(Boolean);
  /* «Nullstill» fører tilbake til STANDARDUTVALET (ikkje til «alt»), so
     knappen er berre synleg når noko faktisk er endra frå det. */
  function atDefault() {
    if (chosen.free || chosen.date || chosen.q || chosen.audience.size) return false;
    if (chosen.category.size !== defaultCats.length) return false;
    return defaultCats.every(k => chosen.category.has(k));
  }
  function update() {
    const now=osloNow();
    let shown=0;
    for (const card of cards) {
      const okCategory = chosen.category.size === 0 || has(card.dataset.categories, chosen.category);
      const okAudience = chosen.audience.size === 0 || has(card.dataset.audience, chosen.audience);
      const okFree = !chosen.free || card.dataset.free === '1';
      /* Eitt kort per arrangement: datoen må finnast i kortet sine eigne dagar,
         ikkje berre liggje mellom fyrste og siste. Eit spenn ville late
         Markens grøde spele 14. desember, då ho ikkje spelar. (Henrik 2026-12-10) */
      const okDate = !chosen.date || String(card.dataset.datoer || '').split(' ').includes(chosen.date);
      const visible = card.dataset.end > now && okCategory && okAudience && okFree && okDate && okSearch(card);
      card.hidden = !visible;
      if(visible) shown++;
    }
    for (const group of groups) group.hidden = !group.querySelector('[data-event]:not([hidden])');
    empty.hidden = shown !== 0;
    if (count) count.textContent = shown + ' ' + (lang==='no' ? (shown===1?'arrangement':'arrangementer') : (shown===1?'event':'events'));
    if (reset) reset.hidden = atDefault();
  }
  function toggle(set, key, button) {
    set.has(key) ? set.delete(key) : set.add(key);
    button.setAttribute('aria-pressed', String(set.has(key)));
  }
  // Knappane er merkte av etter standardutvalet før nokon klikkar: det som
  // styrer lista må sjåast på knappane òg (Film står av, resten på).
  for (const button of categoryButtons) {
    if (chosen.category.has(button.dataset.categoryFilter)) button.setAttribute('aria-pressed','true');
    button.addEventListener('click',()=>{toggle(chosen.category,button.dataset.categoryFilter,button);update();});
  }
  for (const button of audienceButtons) button.addEventListener('click',()=>{toggle(chosen.audience,button.dataset.audienceFilter,button);update();});
  if (freeButton) freeButton.addEventListener('click',()=>{chosen.free=!chosen.free;freeButton.setAttribute('aria-pressed',String(chosen.free));update();});

  // --- søk: fritekst mot tittel, sted og kategori ---
  if (searchInput) {
    searchInput.addEventListener('input',()=>{ chosen.q = fold(searchInput.value.trim()); update(); });
    searchInput.addEventListener('keydown',e=>{
      if (e.key === 'Escape') { searchInput.value = ''; chosen.q = ''; update(); }
    });
  }

  // --- datofilter: chip med vald dato, knappen opnar native kalender ---
  const dateChip = dateBtn ? (() => {
    const b=document.createElement('button');
    b.type='button';
    b.className='chip-date-on';
    b.setAttribute('data-date-chip','');
    b.setAttribute('aria-pressed','true');
    b.hidden=true;
    b.addEventListener('click',()=>setDate(null));
    dateBtn.after(b);
    return b;
  })() : null;
  const dateLabel = d => d.slice(8,10) + '/' + d.slice(5,7);
  function setDate(value) {
    chosen.date = value || null;
    if (dateInput) dateInput.value = chosen.date || '';
    if (dateBtn) dateBtn.setAttribute('aria-pressed', String(!!chosen.date));
    if (dateChip) {
      dateChip.hidden = !chosen.date;
      if (chosen.date) dateChip.innerHTML = dateLabel(chosen.date) + ' <span aria-hidden="true">×</span>';
    }
    update();
  }
  // Datoveljaren er ein usynleg native input: eitt klikk på chipen opnar
  // kalenderen direkte (showPicker), med focus() som reserve for gamle
  // nettlesarar. Det finst ingen falsk tekstboks å taste i.
  function openPicker() {
    if ('showPicker' in dateInput) {
      try { dateInput.showPicker(); return; } catch (err) { /* fell tilbake */ }
    }
    dateInput.focus();
    dateInput.click();
  }
  if (dateBtn && dateInput) {
    dateBtn.addEventListener('click',e=>{
      e.stopPropagation();
      openPicker();
    });
  }
  if (dateInput) dateInput.addEventListener('change',()=>{
    setDate(dateInput.value || null);
  });

  if (reset) reset.addEventListener('click',()=>{
    chosen.category.clear();
    for (const k of defaultCats) chosen.category.add(k);
    chosen.audience.clear(); chosen.free=false; chosen.q='';
    if (searchInput) searchInput.value='';
    for (const b of [...categoryButtons,...audienceButtons,...(freeButton?[freeButton]:[])]) b.setAttribute('aria-pressed','false');
    for (const b of categoryButtons) if (chosen.category.has(b.dataset.categoryFilter)) b.setAttribute('aria-pressed','true');
    setDate(null);
    update();
  });
  update();
})();
