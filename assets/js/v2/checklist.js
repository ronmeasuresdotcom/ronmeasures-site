/* ronmeasures.com v2: The Marketing Checklist (/launch-checklist/).
   160 checks in four steps. A person marks each check Done, Partly or Missing.
   The checks come from the inline JSON in the page (#rm-checks), a copy of /data/checks-v2.json.

   Score: Missing counts 2, Partly counts 1, Done counts 0. Share = points / (checks x 2).
   The result needs one full step and compares full steps only. The leak is the full step with
   the highest share, then the card of that step with the highest share. A tie goes to the
   earlier step and to the earlier card. The backend calculates the same result for the email.

   The form (first name, email) stands before the result. A browser that holds a sign-up id
   skips the form: "See my result" sends the result with that id at once. The result goes to
   the backend one time. After that, a changed answer updates the result on the page only.

   Needs core.js (window.RM). */
(function () {
  'use strict';

  const RM = window.RM;
  const root = document.querySelector('[data-ck]');
  if (!root) return;
  const $ = (s) => root.querySelector(s);

  let data = null;
  try { data = JSON.parse(document.getElementById('rm-checks').textContent); } catch (e) { data = null; }
  const STAGES = data && Array.isArray(data.stages) ? data.stages : [];
  if (!RM || !STAGES.length) {
    // core.js did not load, or the page holds no checks: the tool cannot work.
    // Hide its parts, so that no dead control shows.
    Array.prototype.forEach.call(root.querySelectorAll('[data-js]'), (el) => { el.hidden = true; });
    return;
  }

  const KEY = 'ronmeasures-marketing-checklist-v2';
  const LINK = 'https://ronmeasures.com/launch-checklist/?v=2&src=';   // v=2: X and Telegram keep the old card for the old link
  const WORDS = ['done', 'partly', 'missing'];                     // the backend gets these words for 0, 1 and 2
  const STEPS = STAGES.length;
  const all = (s) => s.cards.reduce((acc, c) => acc.concat(c.checks), []);
  const CHECKS = STAGES.map(all);                                  // the checks of each step
  const TOTAL = CHECKS.reduce((n, list) => n + list.length, 0);
  // The shared text is the same for each person. It never holds a score, a step name or a card name.
  const SHARE = "I found the biggest leak in my funnel with @ronmeasures' free Marketing Checklist. " + TOTAL + ' checks, four steps.';

  const tabsEl = $('[data-tabs]'), bodyEl = $('[data-body]'), footEl = $('[data-foot]'), resEl = $('[data-res]');
  const countEl = $('[data-count]'), barEl = $('[data-bar]');
  const gate = $('[data-gate]'), form = $('[data-form]'), fields = $('[data-fields]');
  const nameEl = $('#g-name'), mailEl = $('#g-email'), sendBtn = form.querySelector('button[type="submit"]');
  const failEl = $('[data-fail]'), lineNew = $('[data-gate-new]'), lineKnown = $('[data-gate-known]');

  const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  const A = {};            // check id -> 0 done, 1 partly, 2 missing
  let cur = 0;             // the open step
  let open = false;        // true after the person got the result
  let shown = false;       // true while the form or a result box is on the page
  let inbox = false;       // the inbox line: only after a send in this page view, never after a refresh
  let mailed = true;       // false when the backend sent no email for this result: the next page then names no email
  let known = false;       // the form shows no fields (this browser holds a sign-up id)
  let busy = false;        // a request waits
  let wait = null;         // the button that reads "Sending..." while the request waits
  let away = false;        // the person went on with the checks after "See my result" or after the form
  let run = 0;             // goes up at "Clear my answers": the answer to an older request changes nothing

  // Answers stay in this browser. The name and the email are never stored here.
  const ids = {};
  CHECKS.forEach((list) => list.forEach((k) => { ids[k.id] = 1; }));
  const save = () => { RM.store.set(KEY, JSON.stringify(mailed ? { a: A, c: cur, o: open } : { a: A, c: cur, o: open, m: 0 })); };
  // first: true at the start of the page. Later (another tab saved), the open step of this tab stays.
  const load = (text, first) => {
    try {
      const d = JSON.parse(text || 'null');
      if (!d || !d.a) return;
      Object.keys(d.a).forEach((id) => { if (has(ids, id) && [0, 1, 2].indexOf(d.a[id]) > -1) A[id] = d.a[id]; });
      if (first) cur = Math.max(0, Math.min(STEPS - 1, d.c | 0));
      open = !!d.o; mailed = d.m !== 0;
    } catch (e) { /* start empty */ }
  };
  load(RM.store.get(KEY), true);

  // Score: missing counts 2, partly counts 1. A higher share means a bigger leak.
  const tally = (checks) => {
    let pts = 0, done = 0;
    checks.forEach((k) => { const a = A[k.id]; if (a !== undefined) { done++; pts += a; } });
    return { pts: pts, done: done, n: checks.length, share: checks.length ? pts / (checks.length * 2) : 0 };
  };
  // Brings a block to the top of the window and moves the keyboard focus to its headline, or to
  // a field or a button in it. A control lower in the block must be in the window too.
  const goTo = (el, block) => {
    if (!el) return;
    const b = block || el;
    if (b.scrollIntoView) b.scrollIntoView({ block: 'start' });
    if (el.focus) el.focus({ preventScroll: true });
    if (el !== b && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
  };

  // Step tabs: built once, then updated in place, so the keyboard focus stays where it is.
  tabsEl.innerHTML = STAGES.map((s, i) => '<button type="button" class="tab" role="tab" id="ck-tab-' + i + '" aria-controls="ck-panel" data-tab="' + i + '"><b>' + esc(s.id) + ' ' + esc(s.name) + '</b><span></span></button>').join('');
  const tabEls = Array.prototype.slice.call(root.querySelectorAll('[data-tab]'));
  const tabs = () => {
    STAGES.forEach((s, i) => {
      const t = tally(CHECKS[i]), b = tabEls[i];
      b.classList.toggle('on', i === cur); b.classList.toggle('ok', t.done === t.n);
      b.setAttribute('aria-selected', String(i === cur)); b.tabIndex = i === cur ? 0 : -1;
      b.lastChild.textContent = t.done + ' of ' + t.n + ' \u00B7 ' + s.serviceLine;
    });
    const done = Object.keys(A).length;
    countEl.textContent = done; barEl.style.width = (done / TOTAL * 100) + '%';
  };
  const body = () => {
    const s = STAGES[cur];
    bodyEl.setAttribute('aria-labelledby', 'ck-tab-' + cur);
    bodyEl.innerHTML = '<div class="sth" tabindex="-1" data-sth><h2 class="ck2">' + esc(s.id) + ' ' + esc(s.name) + '</h2><p>' + esc(s.serviceLine) + ' \u00B7 ' + CHECKS[cur].length + ' checks</p></div>' +
      s.cards.map((c, ci) => {
        const t = tally(c.checks);
        return '<section class="card cc" data-card="' + ci + '"><h3>' + esc(c.name) + '</h3><div class="sm">' + t.done + ' of ' + t.n + ' answered</div>' +
          c.checks.map((k) => '<div class="row"><p id="q' + k.id + '">' + esc(k.question) + '</p><div class="ans" role="group" aria-labelledby="q' + k.id + '">' +
            ['Done', 'Partly', 'Missing'].map((l, v) => '<button type="button" data-id="' + k.id + '" data-v="' + v + '" aria-pressed="' + (A[k.id] === v) + '">' + l + '</button>').join('') + '</div></div>').join('') +
          (t.done === t.n && t.pts > 0 ? '<div class="lkl">' + esc(c.leak) + '</div>' : '') + '</section>';
      }).join('');
    const last = cur === STEPS - 1;
    footEl.innerHTML = (cur === 0 ? '' : '<button type="button" class="bt bg" data-go="-1">&larr; Previous step</button>') +
      (last ? '' : '<button type="button" class="bt bp" data-go="1">Next step: ' + esc(STAGES[cur + 1].name) + ' &rarr;</button>') +
      '<button type="button" class="bt ' + (last ? 'bp' : 'bg') + '" data-result>See my result</button>';
    // A request that "See my result" started still waits: the new button waits with it.
    if (busy && wait !== sendBtn) { wait = footEl.querySelector('[data-result]'); RM.setBusy(wait, true); }
  };
  const step = (i, focusTab) => { away = true; cur = Math.max(0, Math.min(STEPS - 1, i)); tabs(); body(); save(); if (focusTab) tabEls[cur].focus(); };

  // The result needs at least one full step. It compares full steps only.
  const rowsNow = () => STAGES.map((s, i) => ({ s: s, t: tally(CHECKS[i]) }));
  const ready = () => rowsNow().some((r) => r.t.done === r.t.n);
  const box = (inner) => '<section class="res" aria-labelledby="res-h">' + inner + '</section>';
  // ">" keeps the earlier card when two cards have the same share.
  const weakest = (s) => { let w = null; s.cards.forEach((c) => { const t = tally(c.checks); if (!w || t.share > w.t.share) w = { c: c, t: t }; }); return w.c; };
  // Headlines are in sentence case here. The CSS shows them in lowercase letters (.res h2).
  const stop = (t) => (/[?!.]$/.test(t) ? '' : '.');   // the card "Do they return?" has its own mark
  const aqua = (t) => '<span class="lk" style="display:inline-block;line-height:.9;padding:.04em .12em .08em;border-radius:.16em;color:#070F1F;background:#2EC4D6">' + esc(t) + stop(t) + '</span>';
  const notYet = () => {
    const s = STAGES[cur], t = tally(CHECKS[cur]);
    let short = 0;
    CHECKS.forEach((list, i) => { if (list.length < CHECKS[short].length) short = i; });
    resEl.innerHTML = box('<h2 id="res-h" tabindex="-1" style="outline:none">Finish one full step first.</h2><p style="font-size:20px;line-height:1.5;margin:14px 0 0">You answered ' + t.done + ' of ' + t.n + ' checks in ' + esc(s.name) + '. A result from a few answers can point at the wrong leak.</p>' +
      (short !== cur ? '<p style="font-size:20px;line-height:1.5;margin:10px 0 0">Step ' + esc(STAGES[short].id) + ', ' + esc(STAGES[short].name) + ', is the shortest one: ' + CHECKS[short].length + ' checks.</p>' : ''));
  };
  const result = () => {
    const rows = rowsNow(), full = rows.filter((r) => r.t.done === r.t.n);
    if (!full.length) { notYet(); return; }
    // ">" keeps the earlier step when two steps have the same share.
    let worst = full[0];
    full.forEach((r) => { if (r.t.share > worst.t.share) worst = r; });
    const none = worst.t.pts === 0, c = none ? null : weakest(worst.s), left = STEPS - full.length;
    const rest = left ? ' You finished ' + full.length + ' of ' + STEPS + ' steps. Answer the other ' + (left === 1 ? 'one' : left) + ' to compare.' : '';
    const headline = none ? 'No leak in the steps you finished.'
      : full.length === 1 ? 'In ' + esc(worst.s.name) + ', fix this first: ' + aqua(c.name)
        : 'Your biggest leak' + (left ? ' so far' : '') + ': ' + aqua(worst.s.name);
    const text = none ? 'Each check in ' + (full.length === 1 ? 'this step' : 'these steps') + ' is Done.' + rest
      : (full.length === 1 ? esc(c.leak) : 'Start with <b>' + esc(c.name) + '</b>' + stop(c.name) + ' ' + esc(c.leak)) + rest;
    resEl.innerHTML = box('<div style="font-size:17px;font-weight:700;color:#C5CBD6">Your result \u00B7 ' + Object.keys(A).length + ' of ' + TOTAL + ' checks answered</div>' +
      '<h2 id="res-h" tabindex="-1" style="margin-top:8px;outline:none">' + headline + '</h2><p style="font-size:20px;line-height:1.5;margin:16px 0 0">' + text + '</p>' +
      rows.map((r) => {
        const f = r.t.done === r.t.n, pct = Math.round(r.t.share * 100);
        return '<div class="srow"><span>' + esc(r.s.id) + ' ' + esc(r.s.name) + '</span><div class="bar"><i style="width:' + (f ? pct : 0) + '%;background:' + (r === worst && !none ? '#2EC4D6' : '#9ABEFF') + '"></i></div><span style="text-align:right">' + (f ? pct + '%' : 'open') + '</span></div>';
      }).join('') +
      '<p style="font-size:16px;color:#C5CBD6;margin:14px 0 0">The bar shows how much of a finished step is Missing or Partly. A longer bar is a bigger leak.</p>' +
      (inbox ? "<p class=\"inb\">Check your inbox. If it's missing, look in Promotions.</p>" : '') +
      '<div style="display:flex;flex-wrap:wrap;gap:12px;margin-top:24px"><a class="bt bw" href="next/' + (mailed ? '' : '?mail=0') + '">Next: one last step &rarr;</a><a class="bt" style="color:#FFFFFF;box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.5)" href="../book/">Book a discovery call</a></div>') +
      // The share card shows only with a result. core.js logs each click (data-ev).
      "<section class=\"card shr\" aria-labelledby=\"shr-h\"><h2 id=\"shr-h\">Know a founder who's about to launch?</h2><p>Send them the checklist. They'll see their own biggest leak.</p><div class=\"shb\">" +
      '<a class="bt bp" target="_blank" rel="noopener" data-ev="share_x" href="https://x.com/intent/post?text=' + encodeURIComponent(SHARE) + '&amp;url=' + encodeURIComponent(LINK + 'share-x') + '">Share on X</a>' +
      '<a class="bt bg" target="_blank" rel="noopener" data-ev="share_telegram" href="https://t.me/share/url?url=' + encodeURIComponent(LINK + 'share-telegram') + '&amp;text=' + encodeURIComponent('Free Marketing Checklist: ' + TOTAL + ' checks to find where you lose customers.') + '">Share on Telegram</a>' +
      '<button type="button" class="bt bg" data-copy data-ev="share_copy">Copy link</button></div><p class="fine" data-byhand hidden>Copy this link: ' + esc(LINK) + 'share-copy</p><span class="sr" data-said role="status"></span></section>';
  };
  const showBox = (draw) => { gate.hidden = true; draw(); goTo($('#res-h'), resEl.firstElementChild); };

  // The form stands before the result. A browser that holds a sign-up id skips it. Such a browser
  // gets the form block with no fields in two cases: its request failed (to try again), or a
  // step got full while the box "Finish one full step first" was on the page.
  const setGate = (hasId) => { known = hasId; fields.hidden = hasId; lineNew.hidden = hasId; lineKnown.hidden = !hasId; };
  const showGate = (hasId) => { setGate(hasId); gate.hidden = false; resEl.innerHTML = ''; };
  const openGate = () => {
    if (gate.hidden) { failEl.hidden = true; setGate(!!RM.getId()); }
    gate.hidden = false; resEl.innerHTML = '';
  };

  // The element stands in the window, at least a part of it.
  const seen = (el) => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < window.innerHeight; };
  // The answer of the backend. res is null when the request failed.
  const answer = (res, mine) => {
    const btn = wait, fromForm = btn === sendBtn;
    busy = false; wait = null; RM.setBusy(btn, false);
    // The answer can come late. A failure moves the page and the keyboard focus only for a person who is still at the
    // pressed button or in the form. A person who answers other checks in the meantime stays there.
    // The focus alone does not tell it: in Safari a tap on a button gives it no focus. So "away" counts too.
    const at = document.activeElement, none = !at || at === document.body || at === btn;
    const inBox = resEl.contains(at);   // a failure takes the box away, and the focus in it
    const here = !away && (none ? seen(btn) : (inBox || gate.contains(at)) && seen(at));
    const ok = !!(res && res.ok), err = res && !res.ok ? res.error : '';
    if (ok) RM.setId(res.id);
    // The id of this browser is not on the list: ask for the name and the email.
    if (err === 'unknown_id') RM.store.del('rm_id');
    if (mine !== run) return;
    if (ok) {
      open = true; mailed = inbox = res.emailed !== false; save();
      showBox(result);
    } else if (err === 'no_full_step') {
      showBox(notYet);
    } else if (err === 'unknown_id' || err === 'invalid_name' || err === 'invalid_email') {
      // The form with its two fields. unknown_id shows no error line.
      const el = err === 'invalid_email' ? mailEl : nameEl;
      failEl.hidden = true; showGate(false);
      if (err !== 'unknown_id') RM.check(el, false);
      if (here) { if (fromForm) el.focus(); else goTo(el, gate); } else if (inBox) el.focus({ preventScroll: true });
    } else {
      if (fromForm) {
        // The form and the answers stay. The person can try again. A result box can stand in the place of the
        // form (an answer was taken back while the request waited): the form comes back.
        gate.hidden = false; resEl.innerHTML = '';
        failEl.hidden = false;
        if (inBox || (none && !away)) sendBtn.focus({ preventScroll: true });
      } else {
        // The request with the id failed: the form block with no fields, the failure line and
        // the button "Show my result" to try again. The answers stay.
        showGate(true); failEl.hidden = false;
        if (here) goTo(sendBtn, gate);
      }
      // The failure line stands under the button, so in a low window it can be below the window.
      if (here && failEl.scrollIntoView) failEl.scrollIntoView({ block: 'nearest' });
    }
  };
  // One request at a time. btn is the pressed button: it reads "Sending..." until the answer
  // comes. who is { id } for a browser that holds a sign-up id, or { firstName, email }.
  const send = (btn, who) => {
    const answers = {};
    Object.keys(A).forEach((id) => { answers[id] = WORDS[A[id]]; });
    const payload = { action: 'result', v: 2, answers: answers };
    Object.keys(who).forEach((k) => { payload[k] = who[k]; });
    const s = RM.sources(), mine = run;
    payload.src = s.src; payload.firstSrc = s.firstSrc; payload.honeypot = RM.honeypot(form);
    busy = true; wait = btn; away = false; RM.setBusy(btn, true);
    RM.send(payload).then((res) => { answer(res, mine); }, () => { answer(null, mine); });
  };
  // "See my result": no full step gives the box "Finish one full step first". A full step opens
  // the form, or sends the result at once when this browser holds a sign-up id. After the
  // person got the result, it shows at once and nothing is sent.
  const see = (t) => {
    if (busy && wait !== sendBtn) return;
    shown = true; away = false;
    if (!ready() || open) { showBox(result); return; }
    const id = RM.getId();
    if (id && !busy) { gate.hidden = true; failEl.hidden = true; send(t, { id: id }); return; }
    openGate(); goTo($('#gate-h'), gate);
  };
  // After an answer changes: what is under the steps follows the answers. The result shows only
  // after the person got it. Before that, a full step turns the "not yet" box into the form.
  // Nothing changes there while a request of "See my result" waits, or while the form is on the page.
  const refresh = () => {
    if ((busy && wait !== sendBtn) || !shown || !gate.hidden) return;
    if (open) result();
    else if (ready()) openGate();
    else notYet();
  };

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (busy) return;
    failEl.hidden = true;
    // No full step (an answer was taken back while the form was open): nothing is sent.
    if (!ready()) { showBox(notYet); return; }
    if (known) {
      const id = RM.getId();
      // The id is gone from this browser: ask for the name and the email.
      if (!id) { setGate(false); nameEl.focus(); return; }
      send(sendBtn, { id: id }); return;
    }
    // The same cleaning as the backend (RM.cleanName), so a name of signs only counts as empty.
    const name = RM.cleanName(nameEl.value), mail = mailEl.value.trim();
    const a = RM.check(nameEl, name.length > 0), b = RM.check(mailEl, RM.validEmail(mail));
    if (!a || !b) { (a ? mailEl : nameEl).focus(); return; }
    send(sendBtn, { firstName: name, email: mail });
    // Enter in a field: in a low window the button can be below the window. It reads "Sending..." now, so it must show.
    if (sendBtn.scrollIntoView) sendBtn.scrollIntoView({ block: 'nearest' });
  });

  // The step tabs follow the tab pattern: one Tab stop, then the arrow keys, Home and End.
  tabsEl.addEventListener('keydown', (e) => {
    let to = -1;
    if (e.key === 'ArrowRight') to = (cur + 1) % STEPS;
    else if (e.key === 'ArrowLeft') to = (cur + STEPS - 1) % STEPS;
    else if (e.key === 'Home') to = 0;
    else if (e.key === 'End') to = STEPS - 1;
    if (to < 0) return;
    e.preventDefault(); step(to, true);
  });

  // A held Enter key repeats the click. One press counts once: a repeat clears no answers and takes no answer back.
  root.addEventListener('keydown', (e) => { if (e.repeat && e.key === 'Enter' && e.target.closest('button')) e.preventDefault(); });

  let copied = 0;
  const copy = (t) => {
    const said = $('[data-said]');
    const ok = () => {
      t.textContent = 'Link copied'; if (said) said.textContent = 'Link copied';
      clearTimeout(copied);
      copied = setTimeout(() => { t.textContent = 'Copy link'; if (said) said.textContent = ''; }, 2000);
    };
    // The browser did not allow the copy: show the link, so that the person can copy it by hand.
    const no = () => { const p = $('[data-byhand]'); if (p) { p.hidden = false; if (said) said.textContent = p.textContent; } };
    try { navigator.clipboard.writeText(LINK + 'share-copy').then(ok, no); } catch (x) { no(); }
  };
  // Back to the start: no form and no result. The answer to a request that still waits changes nothing.
  const reset = () => { open = shown = inbox = false; mailed = true; run++; gate.hidden = true; failEl.hidden = true; resEl.innerHTML = ''; };
  // "Clear my answers" needs two presses. The sign-up id of this browser stays.
  let armed = 0;
  const clear = (t) => {
    if (!armed) { t.textContent = 'Press again to clear all answers'; armed = setTimeout(() => { armed = 0; t.textContent = 'Clear my answers'; }, 5000); return; }
    clearTimeout(armed); armed = 0; t.textContent = 'Clear my answers';
    Object.keys(A).forEach((k) => { delete A[k]; });
    reset();
    step(0);
  };
  const pick = (t) => {
    const id = +t.getAttribute('data-id'), v = +t.getAttribute('data-v');
    if (A[id] === v) delete A[id]; else A[id] = v;
    away = true;
    // Update this row and its card in place, so the page does not jump.
    Array.prototype.forEach.call(t.parentNode.children, (b) => { b.setAttribute('aria-pressed', String(A[id] === +b.getAttribute('data-v'))); });
    const sec = t.closest('[data-card]'), c = STAGES[cur].cards[+sec.getAttribute('data-card')], tt = tally(c.checks);
    sec.querySelector('.sm').textContent = tt.done + ' of ' + tt.n + ' answered';
    const old = sec.querySelector('.lkl');
    if (old) old.remove();
    if (tt.done === tt.n && tt.pts > 0) { const d = document.createElement('div'); d.className = 'lkl'; d.textContent = c.leak; sec.appendChild(d); }
    tabs(); save();
    // Each of these three events counts once for a browser.
    const n = Object.keys(A).length, st = tally(CHECKS[cur]);
    if (n > 0) RM.eventOnce('checklist_started');
    if (st.done === st.n) RM.eventOnce('checklist_step_done');
    if (n === TOTAL) RM.eventOnce('checklist_completed');
    refresh();
  };
  root.addEventListener('click', (e) => {
    const t = e.target.closest ? e.target.closest('[data-tab],[data-id],[data-go],[data-result],[data-clear],[data-copy]') : null;
    if (!t || t.disabled) return;
    if (t.hasAttribute('data-tab')) step(+t.getAttribute('data-tab'), true);
    else if (t.hasAttribute('data-go')) { step(cur + (+t.getAttribute('data-go'))); goTo($('[data-sth]')); }
    else if (t.hasAttribute('data-result')) see(t);
    else if (t.hasAttribute('data-copy')) copy(t);
    else if (t.hasAttribute('data-clear')) clear(t);
    else pick(t);
  });

  // The checklist is open in two tabs: this tab takes over what the other one saved. So no tab overwrites newer answers.
  // draw() writes this part of the page again. The keyboard focus goes back to the same control in it, and the page does not move.
  const keep = (part, draw) => {
    const list = () => Array.prototype.slice.call(part.querySelectorAll('a,button,[tabindex]'));
    const i = list().indexOf(document.activeElement);
    draw();
    const to = i < 0 ? null : list()[i] || part.querySelector('[tabindex]');
    if (to) to.focus({ preventScroll: true });
  };
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return;
    const answers = JSON.stringify(A), flags = open + ' ' + mailed;
    const held = gate.contains(document.activeElement) || resEl.contains(document.activeElement);
    Object.keys(A).forEach((k) => { delete A[k]; });
    open = false; mailed = true;
    // The store and not e.newValue: this event can be older than an answer that this tab saved a moment ago.
    load(e.newValue === null ? null : RM.store.get(KEY), false);
    if (!Object.keys(A).length) reset();   // the person cleared the answers there
    const changed = JSON.stringify(A) !== answers;
    if (changed) { tabs(); keep(bodyEl, () => { keep(footEl, body); }); }
    if (changed || open + ' ' + mailed !== flags) keep(resEl, refresh);
    // The form or the box that held the focus is gone: the focus goes to what stands there now, or to "See my result".
    const at = document.activeElement;
    if (held && (!at || at === document.body || at.closest('[hidden]'))) { const to = gate.hidden ? $('[data-result]') : $('#gate-h'); if (to) to.focus({ preventScroll: true }); }
  });

  tabs(); body();
})();
