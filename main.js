import { members } from './members.js';
import { renderTin, initTins } from './tins.js';
import { initScales } from './scales.js';
import { initMark } from './mark.js';
import { initCatch, noWidow } from './catch.js';

const $ = (s) => document.querySelector(s);
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

// on touch screens there's no hover: say tap / swipe instead (before the letters are split up)
if (matchMedia('(hover: none)').matches) {
  const hint = document.querySelector('.meet__hint span');
  if (hint) hint.textContent = 'tap a tin to crack it open.';
  const sh = document.querySelector('.scales__hint');
  if (sh) sh.textContent = 'swipe across the scales to shed them.';
}

// ── the fish ─────────────────────────────────────────────────
// Everyone's own fish (assets/members/<id>.png, from the class's fish sheet).
// face: which way the art points, so a released fish can be mirrored/rotated to swim forward
const FACE = {
  ally: 'right', diya: 'right', gianna: 'left', heather: 'right', kaela: 'left', karina: 'right',
  kayla: 'right', lily: 'left', max: 'right', melinda: 'left', mira: 'left', raymond: 'left',
  sidy: 'right', sumant: 'right', sydney: 'right', tyler: 'right',
};

// Swim cycles (tools/swimframes.py): 8 frames of the body bending head-to-tail.
const SWIM_FRAMES = 8;
const swimFrames = new Map(); // id → [Image, …], loaded on first use
function framesFor(id) {
  if (!swimFrames.has(id)) {
    swimFrames.set(id, Array.from({ length: SWIM_FRAMES }, (_, i) => {
      const im = new Image();
      im.src = `assets/swim/${id}/${i}.webp`;
      return im;
    }));
  }
  return swimFrames.get(id);
}

// ── hero: the header animation (FINALHEADER.gif as a looping video on black, screened onto the water) ──
const stage = $('.hero__stage');
if (reduceMotion) { const v = $('.hero__fish'); v.removeAttribute('autoplay'); v.pause(); }
// as you scroll away the hero art drifts down at ~half page speed, swells and fades out,
// gone before it could reach the edge of the hero
let ticking = false;
const heroScroll = () => {
  ticking = false;
  const p = Math.min(1, Math.max(0, scrollY / (innerHeight * 0.75)));
  const fade = 1 - p * p * (3 - 2 * p);   // smooth fall to 0
  stage.style.transform = `translate3d(0, ${scrollY * 0.45}px, 0) scale(${1 + 0.55 * p})`;
  stage.style.opacity = fade;
  stage.style.visibility = fade < 0.01 ? 'hidden' : '';
};
addEventListener('scroll', () => {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(heroScroll);
}, { passive: true });
heroScroll();

// ── fish popping out of their tins ───────────────────────────
// When a tin opens its fish pops out: it leaps out of the can, somersaults
// while it looks for a spot, and lands on whichever corner of its tin has the
// most room (any of the four), settling level with its nose pointing out.
// There it stays, treading water: a slow tail beat, a gentle bob and sway.
// It follows its tin, so it scrolls and floats along with it. When the tin is closed again
// the fish turns and dives back in before the lid shuts over it.
const perched = new Set();
const outOf = new Set(); // member ids whose fish is already out
let perchRaf = 0, perchLast = 0;

// The koi are drawn from above, diving nose-down: flipped top to bottom they swim level
// instead. NOSE: radians the (flipped) nose still points below straight ahead.
const FLIP_Y = new Set(['diya', 'sumant']);
const NOSE = { sumant: -0.3 };
const FISH_W = 0.74; // fish length, as a share of its tin's width
const POP_S = 1.05; // seconds from the tin to its corner
const LID_OFF = 0.12; // how far the tin is open (0–1) before its fish comes out: just past the first crack
const BACK_S = 0.6; // seconds to dive back into a closing tin (the lid takes about as long)

const rand = (a, b) => a + Math.random() * (b - a);
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const easeOutBack = (t, k = 1.7) => 1 + (k + 1) * (t - 1) ** 3 + k * (t - 1) ** 2;
const easeOutCubic = (t) => 1 - (1 - t) ** 3;
const area = (a, b) => Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l)) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t));
const box = (r) => ({ l: r.left, t: r.top, r: r.right, b: r.bottom });

