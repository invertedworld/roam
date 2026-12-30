/* The land at the scale of valleys.

   The world is cut into tiles of 4,096 m. A tile is made by a landscape-evolution model run over a window of 8,192 m
   that has the tile at its middle: water is routed over the ground, its gathering flow cuts the valleys, and soil
   creep rounds the hilltops. The large rivers are laid down beforehand by formula (riverAt), one to every 5.2 km from
   north to south, all falling gently to the east for ever; they are the base level to which everything else erodes, so a
   catchment is never larger than the window's margin can hold, and neighbouring tiles agree about the ground they share.

   A tile holds a height every 16 m, the area drained through each point, the streams and the paths. landscape.js turns
   tiles into the ground that is drawn and walked on. */
import { clamp, lerp, smooth, hash, gnoise, fbm } from './util.js';

export const TILE = 4096, CELL = 16, MARGIN = 14;         // MARGIN: cells kept beyond the tile's edge on each side
export const GN = TILE / CELL + 2 * MARGIN + 1;           // points along the side of a tile's kept grid
const WINDOW = 8192, APRON = (WINDOW - TILE) / 2;
const RS = 5200;                                          // spacing of the large rivers
const FALL = 0.0021;                                      // fall of the large rivers, metres to the metre east

/* ---------- the large rivers ---------- */
export const baseLevel = x => -FALL * x;
export function valleyZ(k, x) {
  return k * RS + 1250 * gnoise(x / 5200, k * 7.31, 101) + 420 * gnoise(x / 2300, k * 3.17, 102) + 90 * gnoise(x / 800, k * 5.7, 103);
}
export function riverHalfWidth(k, x) { return 8.5 + 3 * gnoise(x / 1900, k * 2.3, 104); }
export function riverAt(k, t) {                           // a point on river k; t runs roughly with x
  const L = 430, ph = t / L * Math.PI * 2 + 2.2 * gnoise(t / 1700, k * 1.9, 105);
  const A = 58 + 38 * gnoise(t / 900, k * 4.4, 106), sl = (valleyZ(k, t + 20) - valleyZ(k, t - 20)) / 40, n = Math.hypot(1, sl);
  const lat = A * Math.sin(ph), lon = -A * 0.62 * Math.sin(2 * ph);
  return [t + (lon - sl * lat) / n, valleyZ(k, t) + (sl * lon + lat) / n];
}
// height of the uneroded country above the rivers, from low farmland-like hills to moor
export function upland(x, z) {
  const a = 0.5 + 0.62 * gnoise(x / 6400, z / 6400, 110) + 0.22 * gnoise(x / 2900, z / 2900, 111);
  return 55 + 235 * Math.pow(smooth(0.12, 0.92, a), 1.15) ;
}
// where the country is mountainous, 0 to 1: regions some ten kilometres across, with hills and dales between them
/* The hills are drawn up by a quarter before the last of the erosion, which then settles their streams and slopes: the
   valley floors keep their height, and from there the increase grows until the higher ground has the whole of it. */
const RISE = 0.25;
export const raised = rel => rel <= 30 ? rel : rel * (1 + RISE * smooth(30, 260, rel));
export function mountain(x, z) { return smooth(0.16, 0.56, gnoise(x / 13000 + 0.37, z / 13000 + 0.21, 112) + 0.22 * gnoise(x / 4700, z / 4700, 113)); }

/* The model's grid has eight directions, and valleys cut on it run straight along them. Its ground is therefore read
   through a gentle bending of the map, the same everywhere: bend gives the point of the model that lies at a point of the
   world, and unbend the reverse. */
const BEND = [0, 0];
function bend(x, z) {
  BEND[0] = x + 74 * gnoise(x / 520, z / 520, 180) + 26 * gnoise(x / 170, z / 170, 181) + 8 * gnoise(x / 62, z / 62, 184); BEND[1] = z + 74 * gnoise(x / 520, z / 520, 182) + 26 * gnoise(x / 170, z / 170, 183) + 8 * gnoise(x / 62, z / 62, 185); return BEND;
}
// (a tile's own points are found from a table of the bending, kept while it is made)
const TAB = { x: 0, z: 0, n: 0, v: null };
function tabulate(x, z, n) { TAB.x = x; TAB.z = z; TAB.n = n; const v = TAB.v ||= new Float64Array(n * n * 2); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const X = x + i * CELL, Z = z + j * CELL, k = (j * n + i) * 2; bend(X, Z); v[k] = BEND[0] - X; v[k + 1] = BEND[1] - Z; } }
function unbend(a, b) {
  let x = a, z = b; const { n, v } = TAB;
  for (let i = 0; i < 12; i++) {
    const u = (x - TAB.x) / CELL, w = (z - TAB.z) / CELL, p = Math.floor(u), q = Math.floor(w); let ex, ez;
    if (p >= 0 && q >= 0 && p < n - 1 && q < n - 1) { const k = (q * n + p) * 2, f = u - p, g = w - q, A = (1 - f) * (1 - g), B = f * (1 - g), C = (1 - f) * g, D = f * g, m = k + n * 2; ex = a - x - (v[k] * A + v[k + 2] * B + v[m] * C + v[m + 2] * D); ez = b - z - (v[k + 1] * A + v[k + 3] * B + v[m + 1] * C + v[m + 3] * D); } else { bend(x, z); ex = a - BEND[0]; ez = b - BEND[1]; }
    x += ex * 0.8; z += ez * 0.8; if (ex * ex + ez * ez < 1e-4) break;
  }
  return [x, z];
}

/* ---------- erosion ---------- */
const DX = [1, 1, 0, -1, -1, -1, 0, 1], DZ = [0, 1, 1, 1, 0, -1, -1, -1], DL = [1, Math.SQRT2, 1, Math.SQRT2, 1, Math.SQRT2, 1, Math.SQRT2];

/* The arrays a tile is worked out in come to some 100 MB. A browser may be slow to clear them away, and a phone has no room for
   those of several tiles, so each is given up as soon as the tile is made; what goes out with the finished tile is made apart from them. */
const WORK = [], work = (T, n) => { const a = new T(n); WORK.push(a.buffer); return a; }, copy = a => { const b = work(a.constructor, a.length); b.set(a); return b; };
const clearWork = () => { for (const b of WORK) b.transfer?.(0); WORK.length = 0; };

class Heap {                                              // a binary heap of cells, lowest first
  constructor(n) { this.k = work(Float32Array, n); this.v = work(Int32Array, n); this.n = 0; }
  push(k, v) { let i = this.n++; const K = this.k, V = this.v; while (i) { const p = (i - 1) >> 1; if (K[p] <= k) break; K[i] = K[p]; V[i] = V[p]; i = p; } K[i] = k; V[i] = v; }
  pop() {
    const K = this.k, V = this.v, r = V[0], k = K[--this.n], v = V[this.n], n = this.n; let i = 0;
    for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && K[c + 1] < K[c]) c++; if (K[c] >= k) break; K[i] = K[c]; V[i] = V[c]; i = c; }
    K[i] = k; V[i] = v; return r;
  }
}

