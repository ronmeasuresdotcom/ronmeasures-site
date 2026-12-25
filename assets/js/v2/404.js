/* ronmeasures.com v2: the error 404 page. Loads after core.js.
   The number 404 is drawn in the page as SVG dots, so the picture stands without this script.
   With motion on, a canvas takes over from the SVG: the dots fall into place, a drop falls
   from the gap in the zero, and the dots move away from the cursor. The SVG stays in the page
   under the canvas, clear (404.css), so that a screen reader still finds the picture.
   The lens over the gap is a button: it plugs the leak, or opens it again. */
(function () {
  'use strict';

  function init() {
    const RM = window.RM || null;
    const root = document.querySelector('[data-nf]');
    if (!root) return;
    const $ = (s) => root.querySelector(s);
    const svg = $('[data-dots]'), cv = $('[data-cv]'), plug = $('[data-plug]');
    if (!svg || !cv || !plug) return;
    const word = $('[data-w]'), live = $('[data-live]');
    // The canvas draws in the units of the SVG (920 by 384). CX is the middle of the gap, BOT is the foot of the zero.
    const CX = +svg.getAttribute('data-cx'), BOT = +svg.getAttribute('data-bot'), W = 920, H = 384;
    let shut = false, tShut = 0, drops = [], grow = 0;

    // The lens over the gap is a button: it plugs the leak, or opens it again.
    plug.addEventListener('click', () => {
      shut = !shut; tShut = 0;
      plug.setAttribute('aria-pressed', String(shut));
      root.classList.toggle('shut', shut);
      if (word) word.textContent = shut ? 'fixed' : 'found';
      if (live) live.textContent = shut ? 'Leak plugged.' : 'Leak open.';
      if (RM) RM.wake();          // a click from a screen reader sends no pointer or key event
    });

    const x = RM && !RM.calm && cv.getContext ? cv.getContext('2d') : null;
    if (!x) return;               // Reduced motion or no canvas: the drawn dots stay, and the button still works.
    root.classList.add('live');   // the canvas takes over from the SVG

    // Each dot takes its place and its size from the SVG. The colours are those of the SVG dots.
    // "pl" marks the dots of the plug. d is the wait before a dot falls: the middle goes first.
    const INK = '#070F1F', BLUE = '#0F3A8A', AQUA = '#2EC4D6';
    const dots = Array.prototype.map.call(svg.querySelectorAll('[data-d] circle'), (c, i) => {
      const hx = +c.getAttribute('cx'), k = c.getAttribute('class');
      return { hx, hy: +c.getAttribute('cy'), r: +c.getAttribute('r'), pl: k === 'pl', col: k === 'b' || k === 'pl' ? BLUE : INK, ox: 0, oy: 0, d: Math.abs(hx - CX) / W * 0.5 + ((i * 7919) % 97) / 97 * 0.3 };
    });

    // The cursor in the units of the canvas. core.js follows the mouse only on pages with data-rm,
    // so this page does it here. A finger does not push the dots.
    const m = { x: -999, y: -999 };
    root.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      const r = cv.getBoundingClientRect();
      if (!r.width || !r.height) return;
      m.x = (e.clientX - r.left) / r.width * W; m.y = (e.clientY - r.top) / r.height * H;
      RM.wake();                  // the loop can be at rest when the leak is plugged
    }, { passive: true });
    root.addEventListener('pointerleave', () => { m.x = m.y = -999; RM.wake(); });

    const out = (t) => 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);
    // The fall ends when the last dot is in its place: its wait, plus 0.9 s.
    const END = dots.reduce((a, p) => Math.max(a, p.d), 0) + 0.9;
    // When the browser first showed content of this page (ms), or -1 while its list has no such paint.
    const painted = () => {
      try {
        const q = performance.getEntriesByType('paint').filter((p) => p.name === 'first-contentful-paint')[0];
        return q ? q.startTime : -1;
      } catch (err) { return -1; }
    };
    // t1: the time of the first frame of this canvas. ask: the question below is still open.
    let T = 0, t1 = -1, ask = true;
    // Draws one frame. Returns true while something still moves.
    const draw = (dt) => {
      // The script can start late (a slow network, a slow phone). Then the visitor has seen the drawn dots,
      // and they must not go away and fall in again: the canvas shows each dot in its place, with no fall.
      // The visitor has seen them when the first paint of content started before the first frame of this
      // canvas (less 4 ms: a browser can round the time of a paint down). The browser lists a paint a moment
      // after it shows, so the first frames of the fall ask again.
      if (ask) {
        if (t1 < 0) t1 = performance.now();
        const at = painted();
        if (at >= 0) { ask = false; if (at < t1 - 4) { T = Math.max(T, END); if (!shut) tShut = Math.max(tShut, END); } }
        else if (T > 0.25) ask = false;         // no answer in the first 0.25 s: the fall goes on
      }
      const box = cv.getBoundingClientRect();
      if (box.bottom <= 0 || box.top >= window.innerHeight) return false;   // the canvas is off the screen: no work
      const dpr = Math.min(2, window.devicePixelRatio || 1), cw = Math.round(cv.offsetWidth * dpr), ch = Math.round(cv.offsetHeight * dpr);
      if (!cw || !ch) return false;
      T += dt; tShut += dt;
      if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; }
      const s = cw / W; x.setTransform(s, 0, 0, s, 0, 0); x.clearRect(0, 0, W, H);
      const f = Math.min(1, dt * 9);
      let busy = !shut;           // an open leak drips without end
      dots.forEach((p) => {
        let r = p.r, a = 1, y0 = 0;
        if (p.pl) {
          const g = shut ? out(tShut / 0.4 - (BOT - p.hy) / 120) : 1 - out(tShut / 0.3);
          r *= g; if (!shut && T < 1) r = 0;
          if (shut && g < 1) busy = true;       // the plug still grows
        } else {
          const t = out((T - p.d) / 0.9); y0 = -90 * (1 - t); a = t;
          if (t < 1) busy = true;               // this dot still falls into place
        }
        const dx = p.hx - m.x, dy = p.hy - m.y, d = Math.sqrt(dx * dx + dy * dy) || 1, k = d < 84 ? Math.pow(1 - d / 84, 2) * 30 : 0;
        const tx = dx / d * k, ty = dy / d * k;
        p.ox += (tx - p.ox) * f; p.oy += (ty - p.oy) * f;
        if (Math.abs(tx - p.ox) > 0.02 || Math.abs(ty - p.oy) > 0.02) busy = true;   // on its way from the cursor, or back
        if (r < 0.2 || a < 0.02) return;
        x.globalAlpha = a; x.fillStyle = p.col; x.beginPath(); x.arc(p.hx + p.ox, p.hy + p.oy + y0, r, 0, 6.2832); x.fill();
      });
      // The leak: a drop grows in the gap, lets go and falls.
      x.fillStyle = AQUA;
      if (!shut && T > 1.1) {
        grow += dt / 0.62; const g = Math.min(1, grow);
        x.globalAlpha = 1; x.beginPath(); x.arc(CX, BOT - 50, 1.5 + 5.5 * g, 0, 6.2832); x.fill();
        if (grow >= 1) { grow = 0; drops.push(0); }
      }
      drops = drops.map((t) => t + dt).filter((t) => t < 1.05);
      drops.forEach((t) => { const y = BOT - 50 + 118 * t * t; x.globalAlpha = Math.max(0, Math.min(1, (1.05 - t) / 0.25)); x.beginPath(); x.arc(CX, y, 7 - 2 * t, 0, 6.2832); x.fill(); });
      x.globalAlpha = 1;
      return busy || drops.length > 0;
    };
    // One function in the page loop of core.js. With the leak plugged and each dot at rest it returns
    // false, and the loop stops until the next scroll, key, click or pointer move.
    RM.onFrame((now, dt) => {
      try { return draw(dt); }
      catch (e) {
        // The canvas failed: empty it, and the SVG dots come back. core.js logs the error and drops this function.
        root.classList.remove('live'); cv.width = 0;
        throw e;
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
