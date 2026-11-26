/* The Launch Checklist tool: answers, progress, the gate, the result and sharing.
   The checks live in the page as HTML (built from /data/checks.json).
   Scoring: stage score = missing*2 + partly. Biggest leak = highest score,
   ties go to the earlier stage. Score 0 everywhere = no leak yet. */
(function () {
  'use strict';

  var RM = window.RM;
  if (!RM) return;
  var store = RM.store;
  var ANSWERS_KEY = 'rm_answers';
  var OPEN_KEY = 'rm_result_open';
  var VALID = { done: 1, partly: 1, missing: 1 };

  var stagesEl = document.getElementById('stages');
  if (!stagesEl) return;

  /* ---------- Read the checks from the page ---------- */
  var stages = [];
  var checkEls = {};
  var stageEls = stagesEl.querySelectorAll('.stage');
  for (var i = 0; i < stageEls.length; i++) {
    var el = stageEls[i];
    var ids = [];
    var rows = el.querySelectorAll('.check');
    for (var j = 0; j < rows.length; j++) {
      var id = rows[j].getAttribute('data-check');
      ids.push(id);
      checkEls[id] = rows[j];
    }
    stages.push({
      key: el.getAttribute('data-stage'),
      name: el.querySelector('.stage__name').textContent.trim(),
      ids: ids
    });
  }
  var TOTAL = Object.keys(checkEls).length;

  /* ---------- Answers, saved as the visitor goes ---------- */
  var answers = {};
  try {
    var saved = JSON.parse(store.get(ANSWERS_KEY) || '{}');
    for (var k in saved) {
      if (checkEls[k] && VALID[saved[k]]) answers[k] = saved[k];
    }
  } catch (e) { answers = {}; }

  function save() { store.set(ANSWERS_KEY, JSON.stringify(answers)); }

  function paintCheck(id) {
    var buttons = checkEls[id].querySelectorAll('.tog');
    for (var b = 0; b < buttons.length; b++) {
      var on = answers[id] === buttons[b].getAttribute('data-answer');
      buttons[b].setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  function tally() {
    var out = { answered: 0, stages: [], counts: {}, leak: '' };
    var best = -1, bestScore = 0;
    for (var s = 0; s < stages.length; s++) {
      var d = 0, p = 0, m = 0;
      for (var c = 0; c < stages[s].ids.length; c++) {
        var a = answers[stages[s].ids[c]];
        if (a === 'done') d++; else if (a === 'partly') p++; else if (a === 'missing') m++;
      }
      out.answered += d + p + m;
      out.stages.push({ key: stages[s].key, name: stages[s].name, d: d, p: p, m: m, total: stages[s].ids.length });
      out.counts[stages[s].key] = { d: d, p: p, m: m };
      var score = m * 2 + p;
      if (score > bestScore) { bestScore = score; best = s; }   // strict >, so ties keep the earlier stage
    }
    if (best >= 0) out.leak = stages[best].name;
    return out;
  }

  /* ---------- Progress ---------- */
  var answeredEl = document.getElementById('answered');
  var fillEl = document.getElementById('progress-fill');
  function renderProgress(t) {
    answeredEl.textContent = String(t.answered);
    fillEl.style.width = (TOTAL ? (t.answered / TOTAL) * 100 : 0) + '%';
  }

  /* ---------- Result ---------- */
  var gate = document.getElementById('gate');
  var gateKnown = document.getElementById('gate-known');
  var gateForm = document.getElementById('gate-form');
  var knownBtn = document.getElementById('known-btn');
  var resultOpen = document.getElementById('result-open');
  var resultCard = document.getElementById('result-card');
  var leakTitle = document.getElementById('leak-title');
  var leakLine = document.getElementById('leak-line');
  var answeredNote = document.getElementById('answered-note');
  var answeredN = document.getElementById('answered-n');
  var bookEl = document.getElementById('book');
  var shareEl = document.getElementById('share');
  var calendlyEl = document.getElementById('result-calendly');
  var isOpen = false;

  function renderResult(t, grow) {
    // Title and line
    leakTitle.textContent = '';
    if (t.leak) {
      leakTitle.appendChild(document.createTextNode('Biggest leak: '));
      var em = document.createElement('em');
      em.textContent = t.leak;
      leakTitle.appendChild(em);
      leakLine.textContent = 'This stage has the most checks marked Partly or Missing. Fix it first, before you push more people into the funnel.';
    } else {
      leakTitle.textContent = 'No leak yet';
      leakLine.textContent = 'Mark a check Partly or Missing and your biggest leak shows here.';
    }
    // "You answered n of 24." when some checks are open
    answeredN.textContent = String(t.answered);
    answeredNote.hidden = t.answered >= TOTAL;
    // Bars
    for (var s = 0; s < t.stages.length; s++) {
      var st = t.stages[s];
      var row = resultCard.querySelector('[data-bar="' + st.key + '"]');
      if (!row) continue;
      row.querySelector('.bar-row__count').textContent = st.d + ' done · ' + st.p + ' partly · ' + st.m + ' missing';
      var rest = st.total - st.d - st.p - st.m;
      var seg = row.querySelectorAll('.bar i');
      var vals = grow ? [st.d, st.p, st.m, rest] : [0, 0, 0, st.total];
      for (var x = 0; x < seg.length; x++) seg[x].style.flexGrow = String(vals[x]);
    }
  }

  function showBooking() {
    if (!bookEl.hidden) return;
    bookEl.hidden = false;
    RM.watchCalendly(calendlyEl);
  }

  function reveal(focus) {
    isOpen = true;
    gate.hidden = true;
    gateKnown.hidden = true;
    resultOpen.hidden = false;
    showBooking();
    shareEl.hidden = false;
    var t = tally();
    renderResult(t, false);                    // bars start at zero
    // next frames: let the zero state paint, then grow
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        renderResult(tally(), true);
        resultCard.classList.add('is-revealed');
      });
    });
    if (focus) { try { resultCard.focus({ preventScroll: true }); } catch (e) { resultCard.focus(); } }
  }

  function payload(t) {
    var s = RM.sources();
    return {
      action: 'result',
      answers: answers,
      stageCounts: t.counts,
      biggestLeak: t.leak,
      answeredCount: t.answered,
      src: s.src,
      firstSrc: s.firstSrc
    };
  }

  function sendResult(extra, button, errorHost) {
    if (button.disabled) return;
    var t = tally();
    var body = payload(t);
    for (var key in extra) body[key] = extra[key];
    RM.showFormError(errorHost, false);
    RM.setBusy(button, true);
    RM.send(body).then(function (res) {
      if (!res || !res.ok) throw new Error((res && res.error) || 'failed');
      if (res.id) RM.setId(res.id);
      store.set(OPEN_KEY, '1');
      RM.setBusy(button, false);
      reveal(true);
    }).catch(function (err) {
      RM.setBusy(button, false);
      var code = err && err.message;
      if (code === 'unknown_id') {
        // The saved link id is not on the list: ask for name and email instead
        store.del('rm_id');
        gateKnown.hidden = true;
        gate.hidden = false;
        var first = gateForm.querySelector('[name="firstName"]');
        if (first) first.focus();
      } else if (code === 'invalid_email' && extra.email) {
        var emailEl = gateForm.querySelector('[name="email"]');
        emailEl.setAttribute('aria-invalid', 'true');
        var errEl = document.getElementById(emailEl.id + '-error');
        if (errEl) { errEl.textContent = 'Check your email address'; errEl.hidden = false; }
        emailEl.focus();
      } else {
        RM.showFormError(errorHost, true);
      }
    });
  }

  gateForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var v = RM.readForm(gateForm);
    if (!v) return;
    sendResult({ firstName: v.firstName, email: v.email, honeypot: v.honeypot },
      gateForm.querySelector('button[type="submit"]'), gateForm);
  });

  knownBtn.addEventListener('click', function () {
    sendResult({ id: RM.getId(), honeypot: '' }, knownBtn, gateKnown);
  });

  /* ---------- Toggles ---------- */
  stagesEl.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('.tog') : null;
    if (!btn || !stagesEl.contains(btn)) return;
    var row = btn.closest('.check');
    var id = row.getAttribute('data-check');
    var value = btn.getAttribute('data-answer');
    if (answers[id] === value) delete answers[id];      // tap again to clear
    else answers[id] = value;
    save();
    paintCheck(id);
    var t = tally();
    renderProgress(t);
    if (isOpen) renderResult(t, true);
    // The gate was held back (booking link, nothing answered yet): show it once a check is answered
    if (!isOpen && t.answered > 0 && gate.hidden && gateKnown.hidden) {
      (RM.getId() ? gateKnown : gate).hidden = false;
    }
    if (t.answered > 0) RM.eventOnce('checklist_started');
    if (t.answered === TOTAL) RM.eventOnce('checklist_completed');
  });

  /* ---------- Share ---------- */
  var shareX = document.getElementById('share-x');
  var shareTg = document.getElementById('share-telegram');
  var shareCopy = document.getElementById('share-copy');
  var shareStatus = document.getElementById('share-status');
  shareX.addEventListener('click', function () { RM.event('share_x'); });
  shareTg.addEventListener('click', function () { RM.event('share_telegram'); });

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
    return new Promise(function (resolve, reject) {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      document.body.appendChild(ta);
      ta.select();
      var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) {}
      document.body.removeChild(ta);
      if (ok) resolve(); else reject(new Error('copy'));
    });
  }
  var copyTimer = null;
  shareCopy.addEventListener('click', function () {
    var link = shareCopy.getAttribute('data-link');
    RM.event('share_copy');
    copyText(link).then(function () {
      shareCopy.textContent = 'Link copied';
      shareStatus.textContent = 'Link copied';
      clearTimeout(copyTimer);
      copyTimer = setTimeout(function () {
        shareCopy.textContent = 'Copy link';
        shareStatus.textContent = '';
      }, 2000);
    }).catch(function () {
      // Clipboard blocked: show the link so it can be copied by hand
      var fb = document.getElementById('share-fallback');
      if (fb) fb.hidden = false;
    });
  });

  /* ---------- Start ---------- */
  for (var cid in checkEls) paintCheck(cid);
  renderProgress(tally());

  if (store.get(OPEN_KEY) === '1') {
    reveal(false);                       // already asked for the result in this browser
  } else if (location.hash === '#book' && tally().answered === 0) {
    // "Book a call" from the result email, opened in a browser with no saved answers:
    // no gate, so an empty result can't be sent and emailed by mistake
    gate.hidden = true;
    gateKnown.hidden = true;
  } else if (RM.getId()) {
    gate.hidden = true;                  // came from the waitlist email: no second ask
    gateKnown.hidden = false;
  }

  // The result email's "Book a call" link lands on #book
  if (location.hash === '#book') {
    showBooking();
    var goToBooking = function () {
      setTimeout(function () {
        var y = bookEl.getBoundingClientRect().top + window.pageYOffset - 84;
        try { window.scrollTo({ top: y, behavior: 'instant' }); } catch (e) { window.scrollTo(0, y); }
      }, 80);
    };
    if (document.readyState === 'complete') goToBooking();
    else window.addEventListener('load', goToBooking);
  }
})();