class Sim {
  constructor(N, cell, x0, z0) {
    this.N = N; this.cell = cell; this.x0 = x0; this.z0 = z0; const n = N * N;
    this.h = work(Float32Array, n); this.sink = work(Uint8Array, n); this.base = work(Float32Array, n); this.kf = work(Float32Array, n);
    this.rcv = work(Int32Array, n); this.len = work(Float32Array, n); this.order = work(Int32Array, n); this.area = work(Float32Array, n);
    this.done = work(Uint8Array, n); this.heap = new Heap(n); this.tmp = work(Float32Array, n); this.setBase(); this.steep = work(Float32Array, n); for (let c = 0; c < n; c++) this.steep[c] = mountain(x0 + (c % N) * cell, z0 + ((c / N) | 0) * cell);
    // each way out of a cell is a little easier or harder than its slope says, so that streams do not follow the grid
    this.ease = work(Float32Array, n * 8); const bi = Math.round(x0 / cell), bj = Math.round(z0 / cell);
    for (let c = 0; c < n; c++) for (let d = 0; d < 8; d++) this.ease[c * 8 + d] = 0.55 + 0.9 * hash(bi + c % N, bj + ((c / N) | 0), 190 + d);
  }
  setBase() {
    const { N, cell, x0, z0, sink, base, kf } = this;
    base.fill(-1e9);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = x0 + i * cell, z = z0 + j * cell;
      kf[j * N + i] = Math.exp(0.9 * gnoise(x / 900, z / 900, 120) + 0.8 * gnoise(x / 310, z / 310, 121));
    }
    // the river's own cells are where the water leaves; its flood plain is held close above it
    const x1 = x0 + N * cell, k0 = Math.floor((z0 - 2600) / RS), k1 = Math.ceil((z0 + N * cell + 2600) / RS);
    for (let k = k0; k <= k1; k++) {
      for (let t = x0 - 400; t < x1 + 400; t += Math.min(cell * 0.5, 16)) {
        const [rx, rz] = riverAt(k, t), lev = baseLevel(t), i = Math.round((rx - x0) / cell), j = Math.round((rz - z0) / cell);
        if (i >= 0 && j >= 0 && i < N && j < N) { sink[j * N + i] = 1; base[j * N + i] = lev; }
        const pw = (105 + 60 * gnoise(t / 1500, k * 9.1, 107)), q = Math.ceil(pw / cell);
        for (let b = -q; b <= q; b++) for (let a = -q; a <= q; a++) {
          const ii = i + a, jj = j + b; if (ii < 0 || jj < 0 || ii >= N || jj >= N) continue;
          const d = Math.hypot(a, b) * cell; if (d > pw || d === 0) continue;
          const c = jj * N + ii, v = -(lev + 0.7 + d * 0.008 + smooth(0.6, 1, d / pw) * 1.2);   // kept negative: the lowest wins
          if (!sink[c] && (base[c] < -1e8 || this.tmp[c] < v || this.tmp[c] === 0)) { this.tmp[c] = v; base[c] = -v; }
        }
      }
    }
    this.tmp.fill(0);
  }
  clampBase() { const { h, base, sink } = this; for (let c = 0; c < h.length; c++) if (base[c] > -1e8) h[c] = sink[c] ? base[c] : clamp(h[c], base[c], base[c] + 0.25); }
  // the steepest way down from a cell, or the cell itself where there is none
  down(c) {
    const { h, ease, near, cell } = this, a = h[c]; let best = 1e-9, r = c, w = 0;
    for (let d = 0; d < 8; d++) { const q = c + near[d], v = (a - h[q]) * (d & 1 ? Math.SQRT1_2 : 1) / cell * ease[c * 8 + d]; if (v > best) { best = v; r = q; w = DL[d]; } }
    this.rcv[c] = r; this.len[c] = w * cell || cell;
  }
  route() {                                               // every cell drains; the hollows alone are flooded until they spill
    const { N, h, sink, rcv, order, cell, done } = this, n = h.length, near = this.near ||= DX.map((x, d) => x + DZ[d] * N), edge = this.edge ||= Uint8Array.from(h, (_, c) => { const i = c % N, j = (c / N) | 0; return sink[c] || !i || !j || i === N - 1 || j === N - 1 ? 1 : 0; });
    let pits = []; for (let c = 0; c < n; c++) { if (edge[c]) { rcv[c] = c; continue; } this.down(c); if (rcv[c] === c) pits.push(c); }
    pits.sort((a, b) => h[a] - h[b]); done.fill(0); const heap = this.heap, changed = [], pool = [], rim = [];
    for (let turn = 0; pits.length && turn < 6; turn++) {
      for (const p of pits) {
        let low = false; for (let d = 0; d < 8; d++) if (h[p + near[d]] < h[p]) { low = true; break; } if (low) continue;
        // the water rises from the bottom until a lower cell is met beyond the rim
        heap.n = 0; pool.length = rim.length = 0; heap.push(h[p], p); done[p] = 1; rim.push(p); let level = h[p], out = -1;
        while (heap.n) { const c = heap.pop(); if (h[c] > level) level = h[c]; if (edge[c]) { out = c; break; } let spill = false; for (let d = 0; d < 8; d++) { const q = c + near[d]; if (!done[q] && h[q] < level) { spill = true; break; } } if (spill) { out = c; break; } pool.push(c); for (let d = 0; d < 8; d++) { const q = c + near[d]; if (!done[q]) { done[q] = 1; rim.push(q); heap.push(h[q], q); } } }
        for (const c of rim) done[c] = 0; if (out < 0) continue; for (const c of pool) done[c] = 2;
        // and then falls gently to the place where it spills
        if (h[out] < level) { h[out] = level; changed.push(out); } const Q = [out]; done[out] = 1; for (let q = 0; q < Q.length; q++) { const c = Q[q]; if (edge[c] && c !== out) continue; for (let d = 0; d < 8; d++) { const e = c + near[d]; if (e < 0 || e >= n || done[e] === 1 || edge[e] || (done[e] !== 2 && h[e] < level)) continue; const v = h[c] + 1e-3 * DL[d]; if (h[e] < v) { h[e] = v; done[e] = 1; Q.push(e); changed.push(e); } } } for (const c of Q) done[c] = 0; for (const c of pool) done[c] = 0;
      }
      pits = []; for (const c of changed) { if (!edge[c]) this.down(c); for (let d = 0; d < 8; d++) { const q = c + near[d]; if (q >= 0 && q < n && !edge[q]) this.down(q); } } for (const c of changed) for (let d = -1; d < 8; d++) { const q = d < 0 ? c : c + near[d]; if (q >= 0 && q < n && !edge[q] && rcv[q] === q) pits.push(q); } changed.length = 0;
    }
    const ca = cell * cell, A = this.area; A.fill(ca);
    // an order of flow, and the area gathered along it
    this.sortByHeight(); for (let i = n - 1; i >= 0; i--) { const c = order[i]; if (rcv[c] !== c) A[rcv[c]] += A[c]; }
  }
  route2() {                                              // the drainage once lakes lie in it: each is crossed to its outlet
    const { h, rcv, area, lake, lakes } = this, keep = h.slice(), n = h.length; const was = this.sink.slice(); for (let c = 0; c < n; c++) if (lake[c] >= 0) h[c] = lakes[lake[c]].level + 1e-4 * Math.hypot(c % this.N - lakes[lake[c]].out % this.N, ((c / this.N) | 0) - ((lakes[lake[c]].out / this.N) | 0)); this.route(); this.sink = was;
    for (let c = 0; c < n; c++) if (lake[c] >= 0) h[c] = keep[c];
  }
  sortByHeight() {                                        // a stack order from the outlets up
    const { rcv, order, done } = this, n = rcv.length, first = this.first ||= work(Int32Array, n), next = this.next ||= work(Int32Array, n);
    first.fill(-1); let m = 0;
    for (let c = 0; c < n; c++) if (rcv[c] !== c) { next[c] = first[rcv[c]]; first[rcv[c]] = c; }
    for (let c = 0; c < n; c++) if (rcv[c] === c) order[m++] = c;
    for (let i = 0; i < m; i++) for (let d = first[order[i]]; d >= 0; d = next[d]) order[m++] = d;
  }
  step(dt, K, D) {
    this.route(); const { N, h, rcv, len, order, area, kf, tmp, cell } = this;
    for (let i = 0; i < h.length; i++) {
      const c = order[i], r = rcv[c]; if (r === c) continue;
      const f = K * kf[c] * dt * Math.pow(Math.max(area[c] - 2500, 0), 0.46) / len[c]; h[c] = (h[c] + f * h[r]) / (1 + f);
    }
    // soil creep, and slopes steeper than about 36 degrees slump; the rock of the mountains stands at up to 50
    const sub = Math.ceil(D * dt / (cell * cell) / 0.06), k = D * dt / (cell * cell) / sub, most = 0.12 / k, steep = this.steep;
    const lim = this.lim ||= steep.map(m => 1 / (cell * (0.72 + 0.45 * m)) ** 2);
    for (let s = 0; s < sub; s++) {
      tmp.set(h);
      for (let j = 1; j < N - 1; j++) for (let c = j * N + 1, e = j * N + N - 1; c < e; c++) {
        const a = tmp[c], l = lim[c], soft = 1 - 0.6 * steep[c], g0 = tmp[c + 1] - a, g1 = tmp[c - 1] - a, g2 = tmp[c + N] - a, g3 = tmp[c - N] - a, s0 = g0 * g0 * l, s1 = g1 * g1 * l, s2 = g2 * g2 * l, s3 = g3 * g3 * l;
        const w0 = soft + 3 * s0 * s0, w1 = soft + 3 * s1 * s1, w2 = soft + 3 * s2 * s2, w3 = soft + 3 * s3 * s3;
        h[c] = a + k * (g0 * (w0 < most ? w0 : most) + g1 * (w1 < most ? w1 : most) + g2 * (w2 < most ? w2 : most) + g3 * (w3 < most ? w3 : most));
      }
    }
    this.clampBase();
  }
  finer() {                                               // the same window at half the cell
    const s = new Sim(this.N * 2, this.cell / 2, this.x0, this.z0), N = this.N, M = s.N, o = this.h;
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
      const u = Math.min(i / 2, N - 1.001), v = Math.min(j / 2, N - 1.001), a = u | 0, b = v | 0, fu = u - a, fv = v - b, c = b * N + a;
      const x = s.x0 + i * s.cell, z = s.z0 + j * s.cell;
      s.h[j * M + i] = (o[c] * (1 - fu) + o[c + 1] * fu) * (1 - fv) + (o[c + N] * (1 - fu) + o[c + N + 1] * fu) * fv + s.cell * 0.03 * gnoise(x / s.cell / 2.1, z / s.cell / 2.1, 130);
    }
    s.clampBase(); return s;
  }
}

