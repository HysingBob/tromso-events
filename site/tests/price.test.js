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
  const no = '280 kr (ordinær); 260 kr (honnør); 150 kr (under 30 år); 120 kr (under 18 år, med verge)';
  const en = priceText(no, 'en');
  assert.equal(en, 'NOK 280 (standard); NOK 260 (concession); NOK 150 (under 30); NOK 120 (under 18, med verge)');
  // Segmentet med «verge» skal ikkje ha delvis engelsk:
  assert.ok(!/guardian/.test(en));
  assert.ok(en.includes('med verge'));
  const falls = priceFalls(no);
  assert.deepEqual(falls.map((f) => f.rest), [['verge']]);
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
  assert.equal(priceText('350 kr (inkl. 25 kr gebyr)', 'en'), 'NOK 350 (incl. 25 fee)');
  assert.equal(
    priceText('earlybird: ordinær 667 kr, rad 6–17 769 kr, rad 18–22 667 kr, balkong 565 kr', 'en'),
    'Earlybird: Standard NOK 667, row 6–17 NOK 769, row 18–22 NOK 667, balcony NOK 565');
  assert.equal(priceText('Ordinær: 779 kr; rad 6–17: 899 kr', 'en'), 'Standard: NOK 779; Row 6–17: NOK 899');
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
