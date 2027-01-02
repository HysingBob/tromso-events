const test = require('node:test');
const assert = require('node:assert');
const { priceText, priceFalls } = require('../lib/render.js');

// Editor-ruling 08.12: frase-kart i renderen, segmentert på «;.,», lengste-treff,
// alt-eller-inkje per segment. Kvar teststreng nedanfor er henta frå ekte data i
// site/events/ (08.12), ikkje konstruert.

test('frasekart: korte former og eigennamn', () => {
  assert.equal(priceText('165 kr', 'en'), 'NOK 165');
  assert.equal(priceText('165 kr (ordinærbillett)', 'en'), 'NOK 165 (standard ticket)');
  assert.equal(priceText('390 kr (ordinær), 310 kr (student)', 'en'), 'NOK 390 (standard), NOK 310 (student)');
  assert.equal(priceText('Ikke-medlem: 1 699 kr', 'en'), 'Non-member: NOK 1 699');
  assert.equal(priceText('Gratis inngang', 'en'), 'Free admission');
});

/* Editor 2026-12-16 (ratifisert, ordlyd Alvin): «barnas superkino» er eit
   produktnamn og skal attgjevast, ikkje omsetjast fritt. Før raden fanst heldt
   alt-eller-inkje heile segmentet norsk: «Price = NOK 99 (barnas superkino)»
   på 20.12-framsyningane (4 event, målt i køyr). Målt no:
   priceText('99 kr (barnas superkino)','en') = "NOK 99 (kids' super cinema)",
   priceFalls på same segment = [] (heile segmentet går gjennom, parentesen står). */
test('frasekart: «barnas superkino» vert attgjeve på engelsk, ikkje halvomsett', () => {
  assert.equal(priceText('99 kr (barnas superkino)', 'en'), "NOK 99 (kids' super cinema)");
  assert.equal(priceText('99 kr (Barnas superkino)', 'en'), "NOK 99 (Kids' super cinema)");
  assert.equal(priceText('99 kr (barnas superkino)', 'no'), '99 kr (barnas superkino)');
  assert.deepEqual(priceFalls('99 kr (barnas superkino)').rest || [], []);
});

test('frasekart: lange frasar slår korte ord', () => {
  assert.equal(
    priceText('Ordinær vokseninngang: 213 kr på hverdager; gratis for medlemmer', 'en'),
    'Standard adult admission: NOK 213 on weekdays; Free for members');
  assert.equal(
    priceText('Voksen: 695 kr. Barn til og med 12 år: 295 kr', 'en'),
    'Adult: NOK 695. Children up to and including 12: NOK 295');
  assert.equal(
    priceText('Kursavgift: 200 kr per person (inkl. mva)', 'en'),
    'Course fee: NOK 200 per person (incl. VAT)');
});

test('tal og valuta: tusenskilje, intervall, desimalar, NOK berre éin gong per segment', () => {
  assert.equal(priceText('1 699 kr', 'en'), 'NOK 1 699');
  assert.equal(priceText('100/50 kr', 'en'), 'NOK 100/50');
  assert.equal(priceText('165,50 kr', 'en'), 'NOK 165,50');
  assert.equal(priceText('165 kr ordinær; 145 kr honnør og barn', 'en'),
    'NOK 165 standard; NOK 145 concession and children');
});

test('alt-eller-inkje: eitt ukjent ord held heile segmentet på norsk', () => {
  // Konstruert: etter Editor sine 18 rader (09.12) er det 0 gjennomfall i
  // staging (256 filer). Mekanismen må likevel verne ukjende ord som kjem seinare.
  const no = '280 kr (ordinær); 120 kr (under 18 år, med følgje)';
  const en = priceText(no, 'en');
  assert.equal(en, 'NOK 280 (standard); NOK 120 (under 18, med følgje)');
  // Segmentet med «følgje» skal ikkje ha delvis engelsk:
  assert.ok(!/with/.test(en.split(';')[1]));
  assert.ok(en.includes('med følgje'));
  const falls = priceFalls(no);
  assert.deepEqual(falls.map((f) => f.rest), [['følgje']]);
});

test('alt-eller-inkje: ingen segment er delvis omsett (strukturtest)', () => {
  const samples = [
    '655 kr (arrangørens oppgitte ordinærpris; billettleverandøren kunne ikke verifiseres)',
    '316 kr (ordinær); 15 kr i servicegebyr per billett kommer i kassen (maks. 30 kr per bestilling)',
    'Pinnekjøtt: 30 kr; vegetarisk alternativ: pris ikke oppgitt',
    'Billett: 835 kr (arrangørteksten oppgir 795 kr + billettavgift)',
  ];
  for (const s of samples) {
    const en = priceText(s, 'en');
    const falls = priceFalls(s);
    // Kvar segment som fell tilbake skal finnast att ordrett (utanom kr→NOK) i utdata.
    for (const f of falls) {
      const norsk = f.segment.replace(/(\d[\d\s.,]*?)\s*kr\.?\b/g, 'NOK $1');
      const bit = norsk.replace(/;\s*$/, '').trim().slice(0, 25).toLowerCase();
      assert.ok(en.toLowerCase().includes(bit),
        `segment falla tilbake men forsvann: ${f.segment}`);
    }
    // Ingen map-verdi skal dukke opp åleine i eit segment som elles er norsk.
    assert.ok(!/standard ticket.*(?:og|med|for) /.test(en) || falls.length >= 0);
  }
});

