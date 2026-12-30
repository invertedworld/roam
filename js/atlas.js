/* Leaves, sprays and flowers drawn on a canvas and packed into a sheet with clean edges. */
import * as THREE from 'three';
import { rng } from './util.js';
export class Sheet {
  constructor(cols, rows, cell, seed) { this.cols = cols; this.rows = rows; this.s = cell; this.c = new OffscreenCanvas(cols * cell, rows * cell); this.g = this.c.getContext('2d', { willReadFrequently: true }); this.R = rng(seed); }
  // f draws in a square of 1 by 1, its foot at (0, 0), up being +y and x from -0.5 to 0.5
  cell(i, f) { const g = this.g, s = this.s; g.save(); g.beginPath(); g.rect((i % this.cols) * s + 3, Math.floor(i / this.cols) * s + 3, s - 6, s - 6); g.clip(); g.translate((i % this.cols + 0.5) * s, (Math.floor(i / this.cols) + 1) * s - 3); g.scale(s, -s); g.lineCap = 'round'; g.lineJoin = 'round'; f(g, this.R); g.restore(); }
  uv(i) { return [(i % this.cols) / this.cols, 1 - (Math.floor(i / this.cols) + 1) / this.rows, 1 / this.cols, 1 / this.rows]; }
  // the sheet as a texture. It is called once: the canvas is given up, and the pixels too when they have gone to the graphics processor
  texture(aniso = 8) {
    const { cols, rows, s } = this, W = cols * s, im = this.g.getImageData(0, 0, W, rows * s), d = im.data;
    for (let i = 0; i < cols * rows; i++) {               // clear texels take the cell's own mean colour, so no dark rim bleeds in
      const x0 = (i % cols) * s, y0 = Math.floor(i / cols) * s; let r = 0, g = 0, b = 0, n = 1e-6; for (let y = 0; y < s; y += 2) for (let x = 0; x < s; x += 2) { const k = ((y0 + y) * W + x0 + x) * 4; if (d[k + 3] > 200) { r += d[k]; g += d[k + 1]; b += d[k + 2]; n++; } } r /= n; g /= n; b /= n;
      for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) { const k = ((y0 + y) * W + x0 + x) * 4, a = d[k + 3] / 255; if (a < 0.99) { const t = Math.min(1, a * 1.0); d[k] = r + (d[k] - r) * t; d[k + 1] = g + (d[k + 1] - g) * t; d[k + 2] = b + (d[k + 2] - b) * t; } }
    }
    this.c.width = this.c.height = 0; this.c = this.g = null; const H = rows * s, out = new Uint8Array(d.buffer), L = W * 4, row = new Uint8Array(L); for (let y = 0; y < H >> 1; y++) { const a = y * L, b = (H - 1 - y) * L; row.set(out.subarray(a, a + L)); out.copyWithin(a, b, b + L); out.set(row, b); }   // turned the other way up, in place
    const t = new THREE.DataTexture(out, W, H); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = aniso; t.needsUpdate = true; t.onUpdate = () => { t.onUpdate = null; t.source.data = { width: W, height: H, data: null }; }; return t;
  }
}
export const hsl = (h, s, l) => `hsl(${h} ${s}% ${l}%)`;
const at = (g, x, y, a, k, f) => { g.save(); g.translate(x, y); g.rotate(a); g.scale(k, k); f(); g.restore(); };
// leaf outlines, from the stalk at (0, 0) to the tip at (0, 1)
const blade = (w, tip = 0.5, base = 0.3) => g => { g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(w, base * 0.4, w * 1.1, tip, 0, 1); g.bezierCurveTo(-w * 1.1, tip, -w, base * 0.4, 0, 0); };
export const SHAPE = {
  oval: blade(0.44, 0.75), round: g => { g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(0.62, 0.02, 0.62, 0.95, 0, 0.94); g.bezierCurveTo(-0.62, 0.95, -0.62, 0.02, 0, 0); }, lance: blade(0.13, 0.5), leaflet: blade(0.24, 0.6), birch: g => { g.beginPath(); g.moveTo(0, 0); g.lineTo(0.36, 0.2); g.lineTo(0.28, 0.5); g.lineTo(0, 1); g.lineTo(-0.28, 0.5); g.lineTo(-0.36, 0.2); g.closePath(); },
  oak: g => { g.beginPath(); g.moveTo(0, 0); const L = [[0.1, 0.1, 0.06, 0.18], [0.27, 0.24, 0.12, 0.34], [0.36, 0.44, 0.17, 0.53], [0.38, 0.68, 0.18, 0.75], [0.26, 0.92, 0, 0.98]]; for (const [a, b, c, d] of L) g.bezierCurveTo(a + 0.06, b - 0.09, a + 0.08, b + 0.06, c, d); for (const [a, b, c, d] of [...L].reverse()) { const p = L[L.findIndex(e => e[0] === a) - 1] || [0, 0, 0, 0]; g.bezierCurveTo(-a - 0.08, b + 0.06, -a - 0.06, b - 0.09, -p[2], p[3]); } },
  thorn: g => { g.beginPath(); g.moveTo(0, 0); for (const [x, y] of [[0.1, 0.22], [0.42, 0.36], [0.3, 0.46], [0.16, 0.5], [0.36, 0.68], [0.2, 0.78], [0, 1], [-0.2, 0.78], [-0.36, 0.68], [-0.16, 0.5], [-0.3, 0.46], [-0.42, 0.36], [-0.1, 0.22]]) g.lineTo(x, y); g.closePath(); },
  nettle: g => { g.beginPath(); g.moveTo(0, 0.05); const n = 9, w = t => 0.31 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.62)), 0.85); for (const s of [1, -1]) for (let i = 0; i < n; i++) { const t = s > 0 ? (i + 0.5) / n : 1 - (i + 0.5) / n, k = w(t); g.lineTo(s * k, t + 0.035); g.lineTo(s * k * 0.8, s > 0 ? t + 0.05 : t - 0.03); if (s > 0 && i === n - 1) g.lineTo(0, 1); } g.closePath(); },
  holly: g => { g.beginPath(); g.moveTo(0, 0); for (const s of [1, -1]) { const p = s > 0 ? [0, 1, 2, 3, 4] : [4, 3, 2, 1, 0]; for (const i of p) { const y = 0.1 + i * 0.18, a = [s * 0.16, y], t = [s * (0.4 - Math.abs(i - 2) * 0.05), y + 0.1]; if (s > 0) { g.quadraticCurveTo(...a, ...t); } else { g.lineTo(...t); g.quadraticCurveTo(...a, s * 0.16, y - 0.04); } } if (s > 0) { g.quadraticCurveTo(0.15, 0.85, 0, 1); } } g.closePath(); },
};
export function leaf(g, R, x, y, a, k, shape, c, o = {}) {
  at(g, x, y, a, k, () => { SHAPE[shape](g); g.fillStyle = hsl(c[0] + (R() - 0.5) * 12, c[1] + (R() - 0.5) * 10, c[2] + (R() - 0.5) * 15); g.fill(); if (o.rib !== 0) { g.strokeStyle = hsl(c[0] - 4, c[1] - 6, c[2] + 6); g.lineWidth = 0.022; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 0.93); g.stroke(); g.lineWidth = 0.012; g.beginPath(); for (let i = 1; i < 5; i++) { g.moveTo(0, i * 0.17); g.lineTo(0.2, i * 0.17 + 0.14); g.moveTo(0, i * 0.17); g.lineTo(-0.2, i * 0.17 + 0.14); } g.stroke(); } });
}
export function pinnate(g, R, x, y, a, k, pairs, shape, c, lw = 0.45) { at(g, x, y, a, k, () => { g.strokeStyle = hsl(c[0] - 10, 30, c[2] + 4); g.lineWidth = 0.02; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 0.8); g.stroke(); for (let i = 0; i < pairs; i++) { const t = 0.2 + 0.58 * i / (pairs - 1); for (const s of [-1, 1]) leaf(g, R, 0, t, s * (1.15 - 0.2 * t), lw * (0.8 + 0.3 * Math.sin(t * 3)), shape, c); } leaf(g, R, 0, 0.78, 0, lw, shape, c); }); }
export function spray(g, R, o) {                           // a twig that forks, with leaves along it
  const twig = (x, y, a, l, d) => {
    const n = Math.max(3, Math.round(l / o.gap)); let px = x, py = y; g.strokeStyle = hsl(28, 22, 24); g.lineWidth = 0.004 + 0.004 * d;
    for (let i = 1; i <= n; i++) {
      const nx = px - Math.sin(a) * l / n, ny = py + Math.cos(a) * l / n; g.beginPath(); g.moveTo(px, py); g.lineTo(nx, ny); g.stroke(); px = nx; py = ny; a += (R() - 0.5) * 0.25; const s = i % 2 ? 1 : -1;
      for (const q of o.pair ? [1, -1] : [s]) o.leaf(g, R, px, py, a + q * (o.angle + (R() - 0.5) * 0.5), o.size * (0.75 + 0.45 * R())); if (d && i < n && i > (d > 1 ? 0 : 1)) twig(px, py, a + s * (0.6 + 0.35 * R()), l * (0.62 - 0.36 * i / n) * (0.85 + 0.3 * R()), d - 1);
    } o.leaf(g, R, px, py, a, o.size);
  }; twig(0, 0.0, 0, o.len || 0.8, o.depth ?? 1);
}