// Where a fish settles: one of its tin's four corners, tucked in over it (cx: right side,
// cy: bottom). Which way is "out" from the corner sets how it faces and tilts.
const SPOTS = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([cx, cy]) => ({ cx, cy, fx: cx ? 0.9 : 0.1, fy: cy ? 0.9 : 0.07 }));
const perchAt = (r, sp, hw) => {
  const vw = document.documentElement.clientWidth;
  // never hanging off the side of the screen: slide it back on instead
  const x = Math.min(Math.max(r.left + r.width * sp.fx, hw * 0.85 + 4), vw - hw * 0.85 - 4);
  return { x, y: r.top + r.height * sp.fy };
};
const fishShare = () => FISH_W;

// the corner with the most room. A tin with a neighbour on only one side (the outer columns,
// and both columns on a phone) sends its fish out the open side, so two fish never meet in the
// gap between tins; otherwise the corner clearest of other tins and fish wins.
function pickSpot(tinEl, w, h) {
  const r = tinEl.getBoundingClientRect();
  const others = [...document.querySelectorAll('.tin')].filter((t) => t !== tinEl).map((t) => t.getBoundingClientRect());
  const sameRow = others.filter((o) => Math.min(o.bottom, r.bottom) - Math.max(o.top, r.top) > r.height * 0.4);
  const left = sameRow.some((o) => o.right <= r.left + r.width * 0.5);
  const right = sameRow.some((o) => o.left >= r.right - r.width * 0.5);
  const tins = others.map(box);
  // where the other fish are landing, not where they are mid-leap
  const fish = [...perched].map((f) => {
    const q = perchAt(f.tin.getBoundingClientRect(), f.corner, f.hw);
    return { l: q.x - f.hw, r: q.x + f.hw, t: q.y - f.hh, b: q.y + f.hh };
  });
  let best = SPOTS[1], bestScore = Infinity;
  for (const sp of SPOTS) {
    if (left !== right && (sp.cx ? right : left)) continue; // that side faces the neighbour
    const p = perchAt(r, sp, w / 2);
    const b = { l: p.x - w / 2, r: p.x + w / 2, t: p.y - h / 2, b: p.y + h / 2 };
    let score = 0;
    for (const t of tins) score += area(b, t);
    for (const q of fish) score += area(b, q) * 3;
    score *= rand(0.9, 1.1);
    score += rand(0, w * h * 0.04); // a little variety when corners tie
    if (score < bestScore) { bestScore = score; best = sp; }
  }
  return best;
}

// the popped-out fish live in a page-sized layer that trims anything past the screen's sides,
// so a fish rocking at the edge can never make the page scroll sideways
let layer = null;
const fishLayer = () => {
  if (!layer) { layer = document.createElement('div'); layer.className = 'fish-layer'; document.body.appendChild(layer); }
  return layer;
};

// the tin is closing: its fish turns and dives back in through the gap the lid closes last
function recall(m) {
  for (const f of perched) if (f.id === m.id && !f.back) { f.back = true; f.bt = 0; f.waiting = false; }
}

