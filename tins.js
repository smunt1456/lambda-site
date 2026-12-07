// Fish tin cards, ported from pledge-site (src/tins.js) onto the lambda-v2 palette.
// Each tin opens like its Figma prototype:
//   key    → lid rolls down onto a white key-roll bar, key travels with it
//   corner → lid peels diagonally from the top-left ring, yellow underside curls
//   middle → lid peels top-down, pale-orange underside trails, ring hangs off the edge
// The opening is a JS tween of p (0 closed → 1 open), quantized into a few
// frames so it reads as stop-motion, and the photo de-pixelates as it opens.

const FRAMES = 24; // stop-motion steps; set to 0 for perfectly smooth
const OPEN_MS = 820;
const CLOSE_MS = 650;
// where the Figma cans' open art has its rolled lid (measured from the drawings, with the outline)
const ROLL = { key: [0.84], middle: [0.755] }; // top of the roll band, as a share of the art's height
const CURL = 1.35; // corner cans: the curl lies beyond the diagonal x + y = CURL (shares of width/height)
const CURL_AT = [0.762, 0.836]; // …and its centre (measured from the cut-outs)

const ringSVG = (fill = 'var(--yellow)') => `
<svg class="tin__ring" viewBox="0 0 40 52" aria-hidden="true">
  <ellipse cx="20" cy="26" rx="16" ry="21" fill="${fill}" stroke="var(--navy)" stroke-width="5"/>
  <ellipse cx="20" cy="30" rx="8" ry="10" fill="var(--navy)"/>
  <ellipse cx="20" cy="30" rx="5" ry="6.5" fill="#fff"/>
</svg>`;

const keySVG = `
<svg class="tin__key" viewBox="0 0 40 70" aria-hidden="true">
  <rect x="2" y="4" width="11" height="62" rx="5" fill="var(--navy)"/>
  <rect x="6" y="10" width="3" height="16" rx="1.5" fill="#fff" opacity=".85"/>
  <rect x="11" y="29" width="29" height="10" rx="3" fill="var(--navy)"/>
</svg>`;

const ease = (t) => 1 - Math.pow(1 - t, 3); // snaps open straight away, then eases off
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const pct = (v) => `${(v * 100).toFixed(2)}%`;
// Sutherland–Hodgman clip of a polygon to the square [lo, hi]²
function clipRect(pts, lo, hi) {
  const edges = [
    [(p) => p[0] >= lo, (p, q) => [lo, p[1] + ((q[1] - p[1]) * (lo - p[0])) / (q[0] - p[0])]],
    [(p) => p[0] <= hi, (p, q) => [hi, p[1] + ((q[1] - p[1]) * (hi - p[0])) / (q[0] - p[0])]],
    [(p) => p[1] >= lo, (p, q) => [p[0] + ((q[0] - p[0]) * (lo - p[1])) / (q[1] - p[1]), lo]],
    [(p) => p[1] <= hi, (p, q) => [p[0] + ((q[0] - p[0]) * (hi - p[1])) / (q[1] - p[1]), hi]],
  ];
  let out = pts;
  for (const [inside, cut] of edges) {
    const src = out; out = [];
    src.forEach((cur, i) => {
      const prev = src[(i + src.length - 1) % src.length];
      if (inside(cur)) { if (!inside(prev)) out.push(cut(prev, cur)); out.push(cur); }
      else if (inside(prev)) out.push(cut(prev, cur));
    });
    if (!out.length) break;
  }
  return out;
}
const poly = (pts) => `polygon(${pts.map(([x, y]) => `${pct(x)} ${pct(y)}`).join(',')})`;

