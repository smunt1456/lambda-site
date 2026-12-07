// "Ally's scaly picture": the class photo under a coat of scales, laid out exactly
// as in the Figma frames "FINAL - cream" and "FINAL - Pale pink" (scales-layout.js).
//
// Which scales come off:
//   · every scale inside the border (see border() in layout) can be brushed off: it flips up
//     on its top hinge and lifts away for good, a shed scale never comes back.
//     Shed nearly all of them and the rest cascade off.
//   · the border scales (a row along the top and a band down each side) stay put; a
//     brush just tips them up a little and they spring back. Uncover everyone and they
//     frame the group.
// All scales are drawn fully opaque, like the Opal scale in Figma.
// Each scale rides a little spring, a stroke ripples outward from the cursor and
// quicker swipes catch a wider band. The "shed" slider fades the whole coat.
// setOption() swaps between the cream and pale pink scale art.
import { FRAME, SCALE, OPTIONS, SCALES } from './scales-layout.js';
import { scalePicture } from './photo.js';

const STIFF = 0.12, DAMP = 0.76; // the spring each scale rides on
const BRUSH = 0.8; // brush radius at a slow stroke, in half scale widths…
const BRUSH_FAST = 1.6; // …and at a quick swipe
const RIPPLE_MS = 45; // flip delay per half scale width of distance from the cursor
const FINISH = 0.9; // shed this share of the covered scales and the rest follow
const COVERED_ALPHA = 1; // the Opal scale is fully opaque in Figma

// Portal ("Drift"): while the coat is down, the closed scales over the group thin out and thicken
// again, so the photo shows through like something glimpsed through a portal. Each scale drifts
// clear and clouds over at its own pace, and neighbours share a slow mood that wanders across the
// coat, so clear patches gather and move. Returns how see-through a closed scale is (0 solid … ~0.9)
// from its spot (ax, ny: x scaled to the frame's shape, y 0–1) and the time t (s).
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// a steady pseudo-random number 0–1 per scale (and per salt), so each scale keeps its own pace
const hash = (i, salt = 0) => { const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453; return x - Math.floor(x); };
const SEE_BASE = 0.18; // how see-through every closed scale is, before the drift: the group shows faintly from the start
const SEE_GAIN = 0.8;  // how strongly the drifting clear patches open up
const DRIFT_SPEED = 1.625; // 1 = the original pace (1.25, then 30% faster again)
const drift = (s, t) => {
  const mood = 0.5 + 0.5 * Math.sin(s.ax * 2.6 - t * 0.35) * Math.cos(s.ny * 3.4 + t * 0.27);
  const v = 0.5 + 0.5 * Math.sin(t * (0.5 + 0.4 * hash(s.i, 6)) + hash(s.i, 7) * 30);
  return 0.88 * mood * (0.35 + 0.65 * v);
};
const WOBBLE = 0.18; // how hard a brush tips up a White scale

// one image per option; every scale in an option uses the same art, as in Figma
const ART = Object.fromEntries(Object.entries(OPTIONS).map(([key, o]) => {
  const im = new Image();
  im.src = o.art;
  return [key, im];
}));


