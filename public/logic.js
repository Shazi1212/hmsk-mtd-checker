/* MTD for Income Tax checker: decision logic, quarterly deadlines and calendar (.ics) export.
   No DOM access here, so the same file runs in the browser (window.MtdChecker)
   and in Node for the tests (module.exports).

   Rules as of 19 October 2026 (GOV.UK, HMRC):
   - "Check if you're eligible for Making Tax Digital for Income Tax" (updated 26 Mar 2026):
     qualifying income over £50,000 in 2024-25 -> from 6 April 2026,
     over £30,000 in 2025-26 -> from 6 April 2027, over £20,000 in 2026-27 -> from 6 April 2028.
   - "Work out your qualifying income" (updated 11 Sep 2026): self-employment plus property income,
     before expenses (turnover), your share of jointly owned property; not employment, partnership
     shares, dividends, pensions.
   - "Find out if you can get an exemption" (updated 28 May 2026): £20,000 or less, no NI number,
     trustees, personal representatives, Lloyd's, MCA/BPA, ministers of religion, digitally excluded (apply).
   - "Send quarterly updates" (updated 16 Oct 2026): deadlines 7 Aug, 7 Nov, 7 Feb, 7 May; no penalty
     points for late updates in 2026-27; from 2027-28 one point per missed deadline, £200 at 4 points.
   - Self Assessment tax return: 31 January after the end of the tax year. */
