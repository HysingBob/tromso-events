const { test } = require('node:test');
const assert = require('node:assert/strict');
const { prepareEvents, osloNow, eventStatus, relatedEvents, timeBucket } = require('../lib/events');
const sample = (id, start, slutt, status='publisert') => ({id,start,slutt,status,kategori:['Konsert'],no:{tittel:id},en:{title:id}});

test('published-only and chronological; unpublished has no public page', () => {
  const events = prepareEvents([sample('later','2027-01-02T20:00'),sample('draft','2027-01-01T10:00',null,'venter'),sample('first','2027-01-01T18:00')], new Date('2027-01-01T12:00:00Z'));
  assert.deepEqual(events.all.map(e=>e.id), ['first','later']);
  assert.deepEqual(events.upcoming.map(e=>e.id), ['first','later']);
});

test('Oslo boundary respects winter and summer offset and an event stays upcoming until end', () => {
  assert.equal(osloNow(new Date('2027-01-01T11:00:00Z')), '2027-01-01T12:00');
  assert.equal(osloNow(new Date('2027-07-01T10:00:00Z')), '2027-07-01T12:00');
  const e = sample('ongoing','2027-07-01T11:00','2027-07-01T13:00');
  assert.equal(eventStatus(e,new Date('2027-07-01T10:00:00Z')), 'upcoming');
  assert.equal(eventStatus(e,new Date('2027-07-01T11:00:00Z')), 'past');
});

test('past published events retain archival pages but leave index', () => {
  const events = prepareEvents([sample('old','2026-01-01T10:00'),sample('new','2027-01-01T10:00')],new Date('2026-11-04T12:00:00Z'));
  assert.deepEqual(events.all.map(e=>e.id), ['old','new']);
  assert.deepEqual(events.upcoming.map(e=>e.id), ['new']);
});

test('same-day related excludes current and future archives, caps at three', () => {
  const all = [sample('a','2027-01-02T08:00'),sample('b','2027-01-02T10:00'),sample('c','2027-01-02T12:00'),sample('d','2027-01-02T14:00'),sample('e','2027-01-02T16:00'),sample('other','2027-01-03T10:00')];
  assert.deepEqual(relatedEvents(all[0],all,new Date('2027-01-01T00:00:00Z')).map(e=>e.id),['b','c','d']);
});

test('a new event with only its full-size image renders a working card', () => {
  const {listing} = require('../lib/render');
  const e={...sample('2027-02-01-ny-hendelse','2027-02-01T20:00'),bilde:'images/2027-02-01-ny-hendelse.webp',bildetekst_no:'Ny illustrasjon'};
  const page=listing('no',[e],new Date('2027-01-01T00:00:00Z'));
  assert.match(page,/src="\/images\/2027-02-01-ny-hendelse.webp"/);
  assert.doesNotMatch(page,/FIKTIVT EKSEMPEL/);
});