function release(m, tinEl) {
  // reopened while its fish was still diving back in: let that one finish vanishing and send out a fresh one
  for (const f of perched) if (f.id === m.id && f.back) { f.el.remove(); perched.delete(f); outOf.delete(m.id); }
  if (outOf.has(m.id)) return;
  outOf.add(m.id);
  const cycle = framesFor(m.id);
  const el = new Image();
  el.src = cycle[0].src;
  el.className = 'release';
  el.alt = '';
  el.style.opacity = 0;
  const go = () => {
    const aspect = el.naturalWidth / el.naturalHeight || 1;
    const r = tinEl.getBoundingClientRect();
    const share = fishShare();
    const w = r.width * (aspect >= 1 ? share : share * aspect);
    const corner = pickSpot(tinEl, w, w / aspect);
    const { cx, cy } = corner;
    // at rest: facing out of its corner, each at its own tilt: anywhere from level to
    // a moderate nose-up (top corners) or nose-down (bottom ones), now and then a touch the other way
    const out = cx ? 1 : -1;
    const tilt = rand(-0.3, 0.6) * (cy ? 1 : -1); // never steeper than ~35° before the rocking
    const rest = out > 0 ? tilt : Math.PI - tilt;
    // a fish heading left is mirrored rather than turned over, so it never ends up belly-up
    const mirror = out;
    const restR = out > 0 ? rest : rest - Math.PI;
    // it leaves the tin nose-up, then somersaults once round (the way it's going) and lands at rest
    const startR = out > 0 ? -Math.PI / 2 : Math.PI / 2;
    const dir = out;
    const spin = wrapA(restR - startR) + dir * Math.PI * 2;
    const f = {
      id: m.id, el, tin: tinEl, cycle, frame: 0, aspect, corner, mirror, startR, spin, hw: w / 2, hh: w / aspect / 2,
      art: (FACE[m.id] === 'left' ? -1 : 1), flipY: FLIP_Y.has(m.id) ? -1 : 1, nose: NOSE[m.id] || 0,
      t: reduceMotion ? POP_S : 0,
      waiting: !reduceMotion, // until the lid is off far enough to let it out
      phase: rand(0, 6), seeds: [rand(0, 9), rand(0, 9), rand(0, 9)],
      sway: rand(0.03, 0.08), look: rand(0.05, 0.13), // how much it rocks, and how far it looks around
    };
    fishLayer().appendChild(el);
    perched.add(f);
    if (!perchRaf) { perchLast = performance.now(); perchRaf = requestAnimationFrame(perchLoop); }
  };
  let started = false;
  const start = () => { if (!started) { started = true; go(); } };
  if (el.complete && el.naturalWidth) start();
  else { el.addEventListener('load', start, { once: true }); el.addEventListener('error', start, { once: true }); setTimeout(start, 400); }
}