(function (root) {
  'use strict';

  // Each step: the tax year whose qualifying income decides, the threshold, and the start date.
  var STEPS = [
    { key: 'y24', year: '2024-25', threshold: 50000, start: '2026-04-06' },
    { key: 'y25', year: '2025-26', threshold: 30000, start: '2027-04-06' },
    { key: 'y26', year: '2026-27', threshold: 20000, start: '2028-04-06' },
  ];
  var PENALTY_POINTS_FROM = '2027-04-06'; // first tax year in which late quarterly updates get points
  var AS_OF = '2026-10-19';
  var SITE_URL = 'https://hmsk.life/tools/mtd-checker/?utm_source=ics&utm_medium=calendar&utm_campaign=mtd-checker';

  // Answer keys and allowed values. Missing key = not answered yet.
  var QUESTIONS = {
    inc: ['y', 'n'],          // self-employment or property income?
    exm: ['y', 'n', 'u'],     // an exemption applies? (u = not sure)
    y24: ['y', 'n', 'u'],     // qualifying income 2024-25 over £50,000?
    y25: ['y', 'n', 'u'],     // qualifying income 2025-26 over £30,000?
    y26: ['y', 'n', 'u'],     // qualifying income 2026-27 over £20,000? (estimate)
  };
  var ORDER = ['inc', 'exm', 'y24', 'y25', 'y26'];

  function clean(answers) {
    var out = {};
    answers = answers || {};
    ORDER.forEach(function (k) {
      if (QUESTIONS[k].indexOf(answers[k]) !== -1) out[k] = answers[k];
    });
    return out;
  }

  // Which questions matter, given the answers so far. A "yes" for a year ends the list:
  // the earliest year over the threshold decides the start date.
  function relevant(answers) {
    var a = clean(answers);
    var list = ['inc'];
    if (a.inc !== 'y') return list;
    list.push('exm');
    if (a.exm !== 'n' && a.exm !== 'u') return list;
    for (var i = 0; i < STEPS.length; i++) {
      list.push(STEPS[i].key);
      if (a[STEPS[i].key] !== 'n' && a[STEPS[i].key] !== 'u') return list;
    }
    return list;
  }

  /* Over the threshold? Strictly more than the threshold counts ("over £50,000"). */
  function isOver(amount, threshold) { return Number(amount) > threshold; }

  /* startFromIncome({ '2024-25': n, '2025-26': n, '2026-27': n }) -> start date or null.
     Same rule as the questions, for people who type their figures in. */
  function startFromIncome(income) {
    for (var i = 0; i < STEPS.length; i++) {
      var v = income[STEPS[i].year];
      if (v !== undefined && v !== null && v !== '' && isOver(v, STEPS[i].threshold)) return STEPS[i].start;
    }
    return null;
  }

  /* qualifyingIncome({ se: [turnover...], prop: [share of rent...] }) -> total before expenses. */
  function qualifyingIncome(parts) {
    var sum = 0;
    ['se', 'prop'].forEach(function (k) {
      (parts[k] || []).forEach(function (n) { var x = Number(n); if (isFinite(x) && x > 0) sum += x; });
    });
    return Math.round(sum * 100) / 100;
  }

  /* evaluate(answers) -> {
       complete: bool,
       status: 'pending' | 'in' | 'unsure' | 'out' | 'exempt',
       reason: 'no-income' | 'exempt' | 'below' | step key | null,
       start: 'YYYY-MM-DD' | null,       start date (earliest possible one when unsure)
       altStart: 'YYYY-MM-DD' | null,    the later, certain start date when unsure (null: maybe never)
       step: STEPS entry that decided, or null,
       checkExemption: bool        exemption answered "not sure": the result applies unless one does
     } */
  function evaluate(answers) {
    var a = clean(answers);
    var need = relevant(a);
    var complete = need.every(function (k) { return a[k] !== undefined; });
    var r = { complete: complete, status: 'pending', reason: null, start: null, altStart: null, step: null,
      checkExemption: a.exm === 'u' };
    if (!complete) return r;

    if (a.inc === 'n') { r.status = 'out'; r.reason = 'no-income'; return r; }
    if (a.exm === 'y') { r.status = 'exempt'; r.reason = 'exempt'; return r; }

    var firstU = null;
    for (var i = 0; i < STEPS.length; i++) {
      var v = a[STEPS[i].key];
      if (v === 'u' && !firstU) firstU = STEPS[i];
      if (v === 'y') {
        if (firstU) {
          r.status = 'unsure'; r.reason = firstU.key; r.start = firstU.start; r.altStart = STEPS[i].start; r.step = firstU;
        } else {
          r.status = 'in'; r.reason = STEPS[i].key; r.start = STEPS[i].start; r.step = STEPS[i];
        }
        return r;
      }
    }
    if (firstU) { r.status = 'unsure'; r.reason = firstU.key; r.start = firstU.start; r.altStart = null; r.step = firstU; return r; }
    r.status = 'out'; r.reason = 'below';
    return r;
  }

  // ---------- dates (plain YYYY-MM-DD strings, no time zones) ----------
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function parseDate(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (!m) throw new Error('Bad date: ' + s);
    return { y: +m[1], m: +m[2], d: +m[3] };
  }
  function fmt(o) {
    var dt = new Date(Date.UTC(o.y, o.m - 1, o.d));
    return dt.getUTCFullYear() + '-' + pad(dt.getUTCMonth() + 1) + '-' + pad(dt.getUTCDate());
  }
  function addDays(s, n) { var o = parseDate(s); return fmt({ y: o.y, m: o.m, d: o.d + n }); }
  function todayISO(now) {
    now = now || new Date();
    return now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
  }

  /* Tax year label for the year that starts on 6 April of `y`: 2026 -> '2026-27'. */
  function taxYearLabel(y) { return y + '-' + pad((y + 1) % 100); }

  /* scheduleFor(taxYearStart) -> the five MTD deadlines of one tax year (start year Y):
     Q1 6 Apr-5 Jul due 7 Aug Y, Q2 to 5 Oct due 7 Nov Y, Q3 to 5 Jan due 7 Feb Y+1,
     Q4 to 5 Apr due 7 May Y+1, tax return (final declaration) due 31 Jan Y+2. */
  function scheduleFor(y) {
    var ty = taxYearLabel(y);
    return [
      { kind: 'q', q: 1, taxYear: ty, periodEnd: y + '-07-05', due: y + '-08-07' },
      { kind: 'q', q: 2, taxYear: ty, periodEnd: y + '-10-05', due: y + '-11-07' },
      { kind: 'q', q: 3, taxYear: ty, periodEnd: (y + 1) + '-01-05', due: (y + 1) + '-02-07' },
      { kind: 'q', q: 4, taxYear: ty, periodEnd: (y + 1) + '-04-05', due: (y + 1) + '-05-07' },
      { kind: 'return', taxYear: ty, periodEnd: (y + 1) + '-04-05', due: (y + 2) + '-01-31' },
    ];
  }

  /* deadlines(start, today, n) -> the next n MTD deadlines on or after today, starting with
     the tax year that begins on `start`. Each item also says whether late-update penalty points apply. */
  function deadlines(start, today, n) {
    if (!start) return [];
    today = today || todayISO();
    n = n || 5;
    // A tax year's return is due after the next year's first quarters, so collect enough
    // whole years (from the start year, or two years before today) and sort before cutting.
    var from = Math.max(parseDate(start).y, parseDate(today).y - 2);
    var out = [];
    for (var yy = from; yy <= from + 2 + Math.ceil(n / 4); yy++) {
      scheduleFor(yy).forEach(function (d) {
        d.points = d.kind === 'return' || (yy + '-04-06') >= PENALTY_POINTS_FROM;
        if (d.due >= today) out.push(d);
      });
    }
    out.sort(function (a, b) { return a.due < b.due ? -1 : a.due > b.due ? 1 : 0; });
    return out.slice(0, n);
  }

  // ---------- URL hash (shareable result) ----------
  function toHash(answers) {
    var a = clean(answers);
    var parts = ORDER.filter(function (k) { return a[k] !== undefined; }).map(function (k) { return k + '=' + a[k]; });
    return parts.length ? '#' + parts.join('&') : '';
  }
  function fromHash(hash) {
    var out = {};
    String(hash || '').replace(/^#/, '').split('&').forEach(function (p) {
      var kv = p.split('=');
      if (kv.length === 2) out[kv[0]] = kv[1];
    });
    return clean(out);
  }

  // ---------- iCalendar (RFC 5545) ----------
  function icsEscape(s) {
    return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  }
  // Fold lines longer than 75 octets (UTF-8), never splitting a character.
  function fold(line) {
    var out = [];
    var cur = '';
    var bytes = 0;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      var code = line.charCodeAt(i);
      if (code >= 0xD800 && code <= 0xDBFF && i + 1 < line.length) { ch += line[++i]; }
      var b = utf8Len(ch);
      if (bytes + b > 75) {
        out.push(cur);
        cur = ' ' + ch;
        bytes = 1 + b;
      } else {
        cur += ch;
        bytes += b;
      }
    }
    out.push(cur);
    return out.join('\r\n');
  }
  function utf8Len(ch) {
    var c = ch.codePointAt(0);
    return c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
  }
  function stamp(now) {
    now = now || new Date();
    return now.getUTCFullYear() + pad(now.getUTCMonth() + 1) + pad(now.getUTCDate()) + 'T' +
      pad(now.getUTCHours()) + pad(now.getUTCMinutes()) + pad(now.getUTCSeconds()) + 'Z';
  }
  function randomId() {
    var c = root.crypto || (typeof require === 'function' ? safeRequireCrypto() : null);
    if (c && c.randomUUID) return c.randomUUID();
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
  }
  function safeRequireCrypto() { try { return require('crypto'); } catch (e) { return null; } }

  /* buildICS({ events: [{ date, summary, description, uid? }], url?, now? }) -> string, CRLF line ends.
     All-day events (DTSTART;VALUE=DATE, DTEND the next day), each with a display alert 7 days before at 09:00. */
  function buildICS(opts) {
    var lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//hmsk.life//MTD Income Tax Checker//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
    ];
    opts.events.forEach(function (ev) {
      lines.push(
        'BEGIN:VEVENT',
        'UID:' + (ev.uid || (randomId() + '@hmsk.life')),
        'DTSTAMP:' + stamp(opts.now),
        'DTSTART;VALUE=DATE:' + ev.date.replace(/-/g, ''),
        'DTEND;VALUE=DATE:' + addDays(ev.date, 1).replace(/-/g, ''),
        'SUMMARY:' + icsEscape(ev.summary),
        'DESCRIPTION:' + icsEscape(ev.description),
        'URL:' + (opts.url || SITE_URL),
        'TRANSP:TRANSPARENT',
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        'DESCRIPTION:' + icsEscape(ev.summary),
        'TRIGGER;RELATED=START:-P6DT15H',
        'END:VALARM',
        'END:VEVENT'
      );
    });
    lines.push('END:VCALENDAR');
    return lines.map(fold).join('\r\n') + '\r\n';
  }

  var api = {
    STEPS: STEPS, QUESTIONS: QUESTIONS, ORDER: ORDER, AS_OF: AS_OF, SITE_URL: SITE_URL,
    PENALTY_POINTS_FROM: PENALTY_POINTS_FROM,
    clean: clean, relevant: relevant, evaluate: evaluate, isOver: isOver,
    startFromIncome: startFromIncome, qualifyingIncome: qualifyingIncome,
    addDays: addDays, todayISO: todayISO, taxYearLabel: taxYearLabel,
    scheduleFor: scheduleFor, deadlines: deadlines,
    toHash: toHash, fromHash: fromHash,
    icsEscape: icsEscape, fold: fold, buildICS: buildICS,
  };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.MtdChecker = api;
})(typeof window !== 'undefined' ? window : globalThis);