/* ---------- a tile ---------- */
export const STREAM_A = 48000, RILL_A = 9000;             // square metres drained by the smallest stream and the smallest gully
export const halfWidth = A => A < STREAM_A ? 0.22 + 0.2 * (A / STREAM_A) : 0.42 + 0.00118 * Math.sqrt(A - STREAM_A);

export function makeTile(tx, tz) { try { return workOut(tx, tz); } finally { clearWork(); } }
function workOut(tx, tz) {
  const x0 = tx * TILE - APRON, z0 = tz * TILE - APRON;
  let s = new Sim(WINDOW / 64, 64, x0, z0);
  for (let j = 0; j < s.N; j++) for (let i = 0; i < s.N; i++) {
    const x = x0 + i * 64, z = z0 + j * 64;
    const k = Math.round((z - 0) / RS); let d = 1e9; for (let q = k - 1; q <= k + 1; q++) d = Math.min(d, Math.abs(z - valleyZ(q, x)));
    const m = mountain(x, z), up = upland(x, z), ridge = 1 - Math.abs(gnoise(x / 1500, z / 1500, 141)) * 2.2;
    // a range rises all the way from the rivers on either side to a crest between them, so that no hollow is left in it
    const range = 620 * m * Math.pow(smooth(-500, 2750, d), 1.5) * (0.78 + 0.3 * ridge + 0.34 * fbm(x / 1100, z / 1100, 142, 4));
    s.h[j * s.N + i] = range + baseLevel(x) + 3 + up * (smooth(60, 1350, d) * (1 + 0.5 * fbm(x / 900, z / 900, 140, 4)) + 0.3 * smooth(60, 500, d) * fbm(x / 420, z / 420, 145, 3)) + 5 * smooth(60, 300, d);
  }
  s.clampBase();
  for (let i = 0; i < 36; i++) s.step(1, 0.08, 230);
  s = s.finer(); for (let i = 0; i < 14; i++) s.step(1, 0.08, 170);
  s = s.finer(); for (let j = 0; j < s.N; j++) for (let i = 0; i < s.N; i++) { const b = baseLevel(x0 + i * CELL), c = j * s.N + i; s.h[c] = b + raised(s.h[c] - b); }
  for (let i = 0; i < 9; i++) s.step(1, 0.075, 70);
  s.route(); s.lake = work(Int16Array, s.N * s.N).fill(-1); s.lakes = []; makeLakes(s, tx, tz); if (s.lakes.length) s.route2();
  return finish(s, tx, tz);
}

/* ---------- lakes ----------
   A lake lies where a bar of rock or moraine crosses the valley of a stream. The bar is raised at a point of the stream,
   the ground behind it is flooded to the height of the bar, so that the shore follows the contours, and the stream
   leaves over the bar. A lake lies wholly inside its tile, clear of the strip that neighbouring tiles share. */
function makeLakes(s, tx, tz) {
  const { N, h, area, first, next, sink, lake, lakes, steep, rcv } = s, lo = APRON / CELL + 22, hi = (APRON + TILE) / CELL - 22, inside = c => { const i = c % N, j = (c / N) | 0; return i >= lo && j >= lo && i < hi && j < hi; };
  const want = 2 + Math.floor(3 * hash(tx, tz, 400)), sites = [];
  const flood = (c, level, most) => { const L = [c]; for (let q = 0; q < L.length; q++) { if (!inside(L[q]) || sink[L[q]] || lake[L[q]] >= 0) return null; for (let d = first[L[q]]; d >= 0; d = next[d]) if (h[d] < level) L.push(d); if (L.length > most) return null; } return L; };
  for (let j = lo; j < hi; j += 1) for (let i = lo; i < hi; i += 1) {
    const c = j * N + i, m = steep[c]; if (area[c] < (m > 0.3 ? 9e4 : 2.2e5) || area[c] > 9e6 || sink[c] || hash(i + tx * 256, j + tz * 256, 401) > 0.12) continue;
    for (const H of m > 0.3 ? [7, 13, 22, 32] : [4, 7, 11]) {
      const level = h[c] + H, L = flood(c, level, 5200); if (!L) break; if (L.length < 70) continue;
      let bar = 0, gap = 0, rim = 0; const set = new Set(L); for (const a of L) for (let d = 0; d < 8; d++) { const b = a + DX[d] + DZ[d] * N; if (set.has(b)) continue; rim++; if (h[b] < level) { bar += level - h[b]; gap++; } } if (gap > 16 + rim * 0.11) continue;
      sites.push({ c, level, n: L.length, H, score: Math.pow(L.length, 0.9) / (40 + bar * 0.3) * (0.6 + 0.8 * hash(i, j, 402)) });
    }
  }
  sites.sort((a, b) => b.score - a.score); const apart = [];
  for (const t of sites) {
    if (lakes.length >= want) break; const ci = t.c % N, cj = (t.c / N) | 0; if (apart.some(([i, j, r]) => Math.hypot(i - ci, j - cj) < r + 40)) continue; const L = flood(t.c, t.level, 5200); if (!L) continue;
    const id = lakes.length, set = new Set(L), level = t.level; if (L.some(a => { for (let d = 0; d < 8; d++) if (lake[a + 3 * (DX[d] + DZ[d] * N)] >= 0) return true; return false; })) continue;
    // the bar: whatever would let the water out is raised, and slopes away on the far side
    let edge = []; const seen = new Set(L); for (const a of L) for (let d = 0; d < 8; d++) { const b = a + DX[d] + DZ[d] * N; if (!seen.has(b) && h[b] < level + 1.6) { seen.add(b); edge.push(b); } }
    for (let k = 0, top = level + 1.6; edge.length && k < 40; k++) { const out = []; for (const b of edge) { if (h[b] >= top || sink[b]) continue; h[b] = top + Math.min(1, k) * 1.1 * gnoise((s.x0 + (b % N) * CELL) / 60, (s.z0 + ((b / N) | 0) * CELL) / 60, 403); for (let d = 0; d < 8; d++) { const e = b + DX[d] + DZ[d] * N; if (!seen.has(e)) { seen.add(e); out.push(e); } } } edge = out; top -= k < 2 ? 0.15 : CELL * 0.36; }
    for (const a of L) { lake[a] = id; h[a] = Math.min(h[a], level - 0.5); } lakes.push({ level, out: t.c, n: L.length }); const R = Math.max(...L.map(a => Math.hypot(a % N - ci, ((a / N) | 0) - cj))); apart.push([ci, cj, R]);
    // the way out, cut through the bar down the stream's own course
    for (let a = rcv[t.c], lv = level - 0.15, k = 0; k < 60 && rcv[a] !== a && h[a] > lv - CELL * 0.3; a = rcv[a], k++) { if (lake[a] >= 0) break; lv -= k < 2 ? 0.12 : CELL * 0.1; if (h[a] > lv) h[a] = lv; }
  }
}

/* The islands of a tile's lakes. Each stands well out in open water, clear of the shore and of the beds of the streams that come in,
   so that there is always a channel round it. The larger the lake the more it may have; about one lake in six has none. E is
   how near each point of the kept grid is to a lake, K its level, and (x0, z0) the grid's first point. */