test('organiser-hosted images render as external URLs in cards and event pages', () => {
  const {listing,eventPage}=require('../lib/render');
  const e={...sample('2027-02-01-ekstern-bilde','2027-02-01T20:00'),bilde:'https://cdn.example.org/event-image.jpg',bildetekst_no:'Arrangørens arrangementsbilde'};
  const card=listing('no',[e],new Date('2027-01-01T00:00:00Z'));
  const detail=eventPage('no',e,[e],new Date('2027-01-01T00:00:00Z'));
  assert.match(card,/src="https:\/\/cdn\.example\.org\/event-image\.jpg"/);
  assert.match(detail,/src="https:\/\/cdn\.example\.org\/event-image\.jpg"/);
  assert.doesNotMatch(card,/src="\/https:\/\//);
});

test('missing optional event details render no empty labels or fabricated source', () => {
  const {eventPage}=require('../lib/render');
  const e=sample('2027-02-01-ny-hendelse','2027-02-01T20:00');
  const page=eventPage('en',e,[e],new Date('2027-01-01T00:00:00Z'));
  assert.doesNotMatch(page,/<dt>Price<\/dt>|<dt>Venue<\/dt>|<p class="lead"><\/p>|Source: fictional/);
});

test('fictional samples never offer a ticket button or outbound organiser link', () => {
  const {eventPage}=require('../lib/render');
  const e={...sample('2027-02-01-fiktiv-test','2027-02-01T20:00'),eksempel:true,bilde:'images/test.webp',kilde_navn:'Oppdiktet arrangør',kilde_url:'https://example.org/'};
  const page=eventPage('no',e,[e],new Date('2027-01-01T00:00:00Z'));
  assert.doesNotMatch(page,/Billetter og mer info|href="https:\/\/example.org\/"/);
  assert.match(page,/FIKTIVT EKSEMPEL/);
});

test('verified real events retain their organiser link', () => {
  const {eventPage}=require('../lib/render');
  const e={...sample('2027-02-01-ekte-test','2027-02-01T20:00'),bilde:'images/test.webp',kilde_navn:'Arrangør',kilde_url:'https://example.org/'};
  assert.match(eventPage('no',e,[e],new Date('2027-01-01T00:00:00Z')),/Billetter og mer info/);
});

// Brødtekst kan innehalde «[tekst](https://…)». Han skal verte ein ekte lenke,
// ikkje rå markdown, medan all annan tekst (og rå HTML) framleis vert eskapert.
test('markdown links in the body text become anchors, everything else stays escaped', () => {
  const {eventPage}=require('../lib/render');
  const e={...sample('2027-02-01-lenke-test','2027-02-01T20:00'),bilde:'images/test.webp',
    no:{tittel:'Lenke',tekst:'Første avsnitt.\n\nMer info hos [Arrangøren](https://example.org/program/x?a=1&b=2).\n\n<script>alert(1)</script> og [javascript](javascript:alert(1)).'}};
  const page=eventPage('no',e,[e],new Date('2027-01-01T00:00:00Z'));
  assert.match(page,/<p>Mer info hos <a href="https:\/\/example\.org\/program\/x\?a=1&amp;b=2" rel="noopener noreferrer">Arrangøren<\/a>\.<\/p>/);
  assert.doesNotMatch(page,/\[Arrangøren\]\(|\)\)<\/p>|\(https:\/\/example\.org\/program\/x\?a=1&b=2\)/);
  assert.doesNotMatch(page,/<script>alert\(1\)<\/script>/);
  assert.match(page,/&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(page,/<a href="javascript:/);
  assert.match(page,/\[javascript\]\(javascript:alert\(1\)\)/);
});

// Billettstatus-ansvarsfråskriving (Bob/Editor 2026-12-03): nøytral line rett
// under billettknappen. Ho skal ikkje påstå noko om tilgjenge — berre seie at
// status ikkje er sjekka for alle — so ho kan aldri motsmote prosa-«utsolgt».
test('the ticket note sits under the ticket link and never claims availability', () => {
  const {eventPage}=require('../lib/render');
  const e={...sample('2027-02-01-billett-test','2027-02-01T20:00'),bilde:'images/test.webp',kilde_navn:'Arrangør',kilde_url:'https://example.org/billetter'};
  const now=new Date('2027-01-01T00:00:00Z');
  const no=eventPage('no',e,[e],now), en=eventPage('en',e,[e],now);
  assert.match(no,/class="ticket-link"[^]*?<\/a><p class="ticket-note">Billettstatus er ikke kontrollert for alle arrangementer\. Se arrangørens side for oppdatert informasjon\.<\/p>/);
  assert.match(en,/class="ticket-note">Ticket availability is not checked for every event — check with the organiser\.<\/p>/);
  assert.doesNotMatch(no,/utsolgt|utsolde/i, 'notata skal ikkje påstå noko om tilgjenge');
  // Eit arrangement utan kjelde-lenke skal heller ikkje få notata.
  const utan={...sample('2027-02-02-utan-kjelde','2027-02-02T20:00')};
  assert.doesNotMatch(eventPage('no',utan,[utan],now),/class="ticket-note"/);
});

test('time buckets are Oslo calendar periods including weekend and later', () => {
  const now = new Date('2026-11-06T12:00:00Z'); // Friday 13:00 Oslo
  assert.equal(timeBucket('2026-11-06T18:00',now),'today');
  assert.equal(timeBucket('2026-11-08T15:00',now),'weekend');
  assert.equal(timeBucket('2026-11-09T18:00',now),'week');
  assert.equal(timeBucket('2026-11-15T18:00',now),'later');
});

/* Editor-ruling 02.01.2027: gruppesida må ikkje låne tier-strengen frå éi
   framsyning når syskena ikkje tilbyr same rabatt (målt 02.01: 05.01 fekk
   04.01 sine kategoriar). Ordinærprisen er lik her, so §729 («fra») er ikkje
   treffande — snittet skal gjere jobben. */
test('groupsida: lik ordinær, ulike tiers → berre tiers som finst på alle framsyningar', () => {
  const mk = (id, start, pris) => ({id, start, status:'publisert', kilde_url:'https://fokus.aurorakino.no/f/x/1',
    pris, kategori:['Film'], no:{tittel:'T'}, en:{tittel:'T'}});
  const evs = prepareEvents([
    mk('a','2027-01-04T17:00','165 kr (ordinær); 145 kr (honnør og barn); 135 kr (familie, min. 4 personer)'),
    mk('b','2027-01-05T17:00','165 kr (ordinær); 145 kr (honnør)'),
  ], new Date('2027-01-02T07:00:00+01:00'));
  assert.equal(evs.all.length, 1);
  assert.equal(evs.all[0].pris, '165 kr (ordinær); 145 kr (honnør)');
  assert.equal(evs.all[0].prisFra, false);
});
