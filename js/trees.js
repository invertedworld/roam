/* Trees. Each is grown: points are scattered through the crown of its species, and boughs reach for them, forking as they
   go, until none is left; leaves are then set on the outer twigs. Close by a tree is drawn whole, further off with fewer
   and larger sprays, and beyond that as a picture of itself taken from twenty-four sides. */
import * as THREE from 'three';
import { U, LIGHT, TRI, WIND, DITHER, material, handOver } from './gfx.js';
import { Sheet, branchlet, leaf, pinnate, hsl } from './atlas.js';
import { rng, clamp, lerp, gnoise, smooth } from './util.js';
import { SPECIES, TREE_TILE, TREE_N } from './landscape.js';

const green = { oak: [78, 38, 25], ash: [84, 36, 28], beech: [80, 42, 27], birch: [74, 38, 31], alder: [92, 30, 21], willow: [78, 20, 37], hawthorn: [86, 36, 23], holly: [104, 32, 21], hazel: [76, 38, 29], rowan: [90, 32, 25], weeping: [72, 40, 40] };
const dim = (c, k) => [c[0], c[1], c[2] * k];
// the colours of each species' leaves through the year; null where the tree stands bare
const EVER = { holly: 1, pine: 1, gorse: 1 };
const AUTUMN = { oak: [[35, 52, 28], [28, 48, 24], [44, 46, 31], [70, 32, 24]], ash: [[58, 46, 38], [66, 40, 32], [80, 34, 27]], beech: [[24, 66, 32], [30, 70, 38], [18, 56, 25], [36, 60, 40]], birch: [[48, 82, 48], [44, 76, 42], [52, 70, 52], [74, 36, 32]],
  alder: [[85, 28, 20], [80, 26, 22], [38, 30, 22]], willow: [[52, 52, 42], [60, 44, 38], [76, 24, 34]], hawthorn: [[10, 48, 28], [20, 46, 29], [34, 40, 28]], hazel: [[46, 68, 45], [40, 58, 38], [54, 56, 46]], rowan: [[8, 58, 34], [16, 62, 37], [28, 56, 38]], weeping: [[52, 62, 46], [56, 56, 42], [62, 48, 40]] };
function tone(name, season, R) {
  const c = green[name]; if (!c || EVER[name] || season === 'summer') return c;
  if (season === 'spring') return [c[0] + 4, c[1] + 12, c[2] * 1.22];
  if (season === 'autumn') { const a = AUTUMN[name]; return a[Math.floor(R() * a.length)]; }
  return name === 'beech' && R() < 0.1 ? [30, 32, 46 + R() * 8] : null;   // winter: bare, but for the dead leaves young beech keeps
}
const berries = (g, R, x, y, n, h, l, sat = 78) => { for (let i = 0; i < n; i++) { g.fillStyle = hsl(h + R() * 6, sat, l + R() * 8); g.beginPath(); g.arc(x + (R() - 0.5) * 0.05, y + (R() - 0.5) * 0.05, 0.0085, 0, 7); g.fill(); } };
function leafSheet(season = 'summer', cell = 1024) {
  // size is the leaf's length as a share of the spray's, so that each comes out as long as it is in life
  const S = new Sheet(4, 4, cell, 5), as = (name, draw) => (g, R, x, y, a, k, d) => { const c = tone(name, season, R); if (c) draw(g, R, x, y, a, k, dim(c, d)); };
  const bare = season === 'winter' ? { tw: 0.55, tc: [24, 14, 30] } : {}, twig = name => season === 'winter' && name === 'birch' ? { tw: 0.45, tc: [8, 22, 26] } : bare;   /* bare twigs: fine and grey, a birch's purplish */
  const on = (name, shape, o) => (g, R) => branchlet(g, R, { leaf: as(name, (g, R, x, y, a, k, c) => leaf(g, R, x, y, a, k, shape, c)), ...o, ...twig(name) });
  const feather = (name, pairs, w, o) => (g, R) => branchlet(g, R, { leaf: as(name, (g, R, x, y, a, k, c) => pinnate(g, R, x, y, a, k, pairs, 'leaflet', c, w)), ...o, ...bare });
  const needles = (n, l0, l1, w, spread, col) => (g, R, x, y, a, k, d) => { for (let i = 0; i < n; i++) { const b = a + (R() - 0.5) * spread, l = l0 + (l1 - l0) * R(), c = col(R); g.strokeStyle = hsl(c[0], c[1], c[2] * d); g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(x - Math.sin(b) * l, y + Math.cos(b) * l); g.stroke(); } };
  const blossom = (g, R, x, y) => { for (let i = 0; i < 6; i++) { const px = x + (R() - 0.5) * 0.08, py = y + (R() - 0.5) * 0.08; g.fillStyle = hsl(58, 24, 80 + R() * 10); for (let e = 0; e < 5; e++) { g.beginPath(); g.arc(px + Math.cos(e * 1.256) * 0.0075, py + Math.sin(e * 1.256) * 0.0075, 0.0062, 0, 7); g.fill(); } g.fillStyle = hsl(40, 50, 62); g.beginPath(); g.arc(px, py, 0.003, 0, 7); g.fill(); } };
  // the hawthorn that flowers: may blossom in spring, haws in autumn, a few left on the bare twigs in winter
  const may = (g, R, x, y, a, k, d) => { const c = tone('hawthorn', season, R); if (c) leaf(g, R, x, y, a, k, 'thorn', dim(c, d)); if ((season === 'spring' || season === 'summer') && R() < 0.6) blossom(g, R, x, y); if (season === 'autumn' && R() < 0.28) berries(g, R, x, y, 4, 356, 26, 66); if (season === 'winter' && R() < 0.12) berries(g, R, x, y, 3, 352, 24); };
  const spines = needles(13, 0.03, 0.07, 0.007, 2.6, R => [96 + R() * 20, 32, 17 + R() * 13]), bloom = { spring: 0.6, summer: 0.3, autumn: 0.12, winter: 0.1 }[season], furze = (g, R, x, y, a, k, d) => { spines(g, R, x, y, a, k, d); if (R() < bloom) for (let i = 0; i < 3; i++) { g.fillStyle = hsl(47 + R() * 6, 92, 47 + R() * 10); g.beginPath(); g.ellipse(x + (R() - 0.5) * 0.05, y + (R() - 0.5) * 0.05, 0.016, 0.011, R() * 3, 0, 7); g.fill(); } };
  const holly = (g, R, x, y, a, k, d) => { leaf(g, R, x, y, a, k, 'holly', dim(green.holly, d)); if ((season === 'winter' || season === 'autumn') && R() < 0.22) berries(g, R, x, y, 4, 356, 34); };
  const rowan = as('rowan', (g, R, x, y, a, k, c) => { pinnate(g, R, x, y, a, k, 6, 'leaflet', c, 0.27); if (season === 'autumn' && R() < 0.28) berries(g, R, x, y, 8, 8, 38, 72); });
  S.cell(0, on('oak', 'oak', { n: 7, side: 0.36, gap: 0.055, angle: 0.95, out: 0.75, size: 0.125 }));
  S.cell(1, feather('ash', 5, 0.36, { n: 4, side: 0.22, gap: 0.15, angle: 0.95, out: 0.7, size: 0.24, pair: true, len: 0.8 }));
  S.cell(2, on('beech', 'oval', { n: 9, side: 0.44, gap: 0.046, angle: 1.05, out: 0.85, size: 0.095 }));
  S.cell(3, on('birch', 'birch', { n: 8, side: 0.4, gap: 0.04, angle: 0.5, out: 0.9, size: 0.062, sag: -0.04 }));
  S.cell(4, on('alder', 'round', { n: 7, side: 0.36, gap: 0.06, angle: 0.95, out: 0.9, size: 0.1 }));
  S.cell(5, on('willow', 'lance', { n: 8, side: 0.4, gap: 0.04, angle: 0.6, out: 0.5, size: 0.13 }));
  S.cell(6, on('hawthorn', 'thorn', { n: 8, side: 0.34, gap: 0.042, angle: 1, out: 0.85, size: 0.085 }));
  S.cell(7, (g, R) => branchlet(g, R, { n: 7, side: 0.34, gap: 0.062, angle: 0.95, out: 0.85, size: 0.13, leaf: holly }));
  S.cell(8, on('hazel', 'round', { n: 6, side: 0.36, gap: 0.085, angle: 1, out: 0.85, size: 0.15 }));
  S.cell(9, (g, R) => branchlet(g, R, { n: 6, side: 0.26, gap: 0.04, angle: 0.4, out: 0.3, size: 0.1, leaf: needles(15, 0.06, 0.1, 0.0045, 0.8, R => [100 + R() * 26, 24, 20 + R() * 15]) }));
  S.cell(10, (g, R) => branchlet(g, R, { n: 5, side: 0.2, gap: 0.12, angle: 0.95, out: 0.75, size: 0.25, len: 0.82, leaf: rowan, ...bare }));
  S.cell(11, (g, R) => branchlet(g, R, { n: 8, side: 0.34, gap: 0.045, angle: 0.6, out: 0.4, size: 0.1, leaf: furze }));
  S.cell(12, (g, R) => branchlet(g, R, { n: 8, side: 0.36, gap: 0.045, angle: 1, out: 0.85, size: 0.085, leaf: may, ...bare }));
  S.cell(13, on('weeping', 'lance', { n: 5, side: 0.85, gap: 0.03, angle: 0.12, out: 0.35, size: 0.07, taper: true }));   /* long hanging strands, side by side */
  return S;
}

