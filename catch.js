// "How to catch a lambda": pop the bubbles rising from the castle; each holds a Lambda's bait,
// which draws their fish out of the castle. Find all sixteen and you win.
//
// Rebuilt from the drop-in <lambda-game> (html-website-component.netlify.app) as an ordinary part of
// the page, so it sits in the site's column, uses its heading and type, and rides the same water as
// everything else: the fish tray floats like the tins (main.js picks it up as a "body"; the castle
// stays put), and every fish and bubble here is pushed by the cursor, carried by its wake and knocked
// about by click ripples (window.shoalBg). Art: assets/catch (castle, bubbles) and the Lambdas' own
// fish (assets/members). Each page load starts a fresh round.

const ART = 'assets/catch/';
const A = {
  bubP: [176, 176], bubM: [174, 174], p1: [205, 206], p2: [214, 211], p3: [212, 203], p4: [231, 212],
  m1: [209, 196], m2: [223, 206], m3: [205, 207], m4: [235, 249], castle: [700, 770],
};
const src = (k) => `${ART}${k}.webp`;
// [name, bait, member id, which way the art faces, display width (px, before a random 46–62%), art w/h]
const FISH = [
  ['Tyler Genthe', 'Arizona Arnold Palmer', 'tyler', 'R', 196, 1.55],
  ['Sydney Starkey', 'Cucumbers', 'sydney', 'R', 187, 1.243],
  ['Mira Hubly', 'House Music', 'mira', 'L', 169, 2.414],
  ['Diya Rudra Sundaram', 'Spotify DJ', 'diya', 'R', 146, 1.542],
  ['Karina Calderon', 'Pomegranate seeds', 'karina', 'R', 144, 1.471],
  ['Ally Nguyen', 'Challengers', 'ally', 'R', 138, 1.571],
  ['Gianna Grilli', 'Fountain Pens', 'gianna', 'L', 197, 2.006],
  ['Kayla Rojas', 'Sonny Angels', 'kayla', 'R', 219, 1.816],
  ['Lily An', 'Sweet Potatoes', 'lily', 'L', 214, 1.595],
  ['Kaela Espinoza', 'Hunger Games', 'kaela', 'L', 118, 0.893],
  ['Heather Solano', 'Bojack Horseman', 'heather', 'R', 166, 1.277],
  ['Melinda Cordero Salinas', 'Vegan hot dogs', 'melinda', 'L', 153, 1.079],
  ['Raymond Lin', 'A really interesting horror documentary', 'raymond', 'L', 232, 1.928],
  ['Sumant Rajkumar', 'Nongshim Ramen', 'sumant', 'R', 203, 1.875],
  ['Sidy Tariq', 'Sour Skittles', 'sidy', 'R', 178, 1.759],
  ['Maxim Gabel', 'Charli XCX', 'max', 'R', 144, 1.684],
];
const N = FISH.length;
// no widows: a no-break space before the last word, so no line ends a block on one word
export const noWidow = (t) => t.trim().replace(/\s+(\S+)$/, '\u00a0$1');
const PINK = ['bubP', 'p1', 'p2', 'p3', 'p4'], MAUVE = ['bubM', 'm1', 'm2', 'm3', 'm4'];
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, m = 1) => Math.max(-m, Math.min(m, v));