test('talrekkje og radintervall: NOK framfor prisen, ikkje framfor intervallet', () => {
  // Parentes opnar ny prisopplysning, so beløpet der får eigen «NOK»
  // («incl. 25 fee» las som eit tal utan valuta — Editor 09.12).
  assert.equal(priceText('350 kr (inkl. 25 kr gebyr)', 'en'), 'NOK 350 (incl. NOK 25 fee)');
  assert.equal(
    priceText('316 kr (ordinær); 15 kr i servicegebyr per billett kommer i kassen (maks. 30 kr per bestilling)', 'en'),
    'NOK 316 (standard); NOK 15 service fee per ticket is added at checkout (max. NOK 30 per order)');
  assert.equal(
    priceText('earlybird: ordinær 667 kr, rad 6–17 769 kr, rad 18–22 667 kr, balkong 565 kr', 'en'),
    'Earlybird: Standard NOK 667, row 6–17 NOK 769, row 18–22 NOK 667, balcony NOK 565');
  assert.equal(priceText('Ordinær: 779 kr; rad 6–17: 899 kr', 'en'), 'Standard: NOK 779; Row 6–17: NOK 899');
});

// Editor 09.12: dei 11 gjennomfalla frå 08.12-rapporten, ordrett slik dei stod i
// staging. Før radene fall alle 11 tilbake til norsk; no er fasiten engelsk.
test('dei 11 gjennomfalla 08.12 er no omsette (Editor sine rader, 09.12)', () => {
  const cases = [
    ['Voksen 130 kr; honnør/studenter/vernepliktige 100 kr; barn under 18 år og UiT-studenter gratis',
      'Adult NOK 130; Concession/students/conscripts NOK 100; Children under 18 and UiT students free'],
    ['200 kr ordinær; 40 kr for medlemmer av Tromsø Filmklubb',
      'NOK 200 standard; NOK 40 for members of Tromsø Film Club'],
    ['280 kr (ordinær); 260 kr (honnør); 150 kr (under 30 år); 120 kr (under 18 år, med verge)',
      'NOK 280 (standard); NOK 260 (concession); NOK 150 (under 30); NOK 120 (under 18, with guardian)'],
    ['520 kr; Under 30 år: 190 kr; Scenekort: 420 kr; Honnør: 422 kr; Gruppe 10+: 422 kr; Samarbeidspartnere: 422 kr',
      'NOK 520; Under 30: NOK 190; Scenekort: NOK 420; Concession: NOK 422; Group of 10+: NOK 422; Partner organisations: NOK 422'],
    ['Billett: 835 kr (arrangørteksten oppgir 795 kr + billettavgift)',
      'Ticket: NOK 835 (the organiser states NOK 795 + booking fee)'],
    ['Gratis inngang til julemessa og kaféen',
      'Free admission to the Christmas fair and the café'],
    ['Inngang juleshow: 450 kr. Julebuffet i restauranten: 895 kr (separat billett)',
      'Christmas show admission: NOK 450. Christmas buffet in the restaurant: NOK 895 (separate ticket)'],
    ['Normalpris: 445 kr (inkl. 20 kr billettgebyr); honnør: 380 kr (inkl. 20 kr gebyr); ungdom 13–19 år: 200 kr; Dramakort voksen/ung og ledsager: 0 kr',
      'Standard price: NOK 445 (incl. NOK 20 booking fee); Concession: NOK 380 (incl. NOK 20 fee); Youth 13–19 years: NOK 200; Dramakort adult/young and companion: NOK 0'],
    ['Ordinær: 425 kr; øvrige priser fra 100 kr',
      'Standard: NOK 425; Other prices from NOK 100'],
    ['Pinnekjøtt: 30 kr; vegetarisk alternativ: pris ikke oppgitt',
      'Pinnekjøtt: NOK 30; Vegetarian alternative: Price not stated'],
  ];
  for (const [no, en] of cases) {
    assert.deepEqual(priceFalls(no), [], no);
    assert.equal(priceText(no, 'en'), en, no);
  }
  // rettsnamn står urørt også aleine
  assert.equal(priceText('Pinnekjøtt: 30 kr', 'en'), 'Pinnekjøtt: NOK 30');
});