export function renderTin(m, i) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = `tin tin--${m.type}${m.mirror ? ' tin--mirror' : ''}${m.can ? ' tin--can' : ''}`;
  // the drawing sits over the body with its ring pull or key hanging outside
  const [bx, by, bw, bh] = (!m.can && m.lidBox) || [0, 0, 100, 100];
  if (m.can) el.style.aspectRatio = `${m.can[0]} / ${m.can[1]}`;
  // the tin's own outline (its closed drawing), so the roll, shadow and shading never spill past it
  if (m.can) el.style.setProperty('--tin-shape', `url(assets/tincans/${m.id}-closed.webp)`);
  const lidStyle = `left:${bx}%;top:${by}%;width:${bw}%;height:${bh}%`;
  el.style.setProperty('--i', i);
  el.setAttribute('aria-expanded', 'false');
  el.setAttribute('aria-label', `${m.name}. open tin`);
  // Figma cans: the opened drawing (photo and details drawn in) sits under the closed one, which is the lid
  // corner cans: the curl is its own cut-out (…-curl), and the open drawing has it taken out and
  // the tin's corner filled back in (…-open-base), so nothing else rides along with the curl
  const peel = m.can && m.type === 'corner';
  const inside = m.can
    ? `<img class="tin__open" src="assets/tincans/${m.id}-${peel ? 'open-base' : 'open'}.webp" alt="" draggable="false" />
      ${m.bait ? `<span class="visually-hidden">bait: ${m.bait}</span>` : ''}`
    : `<span class="tin__inside">
        <span class="tin__photo"><canvas width="240" height="200"></canvas></span>
        <span class="tin__info">
          <span class="tin__name">${m.name}</span>
          <span>${m.year}</span>
          <span>${m.major}</span>
          <span>${m.hometown}</span>
          ${m.bait ? `<span>bait: ${m.bait}</span>` : ''}
        </span>
      </span>`;
  // Figma cans draw their own rolled-up lid in the open art, so a second copy of that art, cut down
  // to just the roll (or the corner curl), travels with the opening edge. The older lid art (no can
  // drawings yet) gets the CSS roll, flap and ring pull instead.
  const extras = m.can
    ? `<span class="tin__bend"></span>
      <span class="tin__curlwrap"${peel ? ` style="--curl-shape: url(assets/tincans/${m.id}-shape.webp)"` : ''}><img class="tin__curl" src="assets/tincans/${m.id}-${peel ? 'curl' : 'open'}.webp" alt="" draggable="false" /></span>
      <span class="tin__glint"></span>`
    : `${m.type === 'key' ? `<span class="tin__roll">${keySVG}</span>` : ''}
      ${m.type !== 'key' ? `<span class="tin__ring-wrap">${ringSVG(m.type === 'middle' ? 'var(--pale)' : 'var(--yellow)')}</span>` : ''}`;
  el.innerHTML = `
    <span class="tin__body">
      ${inside}
      ${m.can ? `<span class="tin__shade"></span>` : ''}
      ${!m.can && m.type === 'corner' ? `<span class="tin__flap"></span>` : ''}
      ${!m.can && m.type === 'middle' ? `<span class="tin__under"></span>` : ''}
      <img class="tin__lid" src="${m.can ? `assets/tincans/${m.id}-closed.webp` : m.tin}" alt="" draggable="false" style="${lidStyle}" />
      ${extras}
    </span>`;
  return el;
}