/* ---------- forms ----------
   h height, trunk the clear stem as a share of it, r the crown's radius, env the crown's half width at each height of the
   crown (0 foot to 1 top), pull upward reach, hang the droop of the sprays, card the size of a spray in metres. */
const dome = t => Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(t - 0.42) / 0.58, 2.2))), oval = t => Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.45) / 0.56, 2)));
const FORM = {
  oak: { h: 15, trunk: 0.17, r: 7.4, env: dome, n: 620, girth: 0.52, pull: 0.1, hang: 0.1, card: 1.15, cards: 2300, bark: [0.17, 0.15, 0.125], rough: 1, crook: 0.55 }, ash: { h: 20, trunk: 0.27, r: 5.8, env: oval, n: 460, girth: 0.4, pull: 0.5, hang: 0.5, card: 1.2, cards: 1700, bark: [0.27, 0.255, 0.22], rough: 0.6, crook: 0.25 },
  beech: { h: 22, trunk: 0.17, r: 7.8, env: t => oval(t) * (1 - 0.1 * t), n: 680, girth: 0.5, pull: 0.45, hang: 0.25, card: 1.2, cards: 4300, bark: [0.3, 0.3, 0.275], rough: 0.12, crook: 0.2 }, birch: { h: 17, trunk: 0.2, r: 3.7, env: t => Math.pow(Math.max(0, 1 - t), 0.52) * smooth(-0.14, 0.5, t) * 1.22, n: 420, girth: 0.17, thin: 0.66, pull: 0.9, hang: 1.35, card: 1.05, cards: 1700, bark: [0.66, 0.64, 0.6], rough: 0.35, crook: 0.25, birch: 1 },
  alder: { h: 15, trunk: 0.16, r: 3.6, env: t => Math.pow(Math.max(0, 1 - t), 0.5) * smooth(-0.1, 0.3, t), n: 380, girth: 0.25, pull: 0.5, hang: 0.1, card: 0.95, cards: 1350, bark: [0.15, 0.13, 0.11], rough: 0.8, crook: 0.3, stems: 2 }, willow: { h: 12.5, trunk: 0.14, r: 6, env: dome, n: 430, girth: 0.5, pull: 0.45, hang: 0.9, card: 1.25, cards: 1900, bark: [0.2, 0.175, 0.14], rough: 1, crook: 0.5 },
  hawthorn: { h: 5.6, trunk: 0.18, r: 2.9, env: dome, n: 340, girth: 0.15, pull: 0.1, hang: 0.1, card: 0.66, cards: 1250, bark: [0.19, 0.155, 0.12], rough: 0.8, crook: 0.7 }, holly: { h: 7, trunk: 0.06, r: 2.1, env: t => Math.pow(Math.max(0, 1 - t), 0.65) * smooth(-0.15, 0.15, t), n: 320, girth: 0.14, pull: 0.2, hang: 0.25, card: 0.62, cards: 1350, bark: [0.3, 0.3, 0.27], rough: 0.2, crook: 0.2 },
  hazel: { h: 5.4, trunk: 0.03, r: 2.8, env: t => Math.sqrt(Math.max(0, Math.sin(Math.PI * Math.min(1, t * 0.85 + 0.15)))) * (0.5 + 0.5 * t), n: 320, girth: 0.07, pull: 0.7, hang: 0.3, card: 0.8, cards: 820, bark: [0.24, 0.185, 0.13], rough: 0.2, crook: 0.2, stems: 7 },
  pine: { h: 25, trunk: 0.5, r: 6.2, env: t => Math.sqrt(Math.max(0, 1 - ((t - 0.6) / 0.52) ** 2)), n: 900, girth: 0.5, pads: 30, pull: 0.05, hang: -0.75, card: 1.2, cards: 4200, bark: [0.47, 0.4, 0.33], high: [0.74, 0.46, 0.29], rough: 1, crook: 0.08, pine: 1, dense: 1.6, stubs: 1 }, rowan: { h: 8.5, trunk: 0.2, r: 2.5, env: oval, n: 300, girth: 0.12, pull: 0.7, hang: 0.4, card: 0.8, cards: 1000, bark: [0.3, 0.28, 0.245], rough: 0.25, crook: 0.3, stems: 2 },
  // the weeping willow: a broad low dome whose long shoots hang in curtains, some of them to the ground
  weeping: { h: 12, trunk: 0.2, r: 7.2, env: t => Math.sqrt(Math.max(0, 1 - t * t)) * smooth(-0.15, 0.25, t), n: 480, girth: 0.6, pull: 0.2, hang: 3.2, card: 2.4, cards: 1700, bark: [0.2, 0.17, 0.135], rough: 1, crook: 0.45 },
  gorse: { h: 1.75, trunk: 0.0, r: 1.3, env: t => Math.sqrt(Math.max(0, 1 - t * t * 0.96)), n: 220, girth: 0.03, pull: 0.4, hang: 0, card: 0.3, cards: 1500, bark: [0.2, 0.16, 0.1], rough: 0.6, crook: 0.4, stems: 5 },
};
function grow(f, R, v) {
  const H = f.h * (0.92 + 0.16 * R()), top = H, foot = H * f.trunk, CH = top - foot, rad = f.r * (0.9 + 0.2 * R()), step = CH / 24, P = [], A = [], lump = R() * 99;
  if (f.pads) for (let i = 0; i < f.pads; i++) { const t = (i + 0.3 + 0.5 * R()) / f.pads, a = i * 2.4 + R(), e = f.env(t) * rad * (i > f.pads - 3 ? 0.25 : 0.5 + 0.35 * R()), w = rad * (0.26 + 0.16 * R()); for (let k = 0; k < f.n / f.pads; k++) { const b = R() * 6.2832, q = Math.sqrt(R()) * w; A.push({ x: Math.cos(a) * e + Math.cos(b) * q, y: foot + t * CH * 0.96 + (R() - 0.3) * w * 0.42, z: Math.sin(a) * e + Math.sin(b) * q, n: 0, d: 1e9 }); } }
  else while (A.length < f.n) { const t = R(), a = R() * 6.2832, e = f.env(t) * rad * (1 + 0.42 * gnoise(Math.cos(a) * 1.4 + lump, Math.sin(a) * 1.4 + t * 2.8, 400)), q = Math.sqrt(0.1 + 0.9 * R()); if (R() > f.env(t) + 0.12) continue; if (f.env(t) < 0.03) continue; A.push({ x: Math.cos(a) * e * q, y: foot + t * CH, z: Math.sin(a) * e * q, n: 0, d: 1e9 }); }
  const node = (x, y, z, p) => { const q = { x, y, z, p, kids: [], load: 0, r: 0, i: P.length }; P.push(q); if (p) p.kids.push(q); return q; }, stems = f.stems || 1, near = (q) => { for (const a of A) { const d = (a.x - q.x) ** 2 + (a.y - q.y) ** 2 + (a.z - q.z) ** 2; if (d < a.d) { a.d = d; a.n = q; } } };
  const root = node(0, -0.4, 0, null), lean = [(R() - 0.5) * 0.12, (R() - 0.5) * 0.12];
  for (let s = 0; s < stems; s++) { const a = s / stems * 6.2832 + R(), sp = stems > 1 ? 0.32 + 0.3 * R() : 0; let q = node(Math.cos(a) * 0.1 * sp, 0, Math.sin(a) * 0.1 * sp, root); const up = Math.max(foot, H * (stems > 1 ? 0.25 : 0.1)) + step * 2, n = Math.ceil(up / step); let dx = lean[0] + Math.cos(a) * sp, dz = lean[1] + Math.sin(a) * sp; for (let i = 0; i < n; i++) { dx += (R() - 0.5) * 0.2 * f.crook; dz += (R() - 0.5) * 0.2 * f.crook; q = node(q.x + dx * step, q.y + step, q.z + dz * step, q); } if (f.pine) for (let i = 0; i < 14; i++) q = node(q.x + (R() - 0.5) * 0.04 * step, q.y + step, q.z + (R() - 0.5) * 0.04 * step, q); }
  P.forEach(near); const kill = (step * 1.5) ** 2; let alive = A.length;
  for (let it = 0; it < 70 && alive > 0; it++) {
    const g = new Map(); for (const a of A) { if (!a.n) continue; if (a.d < kill) { a.n = null; a.d = -1; alive--; continue; } const l = Math.sqrt(a.d), e = g.get(a.n) || [0, 0, 0]; e[0] += (a.x - a.n.x) / l; e[1] += (a.y - a.n.y) / l; e[2] += (a.z - a.n.z) / l; g.set(a.n, e); }
    const add = []; for (const [q, e] of g) { if (q.kids.length > 3) { q.stuck = 1; } let l = Math.hypot(...e) + 1e-6, dx = e[0] / l, dy = e[1] / l + f.pull * 0.35, dz = e[2] / l; if (q.p) { const m = Math.hypot(q.x - q.p.x, q.y - q.p.y, q.z - q.p.z) + 1e-6; dx += 0.55 * (q.x - q.p.x) / m; dy += 0.55 * (q.y - q.p.y) / m; dz += 0.55 * (q.z - q.p.z) / m; } dx += (R() - 0.5) * 0.7 * f.crook; dy += (R() - 0.5) * 0.7 * f.crook; dz += (R() - 0.5) * 0.7 * f.crook; l = Math.hypot(dx, dy, dz); add.push(node(q.x + dx / l * step, q.y + dy / l * step, q.z + dz / l * step, q)); }
    if (!add.length) break; add.forEach(near);
  }
  for (let i = P.length - 1; i >= 0; i--) { const q = P[i]; q.load = q.kids.length ? q.kids.reduce((s, k) => s + k.load, 0) + 0.12 : 1; } const g0 = f.girth * (stems > 1 ? 1 : 1) * (0.9 + 0.2 * R()); const big = stems > 1 ? Math.max(...root.kids.map(k => k.load)) : root.load;
  for (const q of P) q.r = Math.max(0.006 * H / 12, g0 * Math.pow(q.load / big, f.thin || 0.52)); root.r = root.kids[0].r; 
  for (const q of P) q.limb = !q.p ? 0 : (q.p.limb || (q.load < root.load * 0.4 && q.p.kids.length > 1 ? 0.05 + 0.95 * R() : 0)), q.lx = q.limb && !q.p.limb ? q.p : q.p ? q.p.lx : null; return { P, H, foot, CH, rad, step };
}
class Mesh3 {
  constructor() { this.p = []; this.n = []; this.uv = []; this.x = []; this.c = []; this.o = []; this.i = []; this.k = 0; }
  v(p, n, u, v, x, c, o) { this.p.push(...p); if (o) this.o[this.k] = o; this.n.push(...n); this.uv.push(u, v); this.x.push(...x); this.c.push(...c); return this.k++; }
  geo() { const g = new THREE.BufferGeometry(), f = (n, a, s) => g.setAttribute(n, new THREE.BufferAttribute(new Float32Array(a), s)); f('position', this.p, 3); f('normal', this.n, 3); f('uv', this.uv, 2); f('aX', this.x, 4); f('aC', this.c, 4); if (this.o.length) f('aO', Array.from({ length: this.k }, (_, i) => this.o[i] || [0, 0, 0, 0]).flat(), 4); g.setIndex(this.k > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.i), 1) : new THREE.BufferAttribute(new Uint16Array(this.i), 1)); return g; }
}
const pack = (f, limb) => Math.floor((limb || 0) * 63) * 2 + Math.min(1.9, Math.max(0, f));   // the limb's own phase above, its give below
function wood(M, T, f, min, far) {                        // round limbs along each chain of nodes
  const { P, H } = T, seen = new Set(), flex = q => clamp(q.y / H, 0, 1) ** 2 * 0.5 + (1 - clamp(q.r / 0.12, 0, 1)) * 0.5;
  for (const s of P) {
    if (seen.has(s) || s.r < min) continue;
    /* A limb begins at the middle of its parent and is swollen where it comes out of it, to some two thirds as wide again,
       narrowing as it leaves; there its surface is turned towards the parent's own, so that the light passes from one to the other
       without a seam. */
    const ch = []; let q = s;
    if (s.p) {
      const p = s.p, dl = Math.hypot(s.x - p.x, s.y - p.y, s.z - p.z) || 1, dx = (s.x - p.x) / dl, dy = (s.y - p.y) / dl, dz = (s.z - p.z) / dl, o = p.p || { x: p.x, y: p.y - 1, z: p.z };
      const al = Math.hypot(p.x - o.x, p.y - o.y, p.z - o.z) || 1, A = [(p.x - o.x) / al, (p.y - o.y) / al, (p.z - o.z) / al], c = dx * A[0] + dy * A[1] + dz * A[2], sn = Math.sqrt(Math.max(0, 1 - c * c));
      const e = Math.min(p.r / Math.max(0.3, sn), dl * 0.55), at = (t, rr, b) => ({ ...p, x: p.x + dx * e * t, y: p.y + dy * e * t, z: p.z + dz * e * t, rr, b, bp: p, A });
      ch.push(at(0, Math.min(s.r * 1.7, p.r * 0.9), 1), at(0.8, Math.min(s.r * 1.6, p.r * 0.95), 0.85), at(1.25, s.r * 1.3, 0.45), at(1.7, s.r * 1.1, 0.15));
    }
    // a chain goes on into the shoot that keeps its line best, weighed with its girth
    const way = (q, k) => { const o = q.p; if (!o) return 1; const ax = q.x - o.x, ay = q.y - o.y, az = q.z - o.z, bx = k.x - q.x, by = k.y - q.y, bz = k.z - q.z; return Math.max(0, (ax * bx + ay * by + az * bz) / (Math.hypot(ax, ay, az) * Math.hypot(bx, by, bz) + 1e-9)); };
    while (q) { ch.push(q); seen.add(q); const n = q.kids.filter(k => !seen.has(k) && k.r >= min).sort((a, b) => b.r * (0.35 + 0.65 * way(q, b)) - a.r * (0.35 + 0.65 * way(q, a)))[0], o = q.p;
      // a chain does not turn a sharp corner: the shoot beyond it is made a limb of its own, rising from within this one
      if (n && o) { const ax = q.x - o.x, ay = q.y - o.y, az = q.z - o.z, bx = n.x - q.x, by = n.y - q.y, bz = n.z - q.z; if ((ax * bx + ay * by + az * bz) / (Math.hypot(ax, ay, az) * Math.hypot(bx, by, bz) + 1e-9) < 0.64) break; } q = n; } if (ch.length < 2) continue; const pts = far && ch.length > 4 ? ch.filter((_, i) => i % 2 === 0 || i === ch.length - 1) : ch;
    const r0 = s.r, K = far ? (r0 > 0.12 ? 6 : 3) : r0 > 0.16 ? 11 : r0 > 0.06 ? 7 : r0 > 0.025 ? 5 : 3; let L = 0, prev = null, ux = 1, uy = 0, uz = 0, end = null;
    pts.forEach((q, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]; let tx = b.x - a.x, ty = b.y - a.y, tz = b.z - a.z; const l = Math.hypot(tx, ty, tz) + 1e-9; tx /= l; ty /= l; tz /= l; const d = ux * tx + uy * ty + uz * tz; ux -= d * tx; uy -= d * ty; uz -= d * tz; const m = Math.hypot(ux, uy, uz) || 1; ux /= m; uy /= m; uz /= m; const wx = ty * uz - tz * uy, wy = tz * ux - tx * uz, wz = tx * uy - ty * ux;
      if (i) L += Math.hypot(q.x - a.x, q.y - a.y, q.z - a.z); let r = q.rr ?? q.r; if (i === pts.length - 1) r *= 0.55; const base = q.y < 1.3 && f.h > 4 ? 1 + 0.75 * Math.max(0, 1 - Math.max(q.y, 0) / 0.9) ** 2 : 1, row = [];
      for (let k = 0; k <= K; k++) { const an = k / K * 6.2832, c = Math.cos(an), e = Math.sin(an), nx = ux * c + wx * e, ny = uy * c + wy * e, nz = uz * c + wz * e, rr = r * base * (base > 1.05 ? 1 + 0.2 * (base - 1) * Math.sin(an * 5) : 1); let mx = nx, my = ny, mz = nz; if (q.b) { const P0 = q.bp, A = q.A, vx = q.x + nx * rr - P0.x, vy = q.y + ny * rr - P0.y, vz = q.z + nz * rr - P0.z, h = vx * A[0] + vy * A[1] + vz * A[2], rx = vx - A[0] * h, ry = vy - A[1] * h, rz = vz - A[2] * h, rl = Math.hypot(rx, ry, rz) || 1; mx = nx * (1 - q.b) + rx / rl * q.b; my = ny * (1 - q.b) + ry / rl * q.b; mz = nz * (1 - q.b) + rz / rl * q.b; const ml = Math.hypot(mx, my, mz) || 1; mx /= ml; my /= ml; mz /= ml; }
        row.push(M.v([q.x + nx * rr, q.y + ny * rr, q.z + nz * rr], [mx, my, mz], k / K * Math.max(1, Math.round(r0 * 6.28 / 0.35)), L / 0.7, [0, pack(flex(q), q.limb), q.r, q.y], [...(f.high ? f.bark.map((v, k) => lerp(v, f.high[k], smooth(0.15, 0.45, q.y / H))) : f.bark), lerp(0.95, 0.55, clamp((q.y - T.foot) / T.CH, 0, 1) * (1 - clamp(q.y / H - 0.5, 0, 0.5)))])); }
      if (prev) for (let k = 0; k < K; k++) M.i.push(prev[k], row[k], prev[k + 1], prev[k + 1], row[k], row[k + 1]); prev = row; end = [q, tx, ty, tz, ux, uy, uz, wx, wy, wz, r];
    });
    { // the end of a limb is rounded over, so that where one stops within another no open end shows
      const [q, tx, ty, tz, ux, uy, uz, wx, wy, wz, r] = end; for (const [f0, f1] of [[0.45, 0.72], [0.8, 0.3], [1, 0.02]]) { const row = [], cx = q.x + tx * r * f0, cy = q.y + ty * r * f0, cz = q.z + tz * r * f0;
        for (let k = 0; k <= K; k++) { const an = k / K * 6.2832, c = Math.cos(an), e = Math.sin(an), nx = ux * c + wx * e, ny = uy * c + wy * e, nz = uz * c + wz * e, m = Math.hypot(nx * f1 + tx * f0, ny * f1 + ty * f0, nz * f1 + tz * f0) || 1; row.push(M.v([cx + nx * r * f1, cy + ny * r * f1, cz + nz * r * f1], [(nx * f1 + tx * f0) / m, (ny * f1 + ty * f0) / m, (nz * f1 + tz * f0) / m], k / K, (L + r * f0) / 0.7, [0, pack(flex(q), q.limb), q.r, q.y], [...f.bark, 0.55])); }
        for (let k = 0; k < K; k++) M.i.push(prev[k], row[k], prev[k + 1], prev[k + 1], row[k], row[k + 1]); prev = row; } }
  }
}
// The leaves are the same in every form of a tree. Near by there are count sprays of them; with distance those after the
// first keep dwindle to nothing while the rest grow to cover for them, and the coarser form has only these, at that size.
function leaves(M, T, f, cell, R, count, size, keep, grown, far) {
  const { P, H, foot, CH, rad } = T, tips = P.filter(q => q.load <= 2.6 && q.y > foot * 0.8 && q.p), cy = foot + CH * 0.42; let n = 0; const [u0, v0, du, dv] = cell;
  let stride = Math.floor(tips.length * 0.618) | 1; const gcd = (a, b) => b ? gcd(b, a % b) : a; while (gcd(stride, tips.length) > 1) stride += 2;
  for (let i = 0; i < (far ? keep : count); i++) {
    const r0 = R(), q = tips[i < tips.length ? i * stride % tips.length : Math.floor(r0 * tips.length)], a = q.p, t = R(); let x = lerp(a.x, q.x, t), y = lerp(a.y, q.y, t), z = lerp(a.z, q.z, t); const ox = x, oy = (y - cy) / CH * rad * 1.9, oz = z, ol = Math.hypot(ox, oy, oz) + 1e-6; let dx = (q.x - a.x) / T.step * 0.6 + ox / ol * 0.5 + (R() - 0.5) * 1.5, dy = (q.y - a.y) / T.step * 0.6 + oy / ol * 0.35 + (R() - 0.5) * 1.1 - f.hang, dz = (q.z - a.z) / T.step * 0.6 + oz / ol * 0.5 + (R() - 0.5) * 1.5; let l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
    let nx = R() - 0.5 + ox / ol * 0.4, ny = 0.55 + 0.4 * R(), nz = R() - 0.5 + oz / ol * 0.4; const d = nx * dx + ny * dy + nz * dz; nx -= d * dx; ny -= d * dy; nz -= d * dz; l = Math.hypot(nx, ny, nz) + 1e-6; nx /= l; ny /= l; nz /= l; const sx = dy * nz - dz * ny, sy = dz * nx - dx * nz, sz = dx * ny - dy * nx, s0 = size * (0.75 + 0.5 * R()), big = i < keep ? grown : 1, s = s0 * big;
    const depth = clamp(Math.hypot(x, (y - cy) * rad / CH * 1.75, z) / rad, 0, 1.1), ao = clamp(0.3 + 0.62 * depth ** 1.5 + 0.22 * (y - cy) / CH, 0.24, 1), tint = 0.92 + 0.16 * R(), warm = (R() - 0.5) * 0.1, c = [tint * (1 + warm), tint, tint * (1 - warm * 0.6), ao], fx = 0.55 + 0.45 * clamp(y / H, 0, 1), ph = R(), id = [];
    for (const [e, g, b] of [[-0.5, -0.04, 0], [0.5, -0.04, 0], [-0.5, 0.96, 1], [0.5, 0.96, 1]]) { const px = x + (sx * e + dx * g) * s, py = y + (sy * e + dy * g) * s - b * 0.12 * s, pz = z + (sz * e + dz * g) * s, rl = Math.hypot(px, (py - cy) * 0.9, pz) + 1e-6, w = 0.8; let mx = nx * (1 - w) + px / rl * w, my = ny * (1 - w) + (py - cy) * 0.9 / rl * w + 0.12, mz = nz * (1 - w) + pz / rl * w; l = Math.hypot(mx, my, mz); const k = far ? 1 : 1 / big, at = [x + (px - x) * k, y + (py - y) * k, z + (pz - z) * k]; id.push(M.v(at, [mx / l, my / l, mz / l], u0 + (e + 0.5) * du, v0 + (g + 0.04) * dv, [1, pack(fx + b * 0.2, q.limb), ph, py], c, far ? null : [at[0] - x, at[1] - y, at[2] - z, i < keep ? grown - 1 : -1])); }
    M.i.push(id[0], id[1], id[2], id[2], id[1], id[3]);
  }
}
export function rock(seed, detail, flat_ = 0.7) {         // a boulder: a ball cut by planes and roughened
  const g = new THREE.IcosahedronGeometry(1, detail), R = rng(seed), cut = Array.from({ length: 15 }, () => { const a = R() * 6.28, y = R() * 2 - 1, s = Math.sqrt(1 - y * y); return [Math.cos(a) * s, y, Math.sin(a) * s, 0.5 + 0.34 * R()]; }), M = new Mesh3(), p = g.attributes.position, map = new Map(), V = [];
  for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); for (const [a, b, c, d] of cut) { const e = x * a + y * b + z * c - d; if (e > 0) { x -= a * e * 0.92; y -= b * e * 0.92; z -= c * e * 0.92; } } const s = 1 + 0.09 * gnoise(x * 2.3 + seed, y * 2.3 + z * 1.7, 410) + 0.035 * gnoise(x * 6 + z * 3, y * 6 + seed, 411); V.push([x * s * 1.15, y * s * flat_ + 0.22, z * s]); }
  const key = v => v.map(e => Math.round(e * 500)).join(), N = new Map(); for (let i = 0; i < V.length; i += 3) { const [a, b, c] = [V[i], V[i + 1], V[i + 2]], u = b.map((e, k) => e - a[k]), w = c.map((e, k) => e - a[k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]; for (const v of [a, b, c]) { const e = N.get(key(v)) || [0, 0, 0]; n.forEach((q, k) => e[k] += q); N.set(key(v), e); } }
  for (const v of V) { const n = N.get(key(v)), l = Math.hypot(...n) + 1e-9; M.i.push(M.v(v, n.map(e => e / l), v[0], v[2], [2, 0, 0, v[1]], [0.19, 0.18, 0.162, clamp(0.45 + v[1] * 0.8, 0.35, 1)])); } return M.geo();
}

