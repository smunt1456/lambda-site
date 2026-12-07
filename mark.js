// The Lambda wordmark under the class photo, made of dots riding the water.
//
// The logo (assets/lambda-mark.png) is turned into a halftone: a hex grid of dots, each as big as
// the share of the logo under it, so solid strokes come out solid and the speckled edges speckle.
// When the section scrolls into view the dots pour in as one stream from the left edge of the screen,
// bend down past the start of the word and run on along it, gathering into the logo left to right. From then on every dot is carried by the water: a slow swell that stretches and bends
// the whole mark, plus the background's own ripples and the wake of the cursor (shoalBg.waterAt),
// so it looks printed on the surface. Scroll back up past it and it scatters again, ready to
// gather the next time.
//
// The dots live on one fixed, screen-sized canvas (so they can fly in from off the section), one
// layer back: just above the halftone water and under the page's content, so the footer covers
// them as they come out from behind it. The <img> in the section is invisible and just holds the
// logo's place on the page.

const clamp = (v, a = -1, b = 1) => Math.min(b, Math.max(a, v));
const easeOut = (t) => 1 - (1 - t) ** 3;

export function initMark(section) {
  const img = section.querySelector('.mark__img');
  const canvas = document.createElement('canvas');
  canvas.className = 'mark__dots';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) { img.style.opacity = 1; canvas.remove(); return; } // the plain logo, sitting still

  let dots = [], cell = 5, built = '', dpr = 1, W = 0, H = 0;
  let state = 'idle', t0 = 0, raf = 0, near = false, color = '#e44d6b';

  // a halftone of the logo at the size it's shown: one dot per hex cell, sized by coverage
  const build = () => {
    const bw = Math.round(img.clientWidth), bh = Math.round(img.clientHeight);
    const key = `${bw}x${bh}`;
    if (!bw || !bh || !img.naturalWidth || key === built) return;
    built = key;
    cell = Math.min(7, Math.max(3.4, bw / 170));
    const off = document.createElement('canvas');
    off.width = bw; off.height = bh;
    const g = off.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, bw, bh);
    const px = g.getImageData(0, 0, bw, bh).data;
    // ink colour, from the most solid pixel
    for (let i = 3, best = 0; i < px.length; i += 4) if (px[i] > best) { best = px[i]; color = `rgb(${px[i - 3]},${px[i - 2]},${px[i - 1]})`; if (best >= 255) break; }
    // summed-area table of alpha, so each cell's coverage is four lookups
    const S = new Float64Array((bw + 1) * (bh + 1));
    for (let y = 0; y < bh; y++) {
      let row = 0;
      for (let x = 0; x < bw; x++) {
        row += px[(y * bw + x) * 4 + 3] / 255;
        S[(y + 1) * (bw + 1) + x + 1] = S[y * (bw + 1) + x + 1] + row;
      }
    }
    const cover = (x0, y0, x1, y1) => {
      x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0));
      x1 = Math.min(bw, Math.ceil(x1)); y1 = Math.min(bh, Math.ceil(y1));
      if (x1 <= x0 || y1 <= y0) return 0;
      const s = S[y1 * (bw + 1) + x1] - S[y0 * (bw + 1) + x1] - S[y1 * (bw + 1) + x0] + S[y0 * (bw + 1) + x0];
      return s / ((x1 - x0) * (y1 - y0));
    };
    const rowH = cell * 0.866;
    dots = [];
    for (let j = 0, y = rowH / 2; y < bh; j++, y += rowH) {
      for (let x = (j % 2 ? cell : cell / 2); x < bw; x += cell) {
        const c = cover(x - cell / 2, y - rowH / 2, x + cell / 2, y + rowH / 2);
        if (c < 0.05) continue;
        dots.push({ tx: x, ty: y, r: cell * 0.62 * Math.sqrt(c), seed: Math.random(), sx: 0, sy: 0, delay: 0, dur: 1 });
      }
    }
    if (state !== 'idle') state = 'done'; // resized mid-flight: just show it formed
  };

  const size = () => {
    dpr = Math.min(2, devicePixelRatio || 1);
    W = innerWidth; H = innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    build();
  };

  // one stream of dots: it pours in from the left edge of the screen, bends down past the left
  // end and runs on rightwards along it, so the left letters fill first and the stragglers settle
  // last at the far end (like a flock coming in to land)
  const gather = (rect) => {
    state = 'gather'; t0 = performance.now();
    const bw = rect.width, bh = rect.height;
    for (const d of dots) {
      const u = d.tx / bw; // 0 at the left end of the word, 1 at the right
      // off the left edge of the screen, above the word: a wedge that streams in from the edge
      const k = Math.random();
      d.sx = -12 - (1 - k) * Math.max(120, rect.left * 0.9 + W * 0.08);
      d.sy = rect.top - bh * 1.35 + Math.random() * bh * 0.5 + k * bh * 0.7;
      // the bend: in over the left end of the word, from where it runs on rightwards
      d.qx = rect.left + bw * (0.02 + Math.random() * 0.2);
      d.qy = rect.top + bh * (0.35 + Math.random() * 0.6);
      d.delay = u * 1.9 + Math.random() * 0.6;   // the left of the word first, the far end last
      d.dur = 1.5 + Math.random() * 0.8 + u * 0.3; // all settled in about 4½ s
    }
  };

  // the water under the logo, sampled on a coarse grid each frame and blended between samples
  const GX = 26, GY = 8, wsx = new Float32Array(GX * GY), wsy = new Float32Array(GX * GY), wh = new Float32Array(GX * GY);
  const sampleWater = (rect) => {
    const sea = window.shoalBg;
    for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
      const k = j * GX + i;
      if (!sea) { wsx[k] = wsy[k] = wh[k] = 0; continue; }
      const w = sea.waterAt(rect.left + (i / (GX - 1)) * rect.width, rect.top + (j / (GY - 1)) * rect.height);
      wsx[k] = w.sx; wsy[k] = w.sy; wh[k] = w.h;
    }
  };
  const lerpGrid = (a, u, v) => {
    const x = Math.min(GX - 1.001, Math.max(0, u * (GX - 1))), y = Math.min(GY - 1.001, Math.max(0, v * (GY - 1)));
    const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, k = j * GX + i;
    return (a[k] * (1 - fx) + a[k + 1] * fx) * (1 - fy) + (a[k + GX] * (1 - fx) + a[k + GX + 1] * fx) * fy;
  };

  const frame = (now) => {
    raf = 0;
    const rect = img.getBoundingClientRect();
    // scrolled back up above it: scatter, so it gathers again next time
    if (rect.top > H + 40 && state !== 'idle') state = 'idle';
    if (state === 'idle' && rect.top < H * 0.8 && rect.bottom > 0 && dots.length) gather(rect);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    if (state !== 'idle') {
      const t = now / 1000, el = (now - t0) / 1000;
      sampleWater(rect);
      const A = cell * 1.15;          // swell size, in proportion to the dots
      const bw = rect.width, bh = rect.height;
      let flying = false;
      ctx.fillStyle = color;
      ctx.beginPath();
      for (const d of dots) {
        // where this bit of the logo is now: its place on the page, moved by the swell and the water
        const u = d.tx / bw, v = d.ty / bh;
        const sx = lerpGrid(wsx, u, v), sy = lerpGrid(wsy, u, v), h = lerpGrid(wh, u, v);
        let x = rect.left + d.tx
          + A * (0.9 * Math.sin(d.ty * 0.021 + t * 0.9) + 0.6 * Math.sin((d.tx + d.ty) * 0.0085 - t * 0.62))
          + clamp(sx * 1.3) * cell * 2.4;
        let y = rect.top + d.ty
          + A * (1.1 * Math.sin(d.tx * 0.012 - t * 0.75) + 0.5 * Math.sin(d.ty * 0.03 + d.tx * 0.004 + t * 1.2))
          - clamp(h * 1.3) * cell * 1.8 + clamp(sy * 1.3) * cell * 1.2;
        let r = d.r * (1 + 0.3 * clamp(h * 1.3));
        if (state === 'gather') {
          const p = Math.min(1, Math.max(0, (el - d.delay) / d.dur));
          if (p < 1) flying = true;
          if (p <= 0) continue;
          const e = 1 - (1 - p) * (1 - p);
          // along the stream's curve (start, bend, its place in the word) ...
          const a = (1 - e) * (1 - e), b = 2 * (1 - e) * e, c = e * e;
          const fx = a * d.sx + b * d.qx + c * x, fy = a * d.sy + b * d.qy + c * y;
          // ... swirling together on a shared flow, which calms as they land
          const amp = 38 * (1 - e) * Math.min(1, p * 4);
          x = fx + Math.sin(fy * 0.013 + el * 2.1 + d.seed * 2) * amp;
          y = fy + Math.cos(fx * 0.011 - el * 1.7 + d.seed * 2) * amp * 0.7;
          r *= 0.3 + 0.7 * e;
        }
        if (y < -20 || y > H + 20) continue;
        ctx.moveTo(x + r, y);
        ctx.arc(x, y, r, 0, Math.PI * 2);
      }
      ctx.fill();
      if (state === 'gather' && !flying) state = 'done';
    }
    if (near || state === 'gather') raf = requestAnimationFrame(frame);
    else ctx.clearRect(0, 0, W, H);
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(frame); };

  new IntersectionObserver(([e]) => {
    near = e.isIntersecting;
    // well out of sight below the screen (scrolled back up): scatter, ready to gather again
    if (!near && e.boundingClientRect.top > 0) state = 'idle';
    if (near) kick();
  }, { rootMargin: '300px 0px' }).observe(section);
  addEventListener('resize', () => { size(); kick(); });
  if (img.complete && img.naturalWidth) size(); else img.addEventListener('load', () => { size(); kick(); }, { once: true });
  new ResizeObserver(() => { build(); kick(); }).observe(img);
}
