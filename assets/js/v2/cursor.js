/* Custom mouse cursor, with cursor.css. It needs core.js (RM.onFrame, RM.wake) and can load at any time after it.
   The mark on the pointer is a cursor picture. The browser draws it, so it cannot lag or freeze while the
   page is busy, and it says all that a person needs. This script switches the pictures on after a mouse
   moved. It adds only one extra: a small glass that follows the mark while it moves. The glass goes away
   over something to click, over a field, over the pictures made of dots and when the mouse rests.
   The system cursor stays for touch and for a pen, with reduced motion, forced colours and "more contrast",
   and on a page with <html data-cursor="off">. If anything here fails, the system cursor is back. */
(function () {
  'use strict';
  var RM = window.RM, docEl = document.documentElement;
  if (!RM || !RM.onFrame || RM.cursor || !window.PointerEvent || !window.matchMedia) return;
  if (docEl.getAttribute('data-cursor') === 'off') return;

  var TAU = 0.06;                     // seconds: how fast the glass closes the gap to the pointer
  var JUMP = 300;                     // px: after a longer step the glass is at the pointer at once
  var REST = 400;                     // ms after the last move, then the glass fades: it must not lie on words
  var LOOK = 400;                     // ms from one look at the window and at the element under the pointer to the next
  var el = null, glass = null;
  var x = 0, y = 0, gx = 0, gy = 0;   // pointer, glass
  var mx = 0, my = 0, mt = -1e9;      // where and when the present stretch of movement began
  var moveT = -1e9;                   // the time of the last move that counts
  var vw = 1e9, vh = 1e9;             // the window without its scrollbars. Only frame() reads it.
  var lookT = -1e9;                   // the time of the last look
  var live = false;                   // the custom cursor is in use
  var dead = false;                   // switched off for this page view
  var jump = true;                    // the next placement of the glass is at the pointer
  var stale = false;                  // the page moved under the pointer
  var away = false;                   // the pointer is out of the window or in a frame, or a drag runs
  var under = '', dots = false;       // from the element under the pointer: the state, and "a picture made of dots"
  var on = null, quiet = false;       // what the element shows now

  // The custom cursor is only for a person whose main input is a mouse, and who did not ask the
  // system for less motion, forced colours or more contrast.
  var mq = ['(hover: hover) and (pointer: fine)', '(prefers-reduced-motion: reduce)', '(forced-colors: active)', '(prefers-contrast: more)']
    .map(function (q) { return window.matchMedia(q); });
  function allowed() { return mq[0].matches && !mq[1].matches && !mq[2].matches && !mq[3].matches; }

  // The state comes from the styles: cursor.css decides the picture, and this reads which one it is. So the
  // two cannot differ, and the list of controls is in one place. It reads a style, not the layout.
  function look(t) {
    var c = t && t.nodeType === 1 ? window.getComputedStyle(t).cursor : '';
    under = /pointer$/.test(c) ? 'link' : c === 'text' ? 'text' : /url\(/.test(c) ? '' : 'off';
    dots = /16 16, auto$/.test(c);    // the white lens has another hot spot than the plain mark
  }

  function build() {
    el = document.createElement('div');
    el.className = 'cur';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = '<i data-cur="ring"><b></b></i>';
    glass = el.firstChild;
    document.body.appendChild(el);
    RM.onFrame(frame);
  }
  function place() { glass.style.transform = 'translate3d(' + gx.toFixed(1) + 'px,' + gy.toFixed(1) + 'px,0)'; }

  // Keeps the new place of the pointer. A move counts when the mouse goes 6px in about half a second,
  // because a hand that trembles is a hand at rest.
  function at(e) {
    var t = performance.now();
    if (Math.hypot(e.clientX - x, e.clientY - y) > JUMP) jump = true;
    if (t - mt > 550) { mx = x; my = y; mt = t; }
    x = e.clientX; y = e.clientY;
    if (Math.hypot(x - mx, y - my) >= 6) { mx = x; my = y; mt = moveT = t; }
  }
  // Writes the state on the element.
  function show() {
    var st = away || x < 0 || y < 0 || x >= vw || y >= vh ? 'off' : under;   // "off" also over a scrollbar, and in a drag out of the window
    if (st !== on) { on = st; el.setAttribute('data-on', st); }
    // No glass here. A scroll can put plain page under a still mouse, so only a new move brings the glass back.
    if (st || dots) { moveT = -1e9; hush(true); }
    if (st === 'off' || st === 'text') jump = true;        // the glass comes back at the pointer, it does not fly in
    else if (jump) { jump = false; gx = x; gy = y; place(); }
  }
  function hush(is) { if (is !== quiet) { quiet = is; if (is) el.setAttribute('data-quiet', '1'); else el.removeAttribute('data-quiet'); } }
  function setDown(is) { if (el) { if (is) el.setAttribute('data-down', '1'); else el.removeAttribute('data-down'); } }

  function start() {
    if (!el) build();
    live = jump = true; on = null;
    docEl.classList.add('cur-on');
  }
  // The system cursor is back until a mouse moves again: a finger or a pen took over, a system setting
  // changed, or the page goes away (it can come back from memory as it was).
  function pause() {
    live = false;
    docEl.classList.remove('cur-on');
    setDown(false);
    if (el) { on = 'off'; el.setAttribute('data-on', on); }
  }
  function off() {
    dead = true; live = false;
    docEl.classList.remove('cur-on');
    if (el && el.parentNode) el.parentNode.removeChild(el);
  }

  // One frame of the page loop. It returns true while the glass has something to do. It never calls RM.wake.
  function frame(now, dt) {
    if (!live) return false;
    try {
      // The window can change its size, and a control can come or go under the pointer, with no event.
      if (now - lookT > LOOK) { lookT = now; vw = docEl.clientWidth; vh = docEl.clientHeight; stale = true; }
      if (stale) { stale = false; if (!away) look(document.elementFromPoint(x, y)); show(); }
      if (on === 'off' || on === 'text') return false;
      var gap = Math.abs(x - gx) + Math.abs(y - gy), k = 1 - Math.exp(-dt / TAU);   // the same feel at each frame rate, and no overshoot
      if (gap > 0) { gx = gap < 0.2 ? x : gx + (x - gx) * k; gy = gap < 0.2 ? y : gy + (y - gy) * k; place(); }
      var rest = now - moveT > REST;
      hush(rest);
      return gap > 0 || !rest;
    } catch (err) { off(); return false; }
  }

  function onMove(e) {
    if (e.pointerType !== 'mouse') { if (live) pause(); return; }
    if (!live) { if (!document.body || !allowed()) return; start(); onOver(e); }
    away = false;
    if (!(e.buttons & 1)) setDown(false);   // a menu of the system, or a frame, can keep the release for itself
    at(e); show(); RM.wake(250);
  }
  function onOver(e) {
    if (!live || e.pointerType !== 'mouse') return;
    // In a frame and out of the window this page gets no moves. So the place that it knows is out of date, and
    // the way from there to here is not a move.
    if (away) { x = e.clientX; y = e.clientY; mt = -1e9; }
    away = /^(IFRAME|OBJECT|EMBED)$/.test(e.target.tagName);
    el.toggleAttribute('data-frame', away);   // first: it changes the style that look() reads
    look(e.target);
    at(e); show(); RM.wake(250);
  }
  function onOut(e) {                 // with no related target the pointer left the window
    if (live && e.pointerType === 'mouse' && !e.relatedTarget) { away = true; setDown(false); show(); }
  }
  function onDown(e) {
    if (e.pointerType !== 'mouse') { if (live) pause(); } else if (live && e.button === 0) setDown(true);
  }
  function onUp() { setDown(false); }
  function onDrag() { if (live) { away = true; setDown(false); show(); } }
  function onScroll() { if (live) { stale = true; RM.wake(250); } }

  // A fault in a handler turns the custom cursor off. It makes no error of its own.
  function safe(fn) { return function (e) { if (dead) return; try { fn(e); } catch (err) { off(); } }; }
  [['pointermove', onMove], ['pointerover', onOver], ['pointerout', onOut], ['pointerdown', onDown], ['pointerup', onUp],
    ['pointercancel', onUp], ['dragstart', onDrag], ['scroll', onScroll]]
    .forEach(function (p) { document.addEventListener(p[0], safe(p[1]), { passive: true, capture: true }); });
  window.addEventListener('blur', safe(onUp));
  window.addEventListener('pagehide', safe(pause));
  window.addEventListener('resize', safe(function () { lookT = -1e9; }));   // the next frame reads the size again
  mq.forEach(function (m) {
    var fn = safe(function () { if (live && !allowed()) pause(); });
    if (m.addEventListener) m.addEventListener('change', fn); else if (m.addListener) m.addListener(fn);
  });

  // mode "image": the browser draws the mark. off() gives the system cursor back for good.
  RM.cursor = { mode: 'image', off: off };
})();