function perchLoop(now) {
  const dt = Math.max(0, Math.min(0.05, (now - perchLast) / 1000));
  perchLast = now;
  for (const f of perched) {
    if (f.back) { diveBack(f, dt); continue; }
    // hold the fish in the can until the lid has come off past where it jumps from
    if (f.waiting) {
      if (parseFloat(f.tin.style.getPropertyValue('--p')) < LID_OFF) { f.el.style.opacity = 0; continue; }
      f.waiting = false;
    }
    f.t += dt;
    const r = tinRect(f.tin);
    const share = fishShare();
    const w = r.width * (f.aspect >= 1 ? share : share * f.aspect);
    if (f.w !== w) { f.w = w; f.hw = w / 2; f.hh = w / f.aspect / 2; f.el.style.width = `${w}px`; }
    // from inside the can, up and over, to its corner
    // it jumps from just under the lid's edge as it comes away: the top-left corner on a corner
    // tab (that's where the peel starts), the top middle on the others
    const peelsFromCorner = f.tin.classList.contains('tin--corner');
    const x0 = r.left + scrollX + r.width * (peelsFromCorner ? 0.2 : 0.5), y0 = r.top + scrollY + r.height * 0.1;
    const p = perchAt(r, f.corner, f.hw);
    const x1 = p.x + scrollX, y1 = p.y + scrollY;
    const k = Math.min(1, f.t / POP_S);
    const along = easeOutBack(k, 1.1);
    const arc = Math.sin(Math.PI * Math.min(1, k * 1.08)) * r.height * 0.3; // leaps up, then drops onto the corner
    let x = x0 + (x1 - x0) * along, y = y0 + (y1 - y0) * along - arc;
    const s = 0.25 + 0.75 * easeOutBack(Math.min(1, f.t / (POP_S * 0.7)), 2.2);
    // one somersault while it looks for its corner, with a little wobble as it lands
    let rot = f.startR + f.spin * easeOutBack(easeOutCubic(k), 1.6);

    // treading water once it's there
    const [s1, s2, s3] = f.seeds;
    const settle = Math.min(1, Math.max(0, (f.t - POP_S) / 0.6));
    x += Math.sin(f.t * 0.9 + s1) * 5 * settle;
    y += Math.sin(f.t * 1.7 + s2) * 4 * settle;
    rot += (Math.sin(f.t * 1.7 + s2 + 0.8) * f.sway + Math.sin(f.t * 0.31 + s3) * f.look) * settle * f.mirror;
    // click ripples knock it about as they pass, and it bobs back (a small spring of its own)
    if (window.shoalBg && settle > 0) {
      const rp = window.shoalBg.ripplesAt(x - scrollX, y - scrollY);
      f.rvx = (f.rvx || 0) + (rp.sx * FLOAT.ripPush - (f.rox || 0) * FLOAT.stiff - (f.rvx || 0) * FLOAT.damp) * dt;
      f.rvy = (f.rvy || 0) + (rp.sy * FLOAT.ripPush - rp.h * FLOAT.ripLift - (f.roy || 0) * FLOAT.stiff - (f.rvy || 0) * FLOAT.damp) * dt;
      f.rox = Math.max(-22, Math.min(22, (f.rox || 0) + f.rvx * dt));
      f.roy = Math.max(-22, Math.min(22, (f.roy || 0) + f.rvy * dt));
      x += f.rox; y += f.roy; rot += f.rox * 0.012 * f.mirror;
    }

    // tail beat: quick during the leap, slow while resting
    f.phase += dt * (k < 1 ? 14 : 4.5);
    const turn = f.phase / (Math.PI * 2);
    const frame = Math.floor((turn - Math.floor(turn)) * SWIM_FRAMES) % SWIM_FRAMES;
    if (frame !== f.frame && f.cycle[frame].complete) { f.frame = frame; f.el.src = f.cycle[frame].src; }

    f.el.style.opacity = Math.min(1, f.t / 0.15);
    f.at = { x, y, rot, s }; // where it is now, so a dive back into the tin starts from here
    // right to left: face the art right (and turn the koi over), level its nose, mirror if it's heading left, then turn
    f.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) scale(${s.toFixed(3)}) `
      + `rotate(${rot.toFixed(3)}rad) scaleX(${f.mirror}) rotate(${(-f.nose).toFixed(3)}rad) scale(${f.art}, ${f.flipY})`;
  }
  perchRaf = perched.size ? requestAnimationFrame(perchLoop) : 0;
}

// the dive back: from where it is, a short hop up, then it turns nose-down (standing on end is
// the only way it fits) and drops into the middle of the can. It moves into the tin itself, between
// the open inside and the lid, so the closing lid slides over it.
function diveBack(f, dt) {
  f.bt += dt;
  const k = Math.min(1, f.bt / BACK_S);
  const r = tinRect(f.tin);
  const body = f.tin.querySelector('.tin__body');
  if (!f.inTin && body) {
    body.insertBefore(f.el, body.querySelector('.tin__lid'));
    f.el.style.zIndex = 2; // over the open inside, under the lid (which comes after it)
    f.inTin = true;
  }
  const x1 = r.left + scrollX + r.width * 0.5, y1 = r.top + scrollY + r.height * 0.5; // the middle of the can
  const a = f.at || { x: x1, y: y1, rot: 0, s: 1 };
  if (!f.at || reduceMotion) { f.el.remove(); perched.delete(f); outOf.delete(f.id); return; }
  const e = k * k * (3 - 2 * k);
  const x = a.x + (x1 - a.x) * e;
  const y = a.y + (y1 - a.y) * e - Math.sin(Math.PI * Math.min(1, k * 1.15)) * r.height * 0.18;
  // stand it on end, nose straight down: heading π/2, which the mirrored art holds as −π/2
  const want = f.mirror > 0 ? Math.PI / 2 : -Math.PI / 2;
  const turn = Math.min(1, k / 0.5);
  const rot = a.rot + wrapA(want - a.rot) * turn * turn * (3 - 2 * turn);
  const s = a.s * (1 - 0.7 * Math.max(0, (k - 0.35) / 0.65));
  f.phase += dt * 16; // quick tail beat
  const tb = f.phase / (Math.PI * 2);
  const frame = Math.floor((tb - Math.floor(tb)) * SWIM_FRAMES) % SWIM_FRAMES;
  if (frame !== f.frame && f.cycle[frame].complete) { f.frame = frame; f.el.src = f.cycle[frame].src; }
  f.el.style.opacity = 1 - Math.max(0, (k - 0.85) / 0.15);
  // page coordinates → the tin's own (it floats and tilts, so measure where it is right now)
  const br = body.getBoundingClientRect();
  const lx = x - (br.left + scrollX), ly = y - (br.top + scrollY);
  f.el.style.transform = `translate(${lx.toFixed(1)}px, ${ly.toFixed(1)}px) translate(-50%, -50%) scale(${s.toFixed(3)}) `
    + `rotate(${rot.toFixed(3)}rad) scaleX(${f.mirror}) rotate(${(-f.nose).toFixed(3)}rad) scale(${f.art}, ${f.flipY})`;
  if (k >= 1) { f.el.remove(); perched.delete(f); outOf.delete(f.id); }
}

// ── meet the lambdas: the tins ───────────────────────────────
const tray = $('#tray');
members.forEach((m, i) => tray.appendChild(renderTin(m, i)));
tray.__members = members;

initTins(tray, {
  onOpen: (m, el) => release(m, el),   // its fish pops out
  onClose: (m) => recall(m),           // and dives back in
});

// tins rise in as they scroll into view
const io = new IntersectionObserver(
  (entries) => entries.forEach((e) => e.isIntersecting && (e.target.classList.add('in'), io.unobserve(e.target))),
  { threshold: 0.15 },
);
tray.querySelectorAll('.tin').forEach((t) => io.observe(t));

// ── letters float on the water ───────────────────────────────
// Every letter of the text is its own little float on the water. Whole pictures
// (the tins) float as one piece; Ally's scaly picture stays put.
// · Your cursor is a hand in the water: letters near it are pushed away (harder
//   the faster you move), carried a little along your stroke and spun by the
//   swirl behind it, and pressed down while you hover. Then they bob back.
// · Click ripples and the cursor's wake in the halftone (shoal-bg.js) pass
//   through the text letter by letter, lifting and tipping them on the crests.
// · A very faint resting swell rolls through everything.
// the water as the page feels it: the shader's surface, turned up by FLOAT.water
const wet = (w) => ({ sx: w.sx * FLOAT.water, sy: w.sy * FLOAT.water, h: w.h * FLOAT.water });

const FLOAT = {
  reach: 110,      // px around the cursor that a letter feels the hand
  shove: 520,      // how hard a fast stroke pushes letters away
  drag: 0.19,      // how much they are carried along the stroke
  swirl: 0.17,     // how much the stroke spins them
  press: 1.9,      // px they dip while the cursor rests over them
  maxMove: 17,     // px a letter can be pushed off its spot
  swell: 0.8,      // px of resting swell
  swellRock: 0.9,  // degrees of resting swell (letters only)
  water: 1.3,       // how strongly the ripples and wake register (scales the surface before clamping)
  lift: 8,         // px a ripple crest of height 1 lifts a letter
  push: 4,         // px a ripple slope pushes it sideways
  tip: 14,         // degrees a letter tips on a full ripple slope
  stiff: 16,       // spring stiffness (1/s^2): how firmly it returns to its spot
  damp: 3.8,       // damping (1/s): lower bobs longer
  // whole pieces (tins, picture) move less than single letters
  bodyReach: 210, bodyShove: 290, bodyMove: 13, bodyRock: 2.2,
  // a click's ripple rings, as they pass: a push outward from where you clicked, a lift, a tip
  ripPush: 1400,   // px/s² outward on a full ring
  ripLift: 700,    // px/s² up on a crest
  ripSpin: 160,    // deg/s² of tip
};

// split text into letters (screen readers still get the plain text)
const TEXT = '.about__title, .about__body p, .meet__title, .meet__hint span, .catch__title, .catch__hint span, .scales__title, .scales__hint, .foot__group a, .foot__group > span';
const letters = [];
// body copy (everything but the headings) reacts to the water and the cursor more gently
const BODY_TEXT = 0.7;
if (!reduceMotion) for (const el of document.querySelectorAll(TEXT)) {
  const text = el.textContent;
  const k = el.matches('.about__title, .meet__title, .scales__title') ? 1 : BODY_TEXT;
  const said = document.createElement('span'); said.className = 'visually-hidden'; said.textContent = text;
  const shown = document.createElement('span'); shown.setAttribute('aria-hidden', 'true');
  const words = text.trim().split(/\s+/);
  // no widows: the last two words never break apart, so a line never ends a block on one word
  const tail = document.createElement('span'); tail.className = 'float-tail';
  words.forEach((part, wi) => {
    const word = document.createElement('span'); word.className = 'float-word';
    for (const ch of part) {
      const c = document.createElement('span'); c.className = 'float-letter'; c.textContent = ch;
      word.append(c);
      letters.push({ el: c, k, px: 0, py: 0, w: 0, x: 0, y: 0, a: 0, vx: 0, vy: 0, va: 0, shown: '' });
    }
    const inTail = words.length > 1 && wi >= words.length - 2;
    if (!inTail || wi === words.length - 2) { if (wi) shown.append(' '); }
    if (!inTail) shown.append(word);
    else if (wi === words.length - 2) { tail.append(word); shown.append(tail); }
    else tail.append(' ', word);
  });
  el.replaceChildren(said, shown);
}
// with motion reduced the text isn't split: a no-break space before the last word does the same
else for (const el of document.querySelectorAll(TEXT)) el.textContent = noWidow(el.textContent);
// "How to catch a lambda" builds its fish tray first, so it floats with the tins (its castle stays put)
initCatch($('.catch__stage'));
const bodies = [...document.querySelectorAll('.tin, .cg-tray')]
  .map((el) => ({ el, x: 0, y: 0, a: 0, vx: 0, vy: 0, va: 0, pl: 0, pt: 0, w: 0, h: 0 }));
const bodyOf = new Map(bodies.map((f) => [f.el, f]));
// a tin's box on screen right now, from its measured resting spot plus how far it's floating,
// so per-frame code never has to ask the browser for layout
function tinRect(el) {
  const f = bodyOf.get(el);
  if (!f || !f.w) return el.getBoundingClientRect();
  const left = f.pl + f.x, top = f.pt + f.y - scrollY;
  return { left, top, width: f.w, height: f.h, right: left + f.w, bottom: top + f.h };
}

if (window.shoalBg && !reduceMotion) {
  // each letter's resting spot in page coordinates, measured once per layout
  const measure = () => {
    for (const f of letters) {
      const r = f.el.getBoundingClientRect();
      f.px = r.left + r.width / 2 - f.x; f.py = r.top + r.height / 2 - f.y + scrollY; f.w = r.width;
    }
    for (const f of bodies) {
      const r = f.el.getBoundingClientRect();
      f.pl = r.left - f.x; f.pt = r.top - f.y + scrollY; f.w = r.width; f.h = r.height;
    }
  };
  measure();
  document.fonts?.ready.then(measure);
  let measureSoon = 0;
  const measureLater = () => { cancelAnimationFrame(measureSoon); measureSoon = requestAnimationFrame(measure); };
  new ResizeObserver(measureLater).observe(document.body);
  // tins rise in and lift on hover with CSS transitions: re-measure once they've settled
  $('#tray').addEventListener('transitionend', (e) => { if (e.target.classList.contains('tin') && e.propertyName === 'translate') measureLater(); });

  // the cursor as a hand moving through the water: where it is and how fast it moves
  const hand = { x: -1e4, y: -1e4, vx: 0, vy: 0, t: 0, on: false };
  addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
    const now = performance.now();
    if (hand.on && hand.t) {
      const dt = Math.max(8, now - hand.t) / 1000;
      hand.vx += ((e.clientX - hand.x) / dt - hand.vx) * 0.5;
      hand.vy += ((e.clientY - hand.y) / dt - hand.vy) * 0.5;
    }
    hand.x = e.clientX; hand.y = e.clientY; hand.t = now; hand.on = true;
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => { hand.on = false; });

  const clamp = (v, m) => Math.max(-m, Math.min(m, v));
  const spring = (f, tx, ty, ta, hx, hy, ha, dt, max) => {
    f.vx += ((tx - f.x) * FLOAT.stiff - f.vx * FLOAT.damp + hx) * dt;
    f.vy += ((ty - f.y) * FLOAT.stiff - f.vy * FLOAT.damp + hy) * dt;
    f.va += ((ta - f.a) * FLOAT.stiff - f.va * FLOAT.damp + ha) * dt;
    f.x = clamp(f.x + f.vx * dt, max); f.y = clamp(f.y + f.vy * dt, max); f.a = clamp(f.a + f.va * dt, 30);
  };
  const place = (f) => {
    const tf = `translate(${f.x.toFixed(1)}px,${f.y.toFixed(1)}px) rotate(${f.a.toFixed(1)}deg)`;
    if (tf !== f.shown) { f.shown = tf; f.el.style.transform = tf === 'translate(0.0px,0.0px) rotate(0.0deg)' ? '' : tf; }
  };

  let lastT = performance.now();
  const ride = (now) => {
    const dt = Math.min(0.05, Math.max(0, (now - lastT) / 1000));
    lastT = now;
    // a hand that stops moving stops stirring the water
    const calm = Math.exp(-dt * 7);
    hand.vx *= calm; hand.vy *= calm;
    const sp = Math.min(1, Math.hypot(hand.vx, hand.vy) / 1200);
    const t = now / 1000, top = scrollY - 60, bottom = scrollY + innerHeight + 60;

    for (const f of letters) {
      if (f.py < top || f.py > bottom) continue;
      const cx = f.px, cy = f.py - scrollY;
      let hx = 0, hy = 0, ha = 0, dip = 0;
      if (hand.on) {
        let ex = cx - hand.x, ey = cy - hand.y; const d = Math.hypot(ex, ey) || 1;
        const near = Math.exp(-((d / FLOAT.reach) ** 2));
        if (near > 0.01) {
          ex /= d; ey /= d;
          hx = (ex * sp * FLOAT.shove + hand.vx * FLOAT.drag) * near;
          hy = (ey * sp * FLOAT.shove + hand.vy * FLOAT.drag) * near;
          ha = (ex * hand.vy - ey * hand.vx) * FLOAT.swirl * near; // the swirl behind the stroke spins them
          dip = near * FLOAT.press;
        }
      }
      { // the click ripples passing through
        const rp = window.shoalBg.ripplesAt(cx, cy);
        hx += rp.sx * FLOAT.ripPush; hy += rp.sy * FLOAT.ripPush - rp.h * FLOAT.ripLift; ha += rp.sx * FLOAT.ripSpin;
      }
      hx *= f.k; hy *= f.k; ha *= f.k; dip *= f.k;
      const w0 = wet(window.shoalBg.waterAt(cx, cy)), w = { sx: w0.sx * f.k, sy: w0.sy * f.k, h: w0.h * f.k };
      const ph = (f.px * 0.0042 + f.py * 0.0023) * Math.PI * 2;
      const swell = Math.sin(t * 1.05 - ph) * 0.65 + Math.sin(t * 0.63 - ph * 0.6 + 1.7) * 0.35;
      const tx = clamp(w.sx, 1) * FLOAT.push;
      const ty = -clamp(w.h, 1) * FLOAT.lift + clamp(w.sy, 1) * FLOAT.push * 0.5 - swell * FLOAT.swell + dip;
      const ta = clamp(w.sx, 1) * FLOAT.tip + Math.cos(t * 1.05 - ph) * FLOAT.swellRock;
      spring(f, tx, ty, ta, hx, hy, ha, dt, FLOAT.maxMove);
      place(f);
    }

    for (const f of bodies) {
      const T = f.pt - scrollY, L = f.pl;
      if (T + f.h < -80 || T > innerHeight + 80) continue;
      const R = L + f.w, B = T + f.h, cx = (L + R) / 2, cy = (T + B) / 2;
      const r = { width: f.w };
      let hx = 0, hy = 0, ha = 0, dip = 0;
      if (hand.on) {
        const qx = Math.max(L, Math.min(R, hand.x)), qy = Math.max(T, Math.min(B, hand.y));
        const near = Math.exp(-((Math.hypot(hand.x - qx, hand.y - qy) / FLOAT.bodyReach) ** 2));
        if (near > 0.01) {
          let ex = cx - hand.x, ey = cy - hand.y; const d = Math.hypot(ex, ey) || 1; ex /= d; ey /= d;
          hx = (ex * sp * FLOAT.bodyShove + hand.vx * FLOAT.drag * 0.7) * near;
          hy = (ey * sp * FLOAT.bodyShove + hand.vy * FLOAT.drag * 0.7) * near;
          ha = (-ex * sp * 30 + hand.vx * 0.01) * near;
          dip = near * FLOAT.press * 0.8;
        }
      }
      { // the click ripples passing through (a whole piece feels them a little less)
        const rp = window.shoalBg.ripplesAt(cx, cy);
        hx += rp.sx * FLOAT.ripPush * 0.7; hy += (rp.sy * FLOAT.ripPush - rp.h * FLOAT.ripLift) * 0.7; ha += rp.sx * FLOAT.ripSpin * 0.25;
      }
      const half = Math.min(r.width / 2, 160);
      const w = wet(window.shoalBg.waterAt(cx, cy)), wl = wet(window.shoalBg.waterAt(cx - half, cy)), wr = wet(window.shoalBg.waterAt(cx + half, cy));
      const ph = (cx * 0.0042 + (cy + scrollY) * 0.0023) * Math.PI * 2;
      const swell = Math.sin(t * 1.05 - ph) * 0.65 + Math.sin(t * 0.63 - ph * 0.6 + 1.7) * 0.35;
      const tx = clamp(w.sx, 1) * FLOAT.push;
      const ty = -clamp(w.h, 1) * FLOAT.lift * 0.8 + clamp(w.sy, 1) * FLOAT.push * 0.5 - swell * FLOAT.swell + dip;
      const ta = clamp(wl.h - wr.h, 1) * FLOAT.bodyRock + Math.cos(t * 1.05 - ph) * 0.12;
      spring(f, tx, ty, ta, hx, hy, ha, dt, FLOAT.bodyMove);
      place(f);
    }
    requestAnimationFrame(ride);
  };
  requestAnimationFrame(ride);
}

// ── ally's scale picture ─────────────────────────────────────
// the pale pink scales (Figma "FINAL - Pale pink"); the button puts every shed scale back
const scaly = initScales($('.scales__frame'), { option: 'pink' });
// The photo is covered when you reach it (the coat starts closed). Brush scales off to see
// everyone; scroll away (until less than AWAY of the photo is on screen) and whatever you shed
// closes back up, row by row, ready for the next visit.
{
  const frameEl = $('.scales__frame');
  // Scrolled away = less than AWAY of the photo left on screen, or (scrolling down past it, which the
  // short end of the page may not let take off screen) its middle risen into the top HIGH of the
  // screen, or the very bottom of the page reached. It counts as back once it's well in view again
  // (a little gap, so it can't flicker).
  const AWAY = 0.35, HIGH = 0.3;
  let away = true;
  const update = () => {
    const r = frameEl.getBoundingClientRect();
    const seen = Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0)) / (r.height || 1);
    const mid = (r.top + r.bottom) / 2 / innerHeight;
    // on phones the page can end before the photo rises that far: the bottom of the page counts too
    const atEnd = scrollY + innerHeight >= document.documentElement.scrollHeight - 4;
    if (seen < AWAY || mid < HIGH || (atEnd && mid < 0.55)) { if (!away) { away = true; scaly.closeRows(); } }
    else if (seen > AWAY + 0.1 && mid > HIGH + 0.06) away = false;
  };
  let pending = 0;
  addEventListener('scroll', () => { if (!pending) pending = requestAnimationFrame(() => { pending = 0; update(); }); }, { passive: true });
  addEventListener('resize', update);
  update();
}

// ── the Lambda wordmark under the photo: dots that gather and ride the water ──
initMark($('.mark'));
