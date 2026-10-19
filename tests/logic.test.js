'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../public/logic.js');

// Every combination of answers, including unanswered (undefined) for each question.
function* allAnswers() {
  const opts = (k) => [undefined, ...L.QUESTIONS[k]];
  for (const inc of opts('inc')) for (const exm of opts('exm')) for (const y24 of opts('y24'))
    for (const y25 of opts('y25')) for (const y26 of opts('y26')) {
      const a = {};
      if (inc) a.inc = inc; if (exm) a.exm = exm; if (y24) a.y24 = y24; if (y25) a.y25 = y25; if (y26) a.y26 = y26;
      yield a;
    }
}

// Independent statement of the rules, written as a plain decision table.
const START = { y24: '2026-04-06', y25: '2027-04-06', y26: '2028-04-06' };
function expected(a) {
  if (a.inc === undefined) return { complete: false };
  if (a.inc === 'n') return { complete: true, status: 'out', reason: 'no-income', start: null };
  if (a.exm === undefined) return { complete: false };
  if (a.exm === 'y') return { complete: true, status: 'exempt', reason: 'exempt', start: null };
  let firstU = null;
  for (const k of ['y24', 'y25', 'y26']) {
    if (a[k] === undefined) return { complete: false };
    if (a[k] === 'u' && !firstU) firstU = k;
    if (a[k] === 'y') {
      return firstU
        ? { complete: true, status: 'unsure', reason: firstU, start: START[firstU], altStart: START[k] }
        : { complete: true, status: 'in', reason: k, start: START[k], altStart: null };
    }
  }
  if (firstU) return { complete: true, status: 'unsure', reason: firstU, start: START[firstU], altStart: null };
  return { complete: true, status: 'out', reason: 'below', start: null };
}

test('every combination of answers gives the expected result', () => {
  let n = 0;
  for (const a of allAnswers()) {
    n++;
    const r = L.evaluate(a);
    const e = expected(a);
    assert.equal(r.complete, e.complete, JSON.stringify(a));
    if (!e.complete) { assert.equal(r.status, 'pending'); assert.equal(r.start, null); continue; }
    for (const k of Object.keys(e)) assert.equal(r[k], e[k], k + ' for ' + JSON.stringify(a));
    assert.equal(r.checkExemption, a.exm === 'u');
  }
  assert.equal(n, 3 * 4 * 4 * 4 * 4);
});

test('relevant questions stop at the first year over the threshold', () => {
  assert.deepEqual(L.relevant({}), ['inc']);
  assert.deepEqual(L.relevant({ inc: 'n' }), ['inc']);
  assert.deepEqual(L.relevant({ inc: 'y' }), ['inc', 'exm']);
  assert.deepEqual(L.relevant({ inc: 'y', exm: 'y' }), ['inc', 'exm']);
  assert.deepEqual(L.relevant({ inc: 'y', exm: 'n', y24: 'y' }), ['inc', 'exm', 'y24']);
  assert.deepEqual(L.relevant({ inc: 'y', exm: 'u', y24: 'u', y25: 'y' }), ['inc', 'exm', 'y24', 'y25']);
  assert.deepEqual(L.relevant({ inc: 'y', exm: 'n', y24: 'n', y25: 'n' }), ['inc', 'exm', 'y24', 'y25', 'y26']);
});

