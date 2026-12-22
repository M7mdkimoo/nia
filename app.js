/* Nia — one question a day. Vanilla SPA, no build step. */
(function () {
  'use strict';

  var Q = window.NIA_QUESTIONS || [];
  var I18N = window.NIA_I18N || {};
  var LANGS = window.NIA_LANGS || [];
  var KEY = 'nia.state.v1';
  var WEEK_GAPS = [1, 3, 7];

  /* ---------------- dates ---------------- */
  function fmt(d) {
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function parse(k) {
    var p = k.split('-').map(Number);
    return new Date(p[0], p[1] - 1, p[2]);
  }
  function addDays(d, n) {
    var x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    x.setDate(x.getDate() + n);
    return x;
  }
  function shiftKey(k, n) { return fmt(addDays(parse(k), n)); }
  function dayDiff(a, b) { return Math.round((parse(a) - parse(b)) / 86400000); }
  function todayKey() { return fmt(new Date()); }
  function weekStartKey(k) {
    var d = parse(k);
    var dow = (d.getDay() + 6) % 7;
    return fmt(addDays(d, -dow));
  }

  /* ---------------- state ---------------- */
  function blank() {
    return {
      v: 1, lang: null, reminder: 'morning', onboarded: false,
      profile: { name: null, uid: null, source: null },
      answers: {}, restDays: [], reviews: [], best: 0,
      boardOptIn: true, repair: null
    };
  }
  var state = load();

  function load() {
    var s = blank();
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) {
        var saved = JSON.parse(raw);
        Object.keys(s).forEach(function (k) {
          if (saved[k] !== undefined && saved[k] !== null) s[k] = saved[k];
        });
        s.profile = saved.profile || s.profile;
      }
    } catch (e) { /* private mode: run in memory */ }
    return s;
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
  }

  /* ---------------- i18n ---------------- */
  function t(key) {
    var L = I18N[state.lang] || I18N.en;
    return (L && L[key]) || I18N.en[key] || key;
  }
  function langObj() { return I18N[state.lang] || I18N.en; }

  function detectLang() {
    var nav = (navigator.language || 'en').toLowerCase();
    var map = { hi: 'hi', id: 'id', in: 'id', ms: 'ms', vi: 'vi', ko: 'ko', fil: 'fil', tl: 'fil', pt: 'pt', sw: 'sw', ha: 'ha', en: 'en' };
    var base = nav.split('-')[0];
    return map[base] || 'en';
  }

  /* ---------------- derived ---------------- */
  function isRest(k) { return state.restDays.indexOf(k) > -1; }
  function answered(k) { return !!state.answers[k]; }
  function byId(id) { for (var i = 0; i < Q.length; i++) if (Q[i].id === id) return Q[i]; return null; }

  function restAvailable(today) {
    today = today || todayKey();
    if (!state.restDays.length) return true;
    var last = state.restDays.slice().sort().pop();
    return dayDiff(today, last) > 7;
  }

  function streakInfo() {
    var today = todayKey();
    var cursor = (answered(today) || isRest(today)) ? today : shiftKey(today, -1);
    var count = 0, guard = 0;
    while (guard++ < 3650) {
      if (answered(cursor) || isRest(cursor)) {
        count++;
        cursor = shiftKey(cursor, -1);
      } else break;
    }
    return { current: count, todayAnswered: answered(today) };
  }

  function understoodList() {
    var seen = {};
    Object.keys(state.answers).forEach(function (k) {
      var a = state.answers[k];
      if (a.correct && !seen[a.qid]) seen[a.qid] = true;
    });
    return Object.keys(seen);
  }
  function correctCount() {
    return Object.keys(state.answers).filter(function (k) { return state.answers[k].correct; }).length;
  }

  function weekInfo() {
    var today = todayKey();
    var start = weekStartKey(today);
    var days = [];
    var points = 0;
    for (var i = 0; i < 7; i++) {
      var k = shiftKey(start, i);
      var a = state.answers[k];
      var done = !!a;
      if (done && a.correct) points++;
      days.push({ key: k, done: done, rest: isRest(k), today: k === today });
    }
    return { start: start, days: days, points: points };
  }

  function dueReviews(today) {
    today = today || todayKey();
    return state.reviews.filter(function (r) { return r.due <= today; })
      .sort(function (a, b) { return a.due < b.due ? -1 : 1; });
  }

  function cardFor(k) {
    k = k || todayKey();
    if (state.answers[k]) {
      var a = state.answers[k];
      return { q: byId(a.qid), review: false, answeredEntry: a };
    }
    var due = dueReviews(k);
    if (due.length) return { q: byId(due[0].qid), review: true, reviewEntry: due[0] };
    var answeredIds = Object.keys(state.answers).map(function (x) { return state.answers[x].qid; });
    var dayIdx = Math.floor(parse(k).getTime() / 86400000);
    var primary = Q[dayIdx % Q.length];
    if (answeredIds.indexOf(primary.id) === -1) return { q: primary, review: false };
    for (var i = 0; i < Q.length; i++) {
      var cand = Q[(dayIdx + i) % Q.length];
      if (answeredIds.indexOf(cand.id) === -1) return { q: cand, review: false };
    }
    return { q: primary, review: false };
  }

  /* ---------------- streak housekeeping ---------------- */
  function housekeeping() {
    var today = todayKey();
    var y = shiftKey(today, -1);
    var db = shiftKey(today, -2);
    var hadStreak = answered(db) || isRest(db);

    if (!answered(y) && !isRest(y) && hadStreak && restAvailable(today) && !answered(today)) {
      state.restDays.push(y);
      save();
    }

    if (!answered(y) && !isRest(y) && hadStreak && !restAvailable(today)) {
      if (!state.repair || state.repair.date !== y) {
        var card = cardFor(y);
        state.repair = {
          date: y,
          qid: card.q ? card.q.id : null,
          streak: streakInfo().current,
          expires: Date.now() + 24 * 3600 * 1000
        };
        save();
      }
    }
    if (state.repair && (Date.now() > state.repair.expires || answered(state.repair.date))) {
      state.repair = null;
      save();
    }
  }

  function activeRepair() {
    return state.repair && Date.now() <= state.repair.expires ? state.repair : null;
  }

  /* ---------------- reviews ---------------- */
  function upsertReview(qid, correct) {
    var r = null;
    for (var i = 0; i < state.reviews.length; i++) if (state.reviews[i].qid === qid) r = state.reviews[i];
    if (correct) {
      if (!r) return;
      r.stage = (r.stage || 0) + 1;
      if (r.stage >= WEEK_GAPS.length) {
        state.reviews = state.reviews.filter(function (x) { return x.qid !== qid; });
      } else {
        r.due = fmt(addDays(new Date(), WEEK_GAPS[r.stage]));
      }
    } else {
      if (r) { r.stage = 0; r.due = fmt(addDays(new Date(), 1)); }
      else state.reviews.push({ qid: qid, stage: 0, due: fmt(addDays(new Date(), 1)) });
    }
  }

  function recordAnswer(q, correct, dateKey) {
    if (!state.answers[dateKey]) {
      state.answers[dateKey] = { qid: q.id, correct: correct };
    } else {
      state.answers[dateKey].correct = correct;
    }
    upsertReview(q.id, correct);
    var s = streakInfo();
    if (s.current > state.best) state.best = s.current;
    if (state.repair && dateKey === state.repair.date) state.repair = null;
    save();
  }

  /* ---------------- Pi ---------------- */
  var piReady = false;
  function initPi() {
    if (!window.Pi) return;
    try {
      window.Pi.init({ version: '2.0', sandbox: false });
      piReady = true;
    } catch (e) { piReady = false; }
  }
  function onIncompletePaymentFound() { /* no payments in v1 */ }

  function inPiBrowser() {
    var ua = navigator.userAgent || '';
    return /PiBrowser/i.test(ua);
  }

  function piSignIn() {
    if (!piReady || !window.Pi || !window.Pi.authenticate) {
      toast(t('login.note'));
      return;
    }
    window.Pi.authenticate(['username'], onIncompletePaymentFound)
      .then(function (auth) {
        var u = (auth && auth.user) || {};
        state.profile = { name: u.username || null, uid: u.uid || null, source: 'pi' };
        save();
        route = 'profile';
        render();
      })
      .catch(function () {
        toast(t('login.later'));
      });
  }

  function localSignIn() {
    state.profile = { name: null, uid: null, source: 'local' };
    save();
    route = 'today';
    render();
  }

  /* ---------------- ui helpers ---------------- */
  var route = 'today';
  var ui = { picked: null, screenKey: 0, onbStep: 0, back: false };

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function initials(name) {
    if (!name) return 'N';
    var parts = String(name).replace(/[_\-.]+/g, ' ').trim().split(/\s+/);
    var s = parts.length > 1 ? parts[0][0] + parts[1][0] : parts[0].slice(0, 2);
    return s.toUpperCase();
  }
  var toastTimer = null;
  function toast(msg) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 2200);
  }

  var ICON = {
    globe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 2.5 15.4 0 18M12 3c-2.5 2.6-2.5 15.4 0 18"/></svg>',
    today: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="12" r="8.2"/><circle cx="12" cy="12" r="2.4" fill="currentColor" stroke="none"/></svg>',
    board: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M5 19V11M12 19V5M19 19v-6"/></svg>',
    you: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><circle cx="12" cy="8.4" r="3.6"/><path d="M5.2 19.4c1.3-3.2 3.8-4.8 6.8-4.8s5.5 1.6 6.8 4.8"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M4.5 12.6l4.6 4.6L19.5 6.8"/></svg>',
    arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M5 12h13M13 6.5l5.5 5.5-5.5 5.5"/></svg>',
    mark: '<svg class="brand-mark" viewBox="0 0 24 24" fill="none"><g transform="rotate(-62 12 12)"><circle cx="12" cy="12" r="8.3" stroke="#123d2b" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="45.6 6.5"/></g><circle cx="12" cy="12" r="2.05" fill="#123d2b"/></svg>'
  };

  function ring(size, value, max) {
    max = max || 7;
    var r = size / 2 - 3;
    var c = 2 * Math.PI * r;
    var pct = Math.min(1, value / max);
    var cls = size < 40 ? 'ring small' : 'ring';
    return '<div class="' + cls + '"><svg width="' + size + '" height="' + size + '" viewBox="0 0 ' + size + ' ' + size + '">' +
      '<circle cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" fill="none" stroke="#e3dac7" stroke-width="2.6"/>' +
      '<circle cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" fill="none" stroke="#123d2b" stroke-width="2.6" stroke-linecap="round" stroke-dasharray="' + c + '" stroke-dashoffset="' + (c * (1 - pct)) + '"/>' +
      '</svg><span class="val">' + value + '</span></div>';
  }

  function statRow(streak, und, size) {
    size = size || 36;
    return '<div class="meta-row">' + ring(size, Math.min(7, streak)) +
      '<div class="meta-stats">' +
      '<div class="ms"><b>' + streak + '</b><span>' + t('profile.streak') + '</span></div>' +
      '<div class="ms"><b>' + und + ' <i>/ ' + Q.length + '</i></b><span>' + t('today.understood') + '</span></div>' +
      '</div></div>';
  }

  /* ---------------- views ---------------- */
  function topbar() {
    var lang = state.lang ? state.lang.toUpperCase() : 'EN';
    return '<div class="topbar">' +
      '<div class="brand">' + ICON.mark + '<span class="brand-name">Nia</span></div>' +
      '<div class="topbar-spacer"></div>' +
      '<button class="pill" data-action="lang-sheet">' + ICON.globe + '<span>' + lang + '</span></button>' +
      '</div>';
  }

  function nav() {
    return '<nav class="nav"><div class="nav-inner">' +
      '<button data-action="go" data-route="today" aria-current="' + (route === 'today' || route === 'reveal' || route === 'repair') + '">' + ICON.today + '<span>' + t('nav.today') + '</span></button>' +
      '<button data-action="go" data-route="board" aria-current="' + (route === 'board') + '">' + ICON.board + '<span>' + t('nav.board') + '</span></button>' +
      '<button data-action="go" data-route="profile" aria-current="' + (route === 'profile' || route === 'login') + '">' + ICON.you + '<span>' + t('nav.you') + '</span></button>' +
      '</div></nav>';
  }

  function optionButton(q, i, mode, picked, answerIdx) {
    var stateAttr = '';
    if (mode === 'reveal') {
      if (i === answerIdx) stateAttr = 'correct';
      else if (i === picked) stateAttr = 'wrong';
      else stateAttr = 'muted';
    } else if (picked === i) stateAttr = 'picked';
    var disabled = mode === 'reveal' ? ' disabled' : '';
    return '<button class="option" data-action="pick" data-i="' + i + '" data-state="' + stateAttr + '"' + disabled + '>' +
      '<span class="key">' + 'ABCD'[i] + '</span><span>' + esc(q.options[i]) + '</span></button>';
  }

  function viewToday() {
    var k = todayKey();
    var card = cardFor(k);
    if (!card.q) return '<div class="screen"><p class="hint">No questions loaded.</p></div>';
    var q = card.q;
    var s = streakInfo();
    var und = understoodList().length;

    if (card.answeredEntry) {
      var a = card.answeredEntry;
      return '<div class="screen">' +
        '<div class="eyebrow"><span class="dot"></span><span>' + t('today.today') + '</span></div>' +
        '<h1 class="question">' + esc(q.question) + '</h1>' +
        '<p class="hint" style="text-align:left;margin:-8px 0 18px">' + (a.correct ? t('reveal.right') : t('reveal.near')) + '</p>' +
        '<button class="btn ghost" data-action="reread">' + t('reveal.idea') + '</button>' +
        '<div style="margin-top:22px">' + statRow(s.current, und) + '</div>' +
        '<p class="foot-line" style="margin-top:auto;padding-top:24px">' + t('misc.free') + '</p>' +
        '</div>';
    }

    var repair = activeRepair();
    var repairBlock = repair ?
      '<div class="note" style="border-style:solid;border-color:var(--line)">' +
      '<b>' + t('streak.repair') + '</b><br>' + t('streak.repairBody') + '<br>' +
      '<button class="btn quiet" style="justify-content:flex-start;padding-left:0;margin-top:6px;color:var(--green)" data-action="go" data-route="repair">' + t('streak.repairCta') + ' ' + ICON.arrow + '</button>' +
      '</div>' : '';

    return '<div class="screen">' +
      statRow(s.current, und) +
      '<div class="eyebrow"><span class="dot"></span><span class="topic">' + t('topics.' + q.topic) + '</span>' +
      (card.review ? '<span class="dot"></span><span>' + t('today.review') + '</span>' : '') + '</div>' +
      '<h1 class="question">' + esc(q.question) + '</h1>' +
      '<div class="options">' + q.options.map(function (o, i) { return optionButton(q, i, 'pick', ui.picked); }).join('') + '</div>' +
      '<button class="btn" data-action="answer"' + (ui.picked === null ? ' disabled' : '') + '>' + t('today.answer') + '</button>' +
      '<p class="hint">' + (ui.picked === null ? t('today.pick') : '') + '</p>' +
      repairBlock +
      '<p class="foot-line" style="margin-top:auto;padding-top:20px">' + t('misc.free') + '</p>' +
      '</div>';
  }

  function viewRepair() {
    var r = activeRepair();
    if (!r) return viewToday();
    var q = byId(r.qid) || cardFor(r.date).q;
    if (!q) return viewToday();
    return '<div class="screen">' +
      '<div class="eyebrow"><span class="dot"></span><span class="topic">' + t('streak.repair') + '</span></div>' +
      '<h1 class="question">' + esc(q.question) + '</h1>' +
      '<div class="options">' + q.options.map(function (o, i) { return optionButton(q, i, 'pick', ui.picked); }).join('') + '</div>' +
      '<button class="btn" data-action="answer-repair"' + (ui.picked === null ? ' disabled' : '') + '>' + t('today.answer') + '</button>' +
      '<p class="hint">' + (ui.picked === null ? t('today.pick') : t('streak.repairBody')) + '</p>' +
      '</div>';
  }

  function viewReveal() {
    var k = ui.revealKey || todayKey();
    var card = cardFor(k);
    var q = card.q;
    if (!q) return viewToday();
    var a = state.answers[k] || { correct: false };
    var right = !!a.correct;
    var s = streakInfo();
    var und = understoodList().length;
    return '<div class="screen">' +
      '<div class="verdict ' + (right ? 'right' : 'near') + '">' + (right ? ICON.check : '') + (right ? t('reveal.right') : t('reveal.near')) + '</div>' +
      '<div class="idea"><p class="label">' + t('reveal.idea') + '</p><p>' + esc(q.explanation) + '</p></div>' +
      '<div class="quote-block"><p class="label">' + t('reveal.words') + '</p>' +
      '<blockquote>&ldquo;' + esc(q.quote) + '&rdquo;</blockquote>' +
      '<div class="src">' + esc(q.source) + '</div></div>' +
      '<div class="why"><p class="label" style="color:#2c5c47">' + t('reveal.why') + '</p><p>' + esc(q.why) + '</p></div>' +
      '<button class="btn" data-action="go" data-route="board">' + t('reveal.board') + '</button>' +
      '<div class="statline" style="margin-top:18px">' + ring(44, s.current > 7 ? 7 : s.current) +
      '<div class="txt"><b>' + s.current + '</b> ' + t('today.streak') + '<br>' + und + ' / ' + Q.length + ' ' + t('today.understood') + '</div></div>' +
      '</div>';
  }

  function viewBoard() {
    var w = weekInfo();
    var s = streakInfo();
    var days = langObj().days || I18N.en.days;
    var name = state.profile.name || (state.profile.source === 'pi' ? 'Pi' : t('board.you'));
    var bars = w.days.map(function (d) {
      var cls = d.done ? 'on' : (d.rest ? 'rest' : '');
      if (d.today) cls += ' today';
      return '<i class="' + cls + '"></i>';
    }).join('');
    var labels = w.days.map(function (d, i) { return '<span>' + esc(days[i]) + '</span>'; }).join('');

    var row = state.boardOptIn ?
      '<div class="you-row"><div class="rank">&mdash;</div><div class="nm">' + esc(name) + '<span>' + t('profile.unranked') + '</span></div><div class="sc">' + w.points + '</div></div>'
      : '';

    return '<div class="screen">' +
      '<div class="eyebrow"><span class="dot"></span><span>' + t('board.title') + '</span><span class="dot"></span><span>' + t('board.group') + '</span></div>' +
      '<div class="board-card">' +
      '<div class="board-head"><div class="pts">' + w.points + '<small>' + t('board.points') + '</small></div>' +
      '<div class="board-side">' + t('profile.streak') + ' ' + s.current + '</div></div>' +
      '<div class="week-bars">' + bars + '</div><div class="week-days">' + labels + '</div>' +
      '<div class="board-foot">' + t('board.resets') + '</div>' +
      '</div>' + row +
      (state.boardOptIn ? '<p class="note">' + t('board.empty') + '</p>' : '<p class="note">' + t('board.optout') + '</p>') +
      '<div class="rows" style="margin-top:18px">' +
      '<div class="row"><span class="rk">' + t('board.how') + '</span></div>' +
      '<div class="how"><p>' + t('board.how1') + '</p><p>' + t('board.how2') + '</p><p>' + t('board.how3') + '</p></div>' +
      '</div>' +
      '<button class="row" data-action="toggle-board"><span class="rk">' + t('board.show') + '</span>' +
      '<span class="switch" data-on="' + (state.boardOptIn ? '1' : '0') + '"><i></i><em>' + (state.boardOptIn ? t('board.on') : t('board.off')) + '</em></span></button>' +
      '</div>';
  }

  function viewProfile() {
    var s = streakInfo();
    var und = understoodList().length;
    var w = weekInfo();
    var signedPi = state.profile.source === 'pi';
    var signed = !!state.profile.source;
    var name = state.profile.name || (signed ? t('profile.preview') : t('board.you'));
    var langBtns = LANGS.map(function (l) {
      return '<button data-action="set-lang" data-lang="' + l.code + '" aria-pressed="' + (state.lang === l.code) + '">' + l.short + '</button>';
    }).join('');
    var remBtns = ['morning', 'afternoon', 'evening'].map(function (r) {
      return '<button data-action="set-reminder" data-reminder="' + r + '" aria-pressed="' + (state.reminder === r) + '">' + t('onb.' + r) + '</button>';
    }).join('');

    return '<div class="screen">' +
      '<div class="profile-head"><div class="avatar">' + esc(initials(state.profile.name)) + '</div>' +
      '<div class="who"><b>' + esc(name) + '</b><span>' + (signedPi ? 'Pi' : t('profile.device')) + '</span></div></div>' +
      '<div class="grid2">' +
      '<div class="tile"><div class="k">' + t('profile.streak') + '</div><div class="v">' + s.current + '</div></div>' +
      '<div class="tile"><div class="k">' + t('profile.best') + '</div><div class="v">' + state.best + '</div></div>' +
      '<div class="tile"><div class="k">' + t('profile.understood') + '</div><div class="v">' + und + '<small> / ' + Q.length + '</small></div></div>' +
      '<div class="tile"><div class="k">' + t('profile.correct') + '</div><div class="v">' + correctCount() + '</div></div>' +
      '</div>' +
      '<div class="rows">' +
      '<div class="row"><span class="rk">' + t('profile.due') + '</span><span class="rv mono">' + dueReviews().length + '</span></div>' +
      '<div class="row"><span class="rk">' + t('profile.rank') + '</span><span class="rv">' + t('profile.unranked') + '</span></div>' +
      '<div class="row"><span class="rk">' + t('profile.reminder') + '</span></div>' +
      '<div style="padding:0 2px 14px"><div class="seg">' + remBtns + '</div></div>' +
      '<div class="row"><span class="rk">' + t('profile.language') + '</span><span class="rv">' + (state.lang || 'en').toUpperCase() + '</span></div>' +
      '<div style="padding:0 2px 14px"><div class="seg">' + langBtns + '</div></div>' +
      '</div>' +
      (signedPi
        ? '<button class="btn ghost" style="margin-top:18px" data-action="sign-out">' + t('profile.signout') + '</button>'
        : '<button class="btn" style="margin-top:18px" data-action="go" data-route="login">' + t('profile.signin') + '</button>') +
      '<p class="foot-line" style="margin-top:auto;padding-top:24px">' + t('misc.free') + '</p>' +
      '</div>';
  }

  function viewLogin() {
    var canPi = !!window.Pi && inPiBrowser();
    return '<div class="screen"><div class="sheet-wrap">' +
      '<h2 class="sheet-title">' + t('login.title') + '</h2>' +
      '<p class="sheet-sub">' + t('login.body') + '</p>' +
      '<button class="btn" data-action="pi-signin"' + (canPi ? '' : ' disabled') + '>' + t('profile.signin') + '</button>' +
      '<p class="hint">' + t('login.note') + '</p>' +
      '<button class="btn quiet" style="margin-top:18px" data-action="local-signin">' + t('login.later') + '</button>' +
      '<p class="pi-badge">' + (canPi ? 'Pi Browser detected' : t('login.outside')) + '</p>' +
      '</div></div>';
  }

  function viewOnboarding() {
    var step = ui.onbStep;
    var langBtns = LANGS.map(function (l) {
      return '<button data-action="onb-lang" data-lang="' + l.code + '" aria-pressed="' + (state.lang === l.code) + '">' + l.name + '<em>' + l.short + '</em></button>';
    }).join('');
    var head = '<div class="steps"><i class="' + (step >= 0 ? 'on' : '') + '"></i><i class="' + (step >= 1 ? 'on' : '') + '"></i><i></i></div>';

    if (step === 0) {
      return '<div class="screen"><div class="sheet-wrap">' +
        '<div class="brand" style="margin-bottom:18px">' + ICON.mark + '<span class="brand-name">Nia</span></div>' + head +
        '<h2 class="sheet-title">' + t('onb.lang.title') + '</h2>' +
        '<p class="sheet-sub">' + t('onb.lang.sub') + '</p>' +
        '<div class="lang-grid">' + langBtns + '</div>' +
        '<button class="btn" data-action="onb-next">' + t('onb.continue') + '</button>' +
        '</div></div>';
    }
    var choices = ['morning', 'afternoon', 'evening'].map(function (r) {
      var times = { morning: '07:00', afternoon: '13:00', evening: '20:00' };
      return '<button class="choice" data-action="onb-time" data-reminder="' + r + '" aria-pressed="' + (state.reminder === r) + '">' +
        '<span class="t">' + t('onb.' + r) + '<span>' + times[r] + '</span></span></button>';
    }).join('');
    return '<div class="screen"><div class="sheet-wrap">' + head +
      '<h2 class="sheet-title">' + t('onb.time.title') + '</h2>' +
      '<p class="sheet-sub">' + t('onb.time.sub') + '</p>' +
      '<div class="choice-col">' + choices + '</div>' +
      '<p class="sheet-sub" style="margin:0 0 16px">' + t('onb.one.body') + '</p>' +
      '<button class="btn" data-action="onb-finish">' + t('onb.start') + '</button>' +
      '</div></div>';
  }

  function viewLangSheet() {
    var langBtns = LANGS.map(function (l) {
      return '<button data-action="set-lang" data-lang="' + l.code + '" aria-pressed="' + (state.lang === l.code) + '">' + l.name + '<em>' + l.short + '</em></button>';
    }).join('');
    return '<div class="screen"><div class="sheet-wrap">' +
      '<h2 class="sheet-title">' + t('onb.lang.title') + '</h2>' +
      '<p class="sheet-sub">' + t('onb.lang.sub') + '</p>' +
      '<div class="lang-grid">' + langBtns + '</div>' +
      '<button class="btn quiet" data-action="go" data-route="today">' + t('nav.today') + '</button>' +
      '</div></div>';
  }

  /* ---------------- render ---------------- */
  function render() {
    var app = document.getElementById('app');
    if (!app) return;
    document.documentElement.lang = state.lang || 'en';
    var body = '';
    var withChrome = true;

    if (!state.onboarded) { body = viewOnboarding(); withChrome = false; }
    else if (route === 'reveal') body = viewReveal();
    else if (route === 'board') body = viewBoard();
    else if (route === 'profile') body = viewProfile();
    else if (route === 'login') body = viewLogin();
    else if (route === 'lang') body = viewLangSheet();
    else if (route === 'repair') body = viewRepair();
    else body = viewToday();

    app.className = 'app';
    app.innerHTML = (withChrome ? topbar() : '') + body + (withChrome ? nav() : '');
    window.scrollTo(0, 0);
  }

  /* ---------------- actions ---------------- */
  function go(r) {
    ui.picked = null;
    if (r !== 'reveal') ui.revealKey = null;
    route = r;
    render();
  }

  function submit(kind) {
    if (ui.picked === null) return;
    var k = kind === 'repair' ? (activeRepair() ? activeRepair().date : shiftKey(todayKey(), -1)) : todayKey();
    var card = cardFor(k);
    var q = card.q;
    if (!q) return;
    var correct = ui.picked === q.answer;
    recordAnswer(q, correct, k);
    ui.revealKey = k;
    route = 'reveal';
    ui.picked = null;
    render();
  }

  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-action]');
    if (!el) return;
    var action = el.getAttribute('data-action');

    if (action === 'go') { go(el.getAttribute('data-route')); return; }

    if (action === 'pick') {
      var i = Number(el.getAttribute('data-i'));
      ui.picked = i;
      var opts = el.parentNode.querySelectorAll('.option');
      for (var n = 0; n < opts.length; n++) {
        opts[n].setAttribute('data-state', Number(opts[n].getAttribute('data-i')) === i ? 'picked' : '');
      }
      var btn = document.querySelector('[data-action="answer"], [data-action="answer-repair"]');
      if (btn) btn.disabled = false;
      var hint = document.querySelector('.hint');
      if (hint) hint.textContent = '';
      return;
    }

    if (action === 'answer') { submit('today'); return; }
    if (action === 'answer-repair') { submit('repair'); return; }

    if (action === 'reread') {
      ui.revealKey = todayKey();
      route = 'reveal';
      render();
      return;
    }

    if (action === 'lang-sheet') { go('lang'); return; }

    if (action === 'onb-lang' || action === 'set-lang') {
      state.lang = el.getAttribute('data-lang');
      save();
      if (action === 'onb-lang') { ui.onbStep = 1; render(); return; }
      if (route === 'lang') { route = 'today'; }
      render();
      return;
    }

    if (action === 'onb-time' || action === 'set-reminder') {
      state.reminder = el.getAttribute('data-reminder');
      save();
      render();
      return;
    }

    if (action === 'onb-next') { ui.onbStep = 1; render(); return; }

    if (action === 'onb-finish') {
      state.onboarded = true;
      save();
      route = 'today';
      render();
      return;
    }

    if (action === 'pi-signin') { piSignIn(); return; }

    if (action === 'local-signin') { localSignIn(); return; }

    if (action === 'sign-out') {
      state.profile = { name: null, uid: null, source: null };
      save();
      render();
      return;
    }

    if (action === 'toggle-board') {
      state.boardOptIn = !state.boardOptIn;
      save();
      render();
      return;
    }
  });

  /* ---------------- boot ---------------- */
  function boot() {
    if (!state.lang) state.lang = detectLang();
    if (!I18N[state.lang]) state.lang = 'en';
    if (state.onboarded) housekeeping();
    initPi();
    render();
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    }
  }

  // test hook
  window.__nia = {
    state: function () { return state; },
    route: function () { return route; },
    go: go,
    t: t
  };

  window.__piReady = function () { initPi(); render(); };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