export const ISLE = 8;                                    // a piece of the list: x, z, radius, how much longer it is than broad, the way it lies (as a cosine and a sine), height, nature (0 to 1)
function islands(E, K, x0, z0, segs) {
  const out = [], n = GN * GN, far = work(Float32Array, n).fill(1e9), seen = work(Uint8Array, n);
  // how far each point of the water lies from the shore, in cells, by two sweeps
  for (let c = 0; c < n; c++) { const i = c % GN; if (E[c] < 0.97 || i < 1 || i > GN - 2 || c < GN || c >= n - GN) far[c] = 0; }
  const step = (c, a, b, d, e) => { if (far[c]) far[c] = Math.min(far[c], far[c + a] + 1, far[c + b] + 1, far[c + d] + 1.414, far[c + e] + 1.414); };
  for (let c = GN + 1; c < n - GN - 1; c++) step(c, -1, -GN, -GN - 1, 1 - GN); for (let c = n - GN - 2; c > GN; c--) step(c, 1, GN, GN + 1, GN - 1);
  for (let c = 0; c < n; c++) {
    if (seen[c] || !far[c]) continue; const L = [c]; seen[c] = 1; for (let q = 0; q < L.length; q++) for (const d of [1, -1, GN, -GN]) { const b = L[q] + d; if (!seen[b] && far[b]) { seen[b] = 1; L.push(b); } }
    const at = a => [x0 + (a % GN) * CELL, z0 + ((a / GN) | 0) * CELL], [lx, lz] = at(c).map(Math.round); if (hash(lx, lz, 420) < 0.16) continue;
    const want = 1 + Math.floor(Math.min(6, L.length / 260) * (0.4 + 0.8 * hash(lx, lz, 421))), mine = [];
    const pick = L.map(a => { const [x, z] = at(a); return [a, hash(Math.round(x), Math.round(z), 422) * Math.min(far[a], 9)]; }).filter(e => far[e[0]] > 2).sort((a, b) => b[1] - a[1]);
    for (const [a] of pick) {
      if (mine.length >= want) break; const [gx, gz] = at(a), h = k => hash(Math.round(gx), Math.round(gz), k), x = gx + (h(423) - 0.5) * CELL, z = gz + (h(424) - 0.5) * CELL, long = 1 + 0.9 * h(425) ** 2, room = (far[a] - 0.7) * CELL - 20;
      const r = Math.min(room / (1.3 * long), 7 + 48 * h(426) ** 1.6); if (r < 6) continue; const reach = r * long * 1.3;
      if (mine.some(m => Math.hypot(m[0] - x, m[1] - z) < m[2] + reach + 16)) continue;
      let clear = true; for (let q = 0; q < segs.length && clear; q += SEG) if (Math.abs(segs[q] - x) < 200 && Math.abs(segs[q + 1] - z) < 200) for (const e of [0, 4]) if (Math.hypot(segs[q + e] - x, segs[q + e + 1] - z) < reach + 14 + segs[q + 3]) clear = false; if (!clear) continue;
      const t = h(427) * Math.PI; mine.push([x, z, reach]); const R = 0.85 * r;   /* somewhat smaller than the room it is given */ out.push(x, z, R, long, Math.cos(t), Math.sin(t), 0.9 + R * (0.07 + 0.09 * h(428)), h(429));
    }
  }
  return out.length ? new Float64Array(out) : null;
}

// uniform cubic B-spline over a square grid, with its slope
export function spline(g, N, u, v, out) {
  const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
  const a2 = a * a, a3 = a2 * a, b2 = b * b, b3 = b2 * b;
  const w0 = (1 - 3 * a + 3 * a2 - a3) / 6, w1 = (4 - 6 * a2 + 3 * a3) / 6, w2 = (1 + 3 * a + 3 * a2 - 3 * a3) / 6, w3 = a3 / 6;
  const y0 = (1 - 3 * b + 3 * b2 - b3) / 6, y1 = (4 - 6 * b2 + 3 * b3) / 6, y2 = (1 + 3 * b + 3 * b2 - 3 * b3) / 6, y3 = b3 / 6;
  let c = (j - 1) * N + i - 1;
  const r0 = w0 * g[c] + w1 * g[c + 1] + w2 * g[c + 2] + w3 * g[c + 3]; const d0 = c; c += N;
  const r1 = w0 * g[c] + w1 * g[c + 1] + w2 * g[c + 2] + w3 * g[c + 3]; const d1 = c; c += N;
  const r2 = w0 * g[c] + w1 * g[c + 1] + w2 * g[c + 2] + w3 * g[c + 3]; const d2 = c; c += N;
  const r3 = w0 * g[c] + w1 * g[c + 1] + w2 * g[c + 2] + w3 * g[c + 3]; const d3 = c;
  if (out) {
    const q0 = -(1 - 2 * a + a2) / 2, q1 = (3 * a2 - 4 * a) / 2, q2 = (1 + 2 * a - 3 * a2) / 2, q3 = a2 / 2;
    const p0 = -(1 - 2 * b + b2) / 2, p1 = (3 * b2 - 4 * b) / 2, p2 = (1 + 2 * b - 3 * b2) / 2, p3 = b2 / 2;
    const row = d => q0 * g[d] + q1 * g[d + 1] + q2 * g[d + 2] + q3 * g[d + 3];
    out[0] = y0 * row(d0) + y1 * row(d1) + y2 * row(d2) + y3 * row(d3); out[1] = p0 * r0 + p1 * r1 + p2 * r2 + p3 * r3;
  }
  return y0 * r0 + y1 * r1 + y2 * r2 + y3 * r3;
}

/* Where the streams of the hills run in gorges, 0 to 1: here and there along the larger of them, where they fall steeply.
   There the water spreads to several times its width, over rapids, and has cut down between walls of rock. */
function gorges(s, X, Z, cells, main) {
  const { N, h, area, rcv, len, sink, lake } = s, g = work(Float32Array, N * N), t = work(Float32Array, N * N);
  const near = c => { for (let v = -4; v <= 4; v++) for (let u = -4; u <= 4; u++) { const q = c + u + v * N; if (q >= 0 && q < h.length && (lake[q] >= 0 || sink[q])) return true; } return false; };
  for (const c of cells) {
    if (area[c] < 1.2e5) continue; const x = X[c], z = Z[c], w = smooth(0.06, 0.34, gnoise(x / 640, z / 640, 186) + 0.4 * gnoise(x / 230, z / 230, 187)); if (w <= 0) continue;
    g[c] = w * smooth(1.2e5, 3.5e5, area[c]) * smooth(0.025, 0.09, (h[c] - h[rcv[c]]) / len[c]) * (1 - 0.75 * smooth(0.4, 0.75, (h[c] - h[rcv[c]]) / len[c])) * smooth(10, 30, h[c] - baseLevel(x)); if (g[c] > 0 && near(c)) g[c] = 0;
  }
  for (let it = 0; it < 5; it++) { for (const c of cells) { const d = main[c], r = rcv[c]; t[c] = ((d >= 0 ? g[d] : g[c]) + 2 * g[c] + (sink[r] || lake[r] >= 0 ? 0 : g[r])) / 4; } for (const c of cells) g[c] = t[c]; }
  return g;
}
/* The falls. A stream goes down by single drops with a long way between them: no two on the same course are nearer than
   APART metres. A place for one is a point of the course that has the highest draw of all within that distance up and
   down it, which is a matter of the place alone, so that neighbouring tiles choose the same ones. Each fall takes as much of
   the descent to the next as its stream has the width for; below it lies a pool, and then the water runs faster to the next lip.
   For each point of the streams: the level at which the water comes to it and that at which it leaves, which differ only at
   a fall; how far it is from the foot of the last and to the lip of the next; the height of the last; and the falls' length. */
const APART = 72;                                         // along the model's cells, whose corners are afterwards rounded off: not less than 50 m on the ground
function falls(s, L, cells, main, live, gorge, wide) {
  const { N, h, rcv, len, area, x0, z0 } = s, n = N * N, F = { come: copy(L), go: copy(L), past: work(Float32Array, n).fill(1e3), next: work(Float32Array, n).fill(1e3), last: work(Float32Array, n), run: work(Float32Array, n) }, I = Math.round(x0 / CELL), J = Math.round(z0 / CELL);
  for (const b of cells) {                                // from the outlets up, each course from its lower end: what it joins is settled before it
    const r0 = rcv[b]; if (area[b] < STREAM_A || (live[r0] && main[r0] === b)) continue; const C = [b]; for (let c = main[b]; c >= 0 && live[c] && area[c] >= STREAM_A; c = main[c]) C.push(c); C.reverse();
    const m = C.length, at = new Float64Array(m + 1); for (let i = 0; i < m; i++) at[i + 1] = at[i] + len[C[i]];
    const end = live[r0] ? F.go[r0] : L[r0] || L[b], draw = C.map((c, i) => hash(I + c % N, J + ((c / N) | 0), 270) + 0.5 * Math.min(1, Math.max(0, L[c] - (i < m - 1 ? L[C[i + 1]] : end)) / len[c] / 0.4)), site = [];
    for (let i = 1; i < m; i++) { if (at[m] - at[i] < APART || at[i] < 24) continue; let top = true; for (let k = i - 1; top && k >= 0 && at[i] - at[k] < APART; k--) if (draw[k] >= draw[i]) top = false; for (let k = i + 1; top && k < m && at[k] - at[i] < APART; k++) if (draw[k] > draw[i]) top = false; if (top) site.push(i); }
    let from = L[C[0]], i0 = 0, last = 0;
    for (let q = 0; q <= site.length; q++) {
      const i1 = q < site.length ? site[q] : m, to = i1 < m ? L[C[i1]] : end, D = at[i1] - at[i0] + 1e-6;
      // the way from one fall to the next: level at first, then quicker, and nowhere much steeper than the whole: where the ground drops away the stream has cut down towards it
      const most = Math.max(0.3, 1.35 * (from - to) / D), W = new Float64Array(m + 1); W[i1] = to; for (let i = i1 - 1; i >= i0; i--) { const u = (at[i] - at[i0]) / D, g = last > 0.5 ? smooth(0.12, 0.45, u) * u : u; W[i] = Math.max(to, Math.min(L[C[i]], lerp(from, to, g), W[i + 1] + most * (at[i + 1] - at[i]))); } if (q) from = Math.min(from, W[i0]);
      for (let i = i0; i < Math.min(i1 + 1, m); i++) {
        const c = C[i], w = W[i]; if (i > i0 || !q) F.come[c] = w; if (i === i0 && q) last = F.come[c] - from; if (i < i1) { F.go[c] = i === i0 && q ? from : w; F.past[c] = last > 0 ? at[i] - at[i0] : 1e3; F.last[c] = last; F.next[c] = i1 < m ? at[i1] - at[i] : 1e3; }
      }
      if (i1 === m) break; const c = C[i1], far = q + 1 < site.length ? site[q + 1] : m, down = F.come[c] - (far < m ? L[C[far]] : end), k = hash(I + c % N, J + ((c / N) | 0), 271);
      last = Math.min(down - 0.035 * (at[far] - at[i1]), Math.max(Math.min(12, 0.7 + 2.1 * wide(c)), Math.min(24, 4 + 6 * wide(c), 0.5 * down)) * (0.55 + 0.45 * hash(I + c % N, J + ((c / N) | 0), 272))); if (last < 0.45) last = 0; from = F.come[c] - last; i0 = i1; F.run[c] = k < 0.38 ? last * (0.8 + 0.8 * k) : 0.5 + 1.1 * Math.sqrt(last);   // a cascade goes down a slope; a fall is flung as far as its own speed takes it
    }
  }
  return F;
}
/* About a gorge the whole valley is made to wind, and its stream with it: the ground there is read from a little to one side
   and then the other. sway gives, for a point of the model, the point to which it is moved; unsway the reverse. */
