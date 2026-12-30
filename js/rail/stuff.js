/* What the things of the railway are made with: a builder that puts simple solids together into one model, the painted, varnished
   and polished surfaces they are drawn with, a sheet of lettering and patterns, and the shadow map of the train. */
import * as THREE from 'three';
import { U, LIGHT, material } from '../gfx.js';

export const lin = hex => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
/* a paint is a colour, its gloss, how far it is metal, and what it gives out of its own light */
export const paint = (hex, gloss = 0.3, metal = 0, glow = 0) => ({ c: lin(hex), gloss, metal, glow });
const V = (x, y, z) => new THREE.Vector3(x, y, z);

export class Build {
  constructor() { this.p = []; this.n = []; this.c = []; this.m = []; this.u = []; this.i = []; this.M = new THREE.Matrix4(); this.stack = []; this.ink = paint('#888'); this.ao = 1; this.shade = null; }
  /* ao: how much of the sky a surface sees. shade(p, n), when given, works it out for each point; a surface indoors has it below nought, which marks it as lit by the lamps */
  use(ink, ao = this.ao) { this.ink = ink; this.ao = ao; return this; }
  push(f) { this.stack.push(this.M.clone()); f?.(this.M); return this; } pop() { this.M = this.stack.pop(); return this; }
  move(x, y, z) { this.M.multiply(new THREE.Matrix4().makeTranslation(x, y, z)); return this; } turn(axis, a) { this.M.multiply(new THREE.Matrix4()['makeRotation' + axis](a)); return this; } scale(x, y, z) { this.M.multiply(new THREE.Matrix4().makeScale(x, y, z)); return this; }
  at(x, y, z, f) { this.push(); this.move(x, y, z); f(this); return this.pop(); }
  point(p, n, uv) {
    const a = V(...p).applyMatrix4(this.M), b = V(...n).transformDirection(this.M), k = this.ink; this.p.push(a.x, a.y, a.z); this.n.push(b.x, b.y, b.z); this.c.push(...k.c); this.m.push(k.gloss, k.metal, this.shade ? this.shade(a, b) : this.ao, k.glow); this.u.push(...(uv || [-1, -1])); return this.p.length / 3 - 1;
  }
  // four corners, anticlockwise as they are seen. uv: a patch of the sheet, as [u0, v0, u1, v1], with a the lower left, b the lower right
  quad(a, b, c, d, uv, n) {
    if (!n) { const e = V(...c).sub(V(...a)).cross(V(...d).sub(V(...b))).normalize(); n = [e.x, e.y, e.z]; } const t = uv ? [[uv[0], uv[1]], [uv[2], uv[1]], [uv[2], uv[3]], [uv[0], uv[3]]] : [];
    const q = [a, b, c, d].map((p, i) => this.point(p, n, t[i])); this.tri(q[0], q[1], q[2]); this.tri(q[0], q[2], q[3]); return this;
  }
  tri(a, b, c) { if (this.M.determinant() < 0) this.i.push(a, c, b); else this.i.push(a, b, c); }
  // a box from corner to corner; skip leaves out faces: x X y Y z Z, the small letter the lower side
  box(x0, y0, z0, x1, y1, z1, skip = '') {
    const f = (k, ...q) => { if (!skip.includes(k)) this.quad(...q); };
    f('x', [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]); f('X', [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]); f('y', [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]); f('Y', [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]); f('z', [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]); f('Z', [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]); return this;
  }
  /* a shape turned about the z axis: rings of [z, radius], from one end to the other. A ring given twice makes a sharp edge */
  lathe(rings, seg = 20, a0 = 0, a1 = 6.28319) {
    const R = rings.map(([z, r], i) => { const p = rings[i - 1], q = rings[i + 1], s = (a, b) => { const dz = b[0] - a[0], dr = b[1] - a[1], l = Math.hypot(dz, dr); return l < 1e-6 ? null : [-dr / l, dz / l]; }, A = p && s(p, [z, r]), B = q && s([z, r], q); let n = A && B ? [A[0] + B[0], A[1] + B[1]] : A || B || [0, 1]; const l = Math.hypot(...n) || 1; return [n[0] / l, n[1] / l]; });
    let was = null; rings.forEach(([z, r], i) => { const row = []; for (let k = 0; k <= seg; k++) { const a = a0 + (a1 - a0) * k / seg, c = Math.cos(a), s = Math.sin(a); row.push(this.point([c * r, s * r, z], [c * R[i][1], s * R[i][1], R[i][0]])); } if (was && Math.hypot(rings[i - 1][0] - z, rings[i - 1][1] - r) > 1e-6) for (let k = 0; k < seg; k++) { this.tri(was[k], was[k + 1], row[k + 1]); this.tri(was[k], row[k + 1], row[k]); } was = row; }); return this;
  }
  // a round bar from a to b
  rod(a, b, r, seg = 8, ends = true, r1 = r) { const A = V(...a), d = V(...b).sub(A), l = d.length(); this.push(); this.M.multiply(new THREE.Matrix4().compose(A, new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), d.normalize()), V(1, 1, 1))); this.lathe(ends ? [[0, 0], [0, r], [0, r], [l, r1], [l, r1], [l, 0]] : [[0, r], [l, r1]], seg); return this.pop(); }
  pipe(pts, r, seg = 6) { for (let i = 0; i + 1 < pts.length; i++) this.rod(pts[i], pts[i + 1], r, seg, i === 0 || i === pts.length - 2); return this; }
  ball(x, y, z, r, seg = 10, sy = 1) { const R = []; for (let i = 0; i <= seg / 2; i++) { const a = Math.PI * i / (seg / 2); R.push([-Math.cos(a) * r, Math.sin(a) * r]); } this.push(); this.move(x, y, z); this.scale(1, sy, 1); this.turn('X', -Math.PI / 2); this.lathe(R, seg); return this.pop(); }
  /* a flat outline of [a, b] points carried along the z axis, open or closed; the outline runs anticlockwise as seen from +z when its outer side is to face out */
  sweep(line, z0, z1, { closed = false, caps = false, soft = 0.8 } = {}) {
    const N = line.length, E = closed ? N : N - 1, nor = i => { const a = line[i % N], b = line[(i + 1) % N], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; };
    for (let i = 0; i < E; i++) {
      const a = line[i], b = line[(i + 1) % N], n = nor(i), mix = (m) => { if (!m || m[0] * n[0] + m[1] * n[1] < soft) return n; const x = m[0] + n[0], y = m[1] + n[1], l = Math.hypot(x, y); return [x / l, y / l]; }, na = mix(i || closed ? nor((i + N - 1) % N) : null), nb = mix(i < E - 1 || closed ? nor((i + 1) % N) : null);
      const q = [this.point([a[0], a[1], z1], [...na, 0]), this.point([a[0], a[1], z0], [...na, 0]), this.point([b[0], b[1], z0], [...nb, 0]), this.point([b[0], b[1], z1], [...nb, 0])]; this.tri(q[0], q[1], q[2]); this.tri(q[0], q[2], q[3]);
    }
    if (caps) { this.plate(line, z1, 1); this.plate(line, z0, -1); } return this;
  }
  // a flat plate of that outline facing along z
  plate(line, z, side = 1) { const q = line.map(p => this.point([p[0], p[1], z], [0, 0, side])); for (const t of THREE.ShapeUtils.triangulateShape(line.map(p => new THREE.Vector2(p[0], p[1])), [])) { const [a, b, c] = t, A = line[a], B = line[b], C = line[c], w = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]); if (w * side > 0) this.tri(q[a], q[b], q[c]); else this.tri(q[a], q[c], q[b]); } return this; }
  geometry(G = THREE.BufferGeometry) { const g = new G(), f = (a, n) => new THREE.BufferAttribute(new Float32Array(a), n); g.setAttribute('position', f(this.p, 3)); g.setAttribute('normal', f(this.n, 3)); g.setAttribute('color', f(this.c, 3)); g.setAttribute('mat', f(this.m, 4)); g.setAttribute('uv', f(this.u, 2)); g.setIndex(new THREE.BufferAttribute(this.p.length / 3 > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i), 1)); g.computeBoundingSphere(); return g; }
}