export function initScales(frame, { option = 'cream', startOpen = false } = {}) {
  const canvas = frame.querySelector('canvas');
  const slider = frame.closest('section').querySelector('.scales__shed');
  const ctx = canvas.getContext('2d');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [IW, IH] = scalePicture.size;
  const scales = SCALES.map(([fx, fy], i) => ({
    fx, fy, covered: false, // "covered" = over a face, so it can be shed (set in layout)
    x: 0, y: 0, cx: 0, cy: 0,
    o: 0, v: 0, t: 0, goal: 0, at: 0,
    jitter: ((i * 37) % 11) / 11, i,
  }));
  // draw strictly from the bottom row up, so every scale's rounded edge laps over the one
  // below it (a few in the Figma layer order are out of step and show a straight edge)
  const drawOrder = [...scales].sort((a, b) => b.fy - a.fy || a.fx - b.fx);
  let current = OPTIONS[option] ? option : 'cream';
  let W = 0, H = 0, k = 1, sw = 0, sh = 0, dpr = 1, sprite = null;
  let last = null, raf = 0, shed = 0, finished = false, lastBuzz = 0, laidOut = false;
  let wantOpen = startOpen && !reduce; // the state to start in, if asked for before the first layout
  let portalRaf = 0, onScreen = false;
  const t0 = performance.now();

  const buildSprite = () => {
    const im = ART[current];
    if (!im.complete || !im.naturalWidth || !sw) { sprite = null; return; }
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(sw * dpr));
    c.height = Math.max(1, Math.round(sh * dpr));
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(im, 0, 0, c.width, c.height);
    sprite = c;
  };

  const layout = () => {
    const rect = frame.getBoundingClientRect();
    dpr = Math.min(2, devicePixelRatio || 1);
    W = rect.width; H = rect.height;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    k = W / FRAME[0];
    sw = SCALE[0] * k; sh = SCALE[1] * k;
    // the scales that stay for good: a row along the top and a scalloped band down each
    // side, framing the group (in Figma frame units). Everything else can be shed.
    const border = (sc) => sc.fy <= 60 || sc.fx + SCALE[0] <= 230 || sc.fx >= 1250;
    scales.forEach((sc) => {
      sc.x = sc.fx * k; sc.y = sc.fy * k;
      sc.cx = sc.x + sw / 2; sc.cy = sc.y + sh * 0.45;
      sc.covered = !border(sc);
      // startOpen: the coat starts off, so the photo shows until slap() brings it down
      // (unless slap() was already asked for before the first layout)
      if (!laidOut && wantOpen && sc.covered) { sc.o = sc.t = sc.goal = 1; }
    });
    if (!laidOut && wantOpen) finished = true;
    laidOut = true;
    buildSprite();
    draw();
  };

  const draw = () => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!sprite) return;
    ctx.scale(dpr, dpr);
    const base = 1 - shed * 0.85;
    const P = !reduce, t = (performance.now() - t0) / 1000, asp = W / (H || 1);
    // bottom rows first, upper rows overlap them
    for (const sc of drawOrder) {
      const o = sc.o, oc = Math.min(1, Math.max(0, o));
      if (sc.covered && o > 0.985) continue; // shed
      // the portal pattern thins each closed scale over the group to its own level: a scale's
      // jitter nudges it a little off its neighbours so the coat shimmers in graded steps
      let see = 0;
      if (P && sc.covered && oc < 0.5) {
        const raw = drift({ ax: sc.cx / (W || 1) * asp, ny: sc.cy / (H || 1), i: sc.i }, t * DRIFT_SPEED);
        see = Math.min(0.93, SEE_BASE + raw * SEE_GAIN * (0.8 + 0.4 * sc.jitter)) * (1 - oc * 2);
      }
      ctx.save();
      ctx.globalAlpha = base * COVERED_ALPHA * (sc.covered ? 1 - oc * oc * 0.9 : 1) * (1 - see);
      // flip up on the top hinge: tip toward edge-on (and, if shedding, fade out); clearer scales tip up a touch
      const lift = o + see * 0.15;
      ctx.translate(sc.x + sw / 2, sc.y);
      ctx.rotate((sc.jitter - 0.5) * oc * 0.5);
      ctx.scale(1 - oc * 0.15, Math.cos(Math.min(1, lift) * Math.PI * 0.5));
      ctx.drawImage(sprite, -sw / 2, 0, sw, sh);
      ctx.restore();
    }
  };


  const tick = (now) => {
    let moving = false;
    for (const sc of scales) {
      if (sc.goal !== sc.t) {
        if (now >= sc.at) sc.t = sc.goal;
        else { moving = true; continue; }
      }
      if (reduce) { sc.o = sc.t; sc.v = 0; continue; }
      if (sc.o === sc.t && sc.v === 0) continue;
      sc.v = (sc.v + (sc.t - sc.o) * STIFF) * DAMP;
      sc.o += sc.v;
      // a covered scale lifting away stops the moment it's gone, so it never
      // springs back into a faint ghost
      if (sc.covered && sc.t === 1 && sc.o >= 1) { sc.o = 1; sc.v = 0; }
      if (Math.abs(sc.t - sc.o) < 0.002 && Math.abs(sc.v) < 0.002) { sc.o = sc.t; sc.v = 0; }
      moving = true;
    }
    draw();
    raf = moving ? requestAnimationFrame(tick) : 0;
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(tick); };

  // shed a covered scale after a delay that grows with distance; once shed, it stays gone
  const shedScale = (sc, delay) => {
    if (sc.goal === 1) return false;
    sc.goal = 1;
    sc.at = performance.now() + (reduce ? 0 : delay);
    return true;
  };
  // tip a White scale up a little; its spring brings it back down
  const wobble = (sc, strength) => {
    if (reduce || Math.abs(sc.v) > 0.04 || sc.o > 0.1) return;
    sc.v += WOBBLE * (0.45 + 0.55 * strength);
  };

  // nearly all the covered scales shed: the rest cascade off, rippling out from the last stroke
  const checkFinish = (p) => {
    const group = scales.filter((sc) => sc.covered);
    const open = group.filter((sc) => sc.goal === 1).length / group.length;
    if (finished || open < FINISH) return;
    finished = true;
    for (const sc of group) if (sc.goal === 0) shedScale(sc, 120 + (Math.hypot(sc.cx - p.x, sc.cy - p.y) / (sw / 2)) * 60);
  };

  // brush every scale the cursor passes over between two pointer samples
  const brush = (a, b) => {
    const r = sw / 2;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const fast = Math.min(1, len / (r * 0.9)); // 0 slow … 1 quick swipe
    const R = r * (BRUSH + (BRUSH_FAST - BRUSH) * fast);
    const steps = Math.max(1, Math.ceil(len / (r * 0.4)));
    let flipped = 0;
    for (let i = 1; i <= steps; i++) {
      const px = a.x + ((b.x - a.x) * i) / steps, py = a.y + ((b.y - a.y) * i) / steps;
      for (const sc of scales) {
        const d = Math.hypot(sc.cx - px, sc.cy - py);
        if (d >= R) continue;
        if (sc.covered) { if (shedScale(sc, (d / r) * RIPPLE_MS)) flipped++; }
        else wobble(sc, 1 - d / R);
      }
    }
    if (flipped) {
      if (navigator.vibrate && matchMedia('(hover: none)').matches && performance.now() - lastBuzz > 70) { navigator.vibrate(4); lastBuzz = performance.now(); }
      checkFinish(b);
    }
    kick();
  };

  const pos = (e) => { const bb = canvas.getBoundingClientRect(); return { x: e.clientX - bb.left, y: e.clientY - bb.top }; };
  canvas.addEventListener('pointermove', (e) => {
    const p = pos(e);
    if (last && Math.hypot(p.x - last.x, p.y - last.y) > 0.5) brush(last, p);
    last = p;
  });
  // a click (or a tap that barely moves) on the picture slams the shed scales back down
  let down = null;
  canvas.addEventListener('pointerdown', (e) => { last = pos(e); down = { ...last, t: performance.now() }; canvas.setPointerCapture?.(e.pointerId); });
  canvas.addEventListener('pointerleave', () => { last = null; });
  canvas.addEventListener('pointerup', (e) => {
    const p = pos(e);
    if (down && Math.hypot(p.x - down.x, p.y - down.y) < 8 && performance.now() - down.t < 450) slap();
    down = null;
    if (matchMedia('(hover: none)').matches) last = null;
  });

  slider?.addEventListener('input', () => {
    shed = slider.value / 100;
    draw();
  });

  // reduced motion / no pointer: the slider is the accessible way to see the photo
  if (reduce && slider) { slider.value = 60; shed = 0.6; }

  const setOption = (key) => {
    if (!OPTIONS[key]) return;
    current = key;
    frame.style.backgroundColor = OPTIONS[key].bg;
    buildSprite();
    draw();
  };
  setOption(current);

  new ResizeObserver(layout).observe(frame);
  // draw as soon as each option's art has loaded
  Object.values(ART).forEach((im) => im.addEventListener('load', () => { buildSprite(); draw(); }));

  // put every shed scale back, settling down in a ripple from the middle of the picture
  const restore = () => {
    const now = performance.now();
    for (const sc of scales) {
      if (sc.goal === 0) continue;
      sc.goal = 0;
      sc.at = now + (reduce ? 0 : 80 + Math.hypot(sc.cx - W / 2, sc.cy - H / 2) / (sw / 2) * 45);
    }
    finished = false;
    kick();
  };

  // close the coat again row by row, top row first: every shed scale drops back into place
  const closeRows = (perRow = 70) => {
    if (!laidOut) return;
    // the layout's rows aren't perfectly level, so group them by height in steps of a third of a scale
    const ROW = SCALE[1] / 3, top = Math.min(...scales.map((sc) => sc.fy));
    const now = performance.now();
    let any = false;
    for (const sc of scales) {
      if (sc.goal === 0) continue;
      any = true;
      sc.goal = 0;
      sc.at = now + (reduce ? 0 : Math.round((sc.fy - top) / ROW) * perRow + sc.jitter * 20);
    }
    if (!any) return;
    finished = false;
    kick();
  };

  // slam every shed scale back down: a quick sweep from the top, each one flung shut
  // rather than settling, and the print takes the knock
  const slap = () => {
    if (!laidOut) { wantOpen = false; return; }
    const now = performance.now();
    let any = false;
    for (const sc of scales) {
      if (sc.goal === 0) continue;
      any = true;
      sc.goal = 0;
      sc.v = reduce ? 0 : -0.32; // already swinging down when it lets go
      sc.at = now + (reduce ? 0 : (sc.y / H) * 110 + sc.jitter * 25);
    }
    if (!any) return;
    finished = false;
    kick();
    if (!reduce) {
      const print = frame.closest('.scales__print');
      setTimeout(() => {
        print?.animate([
          { translate: '0 0', scale: '1' },
          { translate: '0 5px', scale: '0.992', offset: 0.25 },
          { translate: '0 -2px', scale: '1.003', offset: 0.6 },
          { translate: '0 0', scale: '1' },
        ], { duration: 260, easing: 'ease-out' });
      }, 150);
    }
  };

  // take the whole coat off at once, with no animation: done while the picture is off screen,
  // so the next slap() brings every scale down again
  const openAll = () => {
    if (reduce) return;
    if (!laidOut) { wantOpen = true; return; }
    for (const sc of scales) if (sc.covered) { sc.o = sc.t = sc.goal = 1; sc.v = 0; sc.at = 0; }
    finished = true;
    draw();
  };

  // lift the whole coat off where you can see it: the scales flip up and away in a quick
  // sweep, starting from the edge that's leaving the screen (from: 'top' or 'bottom')
  const openUp = (from = 'bottom') => {
    if (!laidOut) { wantOpen = !reduce; return; }
    const now = performance.now();
    for (const sc of scales) {
      if (!sc.covered || sc.goal === 1) continue;
      const k = from === 'top' ? sc.y / H : 1 - sc.y / H;
      shedScale(sc, k * 260 + sc.jitter * 50);
    }
    finished = true;
    kick();
  };

  // keep the portal moving while the picture is on screen and there are closed scales to see through
  const portalLoop = () => {
    portalRaf = 0;
    if (!onScreen || reduce) return;
    if (!raf) draw(); // tick() draws anyway while scales are moving
    portalRaf = requestAnimationFrame(portalLoop);
  };
  new IntersectionObserver(([e]) => {
    onScreen = e.isIntersecting;
    if (onScreen && !portalRaf) portalRaf = requestAnimationFrame(portalLoop);
  }).observe(frame);

  return { setOption, restore, slap, openAll, openUp, closeRows, get option() { return current; } };
}
