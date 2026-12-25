/* ronmeasures.com v2: the homepage script. It loads after config.js and core.js.
   core.js does the page shell (the "go" class, reveal on view, the mouse position, magnetic
   buttons, the progress bar, the nav, the phone menu) and owns the one animation loop.
   This file adds the parts that only the homepage has:
   - the word rotator in the hero line
   - the light that follows the cursor on cards, and the tilt of the service cards
   - the six pain cards that orbit one point
   - the paragraph that lights up word by word
   - the dot cloud: plain WebGL, five shapes, a glass lens on the leak, a small shape above each step on a phone
   - the newsletter form
   The number roll in the hero is CSS only: it runs when core.js adds the class "in".
   Each size, speed and threshold comes from the approved design reference. Do not round them. */
(function () {
  'use strict';

  const RM = window.RM;
  if (!RM || !RM.onFrame) return;

  const start = () => {
    const root = document.querySelector('[data-rm]');
    if (!root) return;
    const win = window, doc = document;
    // Reduced motion, or a page that stays in its finished state (the "go" class is off):
    // no spin, no drift, no easing. The dot cloud still shows each shape, held still.
    const calm = !!RM.calm || !RM.moving;
    const m = RM.ptr;   // the mouse position that core.js keeps (x is -9999 when the mouse left the page)
    const $ = (s) => root.querySelector(s);
    const $$ = (s) => Array.prototype.slice.call(root.querySelectorAll(s));
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const lerp = (a, b, t) => a + (b - a) * t;
    const ease = (t) => t * t * (3 - 2 * t);

    // Spotlight cards: a soft light follows the cursor. Service cards also lean toward it (no overshoot).
    if (!calm) $$('[data-tilt]').forEach((c) => {
      c.addEventListener('mousemove', (e) => {
        const r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height, t = +c.getAttribute('data-tilt') || 0;
        c.style.setProperty('--mx', (x * 100).toFixed(1) + '%'); c.style.setProperty('--my', (y * 100).toFixed(1) + '%'); c.classList.add('sp');
        if (t) c.style.transform = 'perspective(900px) rotateX(' + ((0.5 - y) * t).toFixed(2) + 'deg) rotateY(' + ((x - 0.5) * t).toFixed(2) + 'deg)';
      });
      c.addEventListener('mouseleave', () => { c.style.transform = ''; c.classList.remove('sp'); });
    });

    // Newsletter form: it checks the two fields, then sends the sign-up. On localhost core.js answers from its mock.
    const nl = $('[data-nl]');
    if (nl) {
      const nameIn = $('#nl-name'), emailIn = $('#nl-email');
      const btn = nl.querySelector('button[type="submit"]'), fail = nl.querySelector('[data-fail]');
      nl.addEventListener('submit', (e) => {
        e.preventDefault();
        if (btn.disabled) return;   // a request is on its way
        if (fail) fail.hidden = true;
        // The same cleaning as the backend, so the name on the page matches the name in the Sheet
        const first = RM.cleanName(nameIn.value), email = emailIn.value.trim();
        const bad = [RM.check(nameIn, first.length > 0) ? null : nameIn, RM.check(emailIn, RM.validEmail(email)) ? null : emailIn].filter(Boolean);
        if (bad.length) { bad[0].focus(); return; }
        const s = RM.sources();
        // A button that is disabled loses the keyboard focus. After a send that failed it gets the focus back
        // (only when nothing else has it), so that "Try again" is one key press.
        const back = doc.activeElement === btn;
        const failed = () => {
          if (fail) {
            fail.hidden = false;
            // The line stands under the button, so it can be below the window. It shows for a person who is still at the
            // form: the button, or the field with the keyboard focus, stands in the window.
            const a = doc.activeElement, seen = (el) => { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < win.innerHeight; };
            if (free() && (seen(btn) || (nl.contains(a) && seen(a)))) fail.scrollIntoView({ block: 'nearest' });
          }
          if (back && (!doc.activeElement || doc.activeElement === doc.body)) btn.focus({ preventScroll: true });
        };
        // The answer can come late. The focus moves only for a person who is still at the form.
        const free = () => { const a = doc.activeElement; return !a || a === doc.body || nl.contains(a); };
        const badField = (el) => { const r = nl.getBoundingClientRect(); RM.check(el, false); if (free() && r.bottom > 0 && r.top < win.innerHeight) el.focus(); };
        RM.setBusy(btn, true);
        // Enter in a field: in a low window the button can be below the window. It reads "Sending..." now, so it must show.
        if (btn.scrollIntoView) btn.scrollIntoView({ block: 'nearest' });
        RM.send({ action: 'signup', v: 2, firstName: first, email: email, page: 'home', src: s.src, firstSrc: s.firstSrc, honeypot: RM.honeypot(nl) }).then((res) => {
          RM.setBusy(btn, false);
          if (res && res.ok) {
            RM.setId(res.id);
            const here = free();   // read it before the form goes away
            $('[data-nln]').textContent = first; nl.hidden = true;
            const k = $('[data-nlok]'); k.hidden = false; if (here) k.focus({ preventScroll: true });
          } else if (res && res.error === 'invalid_name') badField(nameIn);
          else if (res && res.error === 'invalid_email') badField(emailIn);
          else failed();
        }).catch(() => { RM.setBusy(btn, false); failed(); });
      });
    }

    // Word rotator in the hero line: one word slides out and the next slides in.
    // A timer drives it (CSS does the slide), so it does not keep the animation loop awake.
    const rot = $('[data-rot]');
    if (rot && !calm && rot.children.length > 1) {
      let k = 0; const it = rot.children, fit = () => { rot.style.width = it[k].offsetWidth + 'px'; };
      fit(); if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(fit);
      // Off the screen, or in a hidden tab, the word waits.
      const off = () => { const q = rot.getBoundingClientRect(); return doc.hidden || q.bottom < 0 || q.top > win.innerHeight; };
      win.setInterval(() => { if (off()) return; const p = it[k]; p.classList.remove('on'); p.classList.add('out'); win.setTimeout(() => p.classList.remove('out'), 520); k = (k + 1) % it.length; it[k].classList.add('on'); fit(); }, 2400);
    }

    // Scroll-lit paragraph: the words light one by one with the scroll, and dim again on the way back.
    const lits = $$('[data-lit]').map((el) => ({ el, w: Array.prototype.slice.call(el.querySelectorAll('.lw')), n: -1 }));
    if (!calm && lits.length) RM.onFrame(() => {
      const vh = win.innerHeight;
      lits.forEach((o) => {
        const r = o.el.getBoundingClientRect();
        const n = Math.round(clamp((vh * 0.86 - r.top) / (r.height + vh * 0.42), 0, 1) * o.w.length);
        if (n !== o.n) { o.n = n; o.w.forEach((w, i) => w.classList.toggle('on', i < n)); }
      });
      return false;   // the words follow the scroll, and a scroll keeps the loop awake
    });

    // Pain cards: six cards orbit one point. Scroll, the arrows or a click move through them.
    const sp = $('[data-sp]'), sCards = $$('[data-sc]'), sTitles = $$('[data-ti]'), sCnt = $('[data-cn]'), SN = sCards.length;
    const S = { pos: 0, manual: 0, target: 0, hold: -1, active: -1, on: false, sig: '' };
    const wrapN = (v) => ((v % SN) + SN) % SN;
    // An old browser does not know :focus-visible. There a focused card counts as a keyboard focus.
    const keyFocus = (el) => { try { return el.matches(':focus-visible'); } catch (e) { return true; } };
    const bring = (c) => { let d = wrapN(sCards.indexOf(c) - wrapN(S.target)); if (d > SN / 2) d -= SN; S.manual += d; S.target += d; };
    // A click on the front card does nothing, and in the row of a small window no card answers a click: no hand cursor there.
    const plain = () => sCards.forEach((c, j) => { if (!S.on || j === S.active) c.setAttribute('data-cur', 'plain'); else c.removeAttribute('data-cur'); });
    // One frame of the orbit. It returns true while the cards still travel.
    const sFrame = (vh, still) => {
      const r = sp.getBoundingClientRect();
      const W = sp.offsetWidth, wide = W >= 760;
      // The class sets the height of the block. It comes with the first frame, also when the block is off the screen:
      // a reader who comes from below (a link to #book, a reload) then sees no jump.
      if (wide !== S.on) { S.on = wide; S.sig = ''; sp.classList.toggle('on3', wide); if (!wide) sCards.forEach((c) => { c.style.transform = ''; c.style.opacity = ''; c.style.zIndex = ''; c.style.filter = ''; c.tabIndex = 0; }); plain(); }
      if (!wide || (S.sig && (r.bottom < -200 || r.top > vh + 200))) return false;
      const H = sp.offsetHeight, p = clamp((vh - r.top) / (vh + r.height), 0, 1);
      let target = (still ? 0 : Math.round(clamp((p - 0.3) / 0.42, 0, 1) * (SN - 1))) + S.manual;
      // A card with keyboard focus stays at the front, also while the page scrolls.
      if (S.hold >= 0) { let d = wrapN(S.hold - wrapN(target)); if (d > SN / 2) d -= SN; S.manual += d; target += d; }
      S.target = target;
      // The cards close a tenth of the gap on each frame. Under 0.0002 of a step (less than a tenth of a pixel)
      // they take the last bit at once, so the loop can stop.
      const gap = target - S.pos;
      S.pos = calm || Math.abs(gap) < 0.0002 ? target : S.pos + gap * 0.1;
      const sig = S.pos + '|' + W + '|' + H;
      if (sig !== S.sig) {
        S.sig = sig;
        const K = Math.min(1, W / 1100), cx = W * 0.68, cy = H * 0.5;
        for (let i = 0; i < SN; i++) {
          let u = wrapN(i - S.pos); if (u > SN - 0.6) u -= SN;
          let sc, th, R, x, y, op, br;
          if (u >= 0) { sc = 1.22 / (1 + 0.4 * u); th = (-152 + u * 56) * Math.PI / 180; R = 320 * K / (1 + 0.15 * u); x = cx + Math.cos(th) * R; y = cy + Math.sin(th) * R * 0.66; op = 1; br = Math.max(0.56, 1 - 0.12 * u); }
          else { const t = -u / 0.6; sc = 1.22 + t * 0.45; th = -152 * Math.PI / 180; R = 320 * K; x = cx + Math.cos(th) * R - t * 200; y = cy + Math.sin(th) * R * 0.66 - t * 40; op = 1 - t; br = 1; }
          const c = sCards[i];
          c.style.transform = 'translate3d(' + (x - 180).toFixed(1) + 'px,' + (y - 112).toFixed(1) + 'px,0) rotateX(' + (Math.sin(th) * 10).toFixed(1) + 'deg) rotateY(' + (-Math.cos(th) * 22).toFixed(1) + 'deg) rotateZ(' + (-Math.cos(th) * 4).toFixed(1) + 'deg) scale(' + (sc * K).toFixed(3) + ')';
          c.style.opacity = op.toFixed(2); c.style.filter = 'brightness(' + br.toFixed(2) + ')'; c.style.zIndex = u < 0 ? 120 : Math.round(100 - u * 10);
        }
      }
      const act = wrapN(Math.round(S.pos));
      if (act !== S.active) { S.active = act; plain(); sTitles.forEach((t, j) => t.classList.toggle('on', j === act)); if (sCnt) sCnt.textContent = ('0' + (act + 1)).slice(-2) + ' / ' + ('0' + SN).slice(-2); }
      return S.pos !== target;
    };
    if (sp && SN) {
      plain();
      sp.addEventListener('click', (e) => {
        const t = e.target.closest ? e.target.closest('[data-go],[data-sc]') : null;
        if (!t || !S.on) return;
        if (t.hasAttribute('data-go')) S.manual += +t.getAttribute('data-go'); else bring(t);
        RM.wake();
      });
      sp.addEventListener('focusin', (e) => { const c = e.target.closest ? e.target.closest('[data-sc]') : null; S.hold = c && keyFocus(c) ? sCards.indexOf(c) : -1;
        // Under 760px the cards stand in a row that a person swipes: the card with the keyboard focus comes into view.
        if (S.hold >= 0 && !S.on) c.scrollIntoView({ block: 'nearest', inline: 'start' });
      });
      sp.addEventListener('focusout', () => { S.hold = -1; });
      // "still" is a page with no room to scroll (the design canvas shows it whole): the first card stays in front.
      RM.onFrame(() => { const vh = win.innerHeight; return sFrame(vh, root.getBoundingClientRect().height <= vh + 2); });
    }

    // ── The dot cloud ────────────────────────────────────────────────────────────
    // One cloud of dots, five shapes: funnel, crowd, list, bars, loop. Each shape is a list of sites.
    // Scroll moves one number (prog). The vertex shader blends each dot between two shapes, each with its own delay.
    const story = $('[data-story]'), stage = $('[data-stage]'), gc = $('[data-gl]'), lens = $('[data-lens]');
    const chapters = $$('[data-chapter]'), zones = $$('[data-zone]');
    const F = 5, TAU = 6.283185, FOV = 50 * Math.PI / 180, DOT = 0.5;
    const CAM = [{ p: [0, 5, 30], l: [0, 1.4, 0] }, { p: [0, 0, 30], l: [0, 0, 0] }, { p: [0, 0, 30], l: [0, 0.6, 0] }, { p: [0, 0, 30], l: [0, 0.4, 0] }, { p: [0, 14, 26.5], l: [0, 0, 0] }];
    const SPINW = [1, 1, 0, 0, 1], SPINV = [0.22, 0.1, 0, 0, 0.3], WOB = [0.035, 0.16, 0.03, 0.03, 0.05], LEAKW = [0, 0, 0, 1, 0];
    const LEAK_AT = [2.9, -6.0, 0];
    let gl = null, G = null, prog = 0, ang = 0, ptrAmp = 0, gT = 0;
    let camX = 0, camY = 0;   // the camera leans a little toward the mouse
    let at = 0;               // the step that owns the cloud
    let stageH = -1, stageY = '', heldKey = '';
    let colW = -1, colR = 0;  // the right edge of the text columns, for the width colW of the story
    const PHONE = win.matchMedia('(max-width:999px)');   // the same line as in home.css, also with a scroll bar
    const sites = () => {
      const S = [[], [], [], [], []];
      // 0 funnel: rings of beads that shrink toward the spout, as in the logo.
      for (let r = 0; r < 26; r++) {
        const cone = r < 20, y = cone ? 9.5 - r * 0.62 : -2.9 - (r - 20) * 0.7, rad = cone ? 9.8 - r * 0.445 : 1.15;
        const size = cone ? 1.12 - 0.026 * r : 0.56 - (r - 20) * 0.02, nb = Math.max(6, Math.round(TAU * rad / 0.66));
        for (let b = 0; b < nb; b++) { const a = (b + (r % 2) * 0.5) / nb * TAU; S[0].push([rad * Math.cos(a), y, rad * Math.sin(a), size]); }
      }
      // 1 crowd: an even shell of dots.
      for (let i = 0; i < 1400; i++) { const y = 1 - (i + 0.5) / 700, q = Math.sqrt(1 - y * y), a = i * 2.399963; S[1].push([9.6 * q * Math.cos(a), 9.6 * y, 9.6 * q * Math.sin(a), 0.8]); }
      // 2 list: rows of dots, like names on a list.
      [1, 0.82, 0.94, 0.6, 1, 0.9, 0.74, 1, 0.5, 0.88, 0.97, 0.7, 0.92, 0.4].forEach((len, row) => {
        for (let x = -9.6; x <= -9.6 + 19.2 * len; x += 0.64) S[2].push([x, 8.4 - row * 1.29, 0, 0.85]);
      });
      // 3 bars: one bar for each step. The third bar is the leak.
      [15, 9, 3, 2.4].forEach((h, b) => {
        for (let c = 0; c < 6; c++) for (let y = 0; y < h; y += 0.6) S[3].push([-9 + b * 5.2 + c * 0.6, -7.5 + y, 0, 0.9, b]);
      });
      // 4 loop: users who return.
      for (let i = 0; i < 110; i++) for (let j = -1; j <= 1; j++) { const a = i / 110 * TAU, rr = 8.6 + j * 0.62; S[4].push([rr * Math.cos(a), 0, rr * Math.sin(a), 0.8]); }
      return S;
    };
    const initGL = () => {
      // 6,000 dots on a wide screen, 3,200 on a phone.
      const N = PHONE.matches ? 3200 : 6000, S = sites();
      let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      const gcd = (a, b) => (b ? gcd(b, a % b) : a);
      const bufs = [], R = new Float32Array(N * 4);
      for (let f = 0; f < F; f++) {
        const L = S[f].length; let P = 37 + f * 22; while (gcd(P, L) !== 1) P++;
        const a = new Float32Array(N * 4);
        for (let i = 0; i < N; i++) {
          const drop = i % 40 === 0;
          const s = (f === 0 && drop) ? [0, -10.4, 0, 3.3] : S[f][(i * P) % L];
          a[i * 4] = s[0]; a[i * 4 + 1] = s[1]; a[i * 4 + 2] = s[2]; a[i * 4 + 3] = s[3];
          if (f === 3) R[i * 4 + 3] = s[4] === 2 ? 1 : 0;
          if (f === 0) { R[i * 4] = rnd(); R[i * 4 + 1] = rnd(); R[i * 4 + 2] = drop ? 1 : 0; }
        }
        const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW); bufs.push(b);
      }
      const rb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, rb); gl.bufferData(gl.ARRAY_BUFFER, R, gl.STATIC_DRAW);
      const VS = 'attribute vec4 aA,aB,aR;uniform mat4 uPV;uniform vec3 uPtr;uniform vec2 uOff;uniform float uMix,uTime,uWob,uSpin,uLeak,uPx,uScl,uAmp;varying vec3 vC;varying float vA;' +
        'void main(){float k=clamp(uMix*1.55-aR.y*.55,0.,1.);k=k*k*(3.-2.*k);vec3 p=mix(aA.xyz,aB.xyz,k);float sz=mix(aA.w,aB.w,k);' +
        'float sw=sin(k*3.1416)*(aR.x-.5)*1.4;float c=cos(sw),s=sin(sw);p.xz=vec2(c*p.x-s*p.z,s*p.x+c*p.z);p.y+=sin(k*3.1416)*(aR.y-.5)*2.;' +
        'p+=uWob*vec3(sin(p.y*.35+uTime*.55+aR.x*6.283),sin(p.z*.3+uTime*.45+aR.y*6.283),sin(p.x*.32+uTime*.65+aR.x*3.1416));' +
        'c=cos(uSpin);s=sin(uSpin);p.xz=vec2(c*p.x-s*p.z,s*p.x+c*p.z);p*=uScl;' +
        'vec3 d=p-uPtr;float push=exp(-dot(d,d)*.05)*uAmp;p+=normalize(d+1e-4)*push*2.4;' +
        'vec4 q=uPV*vec4(p,1.);q.xy+=uOff*q.w;gl_Position=q;gl_PointSize=max(1.5,' + DOT + '*sz*uScl*uPx/q.w*(1.-push*.45));' +
        'vec3 col=mix(vec3(.027,.059,.122),vec3(.059,.227,.541),aR.z);vC=mix(col,vec3(.18,.769,.839),aR.w*uLeak);vA=1.-.88*smoothstep(27.,35.,q.w);}';
      const FS = 'precision mediump float;varying vec3 vC;varying float vA;void main(){float d=length(gl_PointCoord-.5);float a=smoothstep(.5,.4,d)*vA;if(a<.01)discard;gl_FragColor=vec4(vC*a,a);}';
      const sh = (t, src) => { const o = gl.createShader(t); gl.shaderSource(o, src); gl.compileShader(o); return o; };
      const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
      if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return null;
      gl.useProgram(pr);
      const U = {}; ['uPV', 'uPtr', 'uOff', 'uMix', 'uTime', 'uWob', 'uSpin', 'uLeak', 'uPx', 'uScl', 'uAmp'].forEach((n) => { U[n] = gl.getUniformLocation(pr, n); });
      const A = { a: gl.getAttribLocation(pr, 'aA'), b: gl.getAttribLocation(pr, 'aB'), r: gl.getAttribLocation(pr, 'aR') };
      [A.a, A.b, A.r].forEach((l) => gl.enableVertexAttribArray(l));
      gl.bindBuffer(gl.ARRAY_BUFFER, rb); gl.vertexAttribPointer(A.r, 4, gl.FLOAT, false, 0, 0);
      gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(0, 0, 0, 0);
      return { N, bufs, U, A, seg: -1 };
    };
    // Camera maths: a view-projection matrix (column-major) and the camera's right and up axes.
    const cam = (s, t, aspect) => {
      const A = CAM[s], B = CAM[Math.min(s + 1, F - 1)], e = ease(t);
      const mx = calm ? 0 : clamp((m.x / (win.innerWidth || 1) - 0.5) * 2, -1, 1), my = calm ? 0 : clamp((m.y / (win.innerHeight || 1) - 0.5) * 2, -1, 1);
      camX = lerp(camX, m.x < -999 ? 0 : mx, 0.05); camY = lerp(camY, m.x < -999 ? 0 : my, 0.05);
      const p = [lerp(A.p[0], B.p[0], e) + camX * 1.3, lerp(A.p[1], B.p[1], e) - camY * 0.8, lerp(A.p[2], B.p[2], e)];
      const l = [lerp(A.l[0], B.l[0], e), lerp(A.l[1], B.l[1], e), lerp(A.l[2], B.l[2], e)];
      let f = [l[0] - p[0], l[1] - p[1], l[2] - p[2]]; const dist = Math.hypot(f[0], f[1], f[2]); f = f.map((v) => v / dist);
      let r = [f[1] * 0 - f[2] * 1, f[2] * 0 - f[0] * 0, f[0] * 1 - f[1] * 0]; const rl = Math.hypot(r[0], r[1], r[2]); r = r.map((v) => v / rl);
      const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
      const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const V = [r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot3(r, p), -dot3(u, p), dot3(f, p), 1];
      const fl = 1 / Math.tan(FOV / 2), n = 0.1, fa = 400;
      const P = [fl / aspect, 0, 0, 0, 0, fl, 0, 0, 0, 0, (fa + n) / (n - fa), -1, 0, 0, 2 * fa * n / (n - fa), 0];
      const PV = new Float32Array(16);
      for (let c = 0; c < 4; c++) for (let rw = 0; rw < 4; rw++) { let v = 0; for (let k = 0; k < 4; k++) v += P[k * 4 + rw] * V[c * 4 + k]; PV[c * 4 + rw] = v; }
      return { PV, r, u, l, dist };
    };
    const proj = (PV, w, off) => {
      const x = PV[0] * w[0] + PV[4] * w[1] + PV[8] * w[2] + PV[12], y = PV[1] * w[0] + PV[5] * w[1] + PV[9] * w[2] + PV[13], q = PV[3] * w[0] + PV[7] * w[1] + PV[11] * w[2] + PV[15];
      return [x / q + off[0], y / q + off[1]];
    };
    const draw = (s, t, vp, off, scl, ptr) => {
      const U = G.U, sB = Math.min(s + 1, F - 1), C = cam(s, t, vp.w / vp.h);
      if (G.seg !== s) {
        G.seg = s;
        gl.bindBuffer(gl.ARRAY_BUFFER, G.bufs[s]); gl.vertexAttribPointer(G.A.a, 4, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, G.bufs[sB]); gl.vertexAttribPointer(G.A.b, 4, gl.FLOAT, false, 0, 0);
      }
      gl.viewport(vp.x, vp.y, vp.w, vp.h);
      gl.uniformMatrix4fv(U.uPV, false, C.PV); gl.uniform2f(U.uOff, off[0], off[1]);
      gl.uniform1f(U.uMix, t); gl.uniform1f(U.uTime, gT); gl.uniform1f(U.uWob, calm ? 0 : lerp(WOB[s], WOB[sB], t));
      const a = ((ang + Math.PI) % TAU + TAU) % TAU - Math.PI;
      gl.uniform1f(U.uSpin, calm ? 0.5 * lerp(SPINW[s], SPINW[sB], t) : a * lerp(SPINW[s], SPINW[sB], t));
      gl.uniform1f(U.uLeak, lerp(LEAKW[s], LEAKW[sB], t)); gl.uniform1f(U.uPx, vp.h / (2 * Math.tan(FOV / 2))); gl.uniform1f(U.uScl, scl);
      if (ptr) {
        const hh = C.dist * Math.tan(FOV / 2), hw = hh * vp.w / vp.h, ax = (ptr[0] - off[0]) * hw, ay = (ptr[1] - off[1]) * hh;
        gl.uniform3f(U.uPtr, C.l[0] + C.r[0] * ax + C.u[0] * ay, C.l[1] + C.r[1] * ax + C.u[1] * ay, C.l[2] + C.r[2] * ax + C.u[2] * ay);
        gl.uniform1f(U.uAmp, ptrAmp);
      } else gl.uniform1f(U.uAmp, 0);
      gl.drawArrays(gl.POINTS, 0, G.N);
      return C;
    };
    const putLens = (C, off, scl, x0, y0, w, h, show) => {
      if (!lens) return;
      const q = proj(C.PV, [LEAK_AT[0] * scl, LEAK_AT[1] * scl, 0], off);
      lens.style.opacity = show.toFixed(2);
      lens.style.transform = 'translate3d(' + (x0 + (q[0] * 0.5 + 0.5) * w - 80 * scl).toFixed(1) + 'px,' + (y0 + (1 - (q[1] * 0.5 + 0.5)) * h - 80 * scl).toFixed(1) + 'px,0) scale(' + scl + ')';
    };
    // Two attributes on the stage tell the state of the cloud, for tests. They change only when the value changes.
    // data-shape: the step that owns the cloud (0 is the turn with the funnel, 1 to 4 are steps 01 to 04).
    // data-settled: 1 when the cloud shows the shape of that step complete, 0 while the dots still travel.
    let shapeNow = '', settledNow = '';
    const setState = (shape, settled) => {
      const a = String(shape), b = settled ? '1' : '0';
      if (a !== shapeNow) { shapeNow = a; stage.setAttribute('data-shape', a); }
      if (b !== settledNow) { settledNow = b; stage.setAttribute('data-settled', b); }
    };
    // The step in the middle of the window owns the cloud: the last step whose top is above 56% of the window height.
    // A step that owns the cloud keeps it for 24px more on the way back, so the owner does not flicker at the line.
    const owner = (k, VH) => {
      let o = 0;
      for (let i = 1; i < F; i++) if (chapters[i].getBoundingClientRect().top / k < VH * 0.56 + (at >= i ? 24 : 0)) o = i;
      at = o;
      return o;
    };
    const zoneMix = (top, vh) => (calm ? 1 : ease(clamp((vh * 0.96 - top) / (vh * 0.36), 0, 1)));
    // Phone: a small shape stands above each step and scrolls with it. It forms from the shape before it as it enters.
    // It returns true when a shape is on the screen.
    const zoneFrame = (vh) => {
      const dpr = Math.min(2, win.devicePixelRatio || 1);
      let seen = false;
      zones.slice(0, F).forEach((z, i) => {
        const r = z.getBoundingClientRect(); if (r.bottom < -40 || r.top > vh + 40 || !z.offsetHeight) return;
        seen = true;
        const c = z.firstElementChild, w = Math.round(z.offsetWidth * dpr), h = Math.round(z.offsetHeight * dpr), vp = { x: 0, y: 0, w, h };
        // Held still (reduced motion): the picture does not change, so one drawing for each size is enough.
        if (calm && c._held === w + 'x' + h) return;
        c._held = w + 'x' + h;
        if (gc.width !== w || gc.height !== h) { gc.width = w; gc.height = h; }
        if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
        gl.viewport(0, 0, w, h); gl.clear(gl.COLOR_BUFFER_BIT);
        const t = zoneMix(r.top, vh);
        if (i === 0) draw(0, 0, vp, [0, 0], 1.16, null); else draw(i - 1, t, vp, [0, 0], 1.16, null);
        const x = c.getContext('2d'); if (x) { x.clearRect(0, 0, w, h); x.drawImage(gc, 0, 0); }
      });
      return seen;
    };
    // One frame of the cloud. It returns true while the cloud moves on the screen.
    const storyFrame = (dt, vh) => {
      const sr = story.getBoundingClientRect();
      if (sr.bottom < -60 || sr.top > vh + 60) return false;
      const SW = story.offsetWidth, SH = story.offsetHeight, k = (sr.width / SW) || 1, VH = vh / k;
      if (!calm) gT += dt;
      if (PHONE.matches) {
        if (!calm) ang += dt * 0.2;
        // The same two attributes as on a wide screen: the owner by the same rule, and "settled" when the shape
        // above that step is complete (the first shape is complete from the start).
        const o = owner(k, VH), oz = zones[o];
        setState(o, o === 0 || !oz || zoneMix(oz.getBoundingClientRect().top, vh) === 1);
        return zoneFrame(vh) && !calm;
      }
      const still = VH > 1300 || VH >= SH - 4;
      const Hs = still ? SH : Math.round(VH), ty = still ? 0 : clamp(-sr.top / k, 0, SH - Hs);
      const dpr = still ? 1 : Math.min(2, win.devicePixelRatio || 1), cw = Math.round(SW * dpr), ch = Math.round(Hs * dpr);
      if (stageH !== Hs) { stageH = Hs; stage.style.height = Hs + 'px'; }
      const tf = 'translate3d(0,' + ty.toFixed(1) + 'px,0)';
      if (tf !== stageY) { stageY = tf; stage.style.transform = tf; }
      if (gc.width !== cw || gc.height !== ch) { gc.width = cw; gc.height = ch; heldKey = ''; }
      // The cloud stands at 72% of the width and is as big as in the design (scale 0.84). In a narrow or a high window it
      // would reach the words: then it moves to the right, and it gets smaller when the room is too small.
      if (colW !== SW) { colW = SW; colR = Math.max.apply(null, chapters.map((c) => { const e = c.querySelector('.col'); return e.offsetLeft + e.offsetWidth; })) + 8; }
      const hv = (still ? Math.min(VH, 720) : VH) * 0.32, half = Math.min(hv, (SW - 8 - colR) / 2);
      const off = [Math.max(SW * 0.72, colR + half) / SW * 2 - 1, -0.05], scl = 0.84 * half / hv;
      const o = owner(k, VH);
      if (still) {
        // The whole story is in view at once (the design canvas): draw each shape beside its own chapter.
        setState(o, true);
        const key = 'all|' + chapters.slice(0, F).map((c) => c.offsetTop + ':' + c.offsetHeight).join(',');
        if (calm && key === heldKey) return false;
        heldKey = key;
        gl.viewport(0, 0, cw, ch); gl.clear(gl.COLOR_BUFFER_BIT);
        if (!calm) ang += dt * 0.16;
        chapters.slice(0, F).forEach((c, i) => {
          const top = c.offsetTop, h = c.offsetHeight;
          const C = draw(i, 0, { x: 0, y: Math.round((SH - top - h) * dpr), w: cw, h: Math.round(h * dpr) }, off, scl, null);
          if (i === 3) putLens(C, off, scl, 0, top, SW, h, 1);
        });
        return !calm;
      }
      // The step in the middle of the window owns the cloud. The change runs on time (under a second), so a shape
      // is complete whenever the reader stops, and it holds for the whole step.
      const gap = o - prog;
      prog = calm || Math.abs(gap) < 0.004 ? o : prog + gap * Math.min(1, dt * 5.4);
      setState(o, prog === o);
      // Held still (reduced motion): the picture changes only with the owner or the size of the window.
      const key = o + '|' + SW + '|' + Hs;
      if (calm && key === heldKey) return false;
      heldKey = key;
      gl.viewport(0, 0, cw, ch); gl.clear(gl.COLOR_BUFFER_BIT);
      const s = Math.min(Math.floor(prog), F - 2), t = clamp(prog - s, 0, 1);
      if (!calm) ang += dt * lerp(SPINV[s], SPINV[s + 1], t);
      // The dots move away from the mouse for 2.5 seconds after it moved.
      const inside = m.x > sr.left && m.x < sr.right && m.y > sr.top && m.y < sr.bottom && performance.now() - m.t < 2500;
      ptrAmp = calm ? 0 : lerp(ptrAmp, inside ? 1 : 0, Math.min(1, dt * 4));
      const ptr = [((m.x - sr.left) / k / SW) * 2 - 1, 1 - (((m.y - sr.top) / k - ty) / Hs) * 2];
      const C = draw(s, t, { x: 0, y: 0, w: cw, h: ch }, off, scl, ptr);
      putLens(C, off, scl, 0, 0, SW, Hs, clamp(1 - Math.abs(prog - 3) * 2.4, 0, 1));
      return !calm;
    };
    if (story && stage && gc && chapters.length >= F) {
      try { gl = gc.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true }); } catch (e) { gl = null; }
      if (gl) G = initGL();
      // With no WebGL the page shows no cloud: the stage stays empty and the phone shapes stay hidden.
      if (G) {
        root.classList.add('gl');
        win.RM_GL = 1;   // the head of the page keeps the room of the phone shapes only when this comes
        setState(0, true);
        // A browser can take the WebGL context away (a phone does it for a tab in the background).
        // Stop drawing then, and build the buffers again when the context comes back.
        const redo = () => { heldKey = ''; zones.forEach((z) => { if (z.firstElementChild) z.firstElementChild._held = ''; }); };
        gc.addEventListener('webglcontextlost', (e) => { e.preventDefault(); G = null; });
        gc.addEventListener('webglcontextrestored', () => { G = initGL(); redo(); RM.wake(); });
        RM.onFrame((now, dt) => (G ? storyFrame(dt, win.innerHeight) : false));
      } else doc.documentElement.classList.remove('gl');
    }

    // The loop sleeps when nothing moves. Wake it when the layout can change with no scroll and no key:
    // late fonts, late pictures, a new page height.
    const wake = () => { RM.wake(); };
    if (doc.fonts && doc.fonts.ready) doc.fonts.ready.then(wake);
    win.addEventListener('load', wake);
    if (win.ResizeObserver) new win.ResizeObserver(wake).observe(root);
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