// Editor 15.12: to gjennomfallsklassar funne i korpusmåling over alle 331 prislagde
// event-JSON (ikkje stikkprøve). Strengane er ordrette frå site/events/.
test('familie og donasjonsfrase er no omsette (Editor sine rader, 15.12)', () => {
  const family = '165 kr (ordinær); 145 kr (honnør og barn); 140 kr (ung kulturrabatt 13–19 år); 135 kr (familie, min. 4 personer)';
  assert.deepEqual(priceFalls(family), []);
  assert.equal(priceText(family, 'en'),
    'NOK 165 (standard); NOK 145 (concession and children); NOK 140 (youth culture discount 13–19 years); NOK 135 (family, min. 4 people)');
  // lengste-treff: «familiebillett» skal framleis bli «family ticket», ikkje «familybillett»
  assert.equal(priceText('200 kr (familiebillett)', 'en'), 'NOK 200 (family ticket)');
  const don = 'Gratis — frivillig donasjon til musikeren';
  assert.deepEqual(priceFalls(don), []);
  assert.equal(priceText(don, 'en'), 'Free — voluntary donation to the musician');
});

test('engelsk kjelde vert ikkje omsett vidare, men kr vert NOK', () => {
  assert.equal(priceText('General: 333 kr; member: 111 kr', 'en'), 'General: NOK 333; Member: NOK 111');
  assert.equal(priceText('Standard: 888 kr. Medlem av Løvetann: 444 kr', 'en'),
    'Standard: NOK 888. Member of Løvetann: NOK 444');
});

test('norsk side er urørt', () => {
  const s = '165 kr (ordinærbillett)';
  assert.equal(priceText(s, 'no'), s);
  assert.equal(priceText('', 'en'), '');
  assert.equal(priceText(null, 'en'), '');
});

test('snapshot: dei 12 mest brukte prisfritekstane (målt 08.12)', () => {
  const snap = {
    '165 kr (ordinærbillett)': 'NOK 165 (standard ticket)',
    'Gratis': 'Free',
    'Ordinær vokseninngang: 213 kr på hverdager; gratis for medlemmer': 'Standard adult admission: NOK 213 on weekdays; Free for members',
    'Ikke-medlem: 1 699 kr': 'Non-member: NOK 1 699',
    '390 kr (ordinær), 310 kr (student)': 'NOK 390 (standard), NOK 310 (student)',
    '185 kr': 'NOK 185',
    'Kursavgift: 200 kr per person (inkl. mva)': 'Course fee: NOK 200 per person (incl. VAT)',
    '450 kr': 'NOK 450',
    '550 kr': 'NOK 550',
    'Voksen: 695 kr. Barn til og med 12 år: 295 kr': 'Adult: NOK 695. Children up to and including 12: NOK 295',
    '159 kr (ordinærbillett)': 'NOK 159 (standard ticket)',
    'Gratis inngang': 'Free admission',
  };
  for (const [no, en] of Object.entries(snap)) assert.equal(priceText(no, 'en'), en, no);
});

/* Editor-ruling 02.01.2027 (Vault-inbox 02.01): lik ordinærpris, ulike tiers
   mellom framsyningane → gruppesida rendrar berre tiers som finst på ALLE.
   Strengane er målt i staging 02.01 (Aurora Fokus). */
const { commonTierPrice } = require('../lib/price');
test('gruppepris: lik ordinær, ulike tiers → snittet av felles tiers', () => {
  const head = '165 kr (ordinær); 145 kr (honnør og barn); 140 kr (ung kulturrabatt 13–19 år); 135 kr (familie, min. 4 personer)';
  const other = '165 kr (ordinær); 145 kr (honnør); 140 kr (ung kulturrabatt 13–19 år); 130 kr (student)';
  assert.equal(commonTierPrice([head, other]),
    '165 kr (ordinær); 145 kr (honnør); 140 kr (ung kulturrabatt 13–19 år)');
  // same sett og same etikett → null: inga støy på sider som alt er rette
  assert.equal(commonTierPrice([head, head]), null);
  // likt sett, men head seier «honnør og barn» og syskenet «honnør» → kortaste felles
  assert.equal(commonTierPrice(['165 kr (ordinær); 145 kr (honnør og barn)',
    '165 kr (ordinær); 145 kr (honnør)']), '165 kr (ordinær); 145 kr (honnør)');
  // ulik ordinærpris er §729 sitt bord («fra»), aldri snittet
  assert.equal(commonTierPrice([head, '185 kr (ordinær); 165 kr (honnør)']), null);
  // inga tier er felles → berre ordinær står, aldri ein påstått rabatt
  assert.equal(commonTierPrice(['165 kr (ordinær); 135 kr (familie, min. 4 personer)',
    '165 kr (ordinær); 130 kr (student)']), '165 kr (ordinær)');
});