// ── the water, as the page feels it (the same numbers as the letters in main.js) ──
// the cursor as a hand moving through the water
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
// One thing in the water (a fish or a bubble) at (cx, cy) on screen: it is shoved by a moving hand,
// lifted and pushed by the surface (ripples and the wake) and rides back to its path on a spring.
// o.dx, o.dy is how far it has been carried off its path.
function ride(o, cx, cy, dt, k = 1) {
  const sea = window.shoalBg;
  if (!sea) return;
  const w = sea.waterAt(cx, cy), r = sea.ripplesAt(cx, cy);
  const tx = clamp(w.sx * 1.3) * 6 * k, ty = (-clamp(w.h * 1.3) * 8 + clamp(w.sy * 1.3) * 2) * k;
  let fx = r.sx * 1400 * k, fy = (r.sy * 1400 - r.h * 700) * k;
  if (hand.on) {
    const ex = cx - hand.x, ey = cy - hand.y, d = Math.hypot(ex, ey) || 1;
    const near = Math.exp(-((d / 110) ** 2));
    if (near > 0.01) {
      const sp = Math.min(1, Math.hypot(hand.vx, hand.vy) / 1200);
      fx += (ex / d * sp * 520 + hand.vx * 0.19) * near * k;
      fy += (ey / d * sp * 520 + hand.vy * 0.19) * near * k;
    }
  }
  o.dvx = (o.dvx || 0) + ((tx - (o.dx || 0)) * 16 - (o.dvx || 0) * 3.8 + fx) * dt;
  o.dvy = (o.dvy || 0) + ((ty - (o.dy || 0)) * 16 - (o.dvy || 0) * 3.8 + fy) * dt;
  o.dx = clamp((o.dx || 0) + o.dvx * dt, 24);
  o.dy = clamp((o.dy || 0) + o.dvy * dt, 24);
}

export function initCatch(stage) {
  if (!stage) return;
  try { localStorage.removeItem('lambda-found-3'); } catch { /* private mode */ } // progress older versions saved
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  stage.innerHTML = `
    <div class="cg-scene"><div class="catch__castle"><img class="cg-castle-glow" src="${src('castle')}" alt=""><img class="cg-castle" src="${src('castle')}" alt="A castle in a cloud of mist"></div></div>
    <div class="cg-amb" aria-hidden="true"></div>
    <div class="cg-tray" role="group" aria-label="the Lambdas: pop bubbles to draw each one out"></div>
    <div class="cg-win" role="dialog" aria-label="every lambda caught" hidden>
      <div class="cg-tag">
        <i class="cg-ring"></i>
        <div class="cg-band"><h3>you caught every&nbsp;lambda</h3></div>
        <div class="cg-timer" aria-hidden="true"><i></i></div>
      </div>
    </div>`;
  // preload the bubble frames so pops don't flicker
  [...PINK, ...MAUVE].forEach((k) => { const im = new Image(); im.decoding = 'async'; im.src = src(k); });

  run(stage, reduce); // one round per page load (a refresh starts a fresh one)
}

