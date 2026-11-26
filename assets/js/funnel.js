/* Hero funnel: a halftone funnel (rim, cone, stem, drip blob) drawn as dots.
   Dots near the pointer swell and push away, then spring back. A drop falls from
   the spout into the blob, faster while the pointer is on the funnel.
   Reduced motion: drawn once, no loop. The loop pauses when the funnel is off-screen.
   If anything fails, the static image under the canvas stays visible. */
(function () {
  'use strict';

  var W = 520, H = 680, SP = 8;          // drawing space and dot spacing
  var RADIUS = 80;                       // pointer reach
  var SPRING = 0.07, DAMPING = 0.8;
  var DOT = '#1E3A2F';

  function shape(x, y) {
    // Funnel outline in the 1000 x 1300 space of the source image
    var X = x / 0.52, Y = y / 0.52, cx = 500;
    if (Y >= 70 && Y <= 190) return [Math.abs(X - cx) <= 470, 0.95 - 0.25 * ((Y - 70) / 120), false];           // rim
    if (Y > 190 && Y <= 780) { var p = (Y - 190) / 590; return [Math.abs(X - cx) <= 470 - 385 * p, 0.55 - 0.33 * p, false]; } // cone
    if (Y > 780 && Y <= 1110) { var q = (Y - 780) / 330; return [Math.abs(X - cx) <= 85 - 15 * q, 0.24 + 0.06 * q, false]; }  // stem
    if (Math.pow(X - cx, 2) + Math.pow(Y - 1205, 2) <= 48 * 48) return [true, 0.85, true];                        // drip blob
    return [false, 0, false];
  }

  function buildDots() {
    var dots = [];
    for (var y = 0; y < H; y += SP) {
      var off = (Math.round(y / SP) % 2) ? SP / 2 : 0;
      for (var x = 0; x < W; x += SP) {
        var r = shape(x + off, y);
        if (r[0]) dots.push({ x: x + off, y: y, r: Math.max(0.8, r[1] * SP * 0.55), ox: 0, oy: 0, vx: 0, vy: 0, s: 1, blob: r[2] });
      }
    }
    return dots;
  }

  function init(box) {
    var canvas = box.querySelector('canvas');
    var img = box.querySelector('img');
    if (!canvas || !canvas.getContext) return;
    var ctx = canvas.getContext('2d');
    if (!ctx) return;

    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    var dots = buildDots();
    var drips = [];
    var mouse = { x: -999, y: -999, inside: false };
    var tick = 0, pulse = 0, raf = 0, visible = true;
    var mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    var reduce = !!(mq && mq.matches);

    function frame() {
      raf = 0;
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = DOT;
      tick++;
      if (!reduce && tick % (mouse.inside ? 14 : 60) === 0) {
        drips.push({ x: 260 + (Math.random() * 24 - 12), y: 578, vy: 0.4 });
      }
      pulse *= 0.9;

      ctx.beginPath();
      for (var i = 0; i < dots.length; i++) {
        var d = dots[i], tgt = 1;
        if (mouse.inside) {
          var dx = d.x + d.ox - mouse.x, dy = d.y + d.oy - mouse.y;
          var dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < RADIUS && dist > 0.01) {
            var f = 1 - dist / RADIUS;
            d.vx += dx / dist * f * 1.6;
            d.vy += dy / dist * f * 1.6;
            tgt = 1 + f * 1.3;                 // swells up to 2.3x
          }
        }
        if (d.blob) tgt += pulse * 0.6;
        d.vx += -d.ox * SPRING; d.vy += -d.oy * SPRING;
        d.vx *= DAMPING; d.vy *= DAMPING;
        d.ox += d.vx; d.oy += d.vy;
        d.s += (tgt - d.s) * 0.2;
        var px = d.x + d.ox, py = d.y + d.oy, pr = d.r * d.s;
        ctx.moveTo(px + pr, py);
        ctx.arc(px, py, pr, 0, 6.2832);
      }
      for (var j = drips.length - 1; j >= 0; j--) {
        var p = drips[j];
        p.vy += 0.12; p.y += p.vy;
        ctx.moveTo(p.x + 2.6, p.y);
        ctx.arc(p.x, p.y, 2.6, 0, 6.2832);
        if (p.y >= 604) { drips.splice(j, 1); pulse = 1; }
      }
      ctx.fill();

      if (!reduce && visible) raf = requestAnimationFrame(frame);
    }

    function start() { if (!raf && !reduce && visible) raf = requestAnimationFrame(frame); }
    function stop() { if (raf) { cancelAnimationFrame(raf); raf = 0; } }

    function point(e) {
      if (reduce) return;
      var r = canvas.getBoundingClientRect();
      if (!r.width || !r.height) return;
      mouse.x = (e.clientX - r.left) * (W / r.width);
      mouse.y = (e.clientY - r.top) * (H / r.height);
      mouse.inside = true;
    }
    function leave() { mouse.inside = false; }

    canvas.addEventListener('pointermove', point);
    canvas.addEventListener('pointerdown', point);
    canvas.addEventListener('pointerleave', leave);
    canvas.addEventListener('pointercancel', leave);
    canvas.addEventListener('pointerup', function (e) { if (e.pointerType !== 'mouse') leave(); });

    // Draw once, then swap the static image for the canvas
    frame();
    canvas.hidden = false;
    if (img) img.style.visibility = 'hidden';

    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        visible = entries[entries.length - 1].isIntersecting;
        if (visible) start(); else stop();
      }).observe(canvas);
    }
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) stop(); else start();
    });
    if (mq) {
      var onChange = function () {
        reduce = mq.matches;
        if (reduce) { stop(); mouse.inside = false; drips.length = 0; } else start();
      };
      if (mq.addEventListener) mq.addEventListener('change', onChange);
      else if (mq.addListener) mq.addListener(onChange);
    }
    start();
  }

  function boot() {
    var boxes = document.querySelectorAll('.funnel');
    for (var i = 0; i < boxes.length; i++) {
      try { init(boxes[i]); } catch (e) { /* static image stays */ }
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