export const SURF = TRI + /* glsl */`
uniform sampler2D uLeaf,uLeaf2; uniform float uMix;
vec3 rockCol(vec3 w,inout vec3 N,vec3 base){ return stone(w,N,base); }
vec3 barkCol(vec2 u,vec3 base,float r,inout vec3 N,float y){ float f=texture2D(uNoise,vec2(u.x*.22,u.y*.045)).g, g=texture2D(uNoise,vec2(u.x*.5,u.y*.12)+.3).b, m=texture2D(uNoise,u*.07).r; float k=smoothstep(.3,.62,f*.6+g*.4); vec3 c=base*mix(.4,1.15,k); if(base.b>.45){ float s=smoothstep(.6,.66,texture2D(uNoise,vec2(u.x*.06,u.y*.5)).g); c=mix(base,base*.2,s*.8); c=mix(c,vec3(.09,.075,.06)*(.5+k),smoothstep(1.6,.2,y+m)); c=mix(c,vec3(.17,.12,.1),1.-smoothstep(.035,.085,r)); } else c=mix(c,vec3(.085,.125,.035),smoothstep(.5,.75,m+.25*smoothstep(2.5,0.,y))*.6); return c; }
uniform vec4 uCrown;   // trees in the distance: sunlight that reaches the shaded and the sunny side of a crown, its share of the sky, and of its leaves' colour
/* Snow on needles and evergreen leaves: it lies in broken patches on the sprays that face up, most of it over the top of the
   crown, and the green shows between and beneath. up is how far the spray faces up, n a noise about a half, ao the light within the crown. */
float snowySpray(float up,float crown,float n,float ao){ return smoothstep(.1,.6,uSnow.x)*smoothstep(.6,.76,n+.3*up*smoothstep(-.5,.5,crown)-.04)*mix(.45,.92,ao); }
vec3 leafLight(vec3 c,vec3 N,float ao,vec3 w,float sh,vec3 V,vec3 sky){ float d=dot(N,uSun), nl=clamp(d*.78+.22,0.,1.), th=clamp(-d*.6+.4,0.,1.)*(.35+.65*pow(max(dot(-V,uSun),0.),3.)); vec3 o=c*(uSunCol*sh*(nl*mix(.6,1.,ao)+th*vec3(.75,.8,.25)*ao)+ambient(normalize(N+vec3(0,.4,0)))*(.4+.6*sky)*mix(.32,1.,ao)*1.1); vec3 H=normalize(V+uSun); o+=uSunCol*sh*pow(max(dot(N,H),0.),18.)*(.012+.07*uWet)*ao+skyAt(glint(reflect(-V,N),sh),6.)*(.012+.03*uWet)*ao; return o; }
`;
/* A tree exposed to the prevailing south-westerly (e, 0 to 1, and felt as its square, so that only the high open ground shapes a tree strongly) is bent towards the north-east, more the higher up it, and its crown
   is cut back on the windward side and drawn out on the lee. q is measured from the foot of the trunk, H is the tree's height. */
