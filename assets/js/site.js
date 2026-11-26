/* ronmeasures.com shared script: source tags, the Apps Script call, events,
   the waitlist form, the lazy Calendly widget and Cloudflare Web Analytics. */
(function () {
  'use strict';

  var CFG = window.RM_CONFIG || {};
  var RM = (window.RM = window.RM || {});
  var IS_LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);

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
  if (urlId) store.set('rm_id', urlId);

  RM.urlId = urlId;
  RM.getId = function () { return store.get('rm_id') || ''; };
  RM.setId = function (id) { id = cleanId(id); if (id) store.set('rm_id', id); };
  RM.sources = function () {
    return { src: store.get('rm_last_src') || '', firstSrc: store.get('rm_first_src') || '' };
  };

  /* ---------- Apps Script call ----------
     text/plain keeps the request "simple", so the browser sends no CORS preflight. */
  RM.send = function (payload, opts) {
    opts = opts || {};
    var url = CFG.appsScriptUrl;
    if (!url) {
      if (IS_LOCAL) {
        // Local preview only: no backend yet, so answer like the real one would.
        if (window.console) console.info('[preview] would send', payload);
        return new Promise(function (resolve) {
          setTimeout(function () {
            if (payload.action === 'unsubscribe') {
              resolve(payload.token === 'bad' ? { ok: false, error: 'invalid_token' } : { ok: true, email: 'you@project.xyz' });
            } else {
              resolve({ ok: true, id: 'preview' });
            }
          }, 500);
        });
      }
      return Promise.reject(new Error('no_backend'));
    }
    var ctrl = window.AbortController ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 25000) : null;
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
      redirect: 'follow',
      keepalive: !!opts.keepalive,
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (r) {
      if (timer) clearTimeout(timer);
      return r.json();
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
  // Events that should count once per browser
  RM.eventOnce = function (name) {
    var key = 'rm_ev_' + name;
    if (store.get(key)) return;
    store.set(key, '1');
    RM.event(name);
  };

  /* ---------- Form helpers ---------- */
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  RM.validEmail = function (v) { return EMAIL_RE.test(String(v || '').trim()) && String(v).trim().length <= 254; };

  function setFieldError(input, message) {
    var err = document.getElementById(input.id + '-error');
    if (message) {
      input.setAttribute('aria-invalid', 'true');
      if (err) { err.textContent = message; err.hidden = false; }
    } else {
      input.removeAttribute('aria-invalid');
      if (err) { err.textContent = ''; err.hidden = true; }
    }
  }

  // Validates the first name and email inputs of a form. Returns the values, or null.
  RM.readForm = function (form) {
    var nameEl = form.querySelector('[name="firstName"]');
    var emailEl = form.querySelector('[name="email"]');
    var hpEl = form.querySelector('[name="rm_hp"]');
    // Same cleaning as the backend, so the name on the page matches the name in the Sheet
    var firstName = nameEl.value.trim().replace(/\s+/g, ' ').replace(/^[=+\-@'\s]+/, '').slice(0, 60).trim();
    var email = emailEl.value.trim();
    var bad = null;
    if (!firstName) { setFieldError(nameEl, 'Add your first name'); bad = bad || nameEl; } else setFieldError(nameEl, '');
    if (!RM.validEmail(email)) { setFieldError(emailEl, 'Check your email address'); bad = bad || emailEl; } else setFieldError(emailEl, '');
    if (bad) { bad.focus(); return null; }
    return { firstName: firstName, email: email, honeypot: hpEl ? hpEl.value : '' };
  };

  RM.setBusy = function (button, busy) {
    if (busy) {
      button.dataset.label = button.innerHTML;
      button.textContent = 'Sending...';
      button.disabled = true;
    } else {
      if (button.dataset.label) button.innerHTML = button.dataset.label;
      button.disabled = false;
    }
  };

  RM.showFormError = function (form, show) {
    var box = form.querySelector('.form__error');
    if (box) box.hidden = !show;
  };

  /* ---------- Homepage waitlist form ---------- */
  function initWaitlist() {
    var form = document.getElementById('waitlist-form');
    if (!form) return;
    var block = document.getElementById('waitlist-block');
    var status = document.getElementById('waitlist-status');
    var button = form.querySelector('button[type="submit"]');

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (button.disabled) return;
      RM.showFormError(form, false);
      var v = RM.readForm(form);
      if (!v) return;
      var s = RM.sources();
      RM.setBusy(button, true);
      RM.send({
        action: 'signup', firstName: v.firstName, email: v.email, page: 'home',
        src: s.src, firstSrc: s.firstSrc, honeypot: v.honeypot
      }).then(function (res) {
        if (!res || !res.ok) throw new Error((res && res.error) || 'failed');
        if (res.id) RM.setId(res.id);
        document.getElementById('waitlist-name').textContent = v.firstName;
        RM.setBusy(button, false);
        block.hidden = true;
        status.hidden = false;
        status.focus();
      }).catch(function (err) {
        RM.setBusy(button, false);
        if (err && err.message === 'invalid_email') {
          var emailEl = form.querySelector('[name="email"]');
          setFieldError(emailEl, 'Check your email address');
          emailEl.focus();
        } else {
          RM.showFormError(form, true);
        }
      });
    });
  }

  /* ---------- Calendly: load only when its section scrolls into view ---------- */
  var calendlyScript = null;
  function loadCalendlyScript() {
    if (calendlyScript) return calendlyScript;
    calendlyScript = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = 'https://assets.calendly.com/assets/external/widget.js';
      s.async = true;
      s.onload = resolve;
      s.onerror = reject;
      document.head.appendChild(s);
    });
    return calendlyScript;
  }
  function mountCalendly(el) {
    if (el.dataset.state) return;
    el.dataset.state = 'loading';
    RM.event('calendly_viewed');
    loadCalendlyScript().then(function () {
      if (!window.Calendly || !window.Calendly.initInlineWidget) throw new Error('calendly');
      el.textContent = '';
      el.classList.add('is-loaded');
      window.Calendly.initInlineWidget({ url: CFG.calendlyUrl, parentElement: el });
      el.dataset.state = 'loaded';
    }).catch(function () {
      el.dataset.state = 'failed'; // the plain booking link inside stays visible
    });
  }
  RM.watchCalendly = function (el) {
    if (!el || el.dataset.watched) return;
    el.dataset.watched = '1';
    if (!('IntersectionObserver' in window)) { mountCalendly(el); return; }
    var io = new IntersectionObserver(function (entries) {
      for (var i = 0; i < entries.length; i++) {
        if (entries[i].isIntersecting) { io.disconnect(); mountCalendly(el); break; }
      }
    }, { rootMargin: '200px 0px' });
    io.observe(el);
  };

  /* ---------- Cloudflare Web Analytics (cookieless). Loads only with a token. ---------- */
  function initAnalytics() {
    var token = String(CFG.cloudflareToken || '').replace(/[^a-zA-Z0-9]/g, '');
    if (!token || IS_LOCAL) return;
    var s = document.createElement('script');
    s.defer = true;
    s.src = 'https://static.cloudflareinsights.com/beacon.min.js';
    s.setAttribute('data-cf-beacon', JSON.stringify({ token: token }));
    document.head.appendChild(s);
  }

  function init() {
    initWaitlist();
    var widgets = document.querySelectorAll('.calendly[data-auto]');
    for (var i = 0; i < widgets.length; i++) RM.watchCalendly(widgets[i]);
    initAnalytics();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