function swaying(s, gorge, cells) {
  const { N, x0, z0 } = s, R = 12, f = work(Float32Array, N * N); let any = false;
  for (const c of cells) { const g = gorge[c]; if (g < 0.02) continue; any = true; const i = c % N, j = (c / N) | 0; for (let v = -R; v <= R; v++) for (let u = -R; u <= R; u++) { const a = i + u, b = j + v; if (a < 0 || b < 0 || a >= N || b >= N) continue; const w = g * (1 - smooth(1, R, Math.hypot(u, v))), k = b * N + a; if (w > f[k]) f[k] = w; } }
  const O = [0, 0], shift = (x, z) => {
    O[0] = O[1] = 0; if (!any) return O; const u = clamp((x - x0) / CELL, 0, N - 1.001), v = clamp((z - z0) / CELL, 0, N - 1.001), a = u | 0, b = v | 0, p = u - a, q = v - b, k = b * N + a, m = (f[k] * (1 - p) + f[k + 1] * p) * (1 - q) + (f[k + N] * (1 - p) + f[k + N + 1] * p) * q; if (m <= 0) return O;
    O[0] = m * (30 * gnoise(x / 150, z / 150, 194) + 13 * gnoise(x / 66, z / 66, 195)); O[1] = m * (30 * gnoise(x / 150, z / 150, 196) + 13 * gnoise(x / 66, z / 66, 197)); return O;
  };
  return { sway: (x, z) => { const o = shift(x, z); return [x + o[0], z + o[1]]; }, unsway: (x, z) => { let a = x, b = z; for (let i = 0; i < 9; i++) { const o = shift(a, b); if (!i && !o[0] && !o[1]) break; a += (x - o[0] - a) * 0.8; b += (z - o[1] - b) * 0.8; } return [a, b]; } };
}
/* Where cliffs stand, 0 to 1: on steep ground in some parts of the hills, and oftener in the mountains. Clear of the
   streams, whose courses are settled already. */
function cliffs(s) {
  const { N, h, x0, z0, steep } = s, m = work(Float32Array, N * N);
  for (let j = 2; j < N - 2; j++) for (let i = 2; i < N - 2; i++) {
    const c = j * N + i, x = x0 + i * CELL, z = z0 + j * CELL, rel = h[c] - baseLevel(x); if (rel < 55 || s.lake[c] >= 0) continue;
    const sl = Math.hypot(h[c + 2] - h[c - 2], h[c + 2 * N] - h[c - 2 * N]) / (4 * CELL); if (sl < 0.28) continue;
    m[c] = smooth(55, 100, rel) * smooth(0.28, 0.46, sl) * smooth(0.02, 0.26, gnoise(x / 760, z / 760, 188) + 0.4 * gnoise(x / 210, z / 210, 189) + 0.16 * steep[c]);
  }
  return m;
}

// SEG numbers to a piece of a stream or river: ax, az, level, half width, bx, bz, level, half width, bend, area, how far each end lies in a gorge, and in a pool of it
export const SEG = 14, PSEG = 6;                          // a piece of path: ax, az, bx, bz, half width, wear

