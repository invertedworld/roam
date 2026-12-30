/* The tree of the loading screen, with the percentage beneath it. It is drawn in a worker of its own, so that it goes on
   growing while the page is held up by the compiling of shaders; where that cannot be done the page draws it itself. */
import { clamp, lerp, smooth } from './util.js';
const LEAVES = 1.5, FINISH = 0.8;                         // seconds for the leaves to open, and at most for what is left of the growth once the world is built

/* The figure shown. It goes forward at the pace of the last visit's loading, faster or slower as the work done is ahead of
   it or behind, and is never still: near the end it slows, and only the finished world takes it to 1. */
export class Estimate {
  constructor(seconds) { this.pace = 1 / clamp(seconds || 13, 4, 45); this.real = 0; this.shown = 0; this.end = 0; }
  finish() { this.end ||= Math.max(this.pace, (1 - this.shown) / FINISH); }
  step(dt) { return this.shown = this.end ? Math.min(1, this.shown + this.end * dt) : this.shown + this.pace * clamp(Math.exp(5 * (this.real - this.shown)), 0.3, 2.5) * Math.min(1, (1 - this.shown) / 0.14) * dt; }
}

/* A limb: where on its parent it springs from, its angle to it, its length and thickness when grown (the tree being 1 high),
   its bend, and when in the growth of the tree it appears. All go on lengthening until the tree is full grown. */
function grow(random) {
  const limbs = [], leaves = [], rnd = (a, b) => a + (b - a) * random();
  const limb = (parent, at, turn, len, wide, bend, born, depth) => {
    const me = limbs.length, n = parent < 0 ? 16 : 6; limbs.push({ n, parent, at, turn, len, wide, bend, born, depth, x: new Float32Array(n + 1), y: new Float32Array(n + 1), a: 0, w: 0 });
    if (depth >= 4 || len < 0.05) for (let i = 0, n = depth >= 5 ? 5 : 4; i < n; i++) leaves.push({ limb: me, at: rnd(0.25, 1), a: rnd(0, 6.283), off: rnd(0, 0.022), size: rnd(0.011, 0.019), wait: rnd(0, 0.35), tone: Math.floor(rnd(0, 5)) });
    if (depth >= 6 || len < 0.028) return;
    const kids = depth === 0 ? 9 : depth < 3 ? 5 : 3; let side = random() < 0.5 ? 1 : -1;
    for (let i = 0; i < kids; i++) { const f = depth === 0 ? lerp(0.36, 0.97, i / (kids - 1)) : lerp(0.3, 0.95, (i + rnd(0.1, 0.9)) / kids); side = -side;
      limb(me, f, side * (depth === 0 ? lerp(1.12, 0.45, i / (kids - 1)) + rnd(-0.1, 0.1) : rnd(0.4, 0.85)), depth === 0 ? lerp(0.4, 0.24, i / (kids - 1)) * rnd(0.88, 1.1) : len * lerp(0.62, 0.42, f) * rnd(0.8, 1.15), wide * (depth === 0 ? lerp(0.46, 0.26, i / (kids - 1)) : 0.55), -side * rnd(0.1, 0.5), Math.min(0.86, born + (depth === 0 ? 0.02 + 0.4 * f : 0.07 + 0.12 * f)), depth + 1); }
  };
  limb(-1, 0, 0, 0.74, 0.05, rnd(-0.12, 0.12), -0.03, 0); return { limbs, leaves };
}