export function initTins(root, { onOpen, onClose } = {}) {
  const tins = [...root.querySelectorAll('.tin')];
  const coarse = matchMedia('(hover: none)').matches;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  tins.forEach((el, i) => {
    const m = root.__members[i];
    const lid = el.querySelector('.tin__lid');
    const roll = el.querySelector('.tin__roll');
    const flap = el.querySelector('.tin__flap');
    const under = el.querySelector('.tin__under');
    const ringWrap = el.querySelector('.tin__ring-wrap');
    const openImg = el.querySelector('.tin__open'); // Figma cans: revealed only where the lid has come off
    const curl = el.querySelector('.tin__curl');    // Figma cans: the open art's own rolled lid, travelling with the edge
    const shade = el.querySelector('.tin__shade');  // the roll's shadow on the open inside
    const bend = el.querySelector('.tin__bend');    // the lid darkening where it bends up into the roll
    const glint = el.querySelector('.tin__glint');  // a light catching the roll as it turns
    const canvas = el.querySelector('canvas');
    const ctx = canvas?.getContext('2d');
    // a line across the body at height y, in the lid drawing's own coordinates
    const [, lidTop, , lidH] = ((!m.can && m.lidBox) || [0, 0, 100, 100]).map((v) => v / 100);
    const lidY = (y) => clamp((y - lidTop) / lidH, 0, 1);
    const photo = new Image();
    if (!m.can) photo.src = m.photo;
    let p = 0, raf = 0, target = 0, lastBlock = -1;

    const drawPhoto = (t) => {
      if (!ctx || !photo.complete || !photo.naturalWidth) return;
      // block size from chunky → crisp as the tin opens
      const block = t >= 0.98 ? 1 : Math.round(2 + (1 - clamp((t - 0.25) / 0.7)) * 26);
      if (block === lastBlock) return;
      lastBlock = block;
      const { width: W, height: H } = canvas;
      const sw = Math.max(1, Math.round(W / block));
      const sh = Math.max(1, Math.round(H / block));
      // cover-fit the source
      const ir = photo.naturalWidth / photo.naturalHeight, cr = W / H;
      let sx = 0, sy = 0, sWid = photo.naturalWidth, sHei = photo.naturalHeight;
      if (ir > cr) { sWid = sHei * cr; sx = (photo.naturalWidth - sWid) / 2; }
      else { sHei = sWid / cr; sy = (photo.naturalHeight - sHei) / 2; }
      ctx.imageSmoothingEnabled = block === 1;
      if (block === 1) { ctx.drawImage(photo, sx, sy, sWid, sHei, 0, 0, W, H); return; }
      ctx.drawImage(photo, sx, sy, sWid, sHei, 0, 0, sw, sh);
      ctx.drawImage(canvas, 0, 0, sw, sh, 0, 0, W, H);
    };
    photo.onload = () => { lastBlock = -1; drawPhoto(p); };

    // Figma cans. In the open art the lid is already drawn rolled up: along the bottom for key and
    // middle tins (rows ROLL[type] of the art), curled into the bottom-right corner for corner tins
    // (beyond the diagonal x + y = CURL). That roll is cut out of a copy of the open art and slid
    // along with the opening edge, from the top (or top-left corner) down to where it is drawn.
    const applyCan = (t, q = t) => {
      // The diagonal peel runs on an even ease-in-out of the raw progress, not the ease-out the
      // others use, which would land the curl in its corner early and then crawl: lid, curl and
      // shading all finish together on the very last frame.
      if (m.type === 'corner') t = q * q * (3 - 2 * q);
      const on = t > 0.015 && t < 0.999;
      curl.style.opacity = t > 0.015 ? 1 : 0;
      lid.style.opacity = t >= 0.999 ? 0 : 1;
      // while it's coming off, the shadows show; once open, only the drawing is left
      const fx = on ? Math.min(1, (1 - t) * 5, t * 8) : 0;
      shade.style.opacity = bend.style.opacity = glint.style.opacity = fx;
      if (m.type === 'corner') {
        // The lid peels from the top-left corner (where the ring is) along the diagonal and rolls up
        // as it goes: a metal roll lying across the whole tin on the fold line x + y = s, thickening
        // as more lid winds onto it. Near the bottom-right corner it hands over to the curl drawn in
        // the open art, which is where the roll ends up. (x + y in shares of the tin's width/height;
        // the far corner is at 2.)
        const mx = m.mirror ? ([x, y]) => [1 - x, y] : (q) => q;
        const dir = m.mirror ? 'to bottom left' : 'to bottom right';
        const at = (v) => pct(clamp(v / 2, 0, 1)); // gradient stop for the line x + y = v
        const s = 0.02 + t * 1.92;                  // the fold: where the lid still lies flat beyond
        // the flat lid beyond the fold: the half-plane x + y > s (the corners (s + 0.3, −0.3) and (−0.3, s + 0.3) lie on the line)
        lid.style.clipPath = t === 0 ? 'none' : poly([[s + 0.3, -0.3], [1.3, -0.3], [1.3, 1.3], [-0.3, 1.3], [-0.3, s + 0.3]].map(mx));
        openImg.style.clipPath = t >= 0.999 ? 'none' : poly([[-0.3, -0.3], [s + 0.3, -0.3], [-0.3, s + 0.3]].map(mx));
        // The roll is the curl drawn in the open art, from start to finish: one piece, never swapped.
        // It rides the fold with its front edge on the line x + y = s, stretched along the fold to
        // the tin's width there and thickening as more lid winds in, and lands exactly where it's
        // drawn. Worked out along the diagonals (u = x + y, v = x − y, in shares of the tin), then
        // turned into a pixel matrix for the (non-square) tin.
        const [cx, cy] = CURL_AT, uc = cx + cy, vc = cx - cy;   // where the curl is drawn
        const FRONT = 1.94;                                     // its front edge, along u
        const half = (u) => Math.max(0.04, Math.min(u, 2 - u)); // half the tin's width across the fold at u
        const su = 0.45 + 0.55 * t;                             // thickness, across the fold
        const ut = s - (FRONT - uc) * su;                       // its centre now, along u
        const sv = half(ut) / half(uc);                         // its length, along the fold
        const vt = vc * sv;
        // A = R·diag(su, sv)·R with R = [[1, 1], [1, −1]]/√2, in the tin's own shares
        const a11 = (su + sv) / 2, a12 = (su - sv) / 2;
        const tw = el.offsetWidth || 1, th = el.offsetHeight || 1;
        // pixels: M = D·A·D⁻¹ with D = diag(tw, th)
        const m11 = a11, m12 = a12 * tw / th, m21 = a12 * th / tw, m22 = a11;
        const tx = (ut + vt) / 2, ty = (ut - vt) / 2;          // target centre, back in x, y
        const e = tx * tw - (m11 * cx * tw + m12 * cy * th), f = ty * th - (m21 * cx * tw + m22 * cy * th);
        curl.style.transformOrigin = '0 0';
        curl.style.transform = t >= 0.999 ? 'none'
          : `matrix(${m11.toFixed(4)}, ${m21.toFixed(4)}, ${m12.toFixed(4)}, ${m22.toFixed(4)}, ${e.toFixed(2)}, ${f.toFixed(2)})`;
        curl.style.clipPath = 'none';
        curl.style.opacity = t > 0.015 ? 1 : 0;
        // shadow cast onto the opened part behind the roll, and the lid darkening as it lifts at the fold
        shade.style.clipPath = 'none';
        const back = s - (1.94 - CURL) * (0.45 + 0.55 * t); // the curl's back edge (see below)
        shade.style.background = `linear-gradient(${dir}, transparent ${at(back - 0.26)}, rgba(6, 4, 32, .45) ${at(back + 0.04)}, transparent ${at(back + 0.05)})`;
        bend.style.background = `linear-gradient(${dir}, transparent ${at(s)}, rgba(6, 4, 32, .4) ${at(s + 0.005)}, transparent ${at(s + 0.16)})`;
        glint.style.opacity = 0;
        return;
      }
      const [b0] = ROLL[m.type] || ROLL.key, h = 1 - b0, home = (b0 + 1) / 2;
      const grow = 0.4 + 0.6 * t;               // the roll thickens as the lid winds onto it
      const rh = h * grow;
      const c = rh / 2 + 0.01 + t * (home - rh / 2 - 0.01); // the roll's centre: from the top down to where it's drawn
      curl.style.clipPath = `inset(${pct(b0)} 0 0 0)`;
      curl.style.transformOrigin = `50% ${pct(home)}`;
      curl.style.transform = `translateY(${pct(c - home)}) scaleY(${grow.toFixed(3)})`;
      lid.style.clipPath = t === 0 ? 'none' : `inset(${pct(lidY(c))} 0 0 0)`;
      openImg.style.clipPath = `inset(0 0 ${pct(1 - Math.min(c - rh / 2 + 0.012, b0))} 0)`;
      // shadow cast up onto the open inside, and the lid darkening as it curves into the roll
      shade.style.background = 'linear-gradient(to bottom, transparent, rgba(6, 4, 32, .5))';
      shade.style.clipPath = `inset(${pct(Math.max(0, c - rh / 2 - 0.09))} 2% ${pct(1 - (c - rh / 2 + 0.01))} 2%)`;
      bend.style.background = 'linear-gradient(to bottom, rgba(6, 4, 32, .42), transparent)';
      bend.style.clipPath = `inset(${pct(c + rh / 2 - 0.012)} 3% ${pct(Math.max(0, 1 - (c + rh / 2 + 0.06)))} 3%)`;
      // a highlight sliding round the roll: it turns as it travels
      const spin = (t * 5.5) % 1;
      glint.style.clipPath = `inset(${pct(c - rh / 2 + 0.008)} 6% ${pct(1 - (c + rh / 2 - 0.008))} 6% round 999px)`;
      // the gradient spans the whole tin: move it into the roll's band
      glint.style.background = `linear-gradient(to bottom, transparent ${pct(c - rh / 2 + rh * (spin - 0.3))}, rgba(255, 255, 255, .5) ${pct(c - rh / 2 + rh * spin)}, transparent ${pct(c - rh / 2 + rh * (spin + 0.3))})`;
    };

    const apply = (raw) => {
      const q = FRAMES && !reduce ? Math.round(raw * FRAMES) / FRAMES : raw;
      const t = ease(q);
      el.style.setProperty('--p', t.toFixed(3));
      el.classList.toggle('is-shut', t === 0); // never flash the inside while a lid image loads

      if (curl) { applyCan(t, q); drawPhoto(t); return; }

      if (m.type === 'key') {
        lid.style.clipPath = t === 0 ? 'none' : `inset(${pct(lidY(t))} 0 0 0)`;
        roll.style.top = pct(t * 0.955);
        roll.style.opacity = t > 0.015 ? 1 : 0;
        if (openImg) openImg.style.clipPath = `inset(0 0 ${pct(1 - t)} 0)`;
      }

      if (m.type === 'middle') {
        const edge = t;
        const band = 0.15 + 0.11 * Math.sin(Math.PI * t); // folded-back lid bulges mid-peel, settles flat
        lid.style.clipPath = t === 0 ? 'none' : `inset(${pct(lidY(edge))} 0 0 0)`;
        under.style.top = pct(Math.max(0, edge - band));
        under.style.height = pct(Math.min(band, edge));
        under.style.opacity = t > 0.015 ? 1 : 0;
        ringWrap.style.top = pct(edge * 0.985 + (1 - t) * 0.035);
        ringWrap.style.opacity = t > 0.015 && t < 0.92 ? 1 : 0;
        ringWrap.style.transform = `translate(-50%, -30%) rotate(${180 * clamp(t * 3)}deg)`;
        if (openImg) openImg.style.clipPath = `inset(0 0 ${pct(1 - edge)} 0)`;
      }

      if (m.type === 'corner') {
        // mirrored tins peel from the top right: run the same maths with x flipped
        const mx = m.mirror ? ([x, y]) => [1 - x, y] : (q) => q;
        // the lid image is bigger than the body (its ring hangs outside), so turn
        // body-normalised points into the lid image's own coordinates for its clip
        const [bx, by, bw, bh] = ((!m.can && m.lidBox) || [0, 0, 100, 100]).map((v) => v / 100);
        const toLid = ([x, y]) => [(x - bx) / bw, (y - by) / bh];
        const s = t * 2; // fold line x + y = s (body-normalized)
        const a = Math.min(s, 1), b = Math.max(s - 1, 0);
        // keep the hanging ring pull with the lid until the peel reaches it
        lid.style.clipPath = t === 0 ? 'none' : poly([[a, b], [1.2, b], [1.2, 1.2], [b, 1.2], [b, a]].map(mx).map(toLid));
        if (openImg) openImg.style.clipPath = poly([[-0.2, -0.2], [s + 0.2, -0.2], [-0.2, s + 0.2]].map(mx));
        // peeled region, folded over the line and foreshortened so it reads as a curl
        const k = 0.5;
        const fold = ([x, y]) => {
          const fx = (x - y + s) / 2, fy = (y - x + s) / 2;
          return [fx + k * (fx - x), fy + k * (fy - y)];
        };
        // keep the curl hugging the tin instead of flying across the grid
        const peeled = clipRect([[0, 0], [a, 0], [a, b], [b, a], [0, a]].map(fold), -0.04, 1.08);
        // flap element is 200% of the body, so halve coordinates and shift
        flap.style.clipPath = peeled.length ? poly(peeled.map(mx).map(([x, y]) => [(x + 0.5) / 2, (y + 0.5) / 2])) : 'inset(50%)';
        flap.style.opacity = t > 0.015 ? (t > 0.9 ? (1 - t) * 10 : 1) : 0;
        const [rx, ry] = mx(fold([0.13, 0.1]));
        const peeledRing = s > 0.26;
        ringWrap.style.left = pct(peeledRing ? rx : mx([0.13, 0.1])[0]);
        ringWrap.style.top = pct(peeledRing ? ry : 0.1);
        ringWrap.style.opacity = t > 0.015 && t < 0.9 ? 1 : 0;
        ringWrap.style.transform = `translate(-50%, -50%) rotate(${(m.mirror ? -1 : 1) * (-45 + 180 * clamp(t * 2))}deg)`;
      }

      drawPhoto(t);
    };

    const tick = () => {
      const dir = Math.sign(target - p);
      const dur = dir > 0 ? OPEN_MS : CLOSE_MS;
      p = clamp(p + dir * (16.7 / dur));
      if ((dir > 0 && p >= target) || (dir < 0 && p <= target)) p = target;
      apply(p);
      raf = p !== target ? requestAnimationFrame(tick) : 0;
    };

    const set = (open) => {
      // hovering (or tapping) opens a tin and it stays open; clicking an open tin closes it again.
      // Its fish pops out each time it opens and swims back in when it closes.
      if ((target === 1) === open) return;
      target = open ? 1 : 0;
      el.classList.toggle('is-open', open);
      el.setAttribute('aria-expanded', String(open));
      el.setAttribute('aria-label', open ? `${m.name}. close tin` : `${m.name}. open tin`);
      if (open) onOpen?.(m, el); else onClose?.(m, el);
      if (reduce) { p = target; apply(p); return; }
      if (!raf) raf = requestAnimationFrame(tick);
    };

    apply(0);
    el.__setProgress = (v) => { p = target = v; apply(v); }; // handy for tuning frames in devtools
    // a mouse opens a tin by hovering; after a click shuts it, it stays shut until the pointer leaves
    let held = false;
    if (!coarse) {
      el.addEventListener('pointerenter', (e) => e.pointerType === 'mouse' && !held && set(true));
      el.addEventListener('pointerleave', () => { held = false; });
    }
    el.addEventListener('click', () => {
      const closing = target === 1;
      set(!closing);
      held = closing;
    });
  });
}