const WINDSWEPT = /* glsl */`
vec3 windswept(vec3 q,float e,float H){ if(e<=0.) return q; e*=e; vec2 P=vec2(.7071,-.7071); float t=clamp(q.y/max(H,.1),0.,1.2), w=dot(q.xz,P); q.xz+=P*e*t*(.09*H*t-.55*min(w,0.)+.2*max(w,0.)); return q; }
`;
const SWAY = /* glsl */`
// Everything bends down the wind. A limb leans as the gust passes and swings back a little short of upright, always along
// the wind's own line; the leaves at its end flutter about that lean, most of it also along the wind.
vec3 sway(vec3 q,vec3 root,float code,float ph,float H,float leafy){ float limb=floor(code*.5)/63., flex=mod(code,2.), w=uWind.z, g=gust(root.xz+q.xz*.35), t=uTime, n=1.6/(1.+H*.06), late=dot(root.xz+q.xz,uWind.xy)*.45;
  float lean=w*(.12+1.25*g*g), swing=sin(t*n*2.1-late+limb*1.3)*w*(.1+.34*g), b=(lean+swing)*flex*(.05+.028*H); q.xz+=uWind.xy*b; q.y-=b*b*.32/max(H*.25,.4)+abs(b)*.12*flex;
  if(uShadowPass>.5) return q;   /* a shadow follows the limbs; the flutter of the leaves would only make it flash */
  float f=w*(.25+g)*leafy*(sin(t*(4.2+1.6*ph)-late*2.+ph*19.)+.5*sin(t*(7.3+2.*ph)-late*3.+ph*31.)); q.xz+=uWind.xy*f*.028; q.y+=f*.016; return q; }
`;
const KIN = /* glsl */`
/* each tree its own: from its tint, a hue a little warmer or cooler, a little more or less green, and a crown a little taller or squatter */
vec3 kin(float t){ float a=fract(t*97.31)*2.-1., g=fract(t*53.17)*2.-1.; return vec3(1.+.09*a-.05*g,1.+.02*a+.05*g,1.-.12*a-.05*g); }
float tall(float t){ return .86+.28*fract(t*31.71); }
`;
const TVS = /* glsl */`
attribute vec4 aX,aC,aO,iA,iB; centroid varying vec3 vW,vN; varying vec2 vU; centroid varying vec4 vX,vC; varying float vFade; uniform vec4 uFade; uniform float uTall,uShadowPass;
uniform sampler2D uNoise; uniform float uTime; uniform vec3 uCam; ` + WIND + SWAY + WINDSWEPT + KIN + /* glsl */`
void main(){ float c=cos(iB.x), s=sin(iB.x); mat2 R=mat2(c,s,-s,c); float d=distance(uCam,iA.xyz), m=smoothstep(12.,28.,d); if(aO.w<0.) m=smoothstep(aX.z*.6,aX.z*.6+.4,m); float own=step(-.5,iB.w); vec3 q=(position+aO.xyz*aO.w*m)*iA.w, n=normal; q.y*=mix(1.,tall(iB.y),own); q.xz=R*q.xz; n.xz=R*n.xz; q=windswept(q,iB.z,uTall*iA.w); if(aX.x<1.5) q=sway(q,iA.xyz,aX.y,aX.z,uTall*iA.w,aX.x); q+=iA.xyz;
  vFade=min(smoothstep(uFade.x,uFade.y,d),1.-smoothstep(uFade.z,uFade.w,d)); vW=q; vN=n; vU=uv; vX=aX; vC=aC; vC.rgb*=mix(vec3(1.),(.82+.36*iB.y)*mix(vec3(1.),kin(iB.y),own),aX.x<1.5?aX.x:1.); vX.w*=iA.w; gl_Position=projectionMatrix*viewMatrix*vec4(q,1.); }`;
