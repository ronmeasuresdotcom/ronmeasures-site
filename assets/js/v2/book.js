/* ronmeasures.com v2: the booking form (/book/). Loads after core.js.
   Seven steps, one on the screen at a time. The answers stay in this page: nothing goes into the address.
   After each finished step the answers go to the backend, so Ron can prepare. A save never stops the person.
   After the contact step the Calendly widget loads with the name, the email and a summary of the answers. */
(function () {
  'use strict';

  const RM = window.RM;
  const root = document.querySelector('[data-bk]');
  if (!root) return;
  const $ = (s) => root.querySelector(s);
  const $$ = (s) => Array.prototype.slice.call(root.querySelectorAll(s));
  const card = $('[data-card]'), form = $('[data-form]');

  // The shared script did not load. Do what the page does with no JavaScript: hide the form and show the plain link.
  if (!RM || !RM.send) {
    const ns = $('.bkt noscript');
    if (card && ns) { card.hidden = true; ns.insertAdjacentHTML('afterend', ns.textContent); }
    return;
  }

  const steps = $$('[data-step]'), N = steps.length;
  const A = {};          // the answers: the name of a group -> the list of the chosen texts
  let at = 0;            // the step on the screen, 0 to N - 1
  let stop = '';         // why a call is too early: "orders" or "exploring"
  let forced = false;    // true after "I still want to talk to Ron"
  let who = null;        // name, email, company and link, after the contact step
  let timer = 0;

  const view = (name) => $('[data-view="' + name + '"]');
  let shownAt = -1e9;    // when the screen changed last
  const show = (name) => { shownAt = performance.now(); $$('[data-view]').forEach((v) => { v.hidden = v.getAttribute('data-view') !== name; }); };
  // On a phone the card moves to the top of the window. On a wide screen it moves only when its top is behind
  // the nav bar or above the window. Then the row "Question n of 7" and the headline show below the bar
  // (site.css stops a scroll target 98px from the top).
  const bar = $('[data-nav]');
  const toTop = () => {
    const under = bar ? bar.getBoundingClientRect().bottom : 0;
    if (card.getBoundingClientRect().top < under || window.innerWidth < 1000) card.scrollIntoView({ block: 'start' });
  };
  // Focus goes to the headline of the new screen, so a screen reader reads it.
  const focusIn = (el) => {
    const h = el.querySelector('[data-h]');
    if (h) h.focus({ preventScroll: true });
    toTop();
  };
  const go = (i, quiet) => {
    at = Math.max(0, Math.min(N - 1, i));
    steps.forEach((s, k) => { s.hidden = k !== at; });
    $('[data-now]').textContent = at + 1;
    $$('[data-dot]').forEach((d, k) => { d.classList.toggle('on', k <= at); });
    // The funnel beside the form has one row for each question.
    $$('[data-row]').forEach((g, k) => { g.classList.toggle('on', k <= at); });
    $('[data-back]').hidden = at === 0;
    show('form');
    if (!quiet) focusIn(steps[at]);
  };
  // The same error a second time: the text goes away for a moment, so that a screen reader says it again.
  let sayAgain = 0;
  const err = (s, bad) => {
    const e = s.querySelector('[data-err]');
    if (e) {
      const same = bad && !e.hidden;
      clearTimeout(sayAgain);
      e.style.visibility = same ? 'hidden' : '';
      if (same) sayAgain = setTimeout(() => { e.style.visibility = ''; }, 100);
      e.hidden = !bad;
    }
    return !bad;
  };
  // A step is complete when each of its groups has an answer.
  const done = (s) => Array.prototype.slice.call(s.querySelectorAll('[data-q]')).every((g) => (A[g.getAttribute('data-q')] || []).length > 0);
  const one = (k) => (A[k] && A[k][0]) || '';

  /* ---------- Saves: one row for each form in Ron's Sheet ----------
     The backend takes 15 saves for one form. Two of them matter most: the contact details and the booking.
     So a save that is equal to the save before it is not sent, the saves of the steps stop after 12,
     and the contact details go out only while save 15 stays free for the booking. */
  const ID_KEY = 'rm_book_form', COUNT_KEY = 'rm_book_saves';
  const STEP_SAVES = 12, BEFORE_BOOKING = 14;
  // sessionStorage that never throws. The form id lasts for this browser tab, so a reload keeps the same row.
  const tab = {
    get: (k) => { try { return window.sessionStorage.getItem(k) || ''; } catch (e) { return ''; } },
    set: (k, v) => { try { window.sessionStorage.setItem(k, String(v)); } catch (e) {} },
    del: (k) => { try { window.sessionStorage.removeItem(k); } catch (e) {} }
  };
  let formId = '';       // "b" and 15 characters
  let early = 0;         // saves of the steps so far (started, no_fit, too_early)
  let late = 0;          // saves of the contact details so far
  let lastSave = '';     // the save before this one, as text
  const getFormId = () => {
    if (formId) return formId;
    const kept = tab.get(ID_KEY);
    if (/^b[a-z0-9]{15}$/.test(kept)) {
      // The two counts stay with the id. So a reload of the page does not give the same form more saves.
      const n = /^(\d+),(\d+)$/.exec(tab.get(COUNT_KEY));
      formId = kept; early = n ? Number(n[1]) : 0; late = n ? Number(n[2]) : 0;
      return formId;
    }
    const c = 'abcdefghijklmnopqrstuvwxyz0123456789';
    let rnd = null;
    try { rnd = window.crypto.getRandomValues(new Uint8Array(15)); } catch (e) {}
    formId = 'b';
    for (let i = 0; i < 15; i++) formId += c.charAt(rnd ? rnd[i] % 36 : Math.floor(Math.random() * 36));
    early = 0; late = 0;
    tab.set(ID_KEY, formId); tab.set(COUNT_KEY, '0,0');
    return formId;
  };
  // step: the number (1 to 7) of the step that the person finished last.
  // Returns a promise that ends when the backend answers or fails, or null when nothing went out.
  const save = (step, status, opts) => {
    try {
      const src = RM.sources();
      const body = {
        action: 'booking', v: 2, formId: getFormId(), step: step, status: status,
        answers: {
          help: (A.help || []).slice(), kind: one('kind'), stage: one('stage'), goal: one('goal'),
          support: one('support'), budget: one('budget'), start: one('start')
        },
        forced: forced,
        name: who ? who.name : '', email: who ? who.email : '', company: who ? who.company : '', link: who ? who.link : '',
        src: src.src, firstSrc: src.firstSrc, honeypot: RM.honeypot(form)
      };
      const text = JSON.stringify(body);
      if (text === lastSave) return null;
      if (status === 'details') {
        if (early + late >= BEFORE_BOOKING) return null;
        late++;
      } else if (status !== 'booked') {
        if (early >= STEP_SAVES) return null;
        early++;
      }
      tab.set(COUNT_KEY, early + ',' + late);
      lastSave = text;
      // A save that fails shows nothing, and the person goes on.
      return RM.send(body, opts).catch(() => {});
    } catch (e) { return null; }
  };

  /* ---------- The steps ---------- */
  const tooEarly = () => {
    $$('[data-why]').forEach((p) => { p.hidden = p.getAttribute('data-why') !== stop; });
    show('early'); focusIn(view('early'));
  };
  const next = () => {
    const s = steps[at], t = s.querySelector('textarea');
    if (t) {
      const v = t.value.trim(), ok = v.length > 2;
      t.setAttribute('aria-invalid', String(!ok));
      if (!err(s, !ok)) { t.focus(); return; }
      A.goal = [v];
    } else if (!err(s, !done(s))) return;
    const n = at + 1;   // the number of the step that the person finished
    // A budget under $500 is a hard no: it shows at once, and no link leads to the calendar.
    if (s.querySelector('[data-stop="range"][aria-pressed="true"]')) {
      show('nofit'); focusIn(view('nofit')); save(n, 'no_fit');
      return;
    }
    // The gate stands before the contact step. One answer that does not fit shows the "too early" screen.
    if (at === N - 2 && !forced) {
      const f = root.querySelector('[data-stop][aria-pressed="true"]');
      stop = f ? f.getAttribute('data-stop') : '';
      if (stop) { tooEarly(); save(n, 'too_early'); return; }
    }
    go(at + 1); save(n, 'started');
  };

  root.addEventListener('click', (e) => {
    // The second click of a double click lands on the next screen. It must not answer or leave that screen.
    if (e.detail > 1 && performance.now() - shownAt < 500) { e.preventDefault(); return; }
    const b = e.target.closest ? e.target.closest('[data-v],[data-next],[data-back],[data-force],[data-change],[data-rebudget]') : null;
    if (!b) return;
    if (b.hasAttribute('data-next')) { next(); return; }
    if (b.hasAttribute('data-back')) { go(at - 1); return; }
    if (b.hasAttribute('data-force')) { forced = true; go(N - 1); return; }
    if (b.hasAttribute('data-rebudget')) { go(steps.indexOf($('[data-q="budget"]').closest('[data-step]'))); return; }
    if (b.hasAttribute('data-change')) { forced = false; go(0); return; }
    const g = b.closest('[data-q]'), key = g.getAttribute('data-q'), many = g.hasAttribute('data-many');
    if (many) b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'));
    else Array.prototype.forEach.call(g.querySelectorAll('[data-v]'), (x) => { x.setAttribute('aria-pressed', String(x === b)); });
    A[key] = Array.prototype.slice.call(g.querySelectorAll('[aria-pressed="true"]')).map((x) => x.getAttribute('data-v'));
    const s = steps[at];
    if (done(s)) err(s, false);
    // A single choice moves on by itself, after a short moment to see it marked.
    if (!many && done(s)) {
      clearTimeout(timer);
      const from = at;
      timer = setTimeout(() => { if (at === from) next(); }, 260);
    }
  });

  /* ---------- The contact step, then the calendar ---------- */
  // The answers travel into one Calendly question ("Your answers"), so they reach Ron with the booking.
  const summary = () => [
    'Project: ' + who.company + (who.link ? ' (' + who.link + ')' : ''),
    'Needs help with: ' + (A.help || []).join('; '),
    'Building: ' + one('kind') + ', ' + one('stage'),
    'In 90 days: ' + one('goal').slice(0, 300),
    'Kind of help: ' + one('support'),
    'Monthly range: ' + one('budget'),
    'Start: ' + one('start') + (forced ? ' (asked for a call after the "too early" screen)' : '')
  ].join('\n');

  let wait = null;   // the line "The calendar is loading ..." with the plain link, while the widget can still take its place
  let fill = null;   // the name, the email and the summary, until the first screen of the calendar shows
  const mount = () => {
    const el = $('[data-cal]'), link = el.querySelector('a');
    const y = window.scrollY;   // where the page stands when the calendar screen opens
    wait = el.querySelector('p');
    // No sign of the widget after 8 seconds: the line with the plain link stays for good.
    setTimeout(() => { wait = null; }, 8000);
    RM.loadCalendly().then((Calendly) => {
      // The widget gets a box of its own under the line. So the line with the plain link stays,
      // whatever the widget script does with the element that it gets.
      const box = document.createElement('div');
      el.appendChild(box);
      fill = { name: who.name, email: who.email, a1: summary() };
      Calendly.initInlineWidget({
        url: RM.cfg.calendlyUrl || (link ? link.href : ''),
        parentElement: box,
        prefill: { name: fill.name, email: fill.email, customAnswers: { a1: fill.a1 } },
        resize: true   // the box gets as high as the screen of the calendar, so there is no second scrollbar in the page
      });
      el.classList.add('is-on');
      // While the line alone shows, the page of a phone can be shorter than the window, so the card cannot move up.
      // The widget makes the card 700px taller. The card moves to the top now, if the person did not scroll since.
      if (window.scrollY === y) toTop();
    }).catch(() => {});   // The widget script did not load: the line with the plain link stays, and no error shows.
  };

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (who) return;
    if (at !== N - 1) { next(); return; }
    const name = $('#b-name'), email = $('#b-email'), co = $('#b-co'), link = $('#b-link');
    const bad = [
      [name, name.value.trim().length > 0],
      [email, RM.validEmail(email.value)],
      [co, co.value.trim().length > 0]
    ].filter((f) => !RM.check(f[0], f[1]));
    if (bad.length) { bad[0][0].focus(); return; }
    who = { name: name.value.trim(), email: email.value.trim(), company: co.value.trim(), link: link.value.trim() };
    $('[data-first]').textContent = who.name.split(/\s+/)[0];
    show('calendar'); focusIn(view('calendar'));
    save(N, 'details');
    RM.event('calendly_viewed');
    mount();
  });

  // After the booking: save it, then open the "you're booked" page. The save gets 1.5 seconds at most.
  let isBooked = false;
  // The browser can bring this page back from its cache after "you're booked". Then a new booking counts again.
  window.addEventListener('pageshow', (e) => { if (e.persisted) isBooked = false; });
  const booked = () => {
    if (isBooked) return;
    isBooked = true;
    let left = false;
    const leave = () => { if (left) return; left = true; window.location.href = 'done/'; };
    const sent = save(N, 'booked', { keepalive: true });
    tab.del(ID_KEY); tab.del(COUNT_KEY);
    if (sent) sent.then(leave); else leave();
    setTimeout(leave, 1500);
  };

  // Calendly talks to this page with messages. Only its own origin counts.
  window.addEventListener('message', (e) => {
    if (e.origin !== 'https://calendly.com') return;
    const ev = e.data && e.data.event;
    if (typeof ev !== 'string' || ev.indexOf('calendly.') !== 0) return;
    // The widget is on the screen, so the line with the plain link can go.
    if (wait) { wait.hidden = true; wait = null; }
    // Calendly's script sends the name and the answers only once, when its frame has loaded. The calendar can start to
    // listen later than that (measured with the real widget), and then its form stays empty. So this page sends the same
    // message again at each sign of life, up to the first screen. Not after it: the person can have changed a field.
    if (fill && e.source) {
      e.source.postMessage({ event: 'calendly.prefill', payload: fill }, e.origin);
      if (ev === 'calendly.event_type_viewed') fill = null;
    }
    if (ev === 'calendly.event_scheduled') booked();
  });

  root.classList.add('js');
  go(0, true);
})();