export class Sapling {
  constructor(canvas, o) { this.cv = canvas; this.g = canvas.getContext('2d'); this.est = new Estimate(o.seconds); this.tree = grow(Math.random); this.leaf = 0; this.last = 0; this.face = ''; this.size(o.w, o.h, o.dpr); }
  size(w, h, dpr) { this.w = w; this.h = h; this.dpr = dpr; this.cv.width = Math.round(w * dpr); this.cv.height = Math.round(h * dpr); }
  /* one frame; true once the leaves are open */
  frame(now) { const dt = this.last ? clamp((now - this.last) / 1000, 0, 1) : 0; this.last = now; const v = this.est.step(dt); if (v >= 1) this.leaf += Math.min(dt, 0.05) / LEAVES; this.draw(v); return this.leaf >= 1; }
  draw(v) {
    const { g, w, h, dpr } = this, { limbs, leaves } = this.tree, S = Math.min(h * 0.62, w * 0.86), X = w / 2, Y = h * 0.77; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    g.fillStyle = 'rgba(16,36,14,.34)'; g.beginPath(); g.ellipse(X, Y, S * lerp(0.03, 0.3, v), S * lerp(0.004, 0.018, v), 0, 0, 7); g.fill();
    g.fillStyle = '#2c2117'; g.beginPath();
    for (const b of limbs) {
      const t = clamp((v - b.born) / (1 - b.born), 0, 1); b.w = 0; if (t <= 0) continue; const p = limbs[b.parent]; let x = X, y = Y, a = -Math.PI / 2;
      if (p) { const f = b.at * p.n, i = Math.min(p.n - 1, Math.floor(f)); x = lerp(p.x[i], p.x[i + 1], f - i); y = lerp(p.y[i], p.y[i + 1], f - i); a = p.a + p.bend * b.at; }
      const n = b.n, len = b.len * S * t * (1.35 - 0.35 * t), wide = b.wide * S * Math.pow(t, 0.9); a += b.turn; b.a = a; b.w = wide; b.x[0] = x; b.y[0] = y;
      for (let i = 1; i <= n; i++) { const q = a + b.bend * (i - 0.5) / n; b.x[i] = b.x[i - 1] + Math.cos(q) * len / n; b.y[i] = b.y[i - 1] + Math.sin(q) * len / n; }
      const edge = (i, s) => { const q = a + b.bend * i / n, r = s * Math.max(0.3, wide / 2 * (b.parent < 0 ? 1 - 0.94 * i / n + 0.7 * Math.pow(1 - i / n, 6) : 1 - 0.8 * i / n)); return [b.x[i] - Math.sin(q) * r, b.y[i] + Math.cos(q) * r]; };
      g.moveTo(...edge(0, 1)); for (let i = 1; i <= n; i++) g.lineTo(...edge(i, 1)); for (let i = n; i >= 0; i--) g.lineTo(...edge(i, -1)); g.closePath();
    }
    g.fill();
    if (this.leaf > 0) { const T = ['#6f9a3c', '#86ad48', '#9dbf59', '#5f8a35', '#b3cc6c'];
      for (let k = 0; k < 5; k++) { g.fillStyle = T[k]; g.beginPath(); for (const l of leaves) { if (l.tone !== k) continue; const t = clamp((this.leaf - l.wait) / 0.6, 0, 1); if (!t) continue; const b = limbs[l.limb], f = l.at * b.n, i = Math.min(b.n - 1, Math.floor(f)), z = l.size * S * smooth(0, 1, t), c = Math.cos(l.a), s = Math.sin(l.a), x = lerp(b.x[i], b.x[i + 1], f - i) + c * l.off * S * t, y = lerp(b.y[i], b.y[i + 1], f - i) + s * l.off * S * t, e = z * 0.5;
        g.moveTo(x, y); g.quadraticCurveTo(x + c * z * 0.5 - s * e, y + s * z * 0.5 + c * e, x + c * z, y + s * z); g.quadraticCurveTo(x + c * z * 0.5 + s * e, y + s * z * 0.5 - c * e, x, y); } g.fill(); } }
    const R = Math.min(260, w * 0.7), top = Y + Math.min(58, h * 0.08), n = Math.floor(v * 100 + 1e-6); g.fillStyle = '#f5e9d7'; g.font = `17.6px ${this.face}'Trajan Pro',Georgia,serif`; g.textBaseline = 'alphabetic';
    const word = 'Building the world: ', wide = g.measureText(word + '100%').width; g.textAlign = 'left'; g.fillText(word + n + '%', X - wide / 2, top);   // set where the longest figure is centred, so that the words keep still
    g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(X - R / 2, top + 14, R, 4); g.fillStyle = '#f5e9d7'; g.fillRect(X - R / 2, top + 14, R * v, 4);
  }
}

/* Safari keeps every frame that a worker draws until the page is free to take it. While the page is busy they mount up, some
   5 MB each and 60 a second on a phone, and in a few seconds they filled all the memory a phone allows a page, which was then
   restarted. So the page answers each message, and the worker knows how many frames wait. With more than a few waiting it draws
   eight a second, and none once they come to 160 MB. Other browsers hold a worker back by themselves. */
if (typeof document === 'undefined') {
  let s = null, told = 0, drawn = 0, taken = 0, said = 0, last = 0, hoards = false; const go = now => {
    const wait = hoards ? drawn - taken : 0; let open = false; if (wait < 6 || (now - last > 125 && wait * s.cv.width * s.cv.height * 4 < 160e6)) { open = s.frame(now); drawn++; last = now; }
    if (open || (drawn > said && now - told > 100)) { told = now; said = drawn; postMessage({ v: s.est.shown, open, drawn }); } if (!open) requestAnimationFrame(go); };
  onmessage = e => {
    const m = e.data; if (m.taken) taken = m.taken; else if (m.canvas) { s = new Sapling(m.canvas, m); hoards = m.hoards; requestAnimationFrame(go); try { const f = new FontFace('Marcellus', `url(${new URL('../assets/fonts/marcellus.woff2', import.meta.url)})`); f.load().then(() => { self.fonts.add(f); s.face = 'Marcellus,'; }, () => {}); } catch { /* the next face in the list is used */ } }
    else if (m.w) s.size(m.w, m.h, m.dpr); else if (m.done) s.est.finish(); else s.est.real = m.real;
  };
}