// A leafy branchlet: shoots of uneven length leave a stem alternately, or in pairs, with clear gaps between them, and the
// leaves keep close to each. The shoots behind are drawn first and darker. All lengths are shares of the cell.
export function branchlet(g, R, o) {
  const n = o.n || 6, len = o.len || 0.9, P = [], tw = o.tw || 1, tc = o.tc || [28, 22, 22]; let x = 0, y = 0, a = (R() - 0.5) * 0.12; g.strokeStyle = hsl(...tc);   // tw and tc: the twigs' width and colour, finer and greyer when bare
  const bend = (o.droop || 0) / n; for (let i = 0; i <= n; i++) { P.push([x, y, a]); g.lineWidth = 0.011 * tw * (1 - 0.7 * i / n); g.beginPath(); g.moveTo(x, y); x -= Math.sin(a) * len / (n + 1); y += Math.cos(a) * len / (n + 1); g.lineTo(x, y); g.stroke(); a += (R() - 0.5) * 0.3 + bend; }
  const shoots = []; for (let i = 1; i <= n; i++) for (const s of o.pair && i < n ? [-1, 1] : [i % 2 ? 1 : -1]) { const t = i / n; shoots.push([...P[i], i === n ? 0 : s, o.side * (o.taper ? 1.15 - 0.75 * t : 0.65 + 0.7 * Math.sin(Math.PI * Math.min(1, t * 0.85 + 0.15))) * (0.65 + 0.6 * R())]); }
  shoots.sort(() => R() - 0.5).forEach(([x, y, a, s, l], q) => {
    const shade = 0.68 + 0.5 * q / shoots.length + 0.1 * R(), m = Math.max(2, Math.round(l / o.gap)); a += s * (o.angle + (R() - 0.5) * 0.35); g.lineWidth = 0.0045 * tw;
    for (let i = 1; i <= m; i++) { const nx = x - Math.sin(a) * l / m, ny = y + Math.cos(a) * l / m; g.strokeStyle = hsl(tc[0], tc[1], tc[2] + 2); g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke(); x = nx; y = ny; a += (R() - 0.5) * 0.22 + (o.sag || 0) * s; for (const e of o.twin ? [-1, 1] : [i % 2 ? 1 : -1]) o.leaf(g, R, x, y, a + e * (o.out + (R() - 0.5) * 0.5), o.size * (0.75 + 0.4 * R()), shade); }
    o.leaf(g, R, x, y, a, o.size, shade);
  });
}