// one round
function run(stage, reduce) {
  let alive = true;
  const timers = [];
  const later = (fn, ms) => { const id = setTimeout(() => { if (alive) fn(); }, ms); timers.push(id); return id; };
  const $ = (s) => stage.querySelector(s);
  const scene = $('.cg-scene'), castleBox = $('.catch__castle'), castle = $('.cg-castle'), ambLayer = $('.cg-amb'), tray = $('.cg-tray');
  const win = $('.cg-win');
  // a fresh round: clear what the last one left
  scene.querySelectorAll('.cg-fl, .cg-bub, .cg-bait, .cg-bgl, .cg-bbr').forEach((e) => e.remove());
  ambLayer.replaceChildren(); tray.replaceChildren();
  win.hidden = true; stage.classList.remove('watch');

  const CAST = A.castle[0] / A.castle[1];
  const CB = { l: 0.043, r: 0.956, t: 0.036, b: 0.97 }, DOOR = { x: 0.49, y: 0.8 }, BIG = 1.7, SWIM = 20;
  let W = 0, H = 0, GW = 0, GH = 0, fx0 = 0, yMin = 0.12, yMax = 0.86;
  const floats = [], bubs = [], queue = [];
  let k = 1; // how big the fish and bubbles are drawn: 1 in a full-size scene, smaller on short or narrow screens
  const cast = { x: 0, y: 0 };
  const side = () => stage.clientWidth >= 900;
  function layout() {
    const s = side();
    scene.style.bottom = s ? '0px' : `${tray.offsetHeight + 8}px`; // above the tray along the bottom
    W = scene.clientWidth; H = scene.clientHeight; GW = stage.clientWidth; GH = stage.clientHeight;
    k = Math.max(0.55, Math.min(1, H / 520, (s ? W - tray.offsetWidth - 8 : W) / 640));
    for (const f of floats) { f.w = f.w0 * k; f.h = f.w / f.ar; f.el.style.width = `${f.w}px`; }
    yMin = 0.12; yMax = 0.86;
    fx0 = s ? tray.offsetLeft + tray.offsetWidth + 8 : 0;
    // the castle fills the height, resting on the bottom and running on past the right edge of the
    // screen (the page trims it there); never so wide it crowds the tray, and its door stays in view
    const offR = Math.max(0, innerWidth - stage.getBoundingClientRect().right); // stage edge to screen edge
    let ch = Math.max(260, Math.min((H - 10) / (CB.b - CB.t), (W - fx0 - 12 + offR) / ((CB.r - CB.l) * CAST * 0.9)));
    if (!s) ch = Math.min(ch, (W * 0.78) / ((CB.r - CB.l) * CAST)); // narrow screens: a castle that fits the width
    let cw = ch * CAST;
    // wide screens: the drawing's right edge a little past the screen's; narrow ones (no side tray): centred
    let cx = s ? W + offR + cw * 0.08 - CB.r * cw + cw / 2 : W / 2 - ((CB.l + CB.r) / 2 - 0.5) * cw;
    const dxc = cx + (DOOR.x - 0.5) * cw, dm = cw * 0.14 + 18, dmin = fx0 + dm, dmax = W - dm;
    if (dxc < dmin) cx += dmin - dxc; else if (dxc > dmax) cx -= dxc - dmax;   // the whole door stays in view
    cast.x = cx + (DOOR.x - 0.5) * cw; cast.y = H - (CB.b - DOOR.y) * ch;
    Object.assign(castleBox.style, { width: `${cw}px`, height: `${ch}px`, left: `${cx - cw / 2}px`, bottom: `${-(1 - CB.b) * ch}px` });
  }
  layout();
  const ro = new ResizeObserver(() => { if (alive) layout(); });
  ro.observe(stage);

  // every visit starts fresh: the Lambdas found aren't remembered between page loads
  let found = {};
  const count = () => Object.keys(found).length;

  // the tray: every Lambda, a silhouette until their bait is found
  const btns = FISH.map((f, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.innerHTML = `<img alt="" src="assets/members/${f[2]}.png"><b></b><i></i>`;
    tray.appendChild(b);
    return b;
  });
  const paintTray = () => btns.forEach((b, i) => {
    b.classList.toggle('fnd', !!found[i]);
    const nm = b.querySelector('b'), bt = b.querySelector('i');
    nm.className = found[i] ? 'got' : '';
    // the first name (the rest on hover) and, once found, their bait under it
    nm.textContent = found[i] ? FISH[i][0].split(' ')[0] : '???';
    bt.textContent = found[i] ? noWidow(FISH[i][1]) : '';
    b.title = found[i] ? `${FISH[i][0]}'s bait: ${FISH[i][1]}` : '';
    b.setAttribute('aria-label', found[i] ? `${FISH[i][0]}, bait: ${FISH[i][1]}` : 'not found yet');
  });

  // fish: every Lambda starts hidden in the castle; their bait draws them out. Found ones swim in
  // two pairs of lanes, turning only at the ends of the tank.
  const lanePool = FISH.map((_, i) => (i + 0.5) / N).sort(() => Math.random() - 0.5);
  FISH.forEach((f, i) => {
    const el = document.createElement('div');
    el.className = 'cg-fl';
    el.innerHTML = `<img alt="" src="assets/members/${f[2]}.png">`;
    const w0 = f[4] * rnd(0.46, 0.62), w = w0 * k;
    el.style.width = `${w}px`;
    const o = {
      el, w, w0, ar: f[5], h: w / f[5], x: rnd(0.3, 0.9), y: rnd(yMin, yMax), fd: i % 2 ? 1 : -1, lp: lanePool[i],
      ph: rnd(0, 6.28), ph2: rnd(0, 6.28), face: f[3] === 'L' ? -1 : 1, fx: null, inside: !found[i], em: null, bs: 1, shrink: false, hold: 0,
    };
    if (o.inside) { el.style.visibility = 'hidden'; queue.push(i); } else el.classList.add('calm');
    floats.push(o);
    scene.appendChild(el);
  });
  // fish already out start spread along their lanes
  {
    const placed = [];
    floats.forEach((f) => {
      if (f.inside) return;
      const lo = fx0 + f.w * 0.6 + 16, hi = Math.max(lo + 1, W - f.w * 0.6 - 16), py = (yMin + f.lp * (yMax - yMin)) * H;
      let best = lo, bs = -1;
      for (let k = 0; k < 24; k++) {
        const px = rnd(lo, hi); let md = 1e9;
        placed.forEach((q) => { md = Math.min(md, Math.hypot(px - q[0], (py - q[1]) * 2)); });
        if (md > bs) { bs = md; best = px; }
      }
      f.x = best / W; f.y = py / H; placed.push([best, py]);
    });
  }
  queue.sort(() => Math.random() - 0.5); // the order they come out in
  function emerge(i, tx, ty, cardW) {
    const o = floats[i], lo = (fx0 + o.w * 0.6 * BIG + 16) / W;
    o.inside = false; o.em = 0; o.bs = BIG; o.shrink = false;
    const s = tx > cast.x ? -1 : tx < cast.x ? 1 : Math.random() < 0.5 ? -1 : 1;
    tx += s * ((cardW || 300) / 2 + o.w * 0.6 * BIG + 28);
    o.x = Math.min(1 - lo, Math.max(lo, tx / W)); o.y = Math.min(yMax, Math.max(yMin, ty / H));
    o.fd = o.x * W > cast.x ? 1 : -1;
    Object.assign(o.el.style, { opacity: '0', zIndex: '9', pointerEvents: 'none', visibility: '' });
    o.el.classList.add('glow');
  }

  // bubbles
  function frame(b, k, s) {
    const a = A[b.seq[k]], f = b.D / 160;
    b.im.src = src(b.seq[k]);
    b.im.style.width = `${a[0] * f}px`; b.im.style.height = `${a[1] * f}px`;
    b.im.style.transform = `translate(-50%,-50%) scale(${s})`;
  }
  function mk(small, x, y, D, parent) {
    D = D || (small ? rnd(12, 22) : rnd(80, 92) * k);
    const el = document.createElement('div');
    el.className = `cg-bub ${small ? 'small' : 'main'}`;
    el.style.width = el.style.height = `${D}px`;
    const im = document.createElement('img'); im.alt = '';
    el.appendChild(im); (parent || scene).appendChild(el);
    const b = {
      el, im, D, seq: Math.random() < 0.5 ? PINK : MAUVE, ox: x - D / 2, oy: y - D / 2, rx: x - D / 2, ry: y - D / 2, t: 0, pop: false, small, amb: false,
      ph: rnd(0, 6.28), ph2: rnd(0, 6.28), a1: rnd(26, 44), a2: rnd(16, 30), f1: rnd(1.5, 2.1), f2: rnd(0.5, 0.8),
      drift: (Math.random() < 0.5 ? -1 : 1) * rnd(10, 24), vy: rnd(40, 54), rise: 0, life: 0,
    };
    frame(b, 0, 1);
    if (!small) el.addEventListener('pointerdown', (e) => { e.preventDefault(); popB(b); popNear(b); });
    bubs.push(b);
    return b;
  }
  const AMB = 22;
  function spawnAmb(initial) {   // faint wobbly bubbles drifting up through the whole tank
    const b = mk(true, rnd(10, Math.max(30, GW - 10)), initial ? rnd(20, GH) : GH + 40, rnd(8, 30), ambLayer);
    b.amb = true; b.el.classList.add('amb');
    Object.assign(b, { vy: rnd(4, 9), a1: rnd(3, 7), a2: rnd(2, 4), f1: rnd(0.2, 0.4), f2: rnd(0.1, 0.2), drift: rnd(-0.5, 0.5) });
  }
  for (let q = 0; q < AMB; q++) spawnAmb(true);
  let lastSpawn = 0;
  function spawnMain() {
    const b = mk(false, rnd(fx0 + 50, Math.max(fx0 + 80, W - 50)), rnd(40, H + 30));
    Object.assign(b, { vy: rnd(6, 10), a1: rnd(6, 11), a2: rnd(3, 6), f1: rnd(0.3, 0.5), f2: rnd(0.15, 0.25), drift: (Math.random() < 0.5 ? -1 : 1) * rnd(1, 4) });
  }
  function fadeMain() {
    bubs.forEach((b) => {
      if (b.amb || b.small || b.pop) return;
      b.pop = true; b.el.style.pointerEvents = 'none'; b.el.style.transition = 'opacity .6s ease'; b.el.style.opacity = '0';
      later(() => b.el.remove(), 650);
    });
  }
  // popping a bubble bursts the others close by too, with no bait in them, so a cluster can't be
  // tapped through one after another for a run of baits
  const NEAR = 170; // px between centres
  function popNear(b) {
    const x = b.rx + b.D / 2, y = b.ry + b.D / 2;
    for (const o of bubs) {
      if (o === b || o.pop || o.small || o.amb) continue;
      if (Math.hypot(o.rx + o.D / 2 - x, o.ry + o.D / 2 - y) < NEAR * k) popB(o, true);
    }
  }
  function popB(b, quiet = false) {
    if (b.pop) return;
    b.pop = true; b.el.style.pointerEvents = 'none';
    const cx = b.rx + b.D / 2, cy = b.ry + b.D / 2, ts = [70, 85, 85, 100];
    let k = 0;
    frame(b, 0, 1.14);
    (function next() {
      k++;
      if (k <= 3) { frame(b, k, 1); later(next, ts[k] || 90); } else {
        frame(b, 4, 1);
        b.im.style.transition = 'transform .6s cubic-bezier(.2,.7,.3,1),opacity .6s ease-out';
        requestAnimationFrame(() => { b.im.style.transform = 'translate(-50%,-50%) scale(1.3)'; b.im.style.opacity = '0'; });
        later(() => b.el.remove(), 640);
      }
    })();
    if (!b.small && !quiet) reveal(cx, cy);
  }
  function burst(x, y) {
    const seq = Math.random() < 0.5 ? PINK : MAUVE, fac = 250 / 160, ts = [0, 90, 100, 110];
    let k = 0;
    const el = document.createElement('div');
    el.className = 'cg-bbr'; el.style.left = `${x}px`; el.style.top = `${y}px`;
    const im = document.createElement('img'); im.alt = '';
    el.appendChild(im); scene.appendChild(el);
    const show = (n, sc) => { const a = A[seq[n]]; im.src = src(seq[n]); im.style.width = `${a[0] * fac}px`; im.style.height = `${a[1] * fac}px`; im.style.transform = `translate(-50%,-50%) scale(${sc})`; };
    show(0, 0.9);
    (function next() {
      k++;
      if (k <= 3) { show(k, 1); later(next, ts[k]); } else {
        show(4, 1);
        im.style.transition = 'transform .9s cubic-bezier(.2,.7,.3,1),opacity .9s ease-out';
        requestAnimationFrame(() => { im.style.transform = 'translate(-50%,-50%) scale(1.5)'; im.style.opacity = '0'; });
        later(() => el.remove(), 950);
      }
    })();
  }
  // The tag itself, drawn at the card's real size (so the hole stays round): its outline, with the
  // hole punched right through (evenodd) and ringed like a grommet; a plum edge under a cream one.
  function drawTag(el, shape) {
    const w = el.offsetWidth, h = el.offsetHeight, k = Math.min(w, h) * 0.2, r = 7;
    let d, hx = w / 2, hy = 20;
    switch (shape) {
      case 0: d = `M${k},0 H${w - k} L${w},${k} V${h} H0 V${k} Z`; break;                         // shipping tag
      case 1: { const c = 20; d = `M${c},0 H${w - c} Q${w},0 ${w},${c} V${h - c} Q${w},${h} ${w - c},${h} H${c} Q0,${h} 0,${h - c} V${c} Q0,0 ${c},0 Z`; break; } // rounded
      case 2: d = `M0,${h / 2} A${w / 2},${h / 2} 0 1,0 ${w},${h / 2} A${w / 2},${h / 2} 0 1,0 0,${h / 2} Z`; hy = 24; break; // oval
      case 3: d = `M${w / 2},0 L${w},${k * 1.6} V${h} H0 V${k * 1.6} Z`; hy = k * 1.25; break;          // pointed top
      case 4: d = `M${k},0 H${w - k} L${w},${h / 2} L${w - k},${h} H${k} L0,${h / 2} Z`; break;            // hexagon
      case 5: { const c = 16; d = `M${c},0 H${w - c} A${c},${c} 0 0,0 ${w},${c} V${h - c} A${c},${c} 0 0,0 ${w - c},${h} H${c} A${c},${c} 0 0,0 0,${h - c} V${c} A${c},${c} 0 0,0 ${c},0 Z`; break; } // notched corners
      case 6: d = `M${k * 1.4},0 H${w} V${h} H${k * 1.4} L0,${h / 2} Z`; hx = k * 1.4 + 6; hy = h / 2; break; // pennant, hole at the point end
      default: d = `M0,${h * 0.34} Q0,0 ${w / 2},0 Q${w},0 ${w},${h * 0.34} V${h} H0 Z`; hy = 22;          // arched top
    }
    const hole = `M${hx - r},${hy} a${r},${r} 0 1,0 ${2 * r},0 a${r},${r} 0 1,0 ${-2 * r},0 Z`;
    const svg = el.querySelector('.cg-tagsvg');
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.innerHTML = `<path d="${d} ${hole}" style="fill: var(--card); fill-rule: evenodd; stroke: var(--teal); stroke-width: 10px; stroke-linejoin: round"/>`
      + `<path d="${d} ${hole}" style="fill: none; stroke: var(--yellow); stroke-width: 4px; stroke-linejoin: round"/>`;
  }

  // every bubble holds a bait while there are Lambdas left in the castle
  function reveal(cx, cy) {
    if (queue.length) {
      // the last bait's card and glow make way for this one
      scene.querySelectorAll('.cg-bait, .cg-bgl').forEach((e) => { e.style.transition = 'opacity .3s'; e.style.opacity = '0'; later(() => e.remove(), 320); });
      const i = queue.shift(), f = FISH[i];
      found[i] = 1;
      const x = Math.min(Math.max(cx, fx0 + 150), W - 150), y = Math.min(Math.max(cy, 90), H - 90);
      const el = document.createElement('div');
      // a tag like the ones tied to fishing gear: each Lambda's its own shape and size
      el.className = `cg-bait ${i < 8 ? 'small' : 'big'}`; el.dataset.shape = i % 8;
      el.style.left = `${x}px`; el.style.top = `${y}px`;
      el.innerHTML = `<svg class="cg-tagsvg" aria-hidden="true"></svg><span class="bw">${noWidow(f[1])}</span><small>${noWidow(`${f[0]}’s bait`)}</small>`;
      const gl = document.createElement('div');
      gl.className = 'cg-bgl'; gl.style.left = `${x}px`; gl.style.top = `${y}px`;
      scene.appendChild(gl); burst(x, y); scene.appendChild(el);
      // a long single word (DOCUMENTARY) can't wrap: shrink the bait until every
      // word fits the card, so the text stays centred
      const bw = el.querySelector('.bw');
      for (let fs = parseFloat(getComputedStyle(bw).fontSize), n = 0; bw.scrollWidth > bw.clientWidth + 1 && n < 12; n++) {
        fs *= 0.92; bw.style.fontSize = `${fs}px`;
      }
      drawTag(el, i % 8);
      later(() => { gl.style.opacity = '0'; later(() => gl.remove(), 650); }, 5600);
      later(() => { el.style.transition = 'opacity .6s'; el.style.opacity = '0'; later(() => el.remove(), 600); }, 5600);
      emerge(i, x, y, el.offsetWidth);
      paintTray();
      // the tray scrolls when it's taller (or wider) than the stage: bring the one just found into view
      const bb = btns[i], pad = 10;
      const top = Math.min(Math.max(tray.scrollTop, bb.offsetTop + bb.offsetHeight - tray.clientHeight + pad), bb.offsetTop - pad);
      const left = Math.min(Math.max(tray.scrollLeft, bb.offsetLeft + bb.offsetWidth - tray.clientWidth + pad), bb.offsetLeft - pad);
      tray.scrollTo({ top, left, behavior: 'smooth' });
      if (count() >= N) { fadeMain(); later(showWin, 6800); }
    }
  }

  // winning: a card for 5s, then just watch the fish swim
  function showWin() {
    win.hidden = false;
    const bar = $('.cg-timer i'); bar.style.animation = 'none'; void bar.offsetWidth; bar.style.animation = '';
    later(() => { win.hidden = true; stage.classList.add('watch'); }, 5000);
  }

  let last = performance.now(), ambT = 0, box = stage.getBoundingClientRect(), boxAt = 0;
  function tick(now) {
    if (!alive) return;
    const rdt = Math.min((now - last) / 1000, 0.3), dt = Math.min(rdt, 0.05);
    last = now;
    // where the scene is on screen (for the water), measured a few times a second
    if (now - boxAt > 250) { box = scene.getBoundingClientRect(); boxAt = now; }
    const visible = box.bottom > -200 && box.top < innerHeight + 200;
    const calm = Math.exp(-dt * 7); hand.vx *= calm; hand.vy *= calm;
    let ambN = 0, mainN = 0;
    if (queue.length && castle.naturalHeight) {
      for (const bz of bubs) if (!bz.amb && !bz.small && !bz.pop) mainN++;
      if (mainN < 10 && now - lastSpawn > 800) { spawnMain(); lastSpawn = now; }
    }
    for (let i = bubs.length - 1; i >= 0; i--) {
      const b = bubs[i];
      if (b.pop) { if (!b.el.isConnected) bubs.splice(i, 1); continue; }
      if (b.amb) ambN++;
      b.t += dt;
      b.rise += b.vy * (0.9 + 0.15 * Math.sin(b.t * 0.6 + b.ph2)) * dt;
      const sway = Math.sin(b.t * b.f1 + b.ph) * b.a1 * (b.amb ? 1 : 1 + b.rise / 900) + Math.sin(b.t * b.f2 + b.ph2) * b.a2;
      b.rx = b.ox + sway + b.drift * b.t; b.ry = b.oy - b.rise;
      if (b.ry < -b.D - 30) { b.el.remove(); bubs.splice(i, 1); continue; }
      if (visible && !reduce) ride(b, box.left + b.rx + b.D / 2, box.top + b.ry + b.D / 2, dt, b.amb ? 0.6 : 1);
      const w = Math.sin(b.t * 1.2 + b.ph) * 0.015, sx = b.amb ? 1 + w : 1 + w, sy = b.amb ? 1 - w : 1 + w;
      b.el.style.transform = `translate3d(${(b.rx + (b.dx || 0)).toFixed(1)}px,${(b.ry + (b.dy || 0)).toFixed(1)}px,0) scale(${sx.toFixed(3)},${sy.toFixed(3)})`;
      if (b.amb) b.el.style.opacity = String(0.24 * Math.min(1, Math.max(0, (b.ry + b.D) / 110)));
    }
    ambT -= dt;
    if (ambN < AMB && ambT <= 0) { spawnAmb(false); ambT = 0.6; }
    for (const f of floats) {
      if (f.inside) continue;
      if (f.hold > 0) { f.hold -= dt; if (f.hold <= 0) { f.el.classList.remove('glow'); f.el.classList.add('calm'); f.shrink = true; } }
      if (f.shrink) f.bs += (1 - f.bs) * (1 - Math.exp(-dt * 1.1));
      let X, Y, sc;
      const wob = Math.sin(now / 900 + f.ph) * 12 + Math.sin(now / 370 + f.ph2) * 3;
      if (f.em != null) {
        // drawn out of the castle door toward the bait, growing and fading in on the way
        f.em += dt / 1.6; // seconds to swim out of the door to its spot
        const u = Math.min(1, f.em), e = (1 - Math.cos(Math.PI * u)) / 2;
        const cxp = cast.x + (f.x * W - cast.x) * e, cyp = cast.y + (f.y * H - cast.y) * e - Math.sin(u * Math.PI) * 44;
        X = cxp - f.w / 2; Y = cyp - f.h / 2 + wob * e; sc = 0.2 + (BIG - 0.2) * e;
        f.el.style.opacity = String(Math.min(1, u * 3.5));
        if (u >= 1) { f.em = null; f.bs = BIG; f.hold = 1.8; Object.assign(f.el.style, { opacity: '', zIndex: '', pointerEvents: '' }); }
      } else {
        // steady swim, turning round at the ends of the tank
        const lo = fx0 + f.w * 0.6 * f.bs + 16;
        let hi = W - f.w * 0.6 * f.bs - 16, px = f.x * W, py = f.y * H;
        if (hi < lo) hi = lo;
        px += f.fd * SWIM * rdt;
        if (px >= hi) { px = hi; f.fd = -1; } else if (px <= lo) { px = lo; f.fd = 1; }
        py += ((yMin + f.lp * (yMax - yMin)) * H - py) * (1 - Math.exp(-dt * 0.8));
        f.x = px / W; f.y = py / H;
        X = px - f.w / 2; Y = py - f.h / 2 + wob; sc = f.bs;
      }
      if (visible && !reduce) ride(f, box.left + X + f.w / 2, box.top + Y + f.h / 2, dt);
      const rot = Math.sin(now / 520 + f.ph) * 0.09 + Math.sin(now / 1500 + f.ph2) * 0.04 + (f.dvx || 0) * 0.0012;
      const sq = 1 + Math.sin(now / 280 + f.ph) * 0.035;
      const flipT = f.fd * f.face < 0 ? -1 : 1;
      f.fx = f.fx == null ? flipT : f.fx + (flipT - f.fx) * (1 - Math.exp(-dt * 4.5));
      f.el.style.transform = `translate3d(${(X + (f.dx || 0)).toFixed(1)}px,${(Y + (f.dy || 0)).toFixed(1)}px,0) rotate(${rot.toFixed(3)}rad) scale(${(sc * sq).toFixed(3)},${(sc / sq).toFixed(3)}) scaleX(${f.fx.toFixed(3)})`;
    }
    requestAnimationFrame(tick);
  }
  paintTray();
  if (count() >= N) later(showWin, 400);
  requestAnimationFrame(tick);

}
