/* UI for the MTD for Income Tax checker. Logic lives in logic.js, texts in i18n.js. */
(function () {
  'use strict';
  var L = window.MtdChecker;
  var I = window.MTD_I18N;
  var CFG = window.MTD_CONFIG || {};
  var SITE = CFG.siteBase || '';
  var STORE = 'hmsk-mtd-checker';
  var SOFTWARE_URL = 'https://www.gov.uk/guidance/choose-the-right-software-for-making-tax-digital-for-income-tax';
  var EXEMPT_URL = 'https://www.gov.uk/guidance/find-out-if-you-can-get-an-exemption-from-making-tax-digital-for-income-tax';
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };

  var saved = load();
  var lang = pickLang();
  var answers = location.hash ? L.fromHash(location.hash) : L.clean(saved.answers);
  var today = L.todayISO();

  // ---------- local storage (this device only; the page works without it) ----------
  function load() {
    try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { return {}; }
  }
  function save() {
    try {
      localStorage.setItem(STORE, JSON.stringify({ answers: answers, calc: { se: $('#calcSe').value, prop: $('#calcProp').value } }));
    } catch (e) { /* private mode or blocked storage: nothing to do */ }
  }

  function pickLang() {
    var q = new URLSearchParams(location.search).get('lang');
    if (q === 'de' || q === 'en') return q;
    var nav = (navigator.languages && navigator.languages[0]) || navigator.language || 'en';
    return /^de\b/i.test(nav) ? 'de' : 'en';
  }
  function t(key, vars) {
    var s = I[lang][key];
    if (s === undefined) s = I.en[key];
    if (vars) Object.keys(vars).forEach(function (k) { s = s.split('{' + k + '}').join(vars[k]); });
    return s;
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }
  function fmtDate(iso) {
    var p = iso.split('-');
    return new Intl.DateTimeFormat(t('locale'), { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
      .format(new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])));
  }
  function gbp(n) {
    return new Intl.NumberFormat(t('locale'), { style: 'currency', currency: 'GBP', maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);
  }
  function daysUntil(iso) {
    var a = today.split('-'), b = iso.split('-');
    return Math.round((Date.UTC(+b[0], +b[1] - 1, +b[2]) - Date.UTC(+a[0], +a[1] - 1, +a[2])) / 86400000);
  }
  function chipFor(iso) {
    var n = daysUntil(iso);
    if (n < 0) return '<span class="chip chip--on">' + esc(lang === 'de' ? 'gilt' : 'in force') + '</span>';
    if (n === 0) return '<span class="chip chip--on">' + esc(lang === 'de' ? 'heute' : 'today') + '</span>';
    return '<span class="chip">' + esc(lang === 'de' ? 'in ' + n + ' Tagen' : 'in ' + n + ' days') + '</span>';
  }
  function link(href) { return SITE + href; }
  function resultUrl() {
    return location.origin + location.pathname + (lang === 'de' ? '?lang=de' : '') + L.toHash(answers);
  }

  // ---------- static texts ----------
  function applyLang() {
    document.documentElement.lang = lang;
    document.title = t('title');
    $$('[data-i18n]').forEach(function (el) { el.textContent = t(el.getAttribute('data-i18n')); });
    $$('.lang button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-lang') === lang)); });
    $('#lnkHome').href = link(t('home_href'));
    $('#lnkImprint').href = link(t('imprint_href'));
    $('#lnkImprint').textContent = t('imprint');
    $('#lnkPrivacy').href = link(t('privacy_href'));
    $('#lnkPrivacy').textContent = t('privacy');
    $('#sourcesList').innerHTML = t('src').map(function (s) {
      return '<li><a href="' + esc(s[1]) + '" rel="noopener" target="_blank">' + esc(s[0]) + '</a><span class="src-url">' + esc(s[1]) + '</span></li>';
    }).join('');
    renderCalc();
  }

  // ---------- questions ----------
  function syncForm() {
    var rel = L.relevant(answers);
    $$('.q').forEach(function (fs) {
      var k = fs.getAttribute('data-q');
      fs.hidden = rel.indexOf(k) === -1;
      $$('input', fs).forEach(function (inp) { inp.checked = answers[k] === inp.value; });
    });
    // the income helper is only useful once the year questions show
    $('#calc').hidden = rel.indexOf('y24') === -1;
  }
  function onChange(e) {
    var inp = e.target;
    if (!inp || inp.type !== 'radio') return;
    answers[inp.name] = inp.value;
    // drop answers that no longer matter, so the shared link stays clean
    var rel = L.relevant(answers);
    Object.keys(answers).forEach(function (k) { if (rel.indexOf(k) === -1) delete answers[k]; });
    writeHash();
    syncForm();
    render();
  }
  function writeHash() {
    var h = L.toHash(answers);
    history.replaceState(null, '', location.pathname + location.search + (h || ''));
    save();
  }

  // ---------- income helper ----------
  function renderCalc() {
    var se = $('#calcSe').value, prop = $('#calcProp').value;
    var out = $('#calcOut');
    if (se === '' && prop === '') { out.textContent = ''; return; }
    var total = L.qualifyingIncome({ se: [se], prop: [prop] });
    var lines = [t('calc_total', { n: gbp(total) })];
    L.STEPS.forEach(function (s) {
      var th = gbp(s.threshold);
      lines.push(t('calc_line', { year: s.year, res: t(L.isOver(total, s.threshold) ? 'calc_over' : 'calc_notover', { t: th, d: fmtDate(s.start) }) }));
    });
    out.innerHTML = lines.map(esc).join('<br>');
  }

  // ---------- result ----------
  function render() {
    var r = L.evaluate(answers);
    var body = $('#resultBody');
    var narrow = window.matchMedia('(max-width: 879px)').matches;
    if (!r.complete) {
      body.innerHTML = '<p class="dim">' + esc(t(narrow ? 'pending_m' : 'pending')) + '</p>';
      return;
    }
    var html = [];
    var uses = window.HMSKMoment ? HMSKMoment.use('mtd-checker') : 0; // email is offered from the second use on
    var isIn = r.status === 'in' || r.status === 'unsure';

    // verdict
    var v;
    if (r.status === 'in') v = daysUntil(r.start) <= 0 ? t('verdict_since', { d: fmtDate(r.start) }) : t('verdict_in', { d: fmtDate(r.start) });
    else if (r.status === 'unsure') {
      v = t('verdict_unsure', { d: fmtDate(r.start), year: r.step.year, t: gbp(r.step.threshold) }) + ' ' +
        (r.altStart ? t('verdict_unsure_alt', { d2: fmtDate(r.altStart) }) : t('verdict_unsure_none'));
    } else if (r.status === 'exempt') v = t('verdict_exempt');
    else v = t(r.reason === 'no-income' ? 'verdict_no_income' : 'verdict_below');
    html.push('<p class="verdict">' + esc(v) + '</p>');
    if (r.checkExemption && isIn) html.push('<p class="small">' + esc(t('exm_check')) + '</p>');

    // timeline
    var rows = [];
    if (isIn) {
      if (daysUntil(r.start) > 0) rows.push(row(null, t('tl_signup'), t('tl_signup_d'), ''));
      rows.push(row(r.start, t('tl_start'), t('tl_start_d'), chipFor(r.start), true));
      if (r.altStart) rows.push(row(r.altStart, t('tl_start_unsure2'), '', chipFor(r.altStart)));
    } else {
      rows.push(row(null, t('tl_sa'), t('tl_sa_d'), ''));
      if (r.reason === 'below') {
        rows.push(row(null, t('tl_thresholds'), L.STEPS.map(function (s) {
          return t('tl_th_row', { t: gbp(s.threshold), year: s.year, d: fmtDate(s.start) });
        }).join('. ') + '.', ''));
      }
    }
    html.push('<ol class="tl">' + rows.join('') + '</ol>');

    // next deadlines
    var dls = isIn ? L.deadlines(r.start, today, 5) : [];
    if (dls.length) {
      html.push('<h2 class="h2">' + esc(t('dl_title')) + '</h2>' +
        '<table class="dl"><thead><tr><th>' + esc(t('dl_due')) + '</th><th>' + esc(t('dl_what')) + '</th><th>' + esc(t('dl_covers')) + '</th></tr></thead><tbody>' +
        dls.map(function (d) {
          var what = d.kind === 'q' ? t('dl_q', { q: d.q, ty: d.taxYear }) : t('dl_ret', { ty: d.taxYear });
          var covers = d.kind === 'q' ? t('dl_covers_q', { end: fmtDate(d.periodEnd) }) : t('dl_covers_ret');
          var pts = d.points ? '' : ' <span class="chip">' + esc(t('dl_nopoints')) + '</span>';
          return '<tr><td>' + esc(fmtDate(d.due)) + '</td><td>' + esc(what) + pts + '</td><td>' + esc(covers) + '</td></tr>';
        }).join('') + '</tbody></table><p class="small dim">' + esc(t('dl_note')) + '</p>');
    }

    // to-dos
    var todos = [];
    if (isIn) {
      if (r.status === 'unsure') todos.push('todo_unsure');
      if (r.checkExemption) todos.push('todo_exm_check');
      todos.push('todo_signup', 'todo_software', 'todo_quarterly', 'todo_return', 'todo_penalty');
    } else if (r.status === 'exempt') {
      todos.push('todo_sa', 'todo_exempt');
    } else {
      todos.push('todo_sa', r.reason === 'no-income' ? 'todo_recheck_inc' : 'todo_recheck_below');
      if (r.checkExemption) todos.push('todo_exm_check');
    }
    todos.push('todo_advisor');
    var tv = { d: r.start ? fmtDate(r.start) : '', year: r.step ? r.step.year : '' };
    html.push('<h2 class="h2">' + esc(t('todo_title')) + '</h2><ul class="todo">' +
      todos.map(function (k) {
        var s = esc(t(k, tv));
        if (k === 'todo_exm_check' || k === 'todo_exempt') s += ' <a href="' + EXEMPT_URL + '" rel="noopener" target="_blank">GOV.UK &rarr;</a>';
        return '<li>' + s + '</li>';
      }).join('') + '</ul>');

    // reminders
    html.push('<h2 class="h2">' + esc(t(dls.length ? 'rem_title' : 'upd_title')) + '</h2><div class="rem">');
    if (dls.length) {
      html.push('<button type="button" class="btn btn--main" id="icsBtn">' + esc(t('rem_btn')) + '</button>' +
        '<p class="small">' + esc(t('rem_desc', { n: dls.length })) + '</p>');
    }
    if (uses >= 2) html.push('<div id="emBox"></div>');
    html.push('</div>');

    // next step
    html.push('<h2 class="h2">' + esc(t('next_title')) + '</h2><div class="next">');
    if (isIn) {
      html.push('<a class="btn btn--line" href="' + SOFTWARE_URL + '" rel="noopener" target="_blank">' + esc(t('next_software')) + ' &rarr;</a>' +
        '<p class="small">' + esc(t('next_software_d')) + '</p>');
    }
    html.push('<a class="btn ' + (isIn ? 'btn--line' : 'btn--main') + '" href="' + esc(link(t('invoice_href'))) + '">' + esc(t('next_invoice')) + ' &rarr;</a>' +
      '<p class="small">' + esc(t('next_invoice_d')) + '</p></div>');

    // share + print
    html.push('<div class="tools"><button type="button" class="linkish" id="shareBtn">' + esc(t('share')) + '</button>' +
      '<button type="button" class="linkish" id="printBtn">' + esc(t('print')) + '</button><span class="dim small" id="shareMsg" role="status"></span></div>');

    body.innerHTML = html.join('');
    if (dls.length) $('#icsBtn').addEventListener('click', function () { downloadICS(dls); });
    if (uses >= 2) emailMoment(dls.length > 0);
    $('#shareBtn').addEventListener('click', share);
    $('#printBtn').addEventListener('click', function () { window.print(); });
  }

  // Second use: emails before each quarterly deadline (fixed dates for everyone, so nothing but the address is sent),
  // or, when MTD does not apply yet, an email when the rules change.
  function emailMoment(dated) {
    HMSKMoment.render($('#emBox'), {
      lang: lang, action: link('/email/subscribe.php'), privacy: link(t('privacy_href')) + '#newsletter',
      source: '/apps/mtd-checker/', consent: 'topic',
      topic: dated ? 'mtd-reminders' : 'mtd-checker', topicName: t(dated ? 'em_topic' : 'em_topic_upd'),
      title: t(dated ? 'rem_mail' : 'upd_mail'), intro: t(dated ? 'rem_mail_d' : 'upd_mail_d'),
    });
  }

  function row(date, title, desc, chip, strong) {
    return '<li class="tl__row' + (strong ? ' tl__row--key' : '') + '">' +
      '<span class="tl__date">' + (date ? esc(fmtDate(date)) : '&nbsp;') + '</span>' +
      '<span class="tl__what"><b>' + esc(title) + '</b> ' + chip + (desc ? '<span class="tl__desc">' + esc(desc) + '</span>' : '') + '</span></li>';
  }

  function downloadICS(dls) {
    var events = dls.map(function (d) {
      return {
        date: d.due,
        summary: d.kind === 'q' ? t('ics_q', { q: d.q, ty: d.taxYear }) : t('ics_ret', { ty: d.taxYear }),
        description: t('ics_desc', { d: fmtDate(d.due), result: resultUrl() }),
      };
    });
    var ics = L.buildICS({ events: events });
    var blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'mtd-deadlines-' + dls[0].due + '.ics';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  function share() {
    var url = resultUrl();
    var msg = $('#shareMsg');
    var done = function () { msg.textContent = t('copied'); setTimeout(function () { msg.textContent = ''; }, 2500); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(done, function () { window.prompt(t('share'), url); });
    } else {
      window.prompt(t('share'), url);
    }
  }

  // ---------- wiring ----------
  if (saved.calc) { $('#calcSe').value = saved.calc.se || ''; $('#calcProp').value = saved.calc.prop || ''; }
  $('#questions').addEventListener('change', onChange);
  $('#questions').addEventListener('input', function (e) {
    if (e.target.type === 'number') { renderCalc(); save(); }
  });
  $('#resetBtn').addEventListener('click', function () {
    answers = {}; $('#calcSe').value = ''; $('#calcProp').value = '';
    writeHash(); syncForm(); renderCalc(); render();
  });
  $$('.lang button').forEach(function (b) {
    b.addEventListener('click', function () {
      lang = b.getAttribute('data-lang');
      var u = new URL(location.href);
      u.searchParams.set('lang', lang);
      history.replaceState(null, '', u.pathname + u.search + u.hash);
      applyLang(); render();
    });
  });
  window.addEventListener('hashchange', function () { answers = L.fromHash(location.hash); save(); syncForm(); render(); });

  if (L.toHash(answers) && !location.hash) history.replaceState(null, '', location.pathname + location.search + L.toHash(answers));
  applyLang();
  syncForm();
  render();
})();
