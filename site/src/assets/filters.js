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
  // Datofilter (Bob 2026-12-02): kalenderknapp opnar popover med datoveljar;
  // vald dato blir ei chip i klynga og filtrerer lista (start ≤ dato ≤ slutt).
  const dateBtn = document.querySelector('[data-date-filter]');
  const datePop = document.querySelector('[data-date-pop]');
  const dateInput = document.querySelector('[data-date-input]');
  const dateClear = document.querySelector('[data-date-clear]');
  // Ingen tidsfaner: lista er kronologisk, så «i dag» står først av seg sjølv.
  // Då viser sida alltid alt som ikkje er ferdig — ho kan aldri sjå tom ut.
  const chosen = {category:new Set(), audience:new Set(), free:false, date:null};
  function osloNow() {
    const parts = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Oslo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date());
    return parts.replace(' ','T');
  }
  // Fleire val innan éi gruppe gjev fleire treff (ELLER). Gruppene imellom må
  // alle vera oppfylte (OG): Konsert eller Film, og gratis, og på vald dato.
  const has = (value, set) => splits(value).some(part => set.has(part));
  const splits = value => String(value || '').split('|').filter(Boolean);
  function update() {
    const now=osloNow();
    let shown=0;
    for (const card of cards) {
      const okCategory = chosen.category.size === 0 || has(card.dataset.categories, chosen.category);
      const okAudience = chosen.audience.size === 0 || has(card.dataset.audience, chosen.audience);
      const okFree = !chosen.free || card.dataset.free === '1';
      const okDate = !chosen.date || (card.dataset.start.slice(0,10) <= chosen.date && card.dataset.end.slice(0,10) >= chosen.date);
      const visible = card.dataset.end > now && okCategory && okAudience && okFree && okDate;
      card.hidden = !visible;
      if(visible) shown++;
    }
    for (const group of groups) group.hidden = !group.querySelector('[data-event]:not([hidden])');
    empty.hidden = shown !== 0;
    if (count) count.textContent = shown + ' ' + (lang==='no' ? (shown===1?'arrangement':'arrangementer') : (shown===1?'event':'events'));
    if (reset) reset.hidden = !chosen.category.size && !chosen.audience.size && !chosen.free && !chosen.date;
  }
  function toggle(set, key, button) {
    set.has(key) ? set.delete(key) : set.add(key);
    button.setAttribute('aria-pressed', String(set.has(key)));
  }
  for (const button of categoryButtons) button.addEventListener('click',()=>{toggle(chosen.category,button.dataset.categoryFilter,button);update();});
  for (const button of audienceButtons) button.addEventListener('click',()=>{toggle(chosen.audience,button.dataset.audienceFilter,button);update();});
  if (freeButton) freeButton.addEventListener('click',()=>{chosen.free=!chosen.free;freeButton.setAttribute('aria-pressed',String(chosen.free));update();});

  // --- datofilter: chip med vald dato, popover med datoveljar ---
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
  function closePop() {
    if (!datePop || datePop.hidden) return;
    datePop.hidden = true;
    if (dateBtn) dateBtn.setAttribute('aria-expanded','false');
  }
  if (dateBtn && datePop) {
    dateBtn.addEventListener('click',e=>{
      e.stopPropagation();
      const open = datePop.hidden;
      datePop.hidden = !open;
      dateBtn.setAttribute('aria-expanded', String(open));
      if (open && dateInput) dateInput.focus();
    });
    datePop.addEventListener('click',e=>e.stopPropagation());
    document.addEventListener('click',()=>closePop());
    document.addEventListener('keydown',e=>{if(e.key==='Escape') closePop();});
  }
  if (dateInput) dateInput.addEventListener('change',()=>{
    setDate(dateInput.value || null);
    if (dateInput.value) closePop();
  });
  if (dateClear) dateClear.addEventListener('click',()=>{setDate(null);closePop();});

  if (reset) reset.addEventListener('click',()=>{
    chosen.category.clear(); chosen.audience.clear(); chosen.free=false;
    for (const b of [...categoryButtons,...audienceButtons,...(freeButton?[freeButton]:[])]) b.setAttribute('aria-pressed','false');
    setDate(null);
    update();
  });
  update();
})();
