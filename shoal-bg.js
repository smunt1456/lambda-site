// Shoal halftone background: Caustic. Draws into <canvas id="shoal-bg">.
// The canvas is only a little over one screen tall (a full-page canvas would be far too heavy).
// It sits in the page, not fixed to the window, so the browser scrolls it together with the
// content; each frame it is parked back over the screen with a margin above and below, and
// everything is drawn in page coordinates (pattern, dot grid, ripples, cursor wake), so moving
// it never shows a seam. It reads as one continuous background running the length of the page.
(function(){
function createHalftone(canvas, cfg, FS) {
  const gl = canvas.getContext('webgl', { antialias: false, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true });
  if (!gl) return null;
  const compile = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'));
  gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog);
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const U = {};
  ['uRes', 'uTime', 'uPx', 'uPattern', 'uCell', 'uGain', 'uMin', 'uDetail', 'uContrast', 'uLevel', 'uWarp',
   'uChroma', 'uVignette', 'uGrid', 'uShape', 'uMouseOn', 'uMouseStr', 'uMouse', 'uSat', 'uDotAlpha', 'uBgAlpha', 'uGlow', 'uGlowSize', 'uBg', 'uC1', 'uC2', 'uC3', 'uC4', 'uVel', 'uClock', 'uRip', 'uWake', 'uOffset', 'uScroll', 'uMask', 'uBgDeep', 'uC1Deep', 'uC4Deep', 'uDeepAmt', 'uVH', 'uVB', 'uMaskY', 'uBoxN', 'uFeather', 'uOpenGain', 'uCoverGain', 'uPink', 'uPinkAmt', 'uLogo', 'uLogoOn']
    .forEach((n) => { U[n] = gl.getUniformLocation(prog, n); });
  const rgb = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };

  let dpr = 1, time = cfg.time || 0, last = performance.now(), raf = 0;
  let mouse = [-1e5, -1e5], mouseS = [-1e5, -1e5], present = 0, presentS = 0;
  let vel = [0, 0], clock = 0, lastVk = 1, lastWk = 0;
  const PAD = 0.2;   // margin above and below the screen, in screen heights: covers fast scrolls between frames
  let top = 0, vh = innerHeight, cw = canvas.clientWidth || innerWidth, chc = 0;   // canvas: page y of its top, its css height
  let box = null;   // canvas rect on screen, worked out each frame (no layout reads)
  const rips = [];   // { x, y, t, a }
  const rip = new Float32Array(48);
  const trail = [];   // { x, y, t, s } points along the cursor path
  const wakeBuf = new Float32Array(64);
  let lastTrail = null;
  const addRipple = (x, y, a) => { rips.push({ x, y, t: clock, a }); if (rips.length > 12) rips.shift(); };
  const toCanvas = (e) => {
    const r = box || canvas.getBoundingClientRect();
    return [(e.clientX - r.left) * dpr, (r.height - (e.clientY - r.top)) * dpr];
  };
  // page space: GL axes (y up) shifted down by where the canvas sits on the page
  const scrollPx = () => top * dpr;
  const toPage = (e) => { const p = toCanvas(e); return [p[0], p[1] - scrollPx()]; };
  const onMove = (e) => {
    const p = toPage(e);
    if (present && mouse[0] > -1e4) {
      const dx = p[0] - mouse[0], dy = p[1] - mouse[1];
      vel[0] += dx * 0.35; vel[1] += dy * 0.35;
    }
    // drop a wake point every ~18 px of travel; faster strokes make a stronger wake
    const step = 18 * dpr;
    if (present && lastTrail) {
      const d = Math.hypot(p[0] - lastTrail.x, p[1] - lastTrail.y);
      if (d >= step) {
        const sp = d / Math.max(0.012, clock - lastTrail.t) / (vh * dpr || 1);   // screen heights per second
        trail.push({ x: p[0], y: p[1], t: clock, s: Math.min(1, 0.25 + sp * 0.35) });
        if (trail.length > 16) trail.shift();
        lastTrail = { x: p[0], y: p[1], t: clock };
      }
    } else lastTrail = { x: p[0], y: p[1], t: clock };
    mouse = p;
    if (mouseS[0] < -1e4) mouseS = mouse.slice();
    present = 1;
  };
  const onDown = (e) => {
    if (!cfg.ripple || (e.target && e.target.closest && e.target.closest('button,input,select,textarea,a,label,[data-no-ripple]'))) return;
    const p = toPage(e);
    addRipple(p[0], p[1], Math.min(1.4, 1.0 * (cfg.waterStr == null ? 1 : cfg.waterStr)));
  };
  window.addEventListener('pointerdown', onDown);
  const onLeave = () => { present = 0; lastTrail = null; };
  window.addEventListener('pointermove', onMove);
  document.addEventListener('pointerleave', onLeave);
  const still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches && cfg.respectReducedMotion;

  // Foreground (cfg.occlude: a selector): the pattern fades behind it and runs stronger and
  // pinker in the open water between. The content is drawn as soft blobs into one small canvas
  // covering the whole page (1/8 scale), which the shader reads as a texture: one lookup per pixel.
  // Positions are measured every half second (measuring forces layout) and the mask is only
  // redrawn when something actually moved, so scrolling costs nothing here.
  const MASK = 8;
  const mask = document.createElement('canvas');
  const mctx = mask.getContext('2d');
  const tex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);   // 2D canvas is y down, GL y up
  const wrap = canvas.parentElement;
  let pageBoxes = [], measuredAt = -1e9, maskKey = '', pageH = 1;
  const drawMask = (now) => {
    if (!cfg.occlude) return 0;
    if (now - measuredAt < 500) return pageBoxes.length;
    measuredAt = now;
    const sy = window.scrollY || 0;
    pageBoxes = [];
    // fadeBehind: false keeps the water the same behind content (the page is still measured for the depth gradient)
    if (cfg.fadeBehind !== false) for (const el of document.querySelectorAll(cfg.occlude)) {
      const r = el.getBoundingClientRect();
      if (r.width && r.height) pageBoxes.push([Math.round(r.left / 2) * 2, Math.round((r.top + sy) / 2) * 2, Math.round(r.width), Math.round(r.height)]);
    }
    const mw = Math.max(1, Math.ceil(cw / MASK)), mh = Math.max(1, Math.ceil((wrap ? wrap.clientHeight : innerHeight) / MASK));
    const key = mw + 'x' + mh + ':' + pageBoxes.join(';');
    if (key === maskKey) return pageBoxes.length;   // nothing moved: keep the mask we have
    maskKey = key;
    pageH = mh * MASK;
    if (mask.width !== mw || mask.height !== mh) { mask.width = mw; mask.height = mh; }
    const f = (cfg.feather || 120) / MASK;
    mctx.clearRect(0, 0, mw, mh);
    mctx.filter = `blur(${(f * 0.55).toFixed(1)}px)`;
    mctx.fillStyle = '#000';
    for (const [x, y, w, h] of pageBoxes) {
      mctx.beginPath();
      mctx.roundRect(x / MASK - f * 0.35, y / MASK - f * 0.35, w / MASK + f * 0.7, h / MASK + f * 0.7, f * 0.5);
      mctx.fill();
    }
    mctx.filter = 'none';
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.ALPHA, gl.ALPHA, gl.UNSIGNED_BYTE, mask);
    return pageBoxes.length;
  };

  // Overlay: a picture drawn by the page (the Lambda wordmark's dots, mark.js) that the water shows
  // between its background and its halftone dots, as if it were in the water. Screen-sized, read
  // as a texture (unit 1) by screen position.
  const logoTex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE1);
  gl.bindTexture(gl.TEXTURE_2D, logoTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.activeTexture(gl.TEXTURE0);
  let overlay = null, overlayDirty = false;
  const uploadOverlay = () => {
    if (!overlay || !overlayDirty) return;
    overlayDirty = false;
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, logoTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, overlay);
    gl.activeTexture(gl.TEXTURE0);
  };

  const onResize = () => { measuredAt = -1e9; vh = innerHeight; cw = canvas.clientWidth || innerWidth; };
  addEventListener('resize', onResize);
  let skip = false;
  function frame(now) {
    // park the canvas over the screen, with PAD above and below; between frames the browser's
    // own scrolling carries it along with the content
    const sy = window.scrollY || 0;
    // The pattern drifts slowly and the browser keeps it in step with the page while scrolling,
    // so it only needs drawing every other frame (half the GPU work): sooner if the screen is
    // getting near the canvas's edge.
    skip = !skip;
    if (skip && !overlayDirty && chc && Math.abs(sy - vh * PAD - top) < vh * PAD * 0.5) {
      box = { left: 0, top: top - sy, width: cw, height: chc, right: cw, bottom: top - sy + chc };
      raf = requestAnimationFrame(frame);
      return;
    }
    const ch = Math.round(vh * (1 + 2 * PAD));
    if (ch !== chc) { chc = ch; canvas.style.height = ch + 'px'; }
    top = Math.round(sy - vh * PAD);
    canvas.style.transform = `translate3d(0,${top}px,0)`;
    box = { left: 0, top: top - sy, width: cw, height: chc, right: cw, bottom: top - sy + chc };
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (!cfg.paused && !still) time += dt * cfg.speed;
    dpr = Math.min(window.devicePixelRatio || 1, 1.5) * (cfg.quality || 1);   // 1.5x is plenty for soft dots and far cheaper on retina
    const w = Math.max(1, Math.round(cw * dpr)), h = Math.max(1, Math.round(chc * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    gl.viewport(0, 0, w, h);
    const ease = 1 - Math.pow(0.0005, dt);   // frame-rate independent, catches up in ~0.1s
    mouseS[0] += (mouse[0] - mouseS[0]) * ease;
    mouseS[1] += (mouse[1] - mouseS[1]) * ease;
    presentS += (present - presentS) * (1 - Math.pow(0.02, dt));
    clock += dt;
    const vd = Math.pow(0.0015, dt); vel[0] *= vd; vel[1] *= vd;
    const vm = Math.hypot(vel[0], vel[1]), vmax = 40 * dpr;
    const vk = vm > vmax ? vmax / vm : 1;
    const wk = cfg.mouse ? (cfg.waterStr == null ? 1 : cfg.waterStr) * presentS : 0;
    lastVk = vk; lastWk = wk;
    while (rips.length && clock - rips[0].t > 4) rips.shift();
    rip.fill(0);
    rips.forEach((r, i) => { rip[i * 4] = r.x; rip[i * 4 + 1] = r.y; rip[i * 4 + 2] = r.t; rip[i * 4 + 3] = r.a; });
    while (trail.length && clock - trail[0].t > 1.2) trail.shift();
    wakeBuf.fill(0);
    trail.forEach((k, i) => { wakeBuf[i * 4] = k.x; wakeBuf[i * 4 + 1] = k.y; wakeBuf[i * 4 + 2] = k.t; wakeBuf[i * 4 + 3] = k.s * wk; });

    gl.uniform2f(U.uRes, w, h);
    gl.uniform1f(U.uTime, time);
    gl.uniform1f(U.uPx, dpr);
    gl.uniform1f(U.uPattern, cfg.pattern);
    gl.uniform1f(U.uCell, cfg.cell * dpr);
    gl.uniform1f(U.uGain, cfg.gain);
    gl.uniform1f(U.uMin, cfg.minDot);
    gl.uniform1f(U.uDetail, cfg.detail);
    gl.uniform1f(U.uContrast, cfg.contrast);
    gl.uniform1f(U.uLevel, cfg.level);
    gl.uniform1f(U.uWarp, cfg.warp);
    gl.uniform1f(U.uChroma, cfg.chroma);
    gl.uniform1f(U.uVignette, cfg.vignette);
    gl.uniform1f(U.uGrid, cfg.grid);
    gl.uniform1f(U.uShape, cfg.shape);
    gl.uniform1f(U.uMouseOn, cfg.mouse ? presentS : 0);
    gl.uniform1f(U.uGlow, cfg.glow ? presentS * cfg.glowStr : 0);
    gl.uniform1f(U.uGlowSize, cfg.glowSize || 0.3);
    gl.uniform1f(U.uMouseStr, cfg.mouseStr);
    gl.uniform1f(U.uSat, cfg.saturation == null ? 1 : cfg.saturation);
    gl.uniform1f(U.uDotAlpha, cfg.dotAlpha == null ? 1 : cfg.dotAlpha);
    gl.uniform1f(U.uBgAlpha, cfg.bgAlpha == null ? 1 : cfg.bgAlpha);
    gl.uniform2f(U.uMouse, mouseS[0], mouseS[1]);
    gl.uniform2f(U.uVel, vel[0] * vk * wk, vel[1] * vk * wk);
    gl.uniform1f(U.uClock, clock);
    gl.uniform4fv(U.uRip, rip);
    gl.uniform4fv(U.uWake, wakeBuf);
    gl.uniform2f(U.uOffset, cfg.offX || 0, cfg.offY || 0);
    gl.uniform1f(U.uScroll, scrollPx());
    gl.uniform1f(U.uVH, vh * dpr);
    gl.uniform1f(U.uVB, vh * PAD * dpr);
    const nBox = drawMask(now);
    // canvas y (device px, up) to mask v: v = 1 - pageY / pageH, pageY = top + chc - y / dpr
    gl.uniform2f(U.uMaskY, 1 / (dpr * pageH), 1 - (top + chc) / pageH);
    gl.uniform1i(U.uMask, 0);
    gl.uniform1f(U.uBoxN, nBox);
    gl.uniform1f(U.uFeather, (cfg.feather || 120) * dpr);
    gl.uniform1f(U.uOpenGain, nBox ? (cfg.openGain == null ? 1 : cfg.openGain) : 1);
    gl.uniform1f(U.uCoverGain, cfg.coverGain == null ? 1 : cfg.coverGain);
    gl.uniform3fv(U.uPink, rgb(cfg.pink || cfg.c3));
    gl.uniform1f(U.uPinkAmt, nBox ? (cfg.pinkAmt || 0) : 0);
    gl.uniform3fv(U.uBg, rgb(cfg.bg));
    gl.uniform3fv(U.uC1, rgb(cfg.c1));
    gl.uniform3fv(U.uC2, rgb(cfg.c2));
    gl.uniform3fv(U.uC3, rgb(cfg.c3));
    gl.uniform3fv(U.uC4, rgb(cfg.c4));
    gl.uniform3fv(U.uBgDeep, rgb(cfg.bgDeep || cfg.bg));
    gl.uniform3fv(U.uC1Deep, rgb(cfg.c1Deep || cfg.c1));
    gl.uniform3fv(U.uC4Deep, rgb(cfg.c4Deep || cfg.c4));
    gl.uniform1f(U.uDeepAmt, cfg.occlude ? (cfg.deep == null ? 1 : cfg.deep) : 0);
    uploadOverlay();
    gl.uniform1i(U.uLogo, 1);
    gl.uniform1f(U.uLogoOn, overlay ? 1 : 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);

  return {
    cfg,
    set(patch) { Object.assign(cfg, patch); },
    getTime() { return time; },
    // show a screen-sized canvas in the water, under the halftone (null to take it away); call
    // again whenever it has been redrawn
    overlay(c) { overlay = c || null; overlayDirty = !!c; },
    jump(seconds) { time += seconds; },   // move the pattern on to a different moment
    // The water at a point on the page (client px), so page elements can move with it.
    // Mirrors water() and the drag in the shader. Returns CSS px offsets (y down) and wave height.
    // Just the click ripples at a point on the page (client px), without the cursor's wake: the
    // outward slope (sx, sy, client axes) and height h of the rings passing there.
    ripplesAt(clientX, clientY) {
      const r = box || (box = canvas.getBoundingClientRect()), H = vh * dpr;
      const px = (clientX - r.left) * dpr, py = (r.height - (clientY - r.top)) * dpr - scrollPx();
      let ox = 0, oy = 0, oh = 0;
      for (const rp of rips) {
        const age = clock - rp.t, dx = px - rp.x, dy = py - rp.y, dist = Math.hypot(dx, dy);
        const lam = H * 0.035 * (0.45 + rp.a) * (1 + age * 0.5);
        const s = dist - age * H * (0.22 + 0.28 * rp.a);
        if (Math.abs(s) > lam * 2.5) continue;
        const env = Math.exp(-s * s / (lam * lam * 1.5)) * Math.exp(-age * (2.4 - rp.a)) * rp.a;
        const h = Math.sin(s / lam * 6.2832) * env, k = Math.abs(h) / Math.max(dist, 1);
        ox += dx * k; oy += dy * k; oh += h;
      }
      return { sx: ox, sy: -oy, h: oh };
    },
    waterAt(clientX, clientY) {
      // the canvas rect is cached once per frame, so many samples don't force layout
      const r = box || (box = canvas.getBoundingClientRect()), H = vh * dpr;
      // page space, like the ripples and wake (see toPage)
      const px = (clientX - r.left) * dpr, py = (r.height - (clientY - r.top)) * dpr - scrollPx();
      let ox = 0, oy = 0, oh = 0;
      for (const rp of rips) {
        const age = clock - rp.t, dx = px - rp.x, dy = py - rp.y, dist = Math.hypot(dx, dy);
        const lam = H * 0.035 * (0.45 + rp.a) * (1 + age * 0.5);
        const s = dist - age * H * (0.22 + 0.28 * rp.a);
        if (Math.abs(s) > lam * 2.5) continue;
        const env = Math.exp(-s * s / (lam * lam * 1.5)) * Math.exp(-age * (2.4 - rp.a)) * rp.a;
        const h = Math.sin(s / lam * 6.2832) * env, k = h / Math.max(dist, 1);
        ox += dx * k; oy += dy * k; oh += h;
      }
      for (let i = 0; i < trail.length; i++) {
        const k = trail[i], a = wakeBuf[i * 4 + 3];
        if (a <= 0) continue;
        const age = clock - k.t, dx = px - k.x, dy = py - k.y, dist = Math.hypot(dx, dy);
        const w = H * (0.03 + age * 0.05), x = (dist - H * (0.015 + age * 0.12)) / w;
        if (Math.abs(x) > 3) continue;
        const h = -x * Math.exp(-x * x) * 1.6 * a * Math.exp(-age * 3.2), q = h / Math.max(dist, 1);
        ox += dx * q; oy += dy * q; oh += h;
      }
      // (ox, oy) is the slope of the surface here, in canvas axes (y up); h its height
      return { sx: ox, sy: -oy, h: oh };
    },
    destroy() {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onDown);
      document.removeEventListener('pointerleave', onLeave);
    },
  };
}
// exposed so page content can ride the water (see main.js)
window.shoalBg = createHalftone(document.getElementById('shoal-bg'), {"speed":0.11,"cell":7,"gain":0.8620850872388913,"minDot":0.11604601772986307,"detail":0.68,"contrast":1.4,"level":0.03478298376838035,"warp":0.4988207922298704,"chroma":0.704409952200107,"vignette":0.5,"grid":1,"shape":0,"mouse":true,"mouseStr":0.35,"glow":false,"glowStr":0.25,"glowSize":0.78,"ripple":true,"waterStr":1,"bg":"#14105c","bgDeep":"#04041c","deep":1,"c1":"#1f1868","c1Deep":"#0c0a36","c2":"#3a1f6a","c3":"#8a1f55","c4":"#28196a","c4Deep":"#100c3c","saturation":0.76,"dotAlpha":0.68,"bgAlpha":0.65,"opacity":1,"page":"#161618","pattern":5,"quality":1,"respectReducedMotion":true,"occlude":".about__title, .about__body p, .meet__title, .meet__hint span, .tin, .release, .scales__head > *, .scales__print, .foot__group, .hero__fish","feather":140,"openGain":1.45,"coverGain":0.4,"pink":"#e44d6b","pinkAmt":0.7,"fadeBehind":false}, "\nprecision highp float;\nuniform vec2 uRes;\nuniform float uTime, uPx, uPattern, uCell, uGain, uMin, uDetail, uContrast, uLevel;\nuniform float uWarp, uChroma, uVignette, uGrid, uShape, uMouseOn, uMouseStr, uSat, uDotAlpha, uBgAlpha, uGlow, uGlowSize;\nuniform vec2 uMouse, uVel;\nuniform float uClock;\nuniform vec2 uOffset;   // shifts where in the pattern you are looking\nuniform float uScroll;  // page scroll in device px: the pattern is drawn in page space\nuniform vec4 uRip[12];   // ripples: x, y, start time, amplitude (0 = empty slot)\nuniform vec4 uWake[16];  // the cursor's wake: points along its path (x, y, time, strength)\nuniform vec3 uBg, uC1, uC2, uC3, uC4;\nuniform sampler2D uMask;  // where the page's content is on screen: soft, low-res (alpha), drawn in JS\nuniform float uBoxN, uFeather, uOpenGain, uCoverGain, uPinkAmt;\nuniform vec3 uPink;\nuniform float uVH, uVB;  // the screen's height, and where its bottom sits in the canvas (device px)\nuniform vec2 uMaskY;    // canvas y to the whole-page mask's v\nuniform vec3 uBgDeep, uC1Deep, uC4Deep;  // the colours at the bottom of the page\nuniform float uDeepAmt;\nuniform sampler2D uLogo;  // the page's overlay (the Lambda wordmark), in screen space\nuniform float uLogoOn;                  // 0: the same water all the way down, 1: sinks to the deep colours\nvec3 gBg, gC1, gC4;                      // this pixel's colours, set at the top of main()\n\n\nfloat hash11(float n){ return fract(sin(n * 127.1) * 43758.5453); }\nvec2 hash22(vec2 p){\n  p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));\n  return fract(sin(p) * 43758.5453);\n}\nfloat noise(vec2 p){\n  vec2 i = floor(p), f = fract(p);\n  vec2 u = f * f * (3.0 - 2.0 * f);\n  float a = dot(hash22(i) * 2.0 - 1.0, f);\n  float b = dot(hash22(i + vec2(1.0, 0.0)) * 2.0 - 1.0, f - vec2(1.0, 0.0));\n  float c = dot(hash22(i + vec2(0.0, 1.0)) * 2.0 - 1.0, f - vec2(0.0, 1.0));\n  float d = dot(hash22(i + vec2(1.0, 1.0)) * 2.0 - 1.0, f - vec2(1.0, 1.0));\n  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y) + 0.5;\n}\nfloat fbm(vec2 p){\n  float v = 0.0, a = 0.5;\n  mat2 m = mat2(1.6, 1.2, -1.2, 1.6);\n  for (int i = 0; i < 4; i++){ v += a * noise(p); p = m * p; a *= 0.5; }\n  return v;\n}\n\n// 01 CURRENT: domain-warped flow, like light through moving water\nfloat pCurrent(vec2 p, float t){\n  p *= 1.4 * uDetail;\n  vec2 a = vec2(fbm(p + vec2(0.0, t * 0.12)), fbm(p + vec2(5.2, 1.3) - t * 0.1));\n  vec2 b = vec2(fbm(p + 2.5 * a + vec2(1.7, 9.2) + t * 0.08), fbm(p + 2.5 * a + vec2(8.3, 2.8) - t * 0.07));\n  return smoothstep(0.3, 0.78, fbm(p + 2.5 * b));\n}\n\n// 02 SHOAL: blobs scatter, then converge into one ring-formation\nfloat pShoal(vec2 p, float t){\n  float asp = uRes.x / uVH;\n  vec2 c0 = vec2(asp * 0.5, 0.5);\n  float g = smoothstep(-0.2, 0.85, sin(t * 0.35));\n  float s = 0.0;\n  for (int i = 0; i < 9; i++){\n    float fi = float(i);\n    vec2 orbit = c0 + vec2(sin(t * 0.31 * (1.0 + 0.13 * fi) + fi * 2.1) * asp * 0.42,\n                           cos(t * 0.27 * (1.0 + 0.11 * fi) + fi * 1.3) * 0.4);\n    float ang = t * 0.9 + fi * 0.698;\n    vec2 tight = c0 + 0.15 * uDetail * vec2(cos(ang), sin(ang));\n    vec2 c = mix(orbit, tight, g);\n    float r = (0.055 + 0.025 * sin(fi * 3.1 + t)) * uDetail;\n    vec2 d = p - c;\n    s += r * r / dot(d, d);\n  }\n  return clamp(smoothstep(0.45, 1.5, s) + 0.18 * (noise(p * 7.0 + t * 0.3) - 0.35), 0.0, 1.0);\n}\n\n// 03 RIPPLE: rings dropping onto the surface and interfering\nfloat pRipple(vec2 p, float t){\n  float asp = uRes.x / uVH;\n  float v = 0.0;\n  for (int i = 0; i < 6; i++){\n    float fi = float(i);\n    float per = 5.0 + fi * 0.7;\n    float tt = t + fi * 1.9;\n    float k = floor(tt / per);\n    float age = mod(tt, per);\n    vec2 c = vec2(hash11(k * 7.0 + fi * 3.3) * asp, hash11(k * 3.1 + fi * 11.0));\n    float d = length(p - c) / uDetail;\n    float front = age * 0.17;\n    float band = exp(-pow((d - front) * 8.0, 2.0));\n    float rip = 0.55 + 0.45 * cos((d - front) * 55.0);\n    v += band * rip * (1.0 - age / per) * smoothstep(0.0, 0.4, age);\n  }\n  v += 0.08 * fbm(p * 3.0 + t * 0.05);\n  return clamp(v, 0.0, 1.0);\n}\n\n// 04 BAIT BALL: a spinning sphere of dots fed by spiral streams\nfloat pVortex(vec2 p, float t){\n  float asp = uRes.x / uVH;\n  vec2 c = vec2(asp * 0.5 + 0.08 * sin(t * 0.2), 0.5 + 0.05 * cos(t * 0.27));\n  vec2 d = (p - c) / uDetail;\n  float r = length(d);\n  float a = atan(d.y, d.x);\n  float R = 0.27 + 0.04 * sin(t * 0.6);\n  float arms = 0.5 + 0.5 * sin(a * 5.0 + log(r + 0.001) * 7.0 - t * 1.6);\n  float ball = smoothstep(R * 1.15, R * 0.3, r);\n  float rim = exp(-pow((r - R) * 14.0, 2.0));\n  float outer = smoothstep(1.0, 0.2, r) * arms * 0.4;\n  return clamp(ball * (0.55 + 0.45 * arms) + rim * 0.6 + outer, 0.0, 1.0);\n}\n\n// 05 SCALES: overlapping arcs with a shimmer band sweeping across\nfloat pScales(vec2 p, float t){\n  vec2 s = p * 6.0 * uDetail;\n  s.y += t * 0.15;\n  s.x += sin(s.y * 0.45 + t * 0.7) * 0.35;\n  vec2 base = floor(s);\n  float best = 1e3, bd = 1.0;\n  for (int j = -1; j <= 1; j++){\n    for (int i = -1; i <= 1; i++){\n      float row = base.y + float(j);\n      vec2 cc = vec2(base.x + float(i) + 0.5 + 0.5 * mod(row, 2.0), row);\n      float d = length(s - cc);\n      if (d < 0.75 && row < best){ best = row; bd = d; }\n    }\n  }\n  float shimmer = 0.5 + 0.5 * sin(dot(p, vec2(2.0, 1.3)) * 2.2 - t * 1.4);\n  shimmer = pow(shimmer, 2.0);\n  float rim = smoothstep(0.42, 0.74, bd);\n  return clamp(rim * (0.3 + 0.7 * shimmer) + (1.0 - bd / 0.75) * 0.35 * shimmer, 0.0, 1.0);\n}\n\n// 06 CAUSTIC: light netting on the sea floor\nfloat pCaustic(vec2 p, float t){\n  vec2 pp = p * 5.0 * uDetail - 250.0;\n  vec2 i = pp;\n  float c = 1.0;\n  float inten = 0.005;\n  float t0 = t * 0.5 + 23.0;\n  for (int n = 0; n < 5; n++){\n    float tt = t0 * (1.0 - (3.5 / float(n + 1)));\n    i = pp + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));\n    c += 1.0 / length(vec2(pp.x / (sin(i.x + tt) / inten), pp.y / (cos(i.y + tt) / inten)));\n  }\n  c /= 5.0;\n  c = 1.17 - pow(c, 1.4);\n  return clamp(pow(abs(c), 8.0), 0.0, 1.0);\n}\n\n// 07 ROE: columns of spheres drifting upward at their own pace\nfloat pRoe(vec2 p, float t){\n  vec2 s = p * 5.0 * uDetail;\n  float v = 0.0;\n  for (int k = -1; k <= 1; k++){\n    float col = floor(s.x) + float(k);\n    float sp = 0.25 + 0.5 * hash11(col * 1.7 + 0.3);\n    vec2 q = vec2(s.x, s.y - t * sp);\n    float rowb = floor(q.y);\n    for (int j = -1; j <= 1; j++){\n      float row = rowb + float(j);\n      vec2 h = hash22(vec2(col, row));\n      if (h.x < 0.2) continue;\n      float r = 0.12 + 0.32 * h.y;\n      vec2 c = vec2(col + 0.5 + (h.x - 0.5) * 0.4 + 0.12 * sin(t * 0.8 + row), row + 0.5);\n      float d = length(q - c);\n      float disc = smoothstep(r, r * 0.7, d);\n      float ring = smoothstep(r * 0.5, r * 0.85, d) * disc;\n      float shade = disc * (0.45 + 0.55 * smoothstep(r, 0.0, length(q - c - vec2(-0.3, 0.3) * r)));\n      v = max(v, mix(shade, ring, step(0.6, h.x)) * (0.55 + 0.45 * h.y));\n    }\n  }\n  return v;\n}\n\n// 08 SWELL: long interfering swells, best with heavy lattice warp\nfloat pSwell(vec2 p, float t){\n  p *= uDetail * 2.0;\n  float w = 0.0;\n  w += sin(p.x * 3.1 + p.y * 1.2 - t * 1.1);\n  w += sin(p.x * -1.7 + p.y * 2.9 - t * 0.8 + 1.3) * 0.8;\n  w += sin(p.x * 5.3 - p.y * 0.7 - t * 1.7 + fbm(p * 1.5 + t * 0.1) * 4.0) * 0.5;\n  w += sin(length(p - vec2(0.2, 1.2)) * 8.0 - t * 1.3) * 0.4;\n  return smoothstep(-0.2, 1.0, w / 2.7);\n}\n\n// ---------- Subtle set: mostly low tones, teal only at the peaks ----------\n\n// 09 DRIFT: faint, slow clouds of slightly larger dots\nfloat pDrift(vec2 p, float t){\n  p *= 2.2 * uDetail;\n  float n = fbm(p + vec2(t * 0.06, t * 0.03));\n  float m = fbm(p * 0.5 - vec2(t * 0.04, 0.0) + 4.0);\n  return 0.1 + 0.7 * smoothstep(0.42, 0.68, n) * (0.4 + 0.6 * smoothstep(0.35, 0.6, m));\n}\n\n// 10 BREATH: one soft round mass, slowly swelling and settling\nfloat pBreath(vec2 p, float t){\n  float asp = uRes.x / uVH;\n  vec2 c = vec2(asp * 0.62 + 0.03 * sin(t * 0.13), 0.48);\n  float d = length(p - c) / uDetail;\n  float b = 0.5 + 0.5 * sin(t * 0.5);\n  float R = 0.25 + 0.1 * b;\n  float core = smoothstep(R + 0.3, R - 0.1, d) * (0.45 + 0.3 * b);\n  float halo = 0.15 * exp(-pow((d - R - 0.08) * 10.0, 2.0)) * b;\n  return core + halo + 0.06 * fbm(p * 2.0 + t * 0.05);\n}\n\n// 11 TIDE LINE: a gentle waterline rising and falling along the bottom\nfloat pTide(vec2 p, float t){\n  float y = 0.28 + 0.06 * sin(t * 0.25)\n          + 0.025 * sin(p.x * 3.0 * uDetail + t * 0.6)\n          + 0.012 * sin(p.x * 7.0 * uDetail - t * 0.9);\n  float below = smoothstep(y + 0.02, y - 0.35, p.y);\n  float edge = exp(-pow((p.y - y) * 40.0, 2.0));\n  return below * 0.32 + edge * 0.6;\n}\n\n// 12 DROP: a single ripple now and then, the rest stays still\nfloat pDrop(vec2 p, float t){\n  float asp = uRes.x / uVH;\n  float per = 9.0;\n  float k = floor(t / per);\n  float age = mod(t, per);\n  vec2 c = vec2((0.25 + 0.5 * hash11(k * 5.3)) * asp, 0.25 + 0.5 * hash11(k * 9.1));\n  float d = length(p - c) / uDetail;\n  float front = age * 0.12;\n  float band = exp(-pow((d - front) * 12.0, 2.0));\n  float rip = 0.5 + 0.5 * cos((d - front) * 70.0);\n  return band * rip * (1.0 - age / per) * 0.75;\n}\n\n// 13 PASSING: a long soft shape glides across, then empty water\nfloat pPass(vec2 p, float t){\n  float asp = uRes.x / uVH;\n  float per = 12.0;\n  float v = 0.0;\n  for (int i = 0; i < 2; i++){\n    float tt = t + float(i) * per * 0.5;\n    float k = floor(tt / per) + float(i) * 17.0;\n    float ph = mod(tt, per) / per;\n    float y = 0.25 + 0.5 * hash11(k * 3.7);\n    float x = mix(-0.4, asp + 0.4, ph);\n    if (hash11(k * 1.3) < 0.5) x = asp - x;\n    vec2 d = (p - vec2(x, y + 0.05 * sin(ph * 9.42))) / uDetail;\n    d.x *= 0.4;\n    float body = smoothstep(0.24, 0.0, length(d));\n    v = max(v, body * (0.6 + 0.4 * noise(p * 12.0 + t)) * 0.7);\n  }\n  return v;\n}\n\n// 14 PLANKTON: scattered single dots blinking in and out\nfloat pPlankton(vec2 p, float t){\n  vec2 h = hash22(floor(p * uVH + 0.5));\n  float ph = fract(t * (0.08 + 0.15 * h.x) + h.y);\n  float tw = smoothstep(0.0, 0.15, ph) * smoothstep(0.5, 0.15, ph);\n  float dens = smoothstep(0.35, 0.75, fbm(p * 1.2 * uDetail + t * 0.03));\n  return tw * step(0.8, h.y * 0.5 + h.x * 0.5 + dens * 0.25) * (0.4 + 0.5 * dens);\n}\n\n// 15 DEPTH: light from the surface, fading down into the dark\nfloat pDepth(vec2 p, float t){\n  float top = smoothstep(-0.1, 1.0, p.y);\n  float sh = fbm(vec2(p.x * 3.0 * uDetail + t * 0.1, p.y * 1.2 - t * 0.05));\n  float rays = 0.5 + 0.5 * sin(p.x * 9.0 * uDetail + sh * 4.0 + t * 0.2);\n  return top * top * (0.3 + 0.6 * rays * sh);\n}\n\n// 16 CONTOUR: thin depth lines slowly shifting, like a sea chart\nfloat pContour(vec2 p, float t){\n  float n = fbm(p * 1.1 * uDetail + vec2(t * 0.03, -t * 0.02));\n  float f = fract(n * 9.0);\n  float line = smoothstep(0.12, 0.0, min(f, 1.0 - f));\n  return line * 0.6 * (0.6 + 0.4 * noise(p * 3.0 - t * 0.05));\n}\n\n// Lava: soft blobs rise and sink, stretch, merge and split, with pools at the top and bottom\nfloat pLava(vec2 p, float t){\n  float asp = uRes.x / uVH;\n  vec2 q = vec2((p.x - asp * 0.5) / uDetail + asp * 0.5, (p.y - 0.5) / uDetail + 0.5);\n  float f = 0.0;\n  for (int i = 0; i < 7; i++){\n    float fi = float(i);\n    float sp = 0.07 + 0.05 * hash11(fi * 3.1 + 0.7);\n    float ph = t * sp + hash11(fi + 9.2) * 6.2832;\n    float y = 0.5 - 0.62 * cos(ph);                           // slow rise and fall through the lamp\n    float x = asp * (0.14 + 0.72 * hash11(fi + 1.3)) + 0.05 * asp * sin(t * 0.11 + fi * 1.7);\n    float r = 0.075 + 0.055 * hash11(fi * 7.7);\n    vec2 d = q - vec2(x, y);\n    d.y *= 0.75 + 0.25 * abs(cos(ph));                        // stretch tall while moving fastest\n    f += r * r / (dot(d, d) + 1e-4);\n  }\n  f += 0.012 / pow(q.y + 0.04, 2.0) + 0.008 / pow(1.04 - q.y, 2.0);   // pools at the bottom and top\n  f *= 1.0 + 0.12 * (fbm(q * 3.0 + t * 0.04) - 0.5);                 // wobble the edges\n  float body = smoothstep(0.7, 1.3, f);\n  float core = smoothstep(1.3, 4.5, f);\n  float halo = smoothstep(0.3, 0.7, f);\n  return 0.1 * halo + 0.6 * body + 0.3 * core;\n}\n\n// Silk: a sheet of fabric folding slowly, lit from the top left with a soft sheen on the crests\nfloat silkH(vec2 q, float t){\n  float w = fbm(q * 0.7 + vec2(t * 0.025, -t * 0.02)) - 0.5;\n  float across = dot(q, vec2(-0.6, 0.8));\n  float u = dot(q, vec2(0.8, 0.6)) + 0.22 * sin(across * 2.1 + t * 0.15) + 0.35 * w;   // long diagonal folds, gently bent\n  return 0.55 * sin(u * 13.0 + t * 0.22) + 0.35 * sin(u * 5.3 - t * 0.16 + 1.3) + 0.1 * sin(u * 23.0 + across * 3.0 + t * 0.3);\n}\nfloat pSilk(vec2 p, float t){\n  vec2 q = p / uDetail;\n  float e = 0.003;\n  float h = silkH(q, t);\n  vec2 gr = vec2(silkH(q + vec2(e, 0.0), t) - h, silkH(q + vec2(0.0, e), t) - h) / e;\n  vec3 n = normalize(vec3(-gr * 0.07, 1.0));\n  vec3 L = normalize(vec3(-0.6, 0.6, 0.5));\n  float lit = smoothstep(-0.35, 0.35, dot(n.xy, normalize(L.xy)));    // light side vs shadow side of each fold\n  float sheen = pow(max(dot(reflect(-L, n), vec3(0.0, 0.0, 1.0)), 0.0), 14.0);\n  return 0.03 + 0.72 * lit + 0.3 * sheen;\n}\n\nfloat field(vec2 p, float t){\n  if (uPattern < 0.5) return pCurrent(p, t);\n  if (uPattern < 1.5) return pShoal(p, t);\n  if (uPattern < 2.5) return pRipple(p, t);\n  if (uPattern < 3.5) return pVortex(p, t);\n  if (uPattern < 4.5) return pScales(p, t);\n  if (uPattern < 5.5) return pCaustic(p, t);\n  if (uPattern < 6.5) return pRoe(p, t);\n  if (uPattern < 7.5) return pSwell(p, t);\n  if (uPattern < 8.5) return pDrift(p, t);\n  if (uPattern < 9.5) return pBreath(p, t);\n  if (uPattern < 10.5) return pTide(p, t);\n  if (uPattern < 11.5) return pDrop(p, t);\n  if (uPattern < 12.5) return pPass(p, t);\n  if (uPattern < 13.5) return pPlankton(p, t);\n  if (uPattern < 14.5) return pDepth(p, t);\n  if (uPattern < 15.5) return pContour(p, t);\n  if (uPattern < 16.5) return pLava(p, t);\n  return pSilk(p, t);\n}\n\nvec3 ramp(float v){\n  return v < 0.5 ? mix(gC1, uC2, v * 2.0) : mix(uC2, uC3, v * 2.0 - 1.0);\n}\n\nfloat mouseFall(vec2 pos){\n  vec2 d = pos - uMouse;\n  float R = uVH * 0.22;\n  return uMouseOn * exp(-dot(d, d) / (R * R));\n}\n\n// Water surface: sum of damped ring waves from clicks and from the cursor's wake.\n// Returns (push direction * height, height).\nvec3 water(vec2 p){\n  vec3 o = vec3(0.0);\n  for (int i = 0; i < 12; i++){\n    vec4 r = uRip[i];\n    if (r.w <= 0.0) continue;\n    float age = uClock - r.z;\n    vec2 d = p - r.xy;\n    float dist = length(d);\n    float lam = uVH * 0.035 * (0.45 + r.w) * (1.0 + age * 0.5);    // wavelength, widens as it spreads\n    float s = dist - age * uVH * (0.22 + 0.28 * r.w);              // distance from the wave front\n    if (abs(s) > lam * 2.5) continue;                                 // far from this ring: skip the maths\n    float env = exp(-s * s / (lam * lam * 1.5)) * exp(-age * (2.4 - r.w)) * r.w;\n    float h = sin(s / lam * 6.2832) * env;\n    o += vec3(d / max(dist, 1.0) * h, h);\n  }\n  return o;\n}\n\n// The wake a finger leaves: each point along the path sends out one soft swell (a crest with a dip\n// behind it) that widens and settles. The swells overlap into a smooth wake, not a train of rings.\nvec3 wake(vec2 p){\n  vec3 o = vec3(0.0);\n  for (int i = 0; i < 16; i++){\n    vec4 k = uWake[i];\n    if (k.w <= 0.0) continue;\n    float age = uClock - k.z;\n    vec2 d = p - k.xy;\n    float dist = length(d);\n    float w = uVH * (0.03 + age * 0.05);                 // swell width, broadens as it settles\n    float x = (dist - uVH * (0.015 + age * 0.12)) / w;   // distance from the crest, in widths\n    if (abs(x) > 3.0) continue;\n    float h = -x * exp(-x * x) * 1.6 * k.w * exp(-age * 3.2);\n    o += vec3(d / max(dist, 1.0) * h, h);\n  }\n  return o;\n}\n\n// Returns dot coverage at frag; val gets the tone of that dot.\nfloat coverage(vec2 frag, out float val){\n  frag.y -= uScroll;   // screen to page space, so everything scrolls with the page\n  vec2 q = frag / uVH;\n  float wt = uTime * 0.15;\n  vec2 w = vec2(fbm(q * 1.8 + vec2(wt, 0.0)), fbm(q * 1.8 + vec2(3.1, 7.7) - vec2(0.0, wt))) - 0.5;\n  vec2 g = frag + uWarp * uVH * 0.08 * w;\n\n  vec2 center;\n  float maxR;\n  if (uGrid < 0.5){\n    center = (floor(g / uCell) + 0.5) * uCell;\n    maxR = 0.5;\n  } else {\n    float h = uCell * 0.8660254;\n    float row = floor(g.y / h);\n    float off = mod(row, 2.0) * 0.5 * uCell;\n    float col = floor((g.x - off) / uCell);\n    center = vec2((col + 0.5) * uCell + off, (row + 0.5) * h);\n    maxR = 0.433;\n  }\n  // The grid itself never moves with the cursor (that reads as stretching). Instead, like light through\n  // a moving surface, each dot shifts a little inside its own cell and swells or shrinks with the water.\n  vec3 wv = water(center) + wake(center);                         // one water sample per dot\n  vec2 toM = center - uMouse;\n  vec2 lean = -toM / max(length(toM), 1.0) * uMouseStr * 0.25 * mouseFall(center);   // dots lean toward the cursor\n  vec2 local = g - center + (wv.xy * 0.35 + lean) * uCell;\n\n  float v = field(center / uVH + uOffset, uTime);\n  v = clamp((v - 0.5) * uContrast + 0.5 + uLevel, 0.0, 1.0);\n  v = clamp(v + uMouseStr * 0.5 * mouseFall(center), 0.0, 1.0);\n  v = clamp(v + wv.z * 0.6, 0.0, 1.0);             // crests swell the dots, troughs shrink them\n  val = v;\n\n  float r = min(maxR, mix(uMin, 1.0, sqrt(v)) * 0.5 * uGain) * uCell;\n  float aa = uPx * 0.8;\n  float d;\n  if (uShape < 0.5 || (uShape > 2.5)) d = length(local);\n  else if (uShape < 1.5) d = max(abs(local.x), abs(local.y)) * 1.12;\n  else d = (abs(local.x) + abs(local.y)) * 0.7071 * 1.3;\n  float m = smoothstep(r + aa, r - aa, d);\n  if (uShape > 2.5) m *= smoothstep(r * 0.55 - aa, r * 0.55 + aa, d);  // ring\n  return m;\n}\n\nvoid main(){\n  vec2 frag = gl_FragCoord.xy;\n  // how far down the page this pixel is (0 top, 1 bottom): the water darkens as you sink\n  float depth = clamp(1.0 - (frag.y * uMaskY.x + uMaskY.y), 0.0, 1.0);\n  float dk = uDeepAmt * smoothstep(0.0, 1.0, depth);\n  gBg = mix(uBg, uBgDeep, dk); gC1 = mix(uC1, uC1Deep, dk); gC4 = mix(uC4, uC4Deep, dk);\n  float v1;\n  float m1 = coverage(frag, v1) * uDotAlpha;\n  // the page's content fades the pattern down behind it (one lookup in a small soft mask)\n  float open1 = uBoxN > 0.5 ? 1.0 - smoothstep(0.02, 0.9, texture2D(uMask, vec2(frag.x / uRes.x, frag.y * uMaskY.x + uMaskY.y)).a) : 1.0;\n  float gain = mix(uCoverGain, uOpenGain, open1);\n  m1 = clamp(m1 * gain, 0.0, 1.0);\n\n  // premultiplied composite: background, then ghost layer, then dots\n  vec4 bg = vec4(gBg * uBgAlpha, uBgAlpha);\n  vec4 P = bg;\n  if (uGlow > 0.001){\n    vec2 gd = frag - uMouse;\n    float GR = uVH * uGlowSize;\n    float g = min(1.0, uGlow * 1.5) * exp(-dot(gd, gd) / (GR * GR));\n    vec3 glowCol = mix(mix(uC2, uC3, 0.6), vec3(1.0), 0.45);   // pale, close to white\n    P = vec4(glowCol * g, g) + P * (1.0 - g);\n  }\n  vec4 base = P;   // background + cursor light, used as the vignette target\n  if (uChroma > 0.001){\n    float v2;\n    float m2 = clamp(coverage(frag + vec2(0.7071, -0.7071) * uChroma * uCell, v2) * uDotAlpha * gain, 0.0, 1.0);\n    float lum = dot(gBg, vec3(0.299, 0.587, 0.114));\n    if (lum > 0.5 && uBgAlpha > 0.5) P.rgb *= 1.0 - m2 * (1.0 - gC4);\n    else P.rgb = 1.0 - (1.0 - P.rgb) * (1.0 - gC4 * m2);\n    P.a = P.a + m2 * (1.0 - P.a);\n  }\n  // the overlay sits in the water: over the background and the ghost layer, under the halftone dots,\n  // which thin out over it so the dot texture shows on it without hiding it. Its colour is pushed\n  // the other way first, so the saturation pass at the end leaves it as drawn.\n  float logoA = 0.0;\n  if (uLogoOn > 0.5){\n    vec2 lu = vec2(frag.x / uRes.x, (frag.y - uVB) / uVH);\n    if (lu.y >= 0.0 && lu.y <= 1.0){\n      vec4 L = texture2D(uLogo, lu);\n      logoA = L.a;\n      float ll = dot(L.rgb, vec3(0.299, 0.587, 0.114));\n      vec3 lc = clamp(ll + (L.rgb - ll) / max(uSat, 0.05), 0.0, 1.0);\n      P = vec4(lc * L.a, L.a) + P * (1.0 - L.a);\n    }\n  }\n  m1 *= 1.0 - 0.55 * logoA;\n  vec3 dotCol = mix(ramp(v1), uPink, uPinkAmt * open1 * smoothstep(0.15, 0.85, v1));\n  P = vec4(dotCol * m1, m1) + P * (1.0 - m1);\n\n  vec2 uv = vec2(frag.x / uRes.x, (frag.y - uVB) / uVH) - 0.5;   // vignette sits on the screen\n  uv.x *= uRes.x / uVH;\n  P = mix(P, base, uVignette * smoothstep(0.35, 1.05, length(uv) * 1.25));\n\n  float l = dot(P.rgb, vec3(0.299, 0.587, 0.114));\n  P.rgb = clamp(mix(vec3(l), P.rgb, uSat), 0.0, 1.0);\n  P.rgb = min(P.rgb, vec3(P.a));\n  gl_FragColor = P;\n}\n");
})();