/* ---------- the sheet of lettering and patterns ---------- */
const SW = 2048, SH = 1024, SPOTS = {}; let sheet = null;
export const spot = (name, a = 0, b = 0, c = 1, d = 1) => { const [x, y, w, h] = SPOTS[name], u = v => (x + w * v) / SW, v = t => 1 - (y + h * (1 - t)) / SH; return [u(a), v(b), u(c), v(d)]; };
const LAY = [['name', 0, 0, 1024, 160], ['number', 1024, 0, 320, 160], ['first', 1344, 0, 200, 80], ['third', 1544, 0, 200, 80], ['guard', 1344, 80, 200, 80], ['luggage', 1544, 80, 304, 80], ['wc', 1744, 0, 200, 80], ['cloth1', 0, 176, 256, 256], ['cloth3', 272, 176, 256, 256], ['carpet', 544, 176, 128, 256], ['net', 688, 176, 256, 128], ['smoke', 688, 320, 256, 112], ['print0', 0, 448, 384, 240], ['print1', 400, 448, 384, 240], ['print2', 800, 448, 384, 240], ['print3', 1200, 448, 384, 240], ['map', 960, 176, 480, 256], ['gauge', 1456, 176, 256, 256], ['crest', 1728, 176, 256, 256], ['wood', 0, 704, 1024, 300], ['one', 1600, 448, 160, 160], ['three', 1776, 448, 160, 160]];
for (const [n, ...r] of LAY) SPOTS[n] = r;
export function sheetTexture() {
  if (sheet) return sheet; const cv = document.createElement('canvas'); cv.width = SW; cv.height = SH; const g = cv.getContext('2d', { willReadFrequently: true }); let sd = 7; const R = () => (sd = (sd * 16807) % 2147483647) / 2147483647, on = (n, f) => { const [x, y, w, h] = SPOTS[n]; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); f(w, h); g.restore(); };
  const gold = (h) => { const q = g.createLinearGradient(0, 0, 0, h); q.addColorStop(0, '#f3dc96'); q.addColorStop(0.5, '#c79b45'); q.addColorStop(1, '#8d6522'); return q; };
  const text = (t, w, h, px, fill, sh = 'rgba(0,0,0,.65)') => { g.font = `bold ${px}px "Gill Sans","Gill Sans MT",Optima,"Times New Roman",serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = sh; g.fillText(t, w / 2 + px * 0.045, h / 2 + px * 0.09); g.fillStyle = fill; g.fillText(t, w / 2, h / 2 + px * 0.045); };
  const plate = (t, px, back, sp = '0px') => (w, h) => { g.fillStyle = gold(h); g.fillRect(0, 0, w, h); g.fillStyle = back; g.fillRect(h * 0.07, h * 0.07, w - h * 0.14, h - h * 0.14); g.letterSpacing = sp; text(t, w, h, px, gold(h)); g.letterSpacing = '0px'; };
  on('name', plate('ALBION', 118, '#170c08', '46px')); on('number', plate('5077', 118, '#170c08', '8px')); const gilt = (t, px, sp = '0px') => (w, h) => { g.letterSpacing = sp; text(t, w, h, px, gold(h)); g.letterSpacing = '0px'; }; on('first', gilt('FIRST', 50, '4px')); on('third', gilt('THIRD', 50, '4px')); on('guard', gilt('GUARD', 50, '4px')); on('luggage', gilt('LUGGAGE', 50, '4px')); on('wc', gilt('LAVATORY', 32, '2px')); on('one', gilt('1', 150)); on('three', gilt('3', 150));
  on('smoke', (w, h) => { g.fillStyle = '#5d1712'; g.fillRect(0, 0, w, h); g.strokeStyle = '#e8d9b0'; g.lineWidth = 4; g.strokeRect(7, 7, w - 14, h - 14); text('SMOKING', w, h, 40, '#f1e6c8', 'transparent'); });
  // moquette: a woven figure, with the lie of the pile varying a little from thread to thread
  const cloth = (base, a, b, c) => (w, h) => { g.fillStyle = base; g.fillRect(0, 0, w, h); const P = 64; for (let y = -P; y < h + P; y += P) for (let x = -P; x < w + P; x += P) { const ox = x + ((y / P) & 1 ? P / 2 : 0); g.save(); g.translate(ox, y); g.strokeStyle = a; g.lineWidth = 5; g.beginPath(); g.moveTo(0, -26); g.bezierCurveTo(24, -14, 24, 14, 0, 26); g.bezierCurveTo(-24, 14, -24, -14, 0, -26); g.stroke(); g.fillStyle = b; for (let k = 0; k < 6; k++) { g.save(); g.rotate(k * 1.0472); g.beginPath(); g.ellipse(0, 8, 3.6, 7, 0, 0, 7); g.fill(); g.restore(); } g.fillStyle = c; g.beginPath(); g.arc(0, 0, 3.4, 0, 7); g.fill(); g.beginPath(); g.arc(P / 2, 0, 3, 0, 7); g.fill(); g.restore(); }
    const d = g.getImageData(...SPOTS[base === '#1f3150' ? 'cloth1' : 'cloth3']); for (let i = 0; i < d.data.length; i += 4) { const k = 0.84 + 0.32 * R() * (((i >> 2) + ((i >> 10) & 1)) & 1 ? 1 : 0.75); for (let e = 0; e < 3; e++) d.data[i + e] *= k; } g.putImageData(d, ...SPOTS[base === '#1f3150' ? 'cloth1' : 'cloth3'].slice(0, 2)); };
  on('cloth1', cloth('#1f3150', '#8b7a45', '#a8924f', '#d9c98c')); on('cloth3', cloth('#5a1a1c', '#2f4a35', '#b08a48', '#d8bd7c'));
  on('carpet', (w, h) => { g.fillStyle = '#4a1518'; g.fillRect(0, 0, w, h); g.fillStyle = '#b08a48'; g.fillRect(8, 0, 4, h); g.fillRect(w - 12, 0, 4, h); g.fillStyle = '#26352b'; g.fillRect(14, 0, 8, h); g.fillRect(w - 22, 0, 8, h); g.fillStyle = '#7d3a2c'; for (let y = 0; y < h; y += 32) for (let x = 40; x < w - 30; x += 24) { g.save(); g.translate(x, y + 16); g.rotate(0.785); g.fillRect(-5, -5, 10, 10); g.restore(); } });
  on('net', (w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = '#c9b27a'; g.lineWidth = 2.4; for (let k = -h; k < w + h; k += 16) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + h, h); g.stroke(); g.beginPath(); g.moveTo(k + h, 0); g.lineTo(k, h); g.stroke(); } });
  // framed prints of the country the line runs through
  const print = (sky, far, mid, near, extra) => (w, h) => { g.fillStyle = '#efe7d2'; g.fillRect(0, 0, w, h); g.save(); g.beginPath(); g.rect(22, 18, w - 44, h - 54); g.clip(); const q = g.createLinearGradient(0, 18, 0, h * 0.6); q.addColorStop(0, sky[0]); q.addColorStop(1, sky[1]); g.fillStyle = q; g.fillRect(0, 0, w, h); const ridge = (y, a, c, f) => { g.fillStyle = c; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 6) g.lineTo(x, y + a * Math.sin(x * f + y) + a * 0.5 * Math.sin(x * f * 2.7 + 1 + y)); g.lineTo(w, h); g.fill(); }; ridge(h * 0.44, 14, far, 0.017); ridge(h * 0.55, 10, mid, 0.023); extra?.(w, h); ridge(h * 0.7, 7, near, 0.03); for (let k = 0; k < 26; k++) { const x = R() * w, y = h * (0.58 + 0.2 * R()), r = 4 + 9 * R(); g.fillStyle = near; g.beginPath(); g.ellipse(x, y, r, r * 0.8, 0, 0, 7); g.fill(); } g.restore(); g.strokeStyle = '#8c7a55'; g.lineWidth = 1.5; g.strokeRect(22, 18, w - 44, h - 54); };
  on('print0', print(['#8fb3c9', '#efe3c4'], '#8ea6ad', '#7d9a6a', '#4f6d3c', (w, h) => { g.fillStyle = '#c9d8da'; g.beginPath(); g.moveTo(w * 0.3, h); g.quadraticCurveTo(w * 0.62, h * 0.66, w * 0.5, h * 0.56); g.quadraticCurveTo(w * 0.72, h * 0.7, w * 0.62, h); g.fill(); })); on('print1', print(['#d9a268', '#f4e0b2'], '#a38a96', '#8a7a4c', '#5d5a30')); on('print2', print(['#7ea6cf', '#dfe8e2'], '#7f8fa6', '#6d7f70', '#40573f', (w, h) => { g.strokeStyle = '#b9a88c'; g.lineWidth = 7; g.beginPath(); g.moveTo(0, h * 0.56); g.lineTo(w, h * 0.56); g.stroke(); for (let x = 20; x < w; x += 34) { g.lineWidth = 5; g.beginPath(); g.moveTo(x, h * 0.56); g.lineTo(x, h * 0.8); g.stroke(); g.beginPath(); g.arc(x + 17, h * 0.63, 14, Math.PI, 0); g.stroke(); } })); on('print3', print(['#aebfca', '#f0e9d8'], '#9a9fb0', '#a27a4c', '#7a5230'));
  on('map', (w, h) => { g.fillStyle = '#e9dfc3'; g.fillRect(0, 0, w, h); g.fillStyle = '#a9c0c2'; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, h); g.lineTo(62, h); for (let y = h; y >= 0; y -= 8) g.lineTo(58 + 18 * Math.sin(y * 0.03) + 9 * Math.sin(y * 0.09), y); g.fill(); g.beginPath(); g.moveTo(w, h); for (let x = w; x > w * 0.5; x -= 8) g.lineTo(x, h - 30 - 10 * Math.sin(x * 0.05) - (x - w * 0.5) * 0.06); g.lineTo(w * 0.5, h); g.fill();
    const at = [[0.2, 0.62], [0.31, 0.5], [0.43, 0.56], [0.55, 0.42], [0.68, 0.46], [0.8, 0.33], [0.93, 0.38]].map(([x, y]) => [x * w, y * h]), way = (p, c, t) => { g.strokeStyle = c; g.lineWidth = t; g.lineJoin = 'round'; g.beginPath(); p.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); }; for (const [a, ...p] of [[1, [0.3, 0.25], [0.36, 0.1]], [2, [0.47, 0.75], [0.44, 0.92]], [3, [0.58, 0.22], [0.52, 0.06]], [4, [0.73, 0.66], [0.84, 0.72]], [5, [0.84, 0.14], [0.95, 0.1]]]) way([at[a], ...p.map(([x, y]) => [x * w, y * h])], '#8d7f66', 3); way(at, '#8f1d18', 7); for (const [x, y] of at) { g.fillStyle = '#f3ecd6'; g.strokeStyle = '#2b2119'; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 7, 0, 7); g.fill(); g.stroke(); }
    g.fillStyle = '#2b2119'; g.textAlign = 'center'; g.font = '600 15px "Gill Sans",Optima,sans-serif'; ['Westhaven', 'Combe', 'Ashwater', 'Hollin', 'Marle', 'Thorne', 'Eastry'].forEach((t, i) => g.fillText(t, at[i][0], at[i][1] + (i & 1 ? -16 : 25))); g.font = '600 21px "Gill Sans",Optima,sans-serif'; g.fillText('ALBION RAILWAY', w * 0.27, 34); g.strokeStyle = '#4a3a22'; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6); });
  on('gauge', (w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = '#c29a4c'; g.beginPath(); g.arc(w / 2, h / 2, 124, 0, 7); g.fill(); g.fillStyle = '#f2efe2'; g.beginPath(); g.arc(w / 2, h / 2, 106, 0, 7); g.fill(); g.strokeStyle = '#1b1b1b'; for (let k = 0; k <= 24; k++) { const a = 2.4 + k / 24 * 4.6, r = k % 4 ? 90 : 80; g.lineWidth = k % 4 ? 3 : 6; g.beginPath(); g.moveTo(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r); g.lineTo(w / 2 + Math.cos(a) * 100, h / 2 + Math.sin(a) * 100); g.stroke(); } g.lineWidth = 7; g.beginPath(); g.moveTo(w / 2, h / 2); g.lineTo(w / 2 + 58, h / 2 - 50); g.stroke(); });
  on('crest', (w, h) => { g.clearRect(0, 0, w, h); g.lineWidth = 10; g.strokeStyle = gold(h); g.beginPath(); g.moveTo(58, 40); g.lineTo(198, 40); g.lineTo(198, 140); g.quadraticCurveTo(190, 200, 128, 228); g.quadraticCurveTo(66, 200, 58, 140); g.closePath(); g.fillStyle = '#5b1b1c'; g.fill(); g.stroke(); g.fillStyle = '#efe6cc'; g.fillRect(114, 46, 28, 176); g.fillRect(64, 104, 128, 28); g.fillStyle = gold(h); g.beginPath(); g.arc(128, 118, 24, 0, 7); g.fill(); });
  // polished wood, its grain drawn out along the boards
  // walnut: a quiet brown with long fine lines of grain that run along it and here and there open into a figure
  on('wood', (w, h) => { const d = g.createImageData(w, h), wave = Array.from({ length: 5 }, () => [R() * 5, 0.0025 + R() * 0.009, R() * 6]), fine = Array.from({ length: h }, () => R()); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let v = y * 0.16; for (const [a, f, p] of wave) v += a * 0.42 * Math.sin(x * f + p + y * 0.011); const s = 0.5 + 0.5 * Math.sin(v * 1.3), t = 0.5 + 0.5 * Math.sin(v * 5.1), q = fine[Math.floor(y + 2.5 * Math.sin(x * 0.006 + 1) + h) % h], k = 0.8 + 0.13 * s + 0.05 * t + 0.09 * q + 0.03 * R(), o = (y * w + x) * 4; d.data[o] = 112 * k; d.data[o + 1] = (80 - 5 * s) * k; d.data[o + 2] = (58 - 6 * s) * k; d.data[o + 3] = 255; } g.putImageData(d, SPOTS.wood[0], SPOTS.wood[1]); });
  sheet = new THREE.CanvasTexture(cv); sheet.colorSpace = THREE.SRGBColorSpace; sheet.generateMipmaps = true; sheet.minFilter = THREE.LinearMipmapLinearFilter; sheet.anisotropy = 8; return sheet;
}

/* ---------- the shadow map of the train ----------
   The maps the land uses are drawn anew only every few frames, which a train outruns. This one holds the train alone, is drawn
   for every frame, and is fitted to the part of the train that is near the eye. */
export class TrainShade {
  constructor(size) { this.scene = new THREE.Scene(); const t = this.map = new THREE.WebGLRenderTarget(size, size, { generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); t.depthTexture = new THREE.DepthTexture(size, size, THREE.UnsignedIntType); t.depthTexture.compareFunction = THREE.LessEqualCompare; t.depthTexture.minFilter = t.depthTexture.magFilter = THREE.LinearFilter; U.uTrainSh.value = t.depthTexture; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 1000); this.bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1); this.p = V(0, 0, 0); this.clean = false; }
  render(renderer, sun, points) {                         // points: what the map must take in, in the scene
    const on = points.length > 0 && sun.y > -0.02; U.uTrainOn.value = on ? 1 : 0; if (!on && this.clean) return; const c = this.cam; if (on) {
      c.up.set(0, 1, 0.001).normalize(); c.position.copy(sun).multiplyScalar(500).add(points[0]); c.lookAt(points[0]); c.updateMatrixWorld(); c.matrixWorldInverse.copy(c.matrixWorld).invert(); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const q of points) { const p = this.p.copy(q).applyMatrix4(c.matrixWorldInverse); x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
      c.left = x0 - 3; c.right = x1 + 3; c.bottom = y0 - 3; c.top = y1 + 3; c.updateProjectionMatrix(); U.uTrainM.value.copy(this.bias).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse); }
    renderer.setRenderTarget(this.map); renderer.clear(); if (on) renderer.render(this.scene, c); this.clean = !on;
  }
}

/* ---------- the surfaces ---------- */
/* each vehicle is lit by the day as far as the day reaches it: uDay holds how much of it there is at the front and the rear, and
   half the vehicle's length. Lamps light what is indoors */
const VS = /* glsl */`
attribute vec3 color; attribute vec4 mat; varying vec3 vW,vN,vC,vO; varying vec4 vM; varying vec2 vU; varying float vDay; uniform vec4 uDay;
#ifdef EACH
attribute vec2 day;
#endif
void main(){ vec4 p=vec4(position,1.); vec3 n=normal; vO=position; vDay=mix(uDay.x,uDay.y,clamp(position.z/uDay.z*.5+.5,0.,1.));
#ifdef USE_INSTANCING
  p=instanceMatrix*p; n=mat3(instanceMatrix)*n; vO+=vec3(instanceMatrix[3].x,0.,instanceMatrix[3].z)*0.; 
#endif
#ifdef EACH
  vDay=day.x;
#endif
  gl_Position=projectionMatrix*(modelViewMatrix*p); p=modelMatrix*p; vW=p.xyz; vN=mat3(modelMatrix)*n; vC=color; vM=mat; vU=uv; }`;
const FS = /* glsl */`
#ifdef DEPTH
void main(){ gl_FragColor=vec4(1.); }
#else
varying vec3 vW,vN,vC,vO; varying vec4 vM; varying vec2 vU; varying float vDay; uniform sampler2D uSheet; uniform vec4 uLamp; uniform float uFire;
` + LIGHT + /* glsl */`
void main(){
  vec3 N=normalize(vN), V=normalize(uCam-vW); if(dot(N,V)<0.&&!gl_FrontFacing) N=-N; float gloss=vM.x, metal=vM.y, in_=step(vM.z,-.0001), ao=abs(vM.z), glow=vM.w; vec3 c=vC; float day=vDay;
  if(vU.x>=0.){ vec4 t=texture2D(uSheet,vU); if(t.a<.35&&vM.w<-.5) discard; c=mix(c,t.rgb*mix(vec3(1.),c,step(1.5,-vM.w)),t.a); }
  /* dust, soot and rain-marks, more of them low down, and none to speak of indoors */
  float D=distance(vW,uCam), k=1.-smoothstep(20.,90.,D); vec4 n1=texture2D(uNoise,vO.zy*vec2(.13,.31)+vO.x*.07), n2=texture2D(uNoise,vO.zy*.9+vO.x*.63); float dirt=(1.-in_)*clamp(.16+.5*smoothstep(1.7,.2,vO.y)+(n1.r-.5)*.5+(n2.g-.5)*.25*k,0.,.75); c=mix(c,mix(vec3(.07,.06,.05),vec3(.13,.11,.09),n2.r),dirt*.42*step(glow,.01)); gloss*=1.-dirt*.6; c*=1.+(n2.b-.5)*.1*k;
  float wetness=(1.-in_)*uWet*smoothstep(-.4,.5,N.y+.2); gloss=mix(gloss,max(gloss,.8),wetness*.7); c*=1.-.18*wetness*(1.-metal);
  if(uSnow.x>.02&&in_<.5&&vO.y>3.2){ float s=smoothstep(.55,.9,N.y)*smoothstep(.1,.6,uSnow.x)*uLamp.w; c=mix(c,SNOW,s*.85); metal*=1.-s; gloss*=1.-.7*s; }
  float sh=shadowAt(vW,N)*cloudShade(vW)*day, nl=max(dot(N,uSun),0.); vec3 sky=skyLight(vW)*day, amb=ambient(N)*sky*ao;
  /* indoors the light of the day comes in level, by the windows, and the lamps in the ceiling light the rest */
  vec3 lamp=uLamp.x*in_*vec3(1.,.76,.52)*(.42+.4*max(-N.y*.2+N.y,0.)+.25*(1.-abs(N.y)))*(.55+.45*ao);
  float fire=uFire*glow*step(2.5,glow);
  vec3 o=c*(1.-metal*.85)*(uSunCol*nl*sh+amb+lamp); vec3 F0=mix(vec3(.035),c*1.15,metal), H=normalize(V+uSun), R=reflect(-V,N); float NV=max(dot(N,V),0.), fr=pow(1.-NV,5.), g2=gloss*gloss;
  vec3 F=F0+(max(vec3(gloss),F0)-F0)*fr; o+=uSunCol*sh*F*pow(max(dot(N,H),0.),mix(8.,1100.,g2*g2))*mix(.25,14.,g2*g2)*step(0.,uSun.y);
  vec3 env=skyAt(glint(vec3(R.x,max(R.y,.02),R.z),sh),mix(6.5,1.2,gloss)); env=mix(vec3(.035,.045,.02)*(uSunCol*max(uSun.y,0.)*.6+skyAt(vec3(0,1,0),8.)*1.4),env,smoothstep(-.12,.1,R.y)); o+=F*env*sky*mix(ao,1.,.3*(1.-in_))*mix(.25,1.,gloss)*mix(1.,.3,in_); o+=F*in_*uLamp.x*vec3(1.,.7,.4)*.25*gloss;
  if(glow>.01) o=mix(o,c,.8)+c*(glow>2.5?fire*1.6:glow*uLamp.y*2.2);
  vec3 a=air(o,vW); gl_FragColor=vec4(mix(o,a,max(day,.0)),1.);
}
#endif`;
const own = { uLamp: { value: new THREE.Vector4(0, 0, 0, 1) }, uFire: { value: 1 } };   // the lamps indoors, the lamps outside, nothing, whether snow lies on the roofs
export const lamps = own.uLamp.value, fire = own.uFire;
export const surface = (o = {}) => material({ vs: VS, fs: FS, uniforms: { uSheet: { value: sheetTexture() }, ...own, uDay: { value: new THREE.Vector4(1, 1, 10, 0) }, ...o.uniforms }, defines: o.defines || {}, side: o.side ?? THREE.FrontSide });

/* ---------- glass ----------
   drawn after everything solid, over a copy of the picture. near is 1 where the rooms behind it are drawn, and 0 far off, where the glass itself has to show whether there is a light in them; within is 1 for the vehicle the eye is in */
export function glazing({ uDepth, uNF, uDay, uPane }) {
  const m = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, vertexShader: 'uniform vec4 uDay; varying vec3 vW,vN,vO; varying float vZ,vDay; void main(){ vec4 p=vec4(position,1.); vec3 n=normal; vO=position;\n#ifdef USE_INSTANCING\np=instanceMatrix*p; n=mat3(instanceMatrix)*n;\n#endif\nvDay=mix(uDay.x,uDay.y,clamp(p.z/uDay.z*.5+.5,0.,1.)); vec4 v=modelViewMatrix*p; p=modelMatrix*p; vW=p.xyz; vN=mat3(modelMatrix)*n; p=v; vZ=-p.z; gl_Position=projectionMatrix*p; }',
    fragmentShader: 'varying vec3 vW,vN,vO; varying float vZ,vDay; uniform sampler2D uDepth; uniform vec2 uRes,uNF; uniform vec4 uLamp,uPane;\n' + LIGHT + `
void main(){ float z=texture2D(uDepth,gl_FragCoord.xy/uRes).x; if(uNF.x*uNF.y/(uNF.y-z*(uNF.y-uNF.x))<vZ-.012-vZ*.002) discard; vec3 V=normalize(uCam-vW), N=normalize(vN); if(dot(N,V)<0.) N=-N; float near=uPane.x, in_=uPane.y, sh=mix(shadowAt(vW,N)*cloudShade(vW)*vDay,0.,in_); vec4 n=texture2D(uNoise,vO.zy*vec2(.7,1.3)), m=texture2D(uNoise,vO.zy*4.1);
  float f=.045+.95*pow(1.-max(dot(N,V),0.),5.), dust=.018+.05*smoothstep(.45,.8,n.g)*m.b; vec3 R=reflect(-V,N); vec3 e=skyAt(glint(vec3(R.x,max(R.y,.02),R.z),sh),2.); e=mix(vec3(.05,.065,.03)*skyAt(vec3(0,1,0),8.)*3.,e,smoothstep(-.05,.08,R.y))*vDay; vec3 lamp=uLamp.x*vec3(1.,.66,.36);
  vec3 c=e*f*mix(1.,.22,in_)+lamp*f*in_*.07; float a=f*mix(1.,.45,in_)+dust; c+=dust*(uSunCol*sh*max(dot(N,uSun),0.)+ambient(N)*vDay*.8+lamp*.035*in_); vec3 H=normalize(V+uSun); c+=uSunCol*sh*f*pow(max(dot(N,H),0.),900.)*18.*step(0.,uSun.y);
  /* rain: beads that gather and run, driven aslant by the way of the train (uPane.z) */
  if(uRain>.01&&vDay>.5&&in_>.5){ vec2 q=vec2(vO.z,vO.y); q.x-=(q.y)*uPane.z*.55; for(int i=0;i<2;i++){ vec2 s=vec2(i==0?34.:52.,i==0?5.:7.), g=q*s; float col=floor(g.x); g.y+=uTime*(.5+1.6*h12(vec2(col,float(i)+2.)))*(1.+uPane.w)+h12(vec2(col,9.))*17.; vec2 id=vec2(col,floor(g.y)), w=fract(g)-.5; float k=h12(id+float(i)*31.); if(k>uRain*.8) continue; float x=w.x+.25*(h12(id+4.)-.5), r=length(vec2(x,w.y*s.x/s.y*.35)), d=smoothstep(.2,.08,r)+.35*smoothstep(.12,.02,abs(x))*smoothstep(-.1,.5,w.y); vec3 b=skyAt(normalize(vec3(-V.x+x*3.,.25-w.y,-V.z)),3.); c+=b*d*.32*vDay; a+=d*.22; } }
  /* far off: the dark of the rooms, or their light */
  if(near<.99){ vec3 r=mix(vec3(.02)*skyAt(vec3(0,1,0),8.)*vDay,lamp*.32,step(.02,uLamp.x)); c=mix(c+r*(1.-f)*.93,c,near); a=mix(.95,a,near); }
  a=min(a,1.); vec3 q=air(c/max(a,.02),vW)*a; gl_FragColor=vec4(mix(c,q,vDay),a); }` });
  m.uniforms = { ...U, uDepth, uNF, uDay, uPane, uLamp: own.uLamp }; return m;
}