test('thresholds: strictly over £50,000, £30,000 and £20,000', () => {
  assert.equal(L.isOver(50000, 50000), false);
  assert.equal(L.isOver(50000.01, 50000), true);
  assert.equal(L.startFromIncome({ '2024-25': 50001 }), '2026-04-06');
  assert.equal(L.startFromIncome({ '2024-25': 50000, '2025-26': 30000, '2026-27': 20000 }), null);
  assert.equal(L.startFromIncome({ '2024-25': 50000, '2025-26': 30001 }), '2027-04-06');
  assert.equal(L.startFromIncome({ '2024-25': 10000, '2025-26': 25000, '2026-27': 20001 }), '2028-04-06');
  assert.equal(L.startFromIncome({ '2024-25': 60000, '2025-26': 10000 }), '2026-04-06', 'earliest year wins');
  assert.equal(L.startFromIncome({ '2024-25': '', '2025-26': 35000 }), '2027-04-06', 'blank years are skipped');
  assert.deepEqual(L.STEPS.map((s) => [s.year, s.threshold, s.start]), [
    ['2024-25', 50000, '2026-04-06'], ['2025-26', 30000, '2027-04-06'], ['2026-27', 20000, '2028-04-06']]);
});

test('qualifying income adds self-employment and property income before expenses', () => {
  // GOV.UK example: £25,000 rent plus £27,000 self-employment = £52,000
  assert.equal(L.qualifyingIncome({ se: [27000], prop: [25000] }), 52000);
  // jointly owned property: only your share counts (£50,000 split 50/50 = £25,000)
  assert.equal(L.qualifyingIncome({ prop: [50000 / 2] }), 25000);
  assert.equal(L.qualifyingIncome({ se: [12000.5, 8000.25], prop: ['', 'x', -5] }), 20000.75);
  assert.equal(L.qualifyingIncome({}), 0);
});

test('tax year schedule: quarterly deadlines 7 Aug, 7 Nov, 7 Feb, 7 May and return 31 Jan', () => {
  const s = L.scheduleFor(2026);
  assert.deepEqual(s.map((d) => [d.kind, d.q, d.periodEnd, d.due]), [
    ['q', 1, '2026-07-05', '2026-08-07'],
    ['q', 2, '2026-10-05', '2026-11-07'],
    ['q', 3, '2027-01-05', '2027-02-07'],
    ['q', 4, '2027-04-05', '2027-05-07'],
    ['return', undefined, '2027-04-05', '2028-01-31'],
  ]);
  assert.ok(s.every((d) => d.taxYear === '2026-27'));
  assert.equal(L.taxYearLabel(2099), '2099-00');
});

test('next deadlines from today, with penalty points from 2027-28', () => {
  const d = L.deadlines('2026-04-06', '2026-10-19', 5);
  assert.deepEqual(d.map((x) => x.due), ['2026-11-07', '2027-02-07', '2027-05-07', '2027-08-07', '2027-11-07']);
  assert.deepEqual(d.map((x) => x.points), [false, false, false, true, true]);
  // the deadline day itself still counts as upcoming
  assert.equal(L.deadlines('2026-04-06', '2026-11-07', 1)[0].due, '2026-11-07');
  // starting later: nothing before the first quarter of the start year
  const later = L.deadlines('2028-04-06', '2026-10-19', 6);
  assert.deepEqual(later.map((x) => x.due), ['2028-08-07', '2028-11-07', '2029-02-07', '2029-05-07', '2029-08-07', '2029-11-07']);
  // the first tax return under MTD sits between the quarters
  const y27 = L.deadlines('2027-04-06', '2027-04-06', 6).map((x) => x.kind + ':' + x.due);
  assert.deepEqual(y27, ['q:2027-08-07', 'q:2027-11-07', 'q:2028-02-07', 'q:2028-05-07', 'q:2028-08-07', 'q:2028-11-07']);
  const y27b = L.deadlines('2027-04-06', '2028-12-01', 2).map((x) => x.kind + ':' + x.due);
  assert.deepEqual(y27b, ['return:2029-01-31', 'q:2029-02-07']);
  assert.deepEqual(L.deadlines(null, '2026-10-19'), []);
});

