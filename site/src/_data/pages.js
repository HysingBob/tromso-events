const {prepareEvents,loadEvents} = require('../../lib/events');
// Kategoriane er éin stad — i lib/render.js. Elles får ein kategorisider for
// namn som ikkje lenger finst (Foredrag, Familie, Mat og drikke, Annet).
const {cats} = require('../../lib/render');
/* Eitt arrangement = éi side. Kjeldearkivet har eitt kort per framsyning, så
   same produksjon kan ha 25 kort med 25 ulike id-ar (Moby Dick). Sida blir
   bygd for den fyrste id-en; dei andre id-ane får ei videresendingsside, slik
   at alle URL-ar som alt er delte eller indekserte held fram med å virke.
   (Henrik 2026-12-10) */
module.exports = () => {
  const {all} = prepareEvents(loadEvents());
  const redirects = all.flatMap(e => (e._ids || [e.id]).filter(id => id !== e.id).map(id => ({id, to:e.id})));
  return {
    locales:['no','en'],
    categories: ['no','en'].flatMap(lang=>cats.map(category=>({lang,name:lang==='no'?category.no:category.en,slug:category.slug}))),
    events: ['no','en'].flatMap(lang=>all.map(event=>({lang,event}))),
    redirects: ['no','en'].flatMap(lang=>redirects.map(r=>({lang,id:r.id,to:r.to})))
  };
};