/* One form of a tree fades in over the other, which begins to fade only when the first is whole. The fade is the share of a
   pixel's samples that are covered; a little noise hides the few steps of which that share consists. */
const FADED = /* glsl */`float faded(float k){ return k>.999?1.:clamp(k+(fract(sin(dot(floor(gl_FragCoord.xy),vec2(12.9898,78.233)))*43758.5453)-.5)*.26,0.,1.); }
`;
const TFS = FADED + DITHER + /* glsl */`
#ifdef DEPTH
varying vec2 vU; varying vec4 vX; varying float vFade; uniform sampler2D uLeaf; void main(){ if(vFade<.5) discard; if(vX.x>.5&&vX.x<1.5&&texture2D(uLeaf,vU).a<.4) discard; gl_FragColor=vec4(1.); }
#else
centroid varying vec3 vW,vN; varying vec2 vU; centroid varying vec4 vX,vC; varying float vFade; uniform float uMode,uFlip,uBare,uThick;
` + LIGHT + SURF + /* glsl */`
void main(){ vec3 face=cross(dFdx(vW),dFdy(vW)); if(vFade<.02) discard;
  vec3 N=normalize(vN+vec3(0,1e-4,0)), V=normalize(uCam-vW); float a=1.; vec3 c=max(vC.rgb,0.); float leafy=0.;
  if(vX.x>1.5){ c=rockCol(vW,N,c); } else if(vX.x>.5){ vec4 t=texture2D(uLeaf,vU); if(uMix>0.) t=mix(t,texture2D(uLeaf2,vU),uMix);   /* between two seasons the leaves of both, mixed */ vec2 z=fwidth(vU)*vec2(textureSize(uLeaf,0)); float lod=max(0.,log2(max(z.x,z.y))); t.a=min(1.,t.a*mix(1.,2.6,uBare*clamp(lod/3.,0.,1.))*(1.+uThick)); float th=mix(.45,.26,clamp(lod/4.,0.,1.)); if(t.a<th*.6) discard;   /* bare twigs would thin to nothing with distance */ a=clamp((t.a-th)/max(fwidth(t.a),.0001)+.5,0.,1.); c*=t.rgb; leafy=1.; }
  else { c=barkCol(vU,c,vX.z,N,vX.w); }
  if(uMode>1.5){ gl_FragColor=vec4(N*.5+.5,a); return; } if(uMode>.5){ gl_FragColor=vec4(sqrt(c*mix(.38,1.08,vC.a)),a); return; }
  if(uSnow.x>.02){ float k=smoothstep(.1,.5,uSnow.x)*(leafy>.5?smoothstep(.3,.85,N.y)*mix(.85,.5,uBare):smoothstep(.45,.9,N.y)*.9); if(leafy>.5){ face=normalize(face+1e-9); face*=dot(face,V)<0.?-1.:1.; k=snowySpray(smoothstep(.1,.7,face.y),N.y,texture2D(uNoise,vW.xz*.23+vW.y*.11).g*.6+texture2D(uNoise,vW.xz*.05+vW.y*.037+.3).b*.4,vC.a)*(c.g>c.r*1.05?1.:.75); } c=mix(c,SNOW*(leafy>.5?.95:.8),k); }   /* snow along the tops of boughs and limbs */
  float sh=shadowAt(vW,leafy>.5?vec3(0):N)*cloudShade(vW); vec3 o; float twig=leafy*uBare*smoothstep(-.03,.05,c.r-c.g);   /* bare twigs take the light as wood */
  if(twig>.5) o=c*(uSunCol*sh*(max(dot(N,uSun),0.)*.6+.25)+ambient(N)*skyLight(vW)*vC.a); else if(leafy>.5) o=leafLight(c,N,vC.a,vW,sh,V,skyLight(vW)*mix(1.,uCrown.z,smoothstep(70.,104.,distance(vW,uCam)))); else { c*=mix(1.,.6,uWet); o=c*(uSunCol*sh*max(dot(N,uSun),0.)+ambient(N)*skyLight(vW)*vC.a); vec3 H=normalize(V+uSun); o+=uSunCol*sh*pow(max(dot(N,H),0.),40.)*uWet*.15; }
  gl_FragColor=vec4(air(o,vW),a*faded(vFade)); }
#endif`;
// pictures of trees: eight sides by three heights of view
const IVS = /* glsl */`
attribute vec2 corner; attribute vec4 iA,iB; uniform vec4 uFade; uniform vec4 uVar[28]; uniform vec3 uTile; varying vec2 vU,vU2,vA,vTL; varying vec3 vW,vR; varying float vFade,vTint,vRot,vTurn,vLift,vTop,vTk; uniform vec3 uCam,uSun; uniform float uShadowPass; uniform sampler2D uNoise; uniform float uTime;
` + WINDSWEPT + KIN + /* glsl */`
void main(){ vec3 b=iA.xyz+uTile; float sp=iA.w, d=distance(uCam,b), thin=smoothstep(900.,3200.,d)*.72; gl_Position=vec4(2.,2.,2.,1.); vFade=0.; if(sp>12.5) return; float ch=fract(iB.w), ex=floor(iB.w)/15.; if(ch<thin) return; if(sp>10.5&&d>1100.) return;
  vFade=min(smoothstep(uFade.x,uFade.y,d),1.-smoothstep(uFade.z*.8,uFade.z,d)); if(uShadowPass>.5) vFade=1.; if(vFade<=0.) return;
  float k=sp*2.+step(.5,iB.z); vec4 v=uVar[int(k)]; float S=iB.x*(1.+thin*.75); if(uShadowPass<.5) S*=smoothstep(0.,.1,ch-thin+step(thin,0.))*(1.-smoothstep(uFade.z*.9,uFade.z,d));   /* far trees come up small */
  float tl=tall(iB.z); vec3 c=b+vec3(0,v.y*S*tl,0); vec3 V=uShadowPass>.5?uSun:normalize(uCam-c); float el=asin(clamp(V.y,-1.,1.)), er=clamp(el/.5236,0.,2.), e=floor(er); vLift=e<2.?smoothstep(.2,.8,er-e):0.; if(uShadowPass>.5){ e=floor(er+.5); vLift=0.; }   /* between two of the heights the tree was pictured from, the two pictures are mixed */ vec3 r=normalize(vec3(V.z,0.,-V.x)), u=cross(V,r); if(el<0.){ u=vec3(0,1,0); }
  vec3 d0=(r*corner.x+u*corner.y*mix(tl,1.,abs(V.y)))*v.x*S; float ct=cos(iB.y), st=sin(iB.y); vTL=vec2(d0.x*ct+d0.z*st,d0.x*st-d0.z*ct)/(v.x*S); vTk=k; vTop=uShadowPass>.5?0.:smoothstep(.9,1.25,el);   /* seen from high above, the picture from straight above, held to the ground and turned as the tree is */
  vec3 p=c+d0; p=windswept(p-b,ex,(v.y+v.x)*S)+b; if(uShadowPass<.5) p+=V*min(v.x*S*(.35+.3*fract(iB.y*7.31+iA.x*.137)),d*.1);   /* each card stands its own way out, so that where two crowns meet one always lies in front */ float az=atan(V.x,V.z)+iB.y; float side=az/.785398, f=mod(floor(side),8.), f2=mod(f+1.,8.); vTurn=smoothstep(.3,.7,fract(side)); vec2 cell=vec2(mod(k,4.),floor(k/4.)); vU=(cell*vec2(8.,3.)+vec2(f,e)+(corner*.49+.5))/vec2(32.,22.); vU2=vU+vec2(f2-f,0.)/32.; if(uShadowPass>.5&&vTurn>.5) vU=vU2; vW=p; vR=c+V*0.; vTint=iB.z; vRot=iB.y; vA=corner; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;
const IFS = FADED + DITHER + KIN + /* glsl */`
varying vec2 vU,vU2,vA,vTL; varying vec3 vW,vR; varying float vFade,vTint,vRot,vTurn,vLift,vTop,vTk; uniform sampler2D uCol,uNor,uCol2,uNor2; uniform float uBare;   /* uMix comes with SURF */
vec4 side(sampler2D s,vec2 o){ return vTurn<.01?texture2D(s,vU+o):vTurn>.99?texture2D(s,vU2+o):mix(texture2D(s,vU+o),texture2D(s,vU2+o),vTurn); }
vec4 ring(sampler2D s){ vec2 up=vec2(0.,1./22.); return vLift<.01?side(s,vec2(0.)):vLift>.99?side(s,up):mix(side(s,vec2(0.)),side(s,up),vLift); }
vec4 above(sampler2D s){ return texture2D(s,(vec2(floor(vTk+.5),21.)+clamp(vTL*.49+.5,.004,.996))/vec2(32.,22.)); }
vec4 pic(sampler2D s){ return vTop<.01?ring(s):vTop>.99?above(s):mix(ring(s),above(s),vTop); }
#ifdef DEPTH
void main(){ if(texture2D(uCol,vU).a<.4) discard; gl_FragColor=vec4(1.); }
#else
` + LIGHT + SURF + /* glsl */`
void main(){ if(vFade<.02) discard; vec4 t=pic(uCol); if(uMix>0.) t=mix(t,pic(uCol2),uMix); t.a=min(1.,t.a*mix(1.,3.2,uBare)); vec2 z=fwidth(vU)*vec2(4096.,2816.); float lod=clamp(log2(max(z.x,z.y)),0.,4.), th=mix(.5,.3,lod/4.); if(t.a<th*.6) discard; float a=clamp((t.a-th)/max(fwidth(t.a),.0001)+.5,0.,1.); vec3 c=t.rgb*t.rgb*(.8+.4*vTint)*kin(vTint); vec3 N=normalize((uMix>0.?mix(pic(uNor),pic(uNor2),uMix):pic(uNor)).rgb*2.-1.); float k=cos(vRot), s=sin(vRot); N.xz=mat2(k,s,-s,k)*N.xz; vec3 V=normalize(uCam-vW); if(uSnow.x>.02){ float k=snowySpray(.85*smoothstep(-.2,.9,N.y),N.y,texture2D(uNoise,vA*.62+vTint*7.3).g*.55+texture2D(uNoise,vA*.17+vTint*3.1).b*.45,smoothstep(.12,.42,t.g))*(c.g>c.r*1.05?.9:.6); c=mix(c,SNOW*.9,k); }
  vec3 side=normalize(vec3(V.z,0.,-V.x)), P=side*vA.x+cross(V,side)*vA.y+V*sqrt(max(0.,1.-dot(vA,vA)));   /* where the leaf stands on the crown, whose sunny side shades the rest */
  float ao=mix(.3,1.,smoothstep(-.9,.6,vA.y)); float sh=mix(at2(vW+uSun*(1.5+max(0.,-dot(vW-vR,uSun))),uSun),.8,smoothstep(580.,700.,distance(vW,uCam)))*hillShade(vW)*cloudShade(vR)*mix(uCrown.x,uCrown.y,smoothstep(-.35,.75,dot(P,uSun))); c*=uCrown.w; gl_FragColor=vec4(air(leafLight(c,N,ao,vW,sh,V,vec3(uCrown.z)),vW),a*faded(vFade)); }
