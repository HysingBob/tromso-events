/* Videresending for dei gamle framsynings-id-ane. Kvar produksjon har éi side
   (den fyrste framsyninga sin id); dei andre id-ane peikar dit. Sida er bygd
   som ei vanleg HTML-side utan JavaScript-krav: meta-refresh pluss ei lenkje,
   så ho virkar i alle nettlesarar og for crawlarar som ikkje følgjer refresh.
   (Henrik 2026-12-10) */
module.exports = class {
  data(){
    return {
      pagination:{data:'pages.redirects',size:1,alias:'item'},
      permalink:({item})=>`/${item.lang}/${item.lang==='no'?'hendelse':'event'}/${item.id}/index.html`
    };
  }
  render({item}) {
    const target = `/${item.lang}/${item.lang === 'no' ? 'hendelse' : 'event'}/${item.to}/`;
    const label = item.lang === 'no' ? 'Arrangementet har flyttet hit' : 'This event has moved here';
    return `<!doctype html><html lang="${item.lang}"><head><meta charset="utf-8">` +
      `<title>${label}</title><link rel="canonical" href="${target}">` +
      `<meta name="robots" content="noindex,follow">` +
      `<meta http-equiv="refresh" content="0; url=${target}">` +
      `<style>body{font-family:Georgia,serif;max-width:34rem;margin:20vh auto;padding:0 1.5rem;line-height:1.5;color:#25180E;background:#C9AD82}a{color:#1E434A}</style>` +
      `</head><body><p>${label}: <a href="${target}">${target}</a></p></body></html>`;
  }
};
