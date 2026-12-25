/* ronmeasures.com v2 shared script. Each v2 page loads it after config.js.
   It starts as a copy of /assets/js/site.js: storage, source tags, the Apps Script
   call, events, form helpers, the Calendly loader, Cloudflare Web Analytics.
   Added for v2:
   - the preview flag: a page under /v2/ adds preview: true to each request
   - the local mock: on localhost nothing is sent, the mock answers.
     Only an address with ?backend=live uses the real backend from this PC.
   - the page shell: phone menu, reveal on view, magnetic buttons, progress bar, nav
   - one animation loop that the page scripts share (RM.onFrame, RM.wake)
   - it loads the custom mouse cursor (cursor.css, cursor.js) after the page */
(function () {
  'use strict';

  var CFG = window.RM_CONFIG || {};
  var RM = (window.RM = window.RM || {});
  // This PC or the local network (a phone test over Wi-Fi): never the live site.
  var IS_LOCAL = /^([^.:]+|127(\.\d+){3}|\[::1\]|0\.0\.0\.0|10(\.\d+){3}|192\.168(\.\d+){2}|172\.(1[6-9]|2\d|3[01])(\.\d+){2})$/.test(location.hostname) ||
    /\.(localhost|local|test)$/.test(location.hostname);

  /* ---------- Storage (never throws) ----------
     When the browser blocks site storage, values still last for this page view. */
  var mem = {};
  var store = {
    get: function (k) {
      try { var v = window.localStorage.getItem(k); if (v !== null) return v; } catch (e) {}
      return Object.prototype.hasOwnProperty.call(mem, k) ? mem[k] : null;
    },
    set: function (k, v) { mem[k] = String(v); try { window.localStorage.setItem(k, v); } catch (e) {} },
    del: function (k) { delete mem[k]; try { window.localStorage.removeItem(k); } catch (e) {} }
  };
  RM.store = store;

  /* ---------- Source tag: first touch stays, last touch updates ---------- */
  function cleanTag(v) { return String(v || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 64); }
  function cleanId(v) { return String(v || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64); }
  var params;
  try { params = new URLSearchParams(location.search); } catch (e) { params = { get: function () { return null; } }; }

  var src = cleanTag(params.get('src'));
  if (src) {
    if (!store.get('rm_first_src')) store.set('rm_first_src', src);
    store.set('rm_last_src', src);
  }
  var urlId = cleanId(params.get('id'));
  if (urlId) {
    store.set('rm_id', urlId);
    // The id leaves the address: a copied address must not give this person's id to another person.
    try {
      params.delete('id');
      var rest = params.toString();
      history.replaceState(history.state, '', location.pathname + (rest ? '?' + rest : '') + location.hash);
    } catch (e) {}
  }

  RM.urlId = urlId;
  RM.getId = function () { return store.get('rm_id') || ''; };
  RM.setId = function (id) { id = cleanId(id); if (id) store.set('rm_id', id); };
  RM.sources = function () {
    return { src: store.get('rm_last_src') || '', firstSrc: store.get('rm_first_src') || '' };
  };

  /* ---------- Preview flag and local mock ---------- */
  RM.cfg = CFG;
  RM.preview = location.pathname.indexOf('/v2/') === 0;
  var MOCK = IS_LOCAL && params.get('backend') !== 'live';
  RM.mock = MOCK;   // for a page or a test to read. RM.send uses MOCK, so a script cannot turn the mock off.

  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  var ID_RE = /^[A-Za-z][A-Za-z0-9]{9,39}$/;
  RM.validEmail = function (v) { return EMAIL_RE.test(String(v || '').trim()) && String(v).trim().length <= 254; };

  function mockId() {
    var c = 'abcdefghijklmnopqrstuvwxyz0123456789', s = 'r', i;
    for (i = 0; i < 15; i++) s += c.charAt(Math.floor(Math.random() * c.length));
    return s;
  }
  // Answers like the backend, so that each page can be tested on this PC. Sends nothing.
  var MOCK_EVENTS = ['checklist_started', 'checklist_step_done', 'checklist_completed', 'share_x', 'share_telegram', 'share_copy',
    'calendly_viewed', 'follow_x', 'join_telegram'];
  function mockAnswer(p) {
    var out = { ok: true };
    if (p.action === 'unsubscribe') {
      out = (!p.token || /^bad/.test(p.token)) ? { ok: false, error: 'invalid_token' } : { ok: true, email: 'you@project.xyz' };
    } else if (p.action === 'event') {
      if (MOCK_EVENTS.indexOf(p.name) === -1) out = { ok: false, error: 'bad_request' };
    } else if (p.action !== 'signup' && p.action !== 'result' && p.action !== 'booking') out = { ok: false, error: 'bad_request' };
    else if (p.honeypot) out = { ok: false, error: 'rejected' };
    else if (p.action === 'signup') {
      if (!RM.cleanName(p.firstName)) out = { ok: false, error: 'invalid_name' };
      else if (!RM.validEmail(p.email)) out = { ok: false, error: 'invalid_email' };
      else out = { ok: true, id: ID_RE.test(RM.getId()) ? RM.getId() : mockId() };
    } else if (p.action === 'result') {
      // A typed email wins over an id, as in the backend. With an email the first name is checked first.
      if (p.email) out = !RM.cleanName(p.firstName) ? { ok: false, error: 'invalid_name' } : RM.validEmail(p.email) ? { ok: true, id: mockId(), emailed: true } : { ok: false, error: 'invalid_email' };
      else if (!ID_RE.test(String(p.id || ''))) out = { ok: false, error: 'unknown_id' };
      else out = { ok: true, id: p.id, emailed: true };
    }
    if (window.console && console.info) console.info('[mock] ' + JSON.stringify(p) + ' -> ' + JSON.stringify(out));
    return new Promise(function (resolve) { setTimeout(function () { resolve(out); }, 400); });
  }

  /* ---------- Apps Script call ----------
     text/plain keeps the request "simple", so the browser sends no CORS preflight. */
  RM.send = function (payload, opts) {
    opts = opts || {};
    var body = {}, k;
    for (k in payload) if (Object.prototype.hasOwnProperty.call(payload, k)) body[k] = payload[k];
    if (RM.preview) body.preview = true;
    if (MOCK) return mockAnswer(body);
    var url = CFG.appsScriptUrl;
    if (!url) return Promise.reject(new Error('no_backend'));
    var ctrl = window.AbortController ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 25000) : null;
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body),
      redirect: 'follow',
      keepalive: !!opts.keepalive,
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (r) { return r.json(); }).then(function (data) {
      if (timer) clearTimeout(timer);   // only now: the limit also covers the body of the answer
      return data;
    }, function (err) {
      if (timer) clearTimeout(timer);
      throw err;
    });
  };

  /* ---------- Events (fire and forget) ---------- */
  RM.event = function (name) {
    var s = RM.sources();
    var body = { action: 'event', name: name, src: s.src };
    var id = RM.getId();
    if (id) body.id = id;
    try { RM.send(body, { keepalive: true }).catch(function () {}); } catch (e) {}
  };
  // Events that count once for each browser. The key differs from the first site ("rm_ev_"), so that a
  // person who used the old 24-check tool is counted again for the new one.
  RM.eventOnce = function (name) {
    var key = 'rm_ev2_' + name;
    if (store.get(key)) return;
    store.set(key, '1');
    RM.event(name);
  };
  // A link or button with data-ev="name" logs that event on a click (for example "follow_x").
  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target.closest('[data-ev]') : null;
    if (t) RM.event(t.getAttribute('data-ev'));
  });
  // A middle click opens a link in a new tab. The browser sends "auxclick" for it, not "click".
  document.addEventListener('auxclick', function (e) {
    if (e.button !== 1) return;
    var t = e.target && e.target.closest ? e.target.closest('a[data-ev]') : null;
    if (t) RM.event(t.getAttribute('data-ev'));
  });

  /* ---------- Form helpers ---------- */
  // Same cleaning as the backend, so the name on the page matches the name in the Sheet
  RM.cleanName = function (v) {
    return String(v || '').trim().replace(/\s+/g, ' ').replace(/^[=+\-@'\s]+/, '').slice(0, 60).trim();
  };
  // Marks one field good or bad. The error text of the field is the element with the id "<field id>-e".
  RM.check = function (input, good) {
    var err = document.getElementById(input.id + '-e');
    input.setAttribute('aria-invalid', good ? 'false' : 'true');
    if (err) err.hidden = !!good;
    return !!good;
  };
  // The value of the hidden honeypot field of a form (name "rm_hp"). People leave it empty.
  RM.honeypot = function (form) {
    var el = form.querySelector('[name="rm_hp"]');
    return el ? el.value : '';
  };
  RM.setBusy = function (button, busy) {
    if (busy) {
      if (button.disabled) return;
      button.dataset.label = button.innerHTML;
      button.dataset.focus = document.activeElement === button ? '1' : '';
      button.textContent = 'Sending...';
      button.disabled = true;
    } else {
      if (button.dataset.label) button.innerHTML = button.dataset.label;
      button.disabled = false;
      // A disabled button loses the keyboard focus. Give it back when nothing else took it.
      var ae = document.activeElement;
      if (button.dataset.focus && (!ae || ae === document.body || ae === document.documentElement || ae === button)) {
        try { button.focus({ preventScroll: true }); } catch (e) {}
      }
      button.dataset.focus = '';
    }
  };

  /* ---------- Calendly: the widget script loads only when a page asks for it ---------- */
  var calendlyScript = null;
  RM.loadCalendly = function () {
    if (calendlyScript) return calendlyScript;
    calendlyScript = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = 'https://assets.calendly.com/assets/external/widget.js';
      s.async = true;
      s.onload = function () {
        if (window.Calendly && window.Calendly.initInlineWidget) resolve(window.Calendly);
        else reject(new Error('calendly'));
      };
      s.onerror = function () { reject(new Error('calendly')); };
      document.head.appendChild(s);
    });
    return calendlyScript;
  };

  /* ---------- Cloudflare Web Analytics (cookieless). Loads only with a token. ---------- */
  function initAnalytics() {
    var token = String(CFG.cloudflareToken || '').replace(/[^a-zA-Z0-9]/g, '');
    // Not on this PC. Not on the unsubscribe page: its address holds the person's token, and the visit count would send that address.
    if (!token || IS_LOCAL || /\/unsubscribe\//.test(location.pathname)) return;
    var s = document.createElement('script');
    s.defer = true;
    s.src = 'https://static.cloudflareinsights.com/beacon.min.js';
    s.setAttribute('data-cf-beacon', JSON.stringify({ token: token }));
    document.head.appendChild(s);
  }

  /* ---------- One animation loop for the page ----------
     A page script adds a function with RM.onFrame(fn). The loop calls fn(now, dt) on each frame.
     fn returns true while it still moves something. The loop stops when no function returns true
     and the person has done nothing for about a second. It also stops while the tab is hidden.
     A scroll, a pointer move, a key or RM.wake() starts it again. */
  var calm = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  RM.calm = calm;
  RM.ptr = { x: -9999, y: -9999, moved: false, t: -9 };

  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  var fns = [], rafId = 0, lastT = 0, until = 0;
  function tick(now) {
    rafId = 0;
    var dt = clamp((now - lastT) / 1000, 0.001, 0.05), keep = false, i;
    lastT = now;
    for (i = 0; i < fns.length; i++) {
      try { if (fns[i](now, dt) === true) keep = true; }
      catch (e) { fns.splice(i, 1); i--; if (window.console && console.error) console.error(e); }
    }
    RM.ptr.moved = false;   // each function of this frame saw the same value
    // A function of this frame can have asked for the next frame already (RM.wake, RM.onFrame, a focus change).
    if (!rafId && !document.hidden && (keep || now < until)) rafId = requestAnimationFrame(tick);
  }
  RM.wake = function (ms) {
    var now = performance.now();
    until = Math.max(until, now + (ms || 1200));
    if (!rafId && !document.hidden) {
      if (now - lastT > 100) lastT = now - 16;
      rafId = requestAnimationFrame(tick);
    }
  };
  RM.onFrame = function (fn) { fns.push(fn); RM.wake(); };
  RM.loopOn = function () { return !!rafId; };

  ['scroll', 'resize', 'wheel', 'touchstart', 'touchmove', 'pointerdown', 'keydown', 'focusin', 'pageshow'].forEach(function (ev) {
    window.addEventListener(ev, function () { RM.wake(); }, { passive: true });
  });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { if (rafId) cancelAnimationFrame(rafId); rafId = 0; }
    else RM.wake();
  });

  /* ---------- Page shell ---------- */
  function initShell() {
    var docEl = document.documentElement;
    var mn = document.querySelector('[data-mn]');
    // Phone menu: a native details element. It closes after a choice, on Escape, or when focus leaves.
    if (mn) {
      mn.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('nav a')) mn.open = false; });
      mn.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && mn.open) { mn.open = false; mn.querySelector('summary').focus(); }
      });
      mn.addEventListener('focusout', function (e) { if (e.relatedTarget && !mn.contains(e.relatedTarget)) mn.open = false; });
    }

    // The pages with motion have data-rm on their root: homepage, "one last step", "you're booked".
    var root = document.querySelector('[data-rm]');
    if (!root) { window.RM_UP = true; return; }

    // The head of these pages adds the class "go" before the first paint (window.RM_GO says it ran).
    // If it took the class away again (this script came late), the page stays in its finished state.
    var moving = !calm && (window.RM_GO ? docEl.classList.contains('go') : true);
    if (moving) docEl.classList.add('go');
    RM.moving = moving;

    // Reveal on view: headline words rise, rows fade up.
    var ios = Array.prototype.slice.call(root.querySelectorAll('[data-io]'));
    var io = null, allIn = false;
    function showAll() { allIn = true; ios.forEach(function (el) { el.classList.add('in'); }); }
    if ('IntersectionObserver' in window && moving) {
      io = new IntersectionObserver(function (es) {
        es.forEach(function (e) {
          if (!e.isIntersecting) return;
          // The design rule: a block comes in when 12% of it shows. A block much higher than the window
          // (a phone held sideways) can never show 12% of itself: it also comes in when it fills 30% of the window.
          var rootH = e.rootBounds ? e.rootBounds.height : window.innerHeight;
          if (e.intersectionRatio >= 0.1199 || e.intersectionRect.height >= rootH * 0.3) { e.target.classList.add('in'); io.unobserve(e.target); }
        });
      }, { rootMargin: '0px 0px -48px 0px', threshold: [0, 0.01, 0.02, 0.04, 0.08, 0.12] });
      ios.forEach(function (el) { io.observe(el); });
    } else showAll();
    window.RM_UP = true;

    var ptr = RM.ptr;
    window.addEventListener('mousemove', function (e) {
      ptr.x = e.clientX; ptr.y = e.clientY; ptr.moved = true; ptr.t = performance.now(); RM.wake();
    }, { passive: true });
    root.addEventListener('mouseleave', function () { ptr.x = ptr.y = -9999; ptr.moved = true; RM.wake(); });

    // Magnetic buttons: the fill floods in from the point where the cursor enters.
    var mags = moving ? Array.prototype.slice.call(root.querySelectorAll('.mg')) : [];
    mags.forEach(function (b) {
      function put(e) {
        var fl = b.querySelector('.fl');
        if (!fl) return;
        var r = b.getBoundingClientRect();
        fl.style.left = (e.clientX - r.left) + 'px'; fl.style.top = (e.clientY - r.top) + 'px';
      }
      b.addEventListener('mouseenter', function (e) { put(e); b.classList.add('on'); });
      b.addEventListener('mouseleave', function (e) { put(e); b.classList.remove('on'); b.style.transform = ''; b._tx = b._ty = 0; });
    });

    // Scroll progress bar, and the glass nav that hides on a fast scroll down and returns on scroll up.
    var nav = root.querySelector('[data-nav]'), bar = root.querySelector('[data-pg]');
    if (nav) nav.addEventListener('focusin', function () { nav.classList.remove('hi'); });
    // A jump (a link to a place on this page, or an address that ends in #...) is no scroll by hand. The place
    // stops below the nav bar (scroll-padding-top in site.css), so the bar stays in view.
    var jumpT = window.location.hash ? performance.now() + 1500 : 0;
    function jumped() { jumpT = performance.now() + 500; if (nav) nav.classList.remove('hi'); }
    window.addEventListener('hashchange', jumped);
    document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('a[href^="#"]')) jumped(); });
    var prevTop = root.getBoundingClientRect().top;
    RM.onFrame(function (now, dt) {
      var vh = window.innerHeight, rr = root.getBoundingClientRect();
      var v = (prevTop - rr.top) / dt, sc = -rr.top;
      prevTop = rr.top;
      // A page with no room to scroll, or one scrolled to its end, shows everything.
      if (!allIn && (rr.height <= vh + 2 || sc >= rr.height - vh - 8)) showAll();
      if (bar) bar.style.transform = 'scaleX(' + (rr.height > vh + 2 ? clamp(sc / (rr.height - vh), 0, 1) : 0) + ')';
      if (nav && moving && !(mn && mn.open) && !nav.contains(document.activeElement)) {
        if (v > 700 && sc > 500) { if (now > jumpT) nav.classList.add('hi'); }
        else if (v < -80 || sc < 300) nav.classList.remove('hi');
      }
      if (ptr.moved) {
        // Only the button nearest to the mouse follows it, 10px at most: two buttons side by side stand 12px apart.
        var best = null, bestD = Infinity;
        var at = mags.map(function (b) {
          var r = b.getBoundingClientRect();
          var dx = ptr.x - (r.left + r.width / 2 - (b._tx || 0)), dy = ptr.y - (r.top + r.height / 2 - (b._ty || 0));
          var ox = Math.max(0, Math.abs(dx) - r.width / 2), oy = Math.max(0, Math.abs(dy) - r.height / 2), d = ox * ox + oy * oy;
          if (ox < 44 && oy < 44 && d < bestD) { best = b; bestD = d; }
          return [dx, dy];
        });
        mags.forEach(function (b, i) {
          var near = b === best;
          b._tx = near ? clamp(at[i][0] * 0.22, -10, 10) : 0; b._ty = near ? clamp(at[i][1] * 0.3, -10, 10) : 0;
          b.style.transform = near ? 'translate3d(' + b._tx + 'px,' + b._ty + 'px,0)' : '';
        });
      }
      return false;
    });
  }

  /* ---------- Custom mouse cursor ----------
     Two files of their own, loaded after the page and only where a mouse is the main input. A phone never
     loads them. Without them, or with a fault in them, the system cursor stays.
     A page with <html data-cursor="off"> keeps the system cursor. */
  function initCursor() {
    if (calm || !window.matchMedia || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    if (document.documentElement.getAttribute('data-cursor') === 'off') return;
    function load() {
      var l = document.createElement('link');
      l.rel = 'stylesheet';
      l.href = '/assets/css/v2/cursor.css';
      l.onload = function () {
        var s = document.createElement('script');
        s.src = '/assets/js/v2/cursor.js';
        document.head.appendChild(s);
      };
      document.head.appendChild(l);
    }
    if (document.readyState === 'complete') load();
    else window.addEventListener('load', load);
  }

  function init() {
    initShell();
    initAnalytics();
    initCursor();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