test('tax return deadline is listed in date order', () => {
  // regression: with n = 5 the return of the first year must not push out the next year's first quarters
  const first = L.deadlines('2027-04-06', '2026-10-19', 5).map((x) => x.kind + ':' + x.due);
  assert.deepEqual(first, ['q:2027-08-07', 'q:2027-11-07', 'q:2028-02-07', 'q:2028-05-07', 'q:2028-08-07']);
  for (let n = 1; n <= 12; n++) {
    for (const today of ['2026-04-06', '2026-10-19', '2027-01-31', '2027-02-01', '2030-06-01']) {
      const d = L.deadlines('2026-04-06', today, n).map((x) => x.due);
      assert.equal(d.length, n);
      assert.ok(d.every((x, i) => x >= today && (i === 0 || x >= d[i - 1])), 'sorted and upcoming');
      // compare with a brute force list over many years
      const all = [];
      for (let y = 2026; y < 2045; y++) L.scheduleFor(y).forEach((x) => { if (x.due >= today) all.push(x.due); });
      all.sort();
      assert.deepEqual(d, all.slice(0, n), 'n=' + n + ' today=' + today);
    }
  }
  const d = L.deadlines('2026-04-06', '2027-12-01', 3).map((x) => x.kind + ':' + x.due);
  assert.deepEqual(d, ['return:2028-01-31', 'q:2028-02-07', 'q:2028-05-07']);
});

test('hash round trip drops unknown keys and values', () => {
  const a = { inc: 'y', exm: 'n', y24: 'n', y25: 'u', y26: 'y' };
  assert.equal(L.toHash(a), '#inc=y&exm=n&y24=n&y25=u&y26=y');
  assert.deepEqual(L.fromHash(L.toHash(a)), a);
  assert.deepEqual(L.fromHash('#inc=maybe&foo=1&y24=y'), { y24: 'y' });
  assert.equal(L.toHash({}), '');
});

test('ics: valid calendar with one event per deadline and a 7-day alert', () => {
  const now = new Date(Date.UTC(2026, 9, 19, 8, 0, 0));
  const ics = L.buildICS({ now, events: [
    { date: '2026-11-07', summary: 'MTD: quarterly update due', description: 'Q2, 2026-27; a, b; c\nnext line', uid: 'a@hmsk.life' },
    { date: '2027-02-07', summary: 'MTD: Q3 ' + 'é'.repeat(80), description: 'x', uid: 'b@hmsk.life' },
  ] });
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.equal(ics.match(/BEGIN:VEVENT/g).length, 2);
  assert.ok(ics.includes('DTSTART;VALUE=DATE:20261107\r\nDTEND;VALUE=DATE:20261108'));
  assert.ok(ics.includes('DTSTAMP:20261019T080000Z'));
  assert.ok(ics.includes('TRIGGER;RELATED=START:-P6DT15H'));
  assert.ok(ics.includes('DESCRIPTION:Q2\\, 2026-27\\; a\\, b\\; c\\nnext line'));
  assert.ok(!/[^\r]\n/.test(ics), 'only CRLF line ends');
  for (const line of ics.split('\r\n')) assert.ok(Buffer.byteLength(line, 'utf8') <= 75, 'line too long: ' + line);
  // folded lines unfold back to the original, no broken characters
  const unfolded = ics.replace(/\r\n /g, '');
  assert.ok(unfolded.includes('SUMMARY:MTD: Q3 ' + 'é'.repeat(80)));
});

test('alert offset: 7 days before the deadline at 09:00', () => {
  // DTSTART is 00:00 on the due day; -6 days 15 hours = 09:00 seven days earlier
  const start = Date.UTC(2026, 10, 7, 0, 0);
  const alert = start - (6 * 24 + 15) * 3600 * 1000;
  assert.equal(new Date(alert).toISOString(), '2026-10-31T09:00:00.000Z');
});

test('dates', () => {
  assert.equal(L.addDays('2027-02-28', 1), '2027-03-01');
  assert.equal(L.addDays('2028-02-28', 1), '2028-02-29');
  assert.equal(L.todayISO(new Date(2026, 9, 19, 23, 30)), '2026-10-19');
});