function finish(s, tx, tz) {
  const { N, h, rcv, area, sink, x0, z0, order, lake, lakes } = s, n = N * N, LV = c => lakes[lake[c]].level;
  tabulate(tx * TILE - MARGIN * CELL, tz * TILE - MARGIN * CELL, GN);
  const X = work(Float64Array, n), Z = work(Float64Array, n), live = work(Uint8Array, n), main = work(Int32Array, n).fill(-1), cells = [];
  for (let c = 0; c < n; c++) {
    const i = c % N, j = (c / N) | 0; X[c] = x0 + i * CELL + (hash(tx * 0 + Math.round(x0 / CELL) + i, Math.round(z0 / CELL) + j, 150) - 0.5) * 9; Z[c] = z0 + j * CELL + (hash(Math.round(x0 / CELL) + i, Math.round(z0 / CELL) + j, 151) - 0.5) * 9;
    if (area[c] >= RILL_A && !sink[c] && lake[c] < 0 && i > 2 && j > 2 && i < N - 3 && j < N - 3) live[c] = 1;
  }
  for (let q = 0; q < n; q++) { const c = order[q]; if (live[c]) { cells.push(c); const r = rcv[c]; if (main[r] < 0 || area[c] > area[main[r]]) main[r] = c; } }
  // a stream that leaves a lake starts in it at its full width
  const leaves = work(Uint8Array, n); for (let c = 0; c < n; c++) { const r = rcv[c]; if (lake[c] >= 0 && live[r] && !leaves[r]) { leaves[r] = 1; main[r] = c; } }
  // the courses are eased round their corners; the same rule everywhere, so that tiles agree
  const NX = copy(X), NZ = copy(Z);
  for (let it = 0; it < 4; it++) {
    for (const c of cells) { const r = rcv[c], d = main[c]; if (d < 0) continue; NX[c] = (X[d] + 2 * X[c] + X[r]) / 4; NZ[c] = (Z[d] + 2 * Z[c] + Z[r]) / 4; }
    X.set(NX); Z.set(NZ);
  }
  const gorge = gorges(s, X, Z, cells, main), crag = cliffs(s), { sway, unsway } = swaying(s, gorge, cells), wide = c => { const w = halfWidth(area[c]); return Math.min(w + gorge[c] * (1.3 + 2.5 * w), 9.5); };
  // the water's level: a little below the ground, and never rising on its way down; in a gorge it has cut deeper
  const L = work(Float32Array, n); for (let c = 0; c < n; c++) if (lake[c] >= 0) L[c] = LV(c);
  for (const c of cells) L[c] = spline(h, N, clamp((X[c] - x0) / CELL, 2, N - 4), clamp((Z[c] - z0) / CELL, 2, N - 4)) - (area[c] < STREAM_A ? 0.12 : 0.3 + 0.18 * Math.min(3, halfWidth(area[c]))) - gorge[c] * (3.2 + 3.5 * smooth(-0.4, 0.5, gnoise(X[c] / 170, Z[c] / 170, 191)));
  for (let q = n - 1; q >= 0; q--) { const c = order[q]; if (!live[c]) continue; const r = rcv[c]; if (leaves[c]) { L[c] = LV(main[c]) - 0.03; if (live[r]) L[r] = Math.min(L[r], L[c] - 0.06); } if (live[r] && L[r] > L[c] - 0.02) L[r] = L[c] - 0.02; }
  for (let q = 0; q < n; q++) { const c = order[q]; if (!live[c]) continue; const r = rcv[c], f = sink[r] ? h[r] : live[r] || lake[r] >= 0 ? L[r] : -1e9; if (sink[r]) L[r] = h[r]; if (L[c] < f + 0.02) L[c] = f + 0.02; }

  const FL = falls(s, L, cells, main, live, gorge, wide);
  const inTile = (x, z) => x >= tx * TILE && x < (tx + 1) * TILE && z >= tz * TILE && z < (tz + 1) * TILE;
  let all = work(Float64Array, 1 << 20), end = 0; const run_ = new Map(), springs = []; let now = -1; const world = new Map(); const P = [0, 0], put = (a, b) => { const k = a + ',' + b; let w = world.get(k); if (!w) world.set(k, w = unbend(a, b)); return w; };
  const flatness = (x, z) => { spline(h, N, clamp((x - x0) / CELL, 2, N - 4), clamp((z - z0) / CELL, 2, N - 4), P); return 1 / (1 + 14 * Math.hypot(P[0], P[1]) / CELL); };
  const warp = (x, z) => { const f = 6.5 * flatness(x, z) + 0.8; return [x + f * gnoise(x / 23, z / 23, 160) + 0.35 * f * gnoise(x / 8, z / 8, 161), z + f * gnoise(x / 23, z / 23, 162) + 0.35 * f * gnoise(x / 8, z / 8, 163)]; };
  // in a gorge the stream winds with its valley, and within it from side to side, so that one bank stands high and then the other
  const wind = (x, z, g) => { const w = warp(x, z); if (g > 0) { w[0] += g * (7 * gnoise(x / 47, z / 47, 199) + 3 * gnoise(x / 23, z / 23, 200)); w[1] += g * (7 * gnoise(x / 47, z / 47, 201) + 3 * gnoise(x / 23, z / 23, 202)); } return sway(w[0], w[1]); };
  const curve = (ax, az, al, aw, mx, mz, bx, bz, bl, bw, A, K, still, ga = 0, gb = 0, cap = 1e9, c = -1) => {   // c: the point of the stream whose own piece this is, where there may be a fall; cap: the level at which the piece above ended; it gives back the level at which this one ends
    let pp = 0; if (ga + gb > 0.1) K = Math.max(K, Math.ceil(Math.hypot(bx - ax, bz - az) / 2.2));   // still: the level of a lake it enters, below which it does not go; a piece within the lake is level
    let px, pz, pl, pw, pg; const run = Math.hypot(mx - ax, mz - az) + Math.hypot(bx - mx, bz - mz), drop = (al - bl) / (run + 1e-6), fall = A >= STREAM_A ? 1 : 0; const F = c >= 0 ? FL.come[c] - FL.go[c] : 0; if (F > 0.3) K = Math.max(K, Math.ceil(run / 0.34)); else if (fall && drop > 0.16) K = Math.max(K, Math.ceil(run / 1.6));
    for (let i = 0; i <= K; i++) {
      const t = i / K, u = 1 - t; let x = u * u * ax + 2 * u * t * mx + t * t * bx, z = u * u * az + 2 * u * t * mz + t * t * bz;
      const g = lerp(ga, gb, t), w = unbend(...wind(x, z, g)), e = (t - 0.5) * run; let l = c < 0 || !fall ? lerp(al, bl, t) : t < 0.5 ? lerp(al, FL.come[c], 2 * t) : lerp(FL.go[c], bl, 2 * t - 1), pool = 0, lip = 0;
      if (c >= 0 && fall) {
        if (F > 0.3) { const R = Math.max(1.3 / K, FL.run[c] / run) / 2; if (Math.abs(t - 0.5) < R) l = lerp(lerp(al, FL.come[c], 1 - 2 * R), lerp(FL.go[c], bl, 2 * R), ((t - 0.5 + R) / (2 * R)) ** 1.9);   /* the water bends over the lip and drops ever more steeply, as a thing thrown does */ }
        const past = F > 0.3 ? (t > 0.5 ? e - FL.run[c] * 0.4 : F && FL.past[c] < 900 ? 1e3 : 1e3) : FL.past[c] + e, H = F > 0.3 ? F : FL.last[c]; pool = smooth(-1, 4, past) * (1 - smooth(13, 30, past)) * smooth(0.7, 2.4, H); lip = 1 - smooth(1, 13, F > 0.3 ? Math.max(0, -e) + (t > 0.5 ? 1e3 : 0) : FL.next[c] - e);
      }
      l = Math.max(still ?? -1e9, Math.min(l, i ? pl : cap)); pool *= Math.max(g, 0.45); const hw = lerp(aw, bw, t) * (1 + 0.55 * pool - 0.3 * g * lip) * (1 + g * (0.36 * gnoise(w[0] / 41, w[1] / 41, 192) + 0.2 * gnoise(w[0] / 13, w[1] / 13, 193)));
      if (i) { if (A >= STREAM_A) { const s = stem[now]; let a = run_.get(s); if (!a) run_.set(s, a = []); a.push(end); } if (end + SEG > all.length) { const b = work(Float64Array, all.length * 2); b.set(all); all = b; } const a = all, q = end; end += SEG; a[q] = px; a[q + 1] = pz; a[q + 2] = pl; a[q + 3] = pw; a[q + 4] = w[0]; a[q + 5] = w[1]; a[q + 6] = l; a[q + 7] = hw; a[q + 8] = 0; a[q + 9] = A; a[q + 10] = pg; a[q + 11] = g; a[q + 12] = pp; a[q + 13] = pool; }
      px = w[0]; pz = w[1]; pl = l; pw = hw; pg = g; pp = pool;
    }
    return pl;
  };
  // where a stream meets a lake its bed is carried on, past whatever bar lies at the shore, to open water: the way there
  // is the shortest through the lake's own cells to one with the lake on every side
  const open = c => { for (let d = 0; d < 8; d++) if (lake[c + DX[d] + DZ[d] * N] !== lake[c]) return false; return true; };
  const toOpen = c => { const from = new Map([[c, -1]]), Q = [c]; let e = c; for (let q = 0; q < Q.length && q < 400; q++) { e = Q[q]; if (open(e)) break; for (let d = 0; d < 8; d++) { const b = e + DX[d] + DZ[d] * N; if (lake[b] === lake[c] && !from.has(b)) { from.set(b, e); Q.push(b); } } } const way = []; for (; e >= 0; e = from.get(e)) way.unshift(e); return way; };
  const ends = work(Float32Array, n).fill(1e9);
  // which stream each cell belongs to, named for the highest cell of it, and for each stream that runs into another the cell where it does
  const stem = work(Int32Array, n).fill(-1), joins = new Map(); for (let q = cells.length - 1; q >= 0; q--) { const c = cells[q], r = rcv[c]; if (stem[c] < 0) stem[c] = c; if (live[r]) { if (main[r] === c) stem[r] = stem[c]; else joins.set(stem[c], r); } }
  for (let q = cells.length - 1; q >= 0; q--) {               // from the sources down
    const c = now = cells[q], r = rcv[c], d = main[c], hc = wide(c), hr = sink[r] ? hc * 1.15 : live[r] ? wide(r) : halfWidth(area[r]), gc = gorge[c], gr = (gc + gorge[r]) / 2;
    const source = area[c] >= STREAM_A && !leaves[c] && (d < 0 || area[d] < STREAM_A), n0 = end;
    let bx = (X[c] + X[r]) / 2, bz = (Z[c] + Z[r]) / 2, bl = (FL.go[c] + FL.come[r]) / 2, bw = (hc + hr) / 2;
    if (sink[r] || !live[r]) { bx = X[r]; bz = Z[r]; bl = L[r] || FL.go[c]; }
    if (d < 0) ends[c] = curve(X[c], Z[c], L[c], source ? 0.05 : hc * 0.4, (X[c] + bx) / 2, (Z[c] + bz) / 2, bx, bz, bl, hc, area[c], 3, lake[r] >= 0 ? LV(r) : undefined);
    else ends[c] = curve((X[c] + X[d]) / 2, (Z[c] + Z[d]) / 2, leaves[c] ? (L[c] + L[d]) / 2 : (FL.come[c] + FL.go[d]) / 2, source ? 0.05 : (hc + wide(d)) / 2, X[c], Z[c], bx, bz, bl, bw, area[c], source ? 7 : 4, lake[r] >= 0 ? LV(r) : undefined, (gc + gorge[d]) / 2, gr, leaves[c] ? 1e9 : ends[d], c);
    const reach = (w, x, z, l, hw, out) => { for (let i = 1; i < w.length; i++) { const u = X[w[i]], v = Z[w[i]], k = Math.min(hw * 1.5, hw + 1.2); if (out) curve(u, v, l, k, (u + x) / 2, (v + z) / 2, x, z, l, i === 1 ? hw : k, area[c], 3); else curve(x, z, l, i === 1 ? hw : k, (u + x) / 2, (v + z) / 2, u, v, l, k, area[c], 3); x = u; z = v; } };
    if (area[c] >= STREAM_A && !sink[r] && lake[r] >= 0) reach(toOpen(r), bx, bz, LV(r), bw, false);
    if (area[c] >= STREAM_A && leaves[c]) { const m = main[c], x = (X[c] + X[m]) / 2, z = (Z[c] + Z[m]) / 2; reach([c, ...toOpen(m)], x, z, LV(m) - 0.015, hc, true); }
    // a stream rises as a trickle; the place is kept, so that rocks and plants can be set about it
    if (source && end > n0 && inTile((all[n0] + all[n0 + 4]) / 2, (all[n0 + 1] + all[n0 + 5]) / 2)) { const l = Math.hypot(all[n0 + 4] - all[n0], all[n0 + 5] - all[n0 + 1]) + 1e-6; if (all[n0 + 3] < 0.2) springs.push(all[n0], all[n0 + 1], all[n0 + 2], (all[n0 + 4] - all[n0]) / l, (all[n0 + 5] - all[n0 + 1]) / l); }
    if (live[r] && main[r] !== c) {                       // a tributary runs on from the middle of its last cell into the main stream's curve
      const rr = rcv[r], m = main[r], jx = (X[m] + 6 * X[r] + X[rr]) / 8, jz = (Z[m] + 6 * Z[r] + Z[rr]) / 8;
      curve(bx, bz, bl, hc, (bx + jx) / 2, (bz + jz) / 2, jx, jz, FL.go[r], hc, area[c], 2, undefined, gr, (gorge[m] + 2 * gorge[r] + gorge[rr]) / 4, ends[c]);
    }
  }
  /* a stream falls into the one it joins where it comes to the edge of its channel, and goes on to the meeting of the two at the
     level of the larger: the ground between them has been cut away, and there is nothing there to carry it any higher. The pieces that lie wholly within the larger channel are left out */
  const within = new Set();
  for (const [s, r] of joins) {
    const a = run_.get(s), b = run_.get(stem[r]); if (!a || !b) continue; const z_ = a[a.length - 1], ex = all[z_ + 4], ez = all[z_ + 5], by = b.filter(q => Math.hypot(all[q] - ex, all[q + 1] - ez) < 90); let low = 1e9, was = false;
    for (const q of a) {
      if (low > 1e8 && Math.hypot(all[q + 4] - ex, all[q + 5] - ez) > 60) continue; all[q + 2] = Math.min(all[q + 2], low); const x = all[q + 4], z = all[q + 5], l = all[q + 6], hw = all[q + 7]; let near = 1e9, to = l;
      for (const k of by) { const dx = all[k + 4] - all[k], dz = all[k + 5] - all[k + 1], t = clamp(((x - all[k]) * dx + (z - all[k + 1]) * dz) / (dx * dx + dz * dz + 1e-9), 0, 1), d = Math.hypot(x - all[k] - dx * t, z - all[k + 1] - dz * t) - lerp(all[k + 3], all[k + 7], t); if (d < near) { near = d; to = lerp(all[k + 2], all[k + 6], t); } }
      if (near < hw + 0.3 + clamp(0.2 * (l - to), 0, 1.4)) low = Math.min(low, to); all[q + 6] = Math.min(l, low); const is = near < -0.3 * hw - 0.3; if (is && was) within.add(q); was = is;
    }
  }
  let ours = 0; for (let q = 0; q < end; q += SEG) if (!within.has(q) && inTile((all[q] + all[q + 4]) / 2, (all[q + 1] + all[q + 5]) / 2)) { all.copyWithin(ours, q, q + SEG); ours += SEG; }   // those of this tile are moved up to the front

  // the large rivers
  const large = [];
  const k0 = Math.floor((tz * TILE - 2600) / RS), k1 = Math.ceil(((tz + 1) * TILE + 2600) / RS), T0 = Math.floor((tx * TILE - 400) / 7) * 7;
  for (let k = k0; k <= k1; k++) for (let t = T0; t < (tx + 1) * TILE + 400; t += 7) {
    const a = put(...riverAt(k, t)), b = put(...riverAt(k, t + 7)); if (!inTile((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) continue;
    const p = put(...riverAt(k, t - 14)), q = put(...riverAt(k, t + 21)), ux = a[0] - p[0], uz = a[1] - p[1], vx = q[0] - b[0], vz = q[1] - b[1];
    const bend = clamp((ux * vz - uz * vx) / (Math.hypot(ux, uz) * Math.hypot(vx, vz) + 1e-6) * 1.9, -1, 1);
    large.push(a[0], a[1], baseLevel(t), riverHalfWidth(k, t), b[0], b[1], baseLevel(t + 7), riverHalfWidth(k, t + 7), bend, 9e7, 0, 0, 0, 0);
  }

  const segs = new Float64Array(ours + large.length); segs.set(all.subarray(0, ours)); segs.set(large, ours);
  const G = new Float32Array(GN * GN), W = new Float32Array(GN * GN), o = APRON / CELL - MARGIN;
  // wetness: the area drained against the slope
  const wetAt = c => { const gx = (h[c + 1] - h[c - 1]) / 32, gz = (h[c + N] - h[c - N]) / 32; return clamp((Math.log(area[c] / CELL / (Math.hypot(gx, gz) + 0.02)) - 4.5) / 8, 0, 1); };
  // the cliffs stand back from the streams and the paths
  const way = makePaths(s, tx, tz, live, gorge, crag, (x, z) => unbend(...sway(x, z))), off = work(Float32Array, GN * GN).fill(1), C = new Uint8Array(GN * GN);
  const clear = (x, z, a, b) => { const u = (x - TAB.x) / CELL, v = (z - TAB.z) / CELL, r = Math.ceil(b / CELL); for (let q = Math.max(0, Math.ceil(v - r)); q <= Math.min(GN - 1, v + r); q++) for (let p = Math.max(0, Math.ceil(u - r)); p <= Math.min(GN - 1, u + r); p++) { const k = q * GN + p, d = smooth(a, b, Math.hypot(p - u, q - v) * CELL); if (d < off[k]) off[k] = d; } };
  for (const c of cells) if (area[c] >= STREAM_A) { const w = unbend(...wind(X[c], Z[c], gorge[c])); clear(w[0], w[1], 15 + 4 * wide(c), 44 + 4 * wide(c)); }
  for (let q = 0; q < way.length; q += PSEG) clear(way[q], way[q + 1], 13, 34);
  // the lakes: the level of the water at the points in and about each, and how near a point is to it, 1 in the water to 0 at five cells
  const K = lakes.length ? new Float32Array(GN * GN).fill(-1e9) : null, E = K && new Float32Array(GN * GN);
  for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) {
    const g = j * GN + i, m_ = unsway(TAB.x + i * CELL + TAB.v[g * 2], TAB.z + j * CELL + TAB.v[g * 2 + 1]), u = (m_[0] - x0) / CELL, v = (m_[1] - z0) / CELL, a = Math.floor(u), b = Math.floor(v), p = u - a, q = v - b, c = b * N + a;
    G[g] = spline(h, N, u, v); W[g] = (wetAt(c) * (1 - p) + wetAt(c + 1) * p) * (1 - q) + (wetAt(c + N) * (1 - p) + wetAt(c + N + 1) * p) * q;
    C[g] = Math.round(255 * off[g] * ((crag[c] * (1 - p) + crag[c + 1] * p) * (1 - q) + (crag[c + N] * (1 - p) + crag[c + N + 1] * p) * q));
    if (K) { let best = 5; for (let m = -5; m <= 5; m++) for (let l = -5; l <= 5; l++) { const e = c + l + m * N; if (lake[e] < 0) continue; const d = Math.max(0, Math.hypot(l - p, m - q) - 0.6); if (d < best) { best = d; K[g] = LV(e); } } E[g] = 1 - best / 5; C[g] *= 1 - smooth(0, 0.3, E[g]); }
  }
  return { tx, tz, lakes: K, shore: E, isles: K && islands(E, K, TAB.x, TAB.z, segs), h: G, wet: W, crag: C, segs, springs: new Float64Array(springs), paths: new Float64Array(way) };
}

/* ---------- paths ----------
   Paths join points scattered about 560 m apart. Each takes the easiest way between its ends over the tile's ground:
   it goes round steep slopes, crosses a stream where it is small and does not cross a large river. Which points are
   joined is settled by formula alone, the same in every tile, so that no path ends: a link that would cross a large river
   is not made, and a point left with fewer than two links takes the next of its others until it has two. */
const PS = 560;
export function pathNode(i, j) { return [(i + 0.5 + (hash(i, j, 170) - 0.5) * 0.74) * PS, (j + 0.5 + (hash(i, j, 171) - 0.5) * 0.74) * PS]; }
const LINK = [[1, 0], [0, 1], [1, 1]];                    // the links a point makes to the east, the south and the south-east
const crossings = (ax, az, bx, bz, cx, cz, dx, dz) => { const d = (bx - ax) * (dz - cz) - (bz - az) * (dx - cx); if (!d) return 0; const t = ((cx - ax) * (dz - cz) - (cz - az) * (dx - cx)) / d, u = ((cx - ax) * (bz - az) - (cz - az) * (bx - ax)) / d; return t >= 0 && t < 1 && u >= 0 && u < 1 ? 1 : 0; };
const fords = new Map();
function overRiver(i, j, e) {                             // whether link e of point (i, j) has a large river between its ends
  const key = i + ',' + j + ',' + e; let r = fords.get(key); if (r !== undefined) return r;
  const a = [...bend(...pathNode(i, j))], b = [...bend(...pathNode(i + LINK[e][0], j + LINK[e][1]))], k0 = Math.floor((Math.min(a[1], b[1]) - 2700) / RS), k1 = Math.ceil((Math.max(a[1], b[1]) + 2700) / RS);
  let n = 0; for (let k = k0; k <= k1; k++) { let p = riverAt(k, Math.min(a[0], b[0]) - 400); for (let t = Math.min(a[0], b[0]) - 393; t < Math.max(a[0], b[0]) + 400; t += 7) { const q = riverAt(k, t); n += crossings(a[0], a[1], b[0], b[1], p[0], p[1], q[0], q[1]); p = q; } }
  r = n % 2 === 1; if (fords.size > 20000) fords.clear(); fords.set(key, r); return r;
}
const planned = (i, j, e) => !overRiver(i, j, e) && hash(i, j, 172 + e) <= (e === 2 ? 0.24 : 0.74);
// the six links of a point: [i, j, e] of each, as the point at its western, northern or north-western end names it
const linksOf = (i, j) => [[i, j, 0], [i, j, 1], [i, j, 2], [i - 1, j, 0], [i, j - 1, 1], [i - 1, j - 1, 2]];
function wants(i, j, l) {                                 // whether point (i, j) takes link l to make up its two
  const all = linksOf(i, j); let have = 0; for (const m of all) have += planned(...m); if (have >= 2) return false;
  const spare = all.filter(m => !planned(...m) && !overRiver(...m)).sort((m, n) => hash(...m.slice(0, 2), 190 + m[2]) - hash(...n.slice(0, 2), 190 + n[2])).slice(0, 2 - have);
  return spare.some(m => m[0] === l[0] && m[1] === l[1] && m[2] === l[2]);
}
export const linked = (i, j, e) => !overRiver(i, j, e) && (planned(i, j, e) || wants(i, j, [i, j, e]) || wants(i + LINK[e][0], j + LINK[e][1], [i, j, e]));
function makePaths(s, tx, tz, live, gorge, crag, unbend) {
  const { N, h, x0, z0, area, sink } = s, out = [], n = N * N, cost = work(Float32Array, n).fill(1e9), from = work(Int32Array, n), seen = work(Uint8Array, n), heap = new Heap(n * 6), touched = [];
  const i0 = Math.floor(tx * TILE / PS) - 1, i1 = Math.ceil((tx + 1) * TILE / PS), j0 = Math.floor(tz * TILE / PS) - 1, j1 = Math.ceil((tz + 1) * TILE / PS);
  const cellOf = p => Math.round((p[1] - z0) / CELL) * N + Math.round((p[0] - x0) / CELL);
  const wetAt = c => { if (sink[c] || s.lake[c] >= 0) return 3; for (let d = 0; d < 8; d++) { const b = c + DX[d] + DZ[d] * N; if (sink[b] || s.lake[b] >= 0) return 3; } return 0; };
  // what it costs to enter a cell: whether it is wet, by how much its slope and its noise multiply the way, and what a cliff or a stream adds
  const known = work(Uint8Array, n), M1 = work(Float32Array, n), M2 = work(Float32Array, n), add = work(Float32Array, n);
  const look = q => { if (wetAt(q)) return known[q] = 2; M1[q] = 1 + (Math.abs(h[q + 1] - h[q - 1]) + Math.abs(h[q + N] - h[q - N])) / CELL * 0.5; add[q] = 12 * crag[q] + (live[q] ? area[q] > STREAM_A ? 5 + 9 * Math.min(2, area[q] / 2e6) + 40 * gorge[q] : 0.8 : 0); M2[q] = 1 + 0.7 * gnoise(q % N / 5 + x0 / 80, ((q / N) | 0) / 5 + z0 / 80, 175); return known[q] = 1; };   /* round a cliff, and over a gorge only where there is no other way */
  const dry = c => { const ci = c % N, cj = (c / N) | 0; for (let r = 1; r < 40; r++) { let best = -1, bd = 1e9; for (let v = -r; v <= r; v++) for (let u = -r; u <= r; u++) { if (Math.max(Math.abs(u), Math.abs(v)) !== r) continue; const q = c + u + v * N, d = u * u + v * v; if (ci + u < 3 || cj + v < 3 || ci + u > N - 4 || cj + v > N - 4) continue; if (d < bd && !wetAt(q)) { bd = d; best = q; } } if (best >= 0) return best; } return -1; };
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) for (let e = 0; e < 3; e++) {
    let a = pathNode(i, j), b = pathNode(i + (e !== 1), j + (e !== 0)); const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
    if (mx < tx * TILE || mx >= (tx + 1) * TILE || mz < tz * TILE || mz >= (tz + 1) * TILE || !linked(i, j, e)) continue;
    let A = cellOf(bend(...a)), B = cellOf(bend(...b)); if (A < 0 || B < 0 || A >= n || B >= n) continue;
    if (wetAt(A)) { A = dry(A); a = unbend(x0 + (A % N) * CELL, z0 + ((A / N) | 0) * CELL); } if (wetAt(B)) { B = dry(B); b = unbend(x0 + (B % N) * CELL, z0 + ((B / N) | 0) * CELL); }   // a point in water is met at the nearest dry ground
    if (A < 0 || B < 0) continue;
    const bi = B % N, bj = (B / N) | 0; for (const c of touched) { cost[c] = 1e9; seen[c] = 0; } touched.length = 0; heap.n = 0;
    cost[A] = 0; heap.push(0, A); touched.push(A); let found = false, guard = 0;
    while (heap.n && guard++ < 400000 && heap.n < n * 6 - 9) {
      const c = heap.pop(); if (seen[c]) continue; seen[c] = 1; if (c === B) { found = true; break; }
      const ci = c % N, cj = (c / N) | 0; if (ci < 3 || cj < 3 || ci > N - 4 || cj > N - 4) continue;
      for (let d = 0; d < 8; d++) {
        const q = c + DX[d] + DZ[d] * N; if (seen[q] || (known[q] || look(q)) === 2) continue;
        const sl = Math.abs(h[q] - h[c]) / (DL[d] * CELL); let w = DL[d] * (1 + 34 * sl * sl + 130 * Math.max(0, sl - 0.2) * sl);
        w = (w * M1[q] + add[q]) * M2[q];
        const v = cost[c] + w; if (v < cost[q]) { if (cost[q] > 1e8) touched.push(q); cost[q] = v; from[q] = c; heap.push(v + 0.75 * Math.hypot(q % N - bi, ((q / N) | 0) - bj), q); }
      }
    }
    if (!found) continue;
    let pts = []; for (let c = B; c !== A; c = from[c]) pts.push(unbend(x0 + (c % N) * CELL, z0 + ((c / N) | 0) * CELL)); pts.push(a); pts[0] = b; pts.reverse();
    for (let it = 0; it < 5; it++) pts = pts.map((p, q) => q && q < pts.length - 1 ? [(pts[q - 1][0] + 2 * p[0] + pts[q + 1][0]) / 4, (pts[q - 1][1] + 2 * p[1] + pts[q + 1][1]) / 4] : p);
    for (let it = 0; it < 2; it++) { const r = [pts[0]]; for (let q = 0; q < pts.length - 1; q++) { const p = pts[q], w = pts[q + 1]; r.push([p[0] * 0.75 + w[0] * 0.25, p[1] * 0.75 + w[1] * 0.25], [p[0] * 0.25 + w[0] * 0.75, p[1] * 0.25 + w[1] * 0.75]); } r.push(pts[pts.length - 1]); pts = r; }
    pts = pts.map(([x, z]) => [x + 2.6 * gnoise(x / 17, z / 17, 176), z + 2.6 * gnoise(x / 17, z / 17, 177)]);
    const hw = 0.34 + 0.3 * hash(i, j, 178 + e), wear = 0.55 + 0.45 * hash(i, j, 181 + e);
    for (let q = 1; q < pts.length; q++) out.push(pts[q - 1][0], pts[q - 1][1], pts[q][0], pts[q][1], hw, wear);
  }
  return out;
}