#endif`;

export class Trees {
  constructor(renderer, scene, shadowScene, pool, leaf = 1024) {   // leaf: the side of a spray's picture, in texels
    this.leaf = leaf; this.scene = scene; this.shadowScene = shadowScene; this.pool = pool; this.tiles = new Map(); this.ox = this.oz = 0; this.leafTex = { value: leafSheet('summer', leaf).texture() }; this.leaf2 = { value: this.leafTex.value }; this.mix = { value: 0 }; this.sheet = new Sheet(4, 4, 4, 1);
    this.crown = { value: new THREE.Vector4(0.45, 0.55, 0.35, 1.15) }; this.bare = { value: 0 }; this.season = 'summer'; this.NEAR = 38; this.MID = 105; this.FAR = 2600; this.models = []; const cellOf = (s, v) => s === 6 && v ? 12 : s === 12 ? 13 : s;
    SPECIES.forEach((name, s) => { for (let v = 0; v < 2; v++) { const f = FORM[name], R = rng(1000 + s * 17 + v * 5), T = grow(f, R, v), uv = this.sheet.uv(cellOf(s, v)), a = new Mesh3(), b = new Mesh3(); wood(a, T, f, 0.009, false); const spray = (M, far) => leaves(M, T, f, uv, rng(5000 + s * 17 + v * 5), Math.round(f.cards * 1.7), f.card * 0.8, Math.round(f.cards * 0.72 * (f.dense || 1)), f.dense ? 1.9 : 1.5, far); spray(a, false); wood(b, T, f, f.h > 8 ? 0.035 : 0.015, true); spray(b, true); const half = Math.max(T.H * 0.53, T.rad * 1.35 + f.card * 0.5); this.models.push({ geo: [a.geo(), b.geo()], H: T.H, half, mid: T.H * 0.5, r: f.girth }); } });
    for (let v = 0; v < 2; v++) this.models.push({ geo: [rock(31 + v * 7, 5), rock(31 + v * 7, 2)], H: 1, half: 1.4, mid: 0.4, r: 1.0, rock: true });
    for (const m of this.models) m.geo.forEach(handOver);
    this.vars = this.models.map(m => new THREE.Vector4(m.half, m.mid, m.H, 0)); this.capture(renderer);
    this.sets = this.models.map((m, i) => m.geo.map((g, l) => {
      const ig = new THREE.InstancedBufferGeometry(); ig.boundingSphere = g.boundingSphere; for (const k in g.attributes) ig.setAttribute(k, g.attributes[k]); ig.setIndex(g.index); const cap = l ? 900 : 160; ig.setAttribute('iA', new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage)); ig.setAttribute('iB', new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage)); ig.instanceCount = 0;
      const far = m.rock ? 420 : this.MID, fade = l ? [this.NEAR - 10, this.NEAR - 2, far - 11, far + 2] : [-2, -1, this.NEAR - 2, this.NEAR + 6]; const mat = material({ vs: TVS, fs: TFS, side: m.rock ? THREE.FrontSide : THREE.DoubleSide, a2c: true, uniforms: { uLeaf: this.leafTex, uLeaf2: this.leaf2, uMix: this.mix, uFade: { value: new THREE.Vector4(...fade) }, uTall: { value: m.H }, uCrown: this.crown, uBare: this.bare, uMode: { value: 0 }, uFlip: { value: l } } });
      const a = new THREE.Mesh(ig, mat.main), b = new THREE.Mesh(ig, mat.shadow); a.frustumCulled = b.frustumCulled = false; b.userData.cascade = c => ig.instanceCount > 0 && (l ? c === 1 || (c === 2 && m.rock) : c < 2); scene.add(a); shadowScene.add(b); return { ig, cap, a, n: 0 };
    }));
    this.impU = { uCrown: this.crown, uBare: this.bare, uCol: { value: this.col.texture }, uNor: { value: this.nor.texture }, uCol2: { value: this.col.texture }, uNor2: { value: this.nor.texture }, uMix: this.mix, uVar: { value: this.vars }, uFade: { value: new THREE.Vector4(this.MID - 23, this.MID - 11, this.FAR, 0) }, uLeaf: this.leafTex, uTile: { value: new THREE.Vector3() } };
    this.quad = new THREE.BufferAttribute(new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1]), 2); this.qi = new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1); this.last = new THREE.Vector3(1e9, 0, 0); this.solid = [];
  }
  capture(r) {
    const W = 32 * 128, H = 22 * 128, mk = () => new THREE.WebGLRenderTarget(W, H, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 4, depthTexture: depth }), depth = new THREE.DepthTexture(W, H, THREE.UnsignedIntType); this.col = mk(); this.nor = mk(); const sc = new THREE.Scene(), cam = new THREE.OrthographicCamera(), mode = { value: 1 }, old = r.getClearColor(new THREE.Color()), oa = r.getClearAlpha(); U.uWind.value.z = 0; const cams = U.uCam.value.clone(); U.uCam.value.set(0, 0, 0);
    const mat = material({ vs: TVS, fs: TFS, side: THREE.DoubleSide, depth: false, uniforms: { uLeaf: this.leafTex, uLeaf2: this.leafTex, uMix: { value: 0 }, uFade: { value: new THREE.Vector4(-2, -1, 1e8, 1e9) }, uTall: { value: 1 }, uCrown: this.crown, uBare: { value: 0 }, uMode: mode, uFlip: { value: 0 }, uThick: { value: 0 } } }).main;
    for (const [t, m, c] of [[this.col, 1, new THREE.Color(0.3, 0.36, 0.16)], [this.nor, 2, new THREE.Color(0.5, 0.85, 0.5)]]) {
      mode.value = m; r.setRenderTarget(t); t.scissorTest = false; t.viewport.set(0, 0, W, H); t.texture.generateMipmaps = false; r.setRenderTarget(t); r.setClearColor(c, 0); r.clear();
      this.models.slice(0, SPECIES.length * 2).forEach((M, k) => { mat.uniforms.uThick.value = k >> 1 === SPECIES.indexOf('pine') ? 1.6 : 0;   /* the pine's fine needles would thin to specks in the small picture */ const g = new THREE.InstancedBufferGeometry(); g.boundingSphere = M.geo[1].boundingSphere; for (const a in M.geo[1].attributes) g.setAttribute(a, M.geo[1].attributes[a]); g.setIndex(M.geo[1].index); g.setAttribute('iA', new THREE.InstancedBufferAttribute(new Float32Array([0, 0, 0, 1]), 4)); g.setAttribute('iB', new THREE.InstancedBufferAttribute(new Float32Array([0, 0.5, 0, -1]), 4)); g.instanceCount = 1; const me = new THREE.Mesh(g, mat); me.frustumCulled = false; sc.add(me); cam.left = cam.bottom = -M.half / 0.98; cam.right = cam.top = M.half / 0.98; cam.near = 0.1; cam.far = 200; cam.updateProjectionMatrix();
        for (let e = 0; e < 3; e++) for (let a = 0; a < 8; a++) { const az = a * Math.PI / 4, el = e * Math.PI / 6 + (e === 0 ? 0.06 : 0); cam.position.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(80); cam.position.y += M.mid; cam.lookAt(0, M.mid, 0); const x = ((k % 4) * 8 + a) * 128, y = (Math.floor(k / 4) * 3 + e) * 128; t.viewport.set(x, y, 128, 128); t.scissor.set(x, y, 128, 128); t.scissorTest = true; r.setRenderTarget(t); r.render(sc, cam); }
        { cam.position.set(0, M.mid + 80, 0); cam.up.set(0, 0, -1); cam.lookAt(0, M.mid, 0); cam.up.set(0, 1, 0); const x = k * 128, y = 21 * 128; t.viewport.set(x, y, 128, 128); t.scissor.set(x, y, 128, 128); t.scissorTest = true; if (k === SPECIES.length * 2 - 1) t.texture.generateMipmaps = true; r.setRenderTarget(t); r.render(sc, cam); }   /* and from straight above, in the last row, the top of the picture to the north */ sc.remove(me); });
      t.scissorTest = false;
    } r.setClearColor(old, oa); U.uCam.value.copy(cams); r.setRenderTarget(null); this.col.depthTexture = this.nor.depthTexture = null; depth.dispose();   /* the depth is wanted only while they are made */
  }
  /* The leaves of a season, and the pictures of the distant trees taken with them, are made when first wanted and kept:
     the leaves of every season, and the pictures of the two seasons last used. Between two seasons both are drawn, mixed. */
  leavesOf(season) { const kept = this.kept ??= { summer: this.leafTex.value }; return kept[season] ??= leafSheet(season, this.leaf).texture(); }
  picsOf(season, renderer) {
    const pics = this.pics ??= { summer: { col: this.col, nor: this.nor } }; if (pics[season]) return pics[season];
    const was = this.leafTex.value; this.leafTex.value = this.leavesOf(season); this.capture(renderer); this.leafTex.value = was; return (pics[season] = { col: this.col, nor: this.nor });
  }
  blend(a, b, t, renderer) {
    if (t <= 0 || a === b) { b = a; t = 0; } else if (t >= 1) { a = b; t = 0; } const P = this.picsOf(a, renderer), Q = this.picsOf(b, renderer);
    for (const k in this.pics) if (k !== a && k !== b && !this.hold?.has(k)) { this.pics[k].col.dispose(); this.pics[k].nor.dispose(); delete this.pics[k]; }
    this.leafTex.value = this.leavesOf(a); this.leaf2.value = this.leavesOf(b); this.mix.value = t; this.bare.value = (a === 'winter' ? 1 - t : 0) + (b === 'winter' ? t : 0); this.season = t < 0.5 ? a : b;
    this.impU.uCol.value = P.col.texture; this.impU.uNor.value = P.nor.texture; this.impU.uCol2.value = Q.col.texture; this.impU.uNor2.value = Q.nor.texture;
  }
  /* The seasons a flight passes through are made before it begins, one to a frame, and held until it is over (prepare with no list). */
  async prepare(list, renderer) { this.hold = list?.length ? new Set(list) : null; for (const k of this.hold || []) { if (this.pics?.[k]) continue; await new Promise(r => setTimeout(r, 0)); if (!this.hold?.has(k)) return; this.leavesOf(k); await new Promise(r => setTimeout(r, 0)); if (!this.hold?.has(k)) return; this.picsOf(k, renderer); } }
  setSeason(season, renderer) { this.blend(season, season, 0, renderer); }
  setOrigin(ox, oz) { this.ox = ox; this.oz = oz; for (const t of this.tiles.values()) if (t.u) this.place(t); this.last.set(1e9, 0, 0); }
  place(t) { t.u.uTile.value.set(t.x - this.ox, 0, t.z - this.oz); t.g.boundingSphere.center.set(t.x - this.ox + 128, t.y, t.z - this.oz + 128); }
  update(x, y, z, horizon) {
    if (horizon) for (const t of this.tiles.values()) if (t.m) t.m.visible = !horizon.hides(t.x, t.z, TREE_TILE, t.top);
    const T = TREE_TILE, R = this.FAR, i0 = Math.floor((x - R) / T), i1 = Math.floor((x + R) / T), j0 = Math.floor((z - R) / T), j1 = Math.floor((z + R) / T); this.tick = (this.tick || 0) + 1; this.missing = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const d = Math.hypot(Math.max(i * T - x, 0, x - i * T - T), Math.max(j * T - z, 0, z - j * T - T)); if (d > R) continue; const k = i + ',' + j; let t = this.tiles.get(k); if (!t) { t = { k, x: i * T, z: j * T }; this.tiles.set(k, t); t.job = this.pool.run({ t: 'trees', x: t.x, z: t.z }, [t.x - 220, t.z - 220, t.x + T + 220, t.z + T + 220], 0.4 + d / 350); t.job.then(a => { if (!t.dead && a) this.build(t, a); }); } t.used = this.tick; if (!t.u && !t.empty && d < 700) this.missing++;
    }
    if (this.tick % 30 === 0) for (const t of this.tiles.values()) if (t.used < this.tick - 60) { t.dead = true; t.job.cancelled = true; this.tiles.delete(t.k); if (t.u) { this.scene.remove(t.m); this.shadowScene.remove(t.s); t.g.dispose(); t.m.material.dispose(); t.s.material.dispose(); } }
    const p = new THREE.Vector3(x, y, z); if (p.distanceTo(this.last) > 5 || this.dirty) { this.last.copy(p); this.dirty = false; this.near(x, y, z); }
  }
  build(t, a) {
    t.a = a; const n = a.length / TREE_N; if (!n) { t.empty = true; return; } const A = new Float32Array(n * 4), B = new Float32Array(n * 4); let lo = 1e9, hi = -1e9;
    for (let i = 0; i < n; i++) { const o = i * TREE_N; A.set([a[o], a[o + 1], a[o + 2], a[o + 3]], i * 4); B.set([a[o + 4], a[o + 5], a[o + 6], a[o + 7]], i * 4); lo = Math.min(lo, a[o + 1]); hi = Math.max(hi, a[o + 1]); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('corner', this.quad); g.setIndex(this.qi); g.setAttribute('iA', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('iB', new THREE.InstancedBufferAttribute(B, 4)); g.instanceCount = n; t.y = (lo + hi) / 2 + 8; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 195 + (hi - lo) / 2); t.g = g; t.u = { uTile: { value: new THREE.Vector3() } };
    const mk = material({ vs: IVS, fs: IFS, side: THREE.DoubleSide, a2c: true, uniforms: { ...this.impU, ...t.u } }); t.m = new THREE.Mesh(g, mk.main); t.s = new THREE.Mesh(g, mk.shadow); t.top = hi + 30; t.s.userData.cascade = c => c === 2; this.scene.add(t.m); this.shadowScene.add(t.s); this.place(t); this.dirty = true;
  }
  near(x, y, z) {                                         // the trees close enough to be drawn whole, and their trunks for walking round
    for (const s of this.sets) for (const l of s) l.n = 0; this.solid.length = 0; const T = TREE_TILE, R = 430;
    for (const t of this.tiles.values()) { if (!t.a || Math.hypot(Math.max(t.x - x, 0, x - t.x - T), Math.max(t.z - z, 0, z - t.z - T)) > R) continue; const a = t.a;
      for (let o = 0; o < a.length; o += TREE_N) { const px = t.x + a[o], pz = t.z + a[o + 2], s = a[o + 3], k = s * 2 + (a[o + 6] >= 0.5 ? 1 : 0), m = this.models[k], d = Math.hypot(px - x, pz - z, a[o + 1] - y); if (d > (m.rock ? 427 : this.MID + 7)) continue; if (d < 60) this.solid.push([px, pz, m.rock ? a[o + 4] * 1.0 : s === 11 ? 0.5 * a[o + 4] : m.r * a[o + 4] + 0.05, a[o + 1], m.rock ? a[o + 4] : 9, m.H * a[o + 4], m.half * a[o + 4]]);
        for (let l = 0; l < 2; l++) { if (l ? d < this.NEAR - 15 : d > this.NEAR + 11) continue; const S = this.sets[k][l]; if (S.n >= S.cap) continue; S.ig.attributes.iA.array.set([px - this.ox, a[o + 1], pz - this.oz, a[o + 4]], S.n * 4); S.ig.attributes.iB.array.set([a[o + 5], a[o + 6], Math.floor(a[o + 7]) / 15, 0], S.n * 4); S.n++; } }
    }
    for (const s of this.sets) for (const l of s) { l.ig.instanceCount = l.n; l.a.visible = l.n > 0; l.ig.attributes.iA.needsUpdate = l.ig.attributes.iB.needsUpdate = true; }
  }
}
