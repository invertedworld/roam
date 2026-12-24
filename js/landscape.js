/* The ground as it is drawn and walked on: a tile's valleys with the streams cut into them, and the small forms that
   weather leaves behind: gullies, river cliffs and gravel bars, outcrops, landslips and peat hags. It also says what
   grows where. Runs in the workers. */
import { clamp, lerp, smooth, hash, hashi, gnoise, fbm, rng } from './util.js';
import { TILE, CELL, MARGIN, GN, SEG, PSEG, STREAM_A, baseLevel, mountain, spline } from './landform.js';

const tiles = new Map();
export const tileKey = (i, j) => i + ',' + j;
export const addTile = t => tiles.set(tileKey(t.tx, t.tz), t);
export const dropTile = k => tiles.delete(k);

// the valleys: tiles are blended over the strip they share
const D = [0, 0], BL = 150;
const block = (v, k) => { if (k <= 0) return v; const n = Math.floor(v); return n + lerp(v - n, smooth(0.28, 0.72, v - n), k); };   // a smooth number made to go by steps, as jointed rock breaks; k: how far, less where the points lie too wide apart to carry the corners
export const V = { h: 0, gx: 0, gz: 0, wet: 0, crag: 0 };
// the lake at a point: its level, and how near the point is to it, 1 in the water to 0 some eighty metres off
const LK = { level: -1e9, near: 0 };
function lakeAt(x, z) {
  const i = Math.floor(x / TILE), j = Math.floor(z / TILE), t = tiles.get(tileKey(i, j)); LK.near = 0; if (!t || !t.lakes) return 0; const u = (x - i * TILE) / CELL + MARGIN, v = (z - j * TILE) / CELL + MARGIN, a = Math.floor(u), b = Math.floor(v), p = u - a, q = v - b, c = b * GN + a, E = t.shore, K = t.lakes;
  LK.near = (E[c] * (1 - p) + E[c + 1] * p) * (1 - q) + (E[c + GN] * (1 - p) + E[c + GN + 1] * p) * q; LK.level = Math.max(K[c], K[c + 1], K[c + GN], K[c + GN + 1]); return LK.near;
}
// the bank that holds a lake in: the height below which the ground round it never falls, level where the drawn water ends
// and sloping away on both sides. The stream that leaves the lake keeps to it too, and so goes out at the lake's own level
export const lakeNear = (x, z) => lakeAt(x, z);
function sill(x, z) { const n = lakeAt(x, z); return n < 0.02 || LK.level < -1e8 ? -1e9 : LK.level - (n > 0.74 ? (n - 0.74) * 26 : n < 0.4 ? (0.4 - n) * 34 : 0); }
function valley(x, z) {
  const i = Math.floor(x / TILE), j = Math.floor(z / TILE), fx = x - i * TILE, fz = z - j * TILE; let sw = 0; V.h = V.gx = V.gz = V.wet = V.crag = 0;
  const wx = t => t === 0 ? Math.min(smooth(-BL, BL, fx), smooth(-BL, BL, TILE - fx)) : t < 0 ? 1 - smooth(-BL, BL, fx) : 1 - smooth(-BL, BL, TILE - fx);
  const wz = t => t === 0 ? Math.min(smooth(-BL, BL, fz), smooth(-BL, BL, TILE - fz)) : t < 0 ? 1 - smooth(-BL, BL, fz) : 1 - smooth(-BL, BL, TILE - fz);
  for (let b = fz < BL ? -1 : 0; b <= (fz > TILE - BL ? 1 : 0); b++) for (let a = fx < BL ? -1 : 0; a <= (fx > TILE - BL ? 1 : 0); a++) {
    const w = wx(a) * wz(b); if (w <= 0) continue; const t = tiles.get(tileKey(i + a, j + b)); if (!t) continue;
    const u = (fx - a * TILE) / CELL + MARGIN, v = (fz - b * TILE) / CELL + MARGIN, c = Math.floor(v) * GN + Math.floor(u);
    V.h += w * spline(t.h, GN, u, v, D); V.gx += w * D[0] / CELL; V.gz += w * D[1] / CELL;
    const p = u % 1, q = v % 1; V.wet += w * ((t.wet[c] * (1 - p) + t.wet[c + 1] * p) * (1 - q) + (t.wet[c + GN] * (1 - p) + t.wet[c + GN + 1] * p) * q); V.crag += w / 255 * ((t.crag[c] * (1 - p) + t.crag[c + 1] * p) * (1 - q) + (t.crag[c + GN] * (1 - p) + t.crag[c + GN + 1] * p) * q); sw += w;
  }
  if (sw > 0) { V.h /= sw; V.gx /= sw; V.gz /= sw; V.wet /= sw; V.crag /= sw; }
}

// where two tiles are blended the ground is neither's own, and a stream keeps its depth below what it has become
function streamLevel(t, x, z, level) {
  const s = sill(x, z); if (s > level && s - level < 14) return s - 0.015;
  const fx = x - t.tx * TILE, fz = z - t.tz * TILE; if (fx > BL && fz > BL && fx < TILE - BL && fz < TILE - BL) return level;
  valley(x, z); return level + V.h - spline(t.h, GN, clamp(fx / CELL + MARGIN, 1, GN - 3), clamp(fz / CELL + MARGIN, 1, GN - 3));
}

const RIM = [];   // the pieces of stream whose bed or bank a point lies in: piece, place along it, distance from its middle
const SURF = { level: 0, i: 0, pool: 0 }, BROKEN = { part: 0, by: 0 }, NEAR = { i: 0, t: 0 }, LAND = {};
const ragged = (g, hw, area) => area > 5e7 ? 0 : Math.max(smooth(0, 0.25, g), smooth(0.9, 1.8, hw));   // how far the lips of a stream's falls run aslant

/* ---------- a region: the streams and paths near a piece of ground, sorted into bins ---------- */
export class Region {
  constructor(x0, z0, size, cell) {
    this.x0 = x0; this.z0 = z0; this.cell = cell; const bin = this.bin = Math.max(8, size / 40), B = this.B = Math.ceil(size / bin) + 2; this.bins = new Array(B * B);
    const S = this.S = [], P = this.P = [], pad = 24, inc = (a, b, r) => Math.max(a, b) > 0 && r;
    for (let j = Math.floor((z0 - 900) / TILE); j <= Math.floor((z0 + size + 900) / TILE); j++) for (let i = Math.floor((x0 - 900) / TILE); i <= Math.floor((x0 + size + 900) / TILE); i++) {
      const t = tiles.get(tileKey(i, j)); if (!t) continue; const s = t.segs, p = t.paths;
      if (cell <= 64) for (let q = 0; q < s.length; q += SEG) {
        const hw = Math.max(s[q + 3], s[q + 7]); if (hw < cell * 0.12 || (cell >= 8 && hw < 1.1)) continue;
        const gg = Math.max(s[q + 10], s[q + 11]), r = pad + hw + 18 * gg; if (Math.max(s[q], s[q + 4]) < x0 - r || Math.min(s[q], s[q + 4]) > x0 + size + r || Math.max(s[q + 1], s[q + 5]) < z0 - r || Math.min(s[q + 1], s[q + 5]) > z0 + size + r) continue;
        this.put(S.length, s[q], s[q + 1], s[q + 4], s[q + 5], Math.max(hw, cell * 0.7) * 1.5 + (hw > 6 && !gg ? 18 : 5 + hw * 2) + 16 * gg, 0); const at = S.length; for (let e = 0; e < SEG; e++) S.push(s[q + e]); if (s[q + 9] < 5e7) { S[at + 2] = streamLevel(t, s[q], s[q + 1], s[q + 2]); S[at + 6] = streamLevel(t, s[q + 4], s[q + 5], s[q + 6]); }
      }
      if (cell <= 8) for (let q = 0; q < p.length; q += PSEG) {
        if (Math.max(p[q], p[q + 2]) < x0 - 4 || Math.min(p[q], p[q + 2]) > x0 + size + 4 || Math.max(p[q + 1], p[q + 3]) < z0 - 4 || Math.min(p[q + 1], p[q + 3]) > z0 + size + 4) continue;
        this.put(P.length, p[q], p[q + 1], p[q + 2], p[q + 3], Math.max(2.4, cell * 1.4), 1); for (let e = 0; e < PSEG; e++) P.push(p[q + e]);
      }
    }
  }
  put(id, ax, az, bx, bz, r, kind) {
    const { bin, B, x0, z0, bins } = this, f = v => clamp(Math.floor(v / bin) + 1, 0, B - 1);
    for (let j = f(Math.min(az, bz) - r - z0); j <= f(Math.max(az, bz) + r - z0); j++) for (let i = f(Math.min(ax, bx) - r - x0); i <= f(Math.max(ax, bx) + r - x0); i++) (bins[j * B + i] ||= [[], []])[kind].push(id);
  }
  /* A stream does not go over its ledges in a line ruled from bank to bank. The level of the water at a point is that of its
     course a little way above or below, by an amount that varies from place to place, so that the lip of a fall runs in
     curves and points, and part of it breaks down over a slope. The bed and the drawn water both take their level from here.
     i the piece of stream the point lies by, k how strongly; gives the level, the fall and the pool there in SURF. */
  surf(x, z, i, t, k, v) {
    const S = this.S, hw = lerp(S[i + 3], S[i + 7], t); return this.level(i, t, this.lip(x, z, k * Math.min(1, 0.25 + hw / 5), v * v < 1 ? (1 - v * v) * hw : 0) + k * (0.55 + 0.5 * Math.min(this.cell, 2)), true);   /* the rock stands a little way back behind the falling water */
  }
  // how far along its course the level at a point is taken from; arc: how far the middle of the lip has been worn back beyond its ends, before the chance of the place
  lip(x, z, k, arc) { return k < 0.01 ? 0 : k * (5.2 * gnoise(x / 17, z / 17, 264) + 2.6 * gnoise(x / 7, z / 7, 265) + 0.8 * gnoise(x / 2.6, z / 2.6, 266)) + Math.min(1, k * 1.6) * arc * clamp(0.62 + 0.75 * gnoise(x / 37, z / 37, 275), 0.12, 1.05); }
  /* The level at a distance a along the course from a point t of piece i. In places the rock has given way sooner: there a share
     of the drop is taken some way above the rest, and the lip dips to a ledge or a slope. */
  level(i, t, a, broken) {
    const S = this.S; this.walk(i, t, a); if (!broken) return SURF; const lv = SURF.level, one = SURF.i, pool = SURF.pool, part = BROKEN.part; if (part < 0.02) return SURF;
    this.walk(i, t, a + BROKEN.by); SURF.level = lerp(lv, SURF.level, part); if (S[one + 2] - S[one + 6] > S[SURF.i + 2] - S[SURF.i + 6]) SURF.i = one; SURF.pool = pool; return SURF;
  }
  breaks(x, z, k) { BROKEN.part = k < 0.01 ? 0 : 0.75 * smooth(-0.12, 0.42, gnoise(x / 8.5, z / 8.5, 267) + 0.3 * gnoise(x / 3.1, z / 3.1, 268)); BROKEN.by = BROKEN.part < 0.02 ? 0 : k * (4.2 + 4 * gnoise(x / 12, z / 12, 269)); }
  walk(i, t, a) {
    const S = this.S, C = this.chain ||= this.link(), n = i / SEG; let q = n, s = t * C.len[q] + a; while (s > C.len[q] && C.next[q] >= 0) { s -= C.len[q]; q = C.next[q]; } while (s < 0 && C.prev[q] >= 0) { q = C.prev[q]; s += C.len[q]; }
    const e = q * SEG, u = clamp(s / C.len[q], 0, 1); SURF.level = lerp(S[e + 2], S[e + 6], u); SURF.i = e; SURF.pool = lerp(S[e + 12], S[e + 13], u);
  }
  // the point of the course nearest to (x, z), among those within reach of piece i: on the inside of a bend it is not the one straight across from it
  beside(i, x, z, reach) {
    const S = this.S, C = this.chain ||= this.link(); let best = 1e9; const n = i / SEG, look = q => { const e = q * SEG, ex = S[e + 4] - S[e], ez = S[e + 5] - S[e + 1], t = clamp(((x - S[e]) * ex + (z - S[e + 1]) * ez) / (ex * ex + ez * ez + 1e-9), 0, 1), hw = lerp(S[e + 3], S[e + 7], t), d = (Math.hypot(x - S[e] - ex * t, z - S[e + 1] - ez * t) - hw) / (hw + 1); if (d < best) { best = d; NEAR.i = e; NEAR.t = t; } };
    look(n); for (const to of [C.next, C.prev]) for (let q = to[n], w = 0; q >= 0 && w < reach; w += C.len[q], q = to[q]) look(q); return NEAR;
  }
  // whether the stream comes from piece i to piece j within a certain distance
  leads(i, j, reach) { const C = this.chain ||= this.link(); for (let q = C.next[i / SEG], w = 0, to = j / SEG; q >= 0 && w < reach; w += C.len[q], q = C.next[q]) if (q === to) return true; return false; }
  // whether two pieces are of one stream: the one is come to from the other along its course
  same(i, j, reach) {
    if (i === j) return true; const C = this.chain ||= this.link(), to = j / SEG; for (const way of [C.next, C.prev]) for (let q = way[i / SEG], w = 0; q >= 0 && w < reach; w += C.len[q], q = way[q]) if (q === to) return true; return false;
  }
  /* the height of the ground as it is drawn close by: the triangles between points half a metre apart, which pass over a ridge or a cleft that is narrower */
  land(x, z) {
    const u = x * 2, v = z * 2, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, C = this.lands ||= new Map(), H = (i, j) => { const k = i * 67108864 + j; let h = C.get(k); if (h === undefined) C.set(k, h = this.at(i / 2, j / 2, LAND).h); return h; }, p = H(i + 1, j), q = H(i, j + 1);
    if (a + b < 1) { const h = H(i, j); return h + a * (p - h) + b * (q - h); } const h = H(i + 1, j + 1); return h + (1 - a) * (q - h) + (1 - b) * (p - h);
  }
  // which piece follows which: each runs on into the one that begins where it ends, and comes from the largest that ends where it begins
  link() {
    const S = this.S, n = S.length / SEG, len = new Float64Array(n), next = new Int32Array(n).fill(-1), prev = new Int32Array(n).fill(-1), from = new Map(), into = new Map(), key = (x, z) => Math.round(x * 20) + ',' + Math.round(z * 20);
    for (let q = 0; q < n; q++) { const e = q * SEG; len[q] = Math.hypot(S[e + 4] - S[e], S[e + 5] - S[e + 1]) + 1e-6; if (S[e + 9] < STREAM_A || S[e + 9] > 5e7) continue; const a = key(S[e], S[e + 1]), b = key(S[e + 4], S[e + 5]), f = from.get(a), g = into.get(b); if (f === undefined || S[f * SEG + 9] < S[e + 9]) from.set(a, q); if (g === undefined || S[g * SEG + 9] < S[e + 9]) into.set(b, q); }
    for (let q = 0; q < n; q++) { const e = q * SEG; if (S[e + 9] < STREAM_A || S[e + 9] > 5e7) continue; const f = from.get(key(S[e + 4], S[e + 5])), g = into.get(key(S[e], S[e + 1])); if (f !== undefined && f !== q) next[q] = f; if (g !== undefined && g !== q) prev[q] = g; }
    return { len, next, prev };
  }
  find(s) { this.index ||= (() => { const m = new Map(), S = this.S; for (let e = 0; e < S.length; e += SEG) m.set(S[e] + ',' + S[e + 1] + ',' + S[e + 4], e); return m; })(); return this.index.get(s[0] + ',' + s[1] + ',' + s[4]) ?? -1; }
  /* The ground at a point. o.h its height; o.wood, moor, rock, wet, path, gravel, bare, rough what covers it, 0 to 1;
     o.crag the rock of a cliff or a gorge's wall, o.foot the fallen stone beneath a cliff, o.gorge how far the stream lies in a gorge;
     o.q the distance outside the nearest stream's edge (negative in the water), o.sw its half width, o.level its water. */
  at(x, z, o) {
    valley(x, z); const c = this.cell, H = V.h, slope = Math.hypot(V.gx, V.gz), rel = H - baseLevel(x), lk = lakeAt(x, z), lv = LK.level, crag = V.crag, calm = lk > 0 ? 1 - 0.85 * smooth(0, 0.5, lk) * (1 - smooth(1, 7, Math.abs(H - lv))) : 1; let wet = V.wet; if (lk > 0.3) wet = Math.max(wet, 0.8 * smooth(0.3, 0.6, lk) * (1 - smooth(0.5, 4, H - lv)));
    const n5 = fbm(x / 480, z / 480, 200, 3), n1 = gnoise(x / 95, z / 95, 204), reg = gnoise(x / 3100, z / 3100, 205);
    const alp = mountain(x, z) * smooth(150, 300, rel + 40 * n1);
    const moor = (1 - 0.6 * smooth(430, 640, rel + 50 * n1)) * smooth(112, 156, rel + 46 * n5 + 14 * n1) * (1 - 0.75 * smooth(0.34, 0.6, slope));
    const rough = smooth(26, 84, rel + 60 * gnoise(x / 260, z / 260, 206) + slope * 60) * (1 - moor);
    const flood = 1 - smooth(1.5, 7, rel);
    let w = 1.25 * n5 + 0.42 * n1 + 0.26 * reg + 0.42 * smooth(0.14, 0.42, slope) + 0.12 * wet - 0.45 * flood - 0.95 * smooth(128, 190, rel + 24 * n1) - 0.07;
    w -= 0.6 * smooth(0.45, 0.8, gnoise(x / 60, z / 60, 207)); const wood = smooth(0, 0.16, w);
    const bk = 1 - smooth(0.5, 1.8, c); let h = H, rock = 0, bare = 0, gravel = 0, wall = 0, foot = 0, gorge = 0, glen = 0;
    // folds and bumps too small for the valleys' grid; each fades out where the spacing of the points cannot carry it
    const f = l => 1 - smooth(l * 0.22, l * 0.5, c), dry = (1 - 0.85 * flood) * calm;
    if (c < 32) h += 2.2 * dry * gnoise(x / 74, z / 74, 210) * f(74);
    if (c < 12) h += 0.75 * dry * gnoise(x / 23, z / 23, 211) * f(23);
    if (c < 4) h += calm * (0.16 + 0.12 * moor) * gnoise(x / 6.1, z / 6.1, 212) * f(6.1);
    if (c < 1) h += (0.05 + 0.07 * moor + 0.05 * wood) * gnoise(x / 1.7, z / 1.7, 213);
    // outcrops: where a hard bed comes to the surface on a steep slope it stands out as a crag. The beds lie tilted, few of
    // them are hard, and each is broken along its length by gullies, so that no two crags are alike or run far
    if (c < 32 && slope > 0.2 && rel > 40) {
      const u = H + 0.055 * x - 0.034 * z + 30 * gnoise(x / 610, z / 610, 216), T = 46, rag = 7 * gnoise(x / 37, z / 37, 217) + 3 * gnoise(x / 13, z / 13, 218) + 1.2 * gnoise(x / 4.3, z / 4.3, 229), bed = (u + rag) / T, n = Math.floor(bed), t = bed - n, hard = hash(n, 7, 230);
      const part = gnoise(x / 170 + n * 5.3, z / 170, 214) + 0.42 * gnoise(x / 46 + n * 3.1, z / 46, 215), a = (1 - smooth(0, 0.3, crag)) * smooth(40, 90, rel) * smooth(0.26, 0.5, slope) * smooth(0.5 - 0.45 * alp, 0.78, hard) * smooth(0.12 - 0.12 * alp, 0.42, part);
      if (a > 0.01) { const m = 0.34 + 0.34 * hash(n, 8, 230), k = 0.1 + 0.1 * hash(n, 9, 230), up = smooth(m - k, m + k, t) - t; h += a * T * 0.4 * up * Math.sin(Math.PI * t) ** 0.5 * f(40); rock = a * smooth(m - k * 1.15, m - k * 0.5, t) * (1 - smooth(m + k * 0.6, m + k * 1.2, t)); gravel = 0.75 * a * smooth(0.05, 0.4, gnoise(x / 24, z / 24, 231) + 0.25) * (1 - smooth(m - k * 1.6, m - k * 0.9, t)) * smooth(0, 0.2, t); }
    }
    /* cliffs: the slope is gathered up into one steep face of broken rock, with gentler ground above and below it. The ragged
       edge of the bed throws out buttresses and lets in gullies, and narrow ledges run across the face */
    if (crag > 0.02 && c <= 32) {
      const T = 46, r1 = 1 - 2 * Math.abs(gnoise(x / 44, z / 44, 245)), r2 = block(3 * gnoise(x / 17, z / 17, 246), bk) / 3, r3 = block(2 * gnoise(x / 5.2, z / 5.2, 247), bk) / 2 * f(5.2), r4 = gnoise(x / 1.9, z / 1.9, 248) * f(1.9);
      const u = (H + 0.055 * x - 0.034 * z + 34 * gnoise(x / 540, z / 540, 249) + 7 * r1 * f(44) + 5 * r2 * f(17) + 1.7 * r3 * (1 - smooth(0.9, 2, c)) + 0.55 * r4) / T, n = Math.floor(u), t = u - n, part = gnoise(x / 260 + n * 4.7, z / 260, 250) + 0.3 * r1;
      const a = crag * (0.62 + 0.24 * hash(n, 11, 230)) * smooth(0.16, 0.34, hash(n, 12, 230)) * smooth(-0.35, 0.05, part);
      if (a > 0.01) {
        const m = 0.4 + 0.2 * hash(n, 13, 230), k0 = 0.066 + 0.035 * hash(n, 14, 230), k = Math.max(k0, 2.6 * c * slope / T), s = clamp((t - m + k) / (2 * k), 0, 1), w = 0.5 * r1 + 0.7 * r2 + 0.3 * r3, v = s * 5 + w, e = Math.floor(v), led = (e + smooth(0.42, 0.95, v - e) - w) / 5, up = lerp(s * s * (3 - 2 * s), clamp(led, 0, 1), 0.85 * smooth(0, 0.12, s) * (1 - smooth(0.88, 1, s)) * (1 - smooth(0.6, 2.4, c)));
        h += a * T * (up - t); wall = smooth(0.12, 0.4, a) * smooth(m - 1.25 * k, m - 0.85 * k, t) * (1 - smooth(m + 0.9 * k + 1.6 * c * slope / T, m + 1.35 * k + 2.4 * c * slope / T, t)); rock = Math.max(rock, wall);
/* scree: what falls from the face lies piled against it at the angle at which loose stone rests, in fans that spread
           from the gullies, their lower edge breaking up into the grass */
        const base = Math.max(0.12, m - k0), fan = 1 - smooth(-0.35, 0.65, r1 + 0.35 * r2), d = t / base, heap = smooth(0.12, 0.34, a) * (0.3 + 0.7 * fan), ragged_ = 0.42 * (gnoise(x / 13, z / 13, 251) + 0.5 * gnoise(x / 4.3, z / 4.3, 270));
        h += heap * (0.42 * base * T) * Math.min(1, d) ** 1.5 * (1 - smooth(base, base + 1.3 * k, t));   // (where it lies is settled by the cliff itself, not by how finely it is drawn, or its edge would jump from one piece of ground to the next)
        foot = smooth(0.12, 0.34, a) * smooth(0.06, 0.3, d + ragged_ - 0.35 * (1 - fan)) * (1 - smooth(base + 0.35 * k0, base + 1.1 * k0, t)); wall *= 1 - foot; rock = Math.max(rock * (1 - foot), 0.12 * foot); gravel = Math.max(gravel, foot);
      }
    }
    /* and on the steepest open ground near by, runs of it with no cliff above */
    if (crag > 0.05 && c <= 32) { const run = smooth(0.05, 0.4, crag) * smooth(0.46, 0.6, slope) * (1 - smooth(0.92, 1.12, slope)) * smooth(-0.04, 0.2, gnoise(x / 64, z / 64, 271) + 0.35 * gnoise(x / 15, z / 15, 272)) * (1 - wall); gravel = Math.max(gravel, 0.95 * run); rock = Math.max(rock, 0.12 * run); foot = Math.max(foot, 0.6 * run); }
    // the high faces of the mountains: bare rock in ribs and gullies, with scree lying wherever it is a little less steep
    if (alp > 0.01 && c < 64) {
      const n = gnoise(x / 140, z / 140, 232) + 0.5 * gnoise(x / 41, z / 41, 233), face = alp * smooth(0.7, 0.98, slope + 0.22 * n), rib = 1 - 2 * Math.abs(gnoise(x / 52 + 0.4 * n, z / 52, 234)), r2 = 1 - 2 * Math.abs(gnoise(x / 17, z / 17, 235));
      if (face > 0.01) { h += face * (6.5 * (rib - 0.5) * f(52) + 2.4 * (r2 - 0.5) * f(17) + 0.8 * gnoise(x / 4.7, z / 4.7, 236) * f(4.7)); rock = Math.max(rock, face * smooth(-0.15, 0.25, rib + 0.4 * r2 - 0.2)); gravel = Math.max(gravel, 0.8 * face * (1 - rock)); }
      const scree = alp * smooth(0.58, 0.72, slope + 0.1 * n) * smooth(-0.05, 0.3, gnoise(x / 75, z / 75, 237)); gravel = Math.max(gravel, 0.8 * scree * (1 - rock)); rock = Math.max(rock, 0.16 * scree);
      const top = alp * smooth(470, 640, rel + 70 * n) * smooth(0.1, 0.45, gnoise(x / 19, z / 19, 238) + 0.35 * gnoise(x / 6, z / 6, 239) + 0.2); gravel = Math.max(gravel, 0.7 * top * (1 - rock)); rock = Math.max(rock, 0.12 * top); if (c < 2) h += top * 0.22 * Math.max(0, gnoise(x / 2.3, z / 2.3, 240));
    }
    if (foot > 0.01) rock = lerp(rock, 0.12, Math.min(1, foot * 1.6) * (1 - wall));   // loose stone hides the rock beneath it
    // landslips on steep open ground: a scar of bare soil with its fallen earth below
    const slip = smooth(0.36, 0.5, slope) * smooth(0.56, 0.74, gnoise(x / 47, z / 47, 219) + 0.3 * gnoise(x / 11, z / 11, 220) + 0.16 * gnoise(x / 3.1, z / 3.1, 241)) * (1 - 0.7 * wood) * (1 - Math.min(1, rock + gravel)) * (1 - crag);
    if (slip > 0.01) { h -= 1.1 * slip * f(20); bare = Math.max(bare, slip * 0.75); }
    // peat hags: the flat tops of the moor, cut by the rain into banks and channels of bare peat
    const hagP = moor * (1 - smooth(0.08, 0.17, slope)) * smooth(0.05, 0.3, gnoise(x / 210, z / 210, 221));
    if (hagP > 0.01) {
      const u = x + 5 * gnoise(x / 16, z / 16, 222), v = z + 5 * gnoise(x / 16, z / 16, 223), r = Math.abs(gnoise(u / 19, v / 19, 224)), g = hagP * (1 - smooth(0.05, 0.13, r));
      h -= 0.95 * g * f(9); bare = Math.max(bare, g); wet = Math.min(1, wet + 0.5 * g);
    }
    if (lk > 0.02) { const s = sill(x, z) + 0.34 + 0.22 * gnoise(x / 7, z / 7, 244), d = s - h; if (d > -0.6) h = d > 0.6 ? s : h + (d + 0.6) ** 2 / 2.4; }
    // streams, gullies and the large rivers
    let falls = 0, pool_ = 0, flowX = 0, flowZ = 0; let q = 99, sw = 0, level = -1e9, area = 0, path = 0, by = -1; const { bin, B, bins, S, P } = this, b = bins[clamp(Math.floor((z - this.z0) / bin) + 1, 0, B - 1) * B + clamp(Math.floor((x - this.x0) / bin) + 1, 0, B - 1)];
    if (b) {
      let best = 1e9, bi = -1, bt = 0, bd = 0, cap = 1e9, dry_ = 1e9, gi = -1, gt = 0, gd = 0, rims = 0; const L = b[0];
      for (let k = 0; k < L.length; k++) {
        const i = L[k], ax = S[i], az = S[i + 1], ex = S[i + 4] - ax, ez = S[i + 5] - az, t0 = ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez + 1e-9), t = clamp(t0, 0, 1);
        const d = Math.hypot(x - ax - ex * t, z - az - ez * t), hw = lerp(S[i + 3], S[i + 7], t), s = (d - hw) / (hw + 1); if (S[i + 9] >= STREAM_A && (t0 > -0.05 || d < hw)) cap = Math.min(cap, lerp(S[i + 2], S[i + 6], t) + 0.3 + 0.1 * hw + (1.5 + 7 * lerp(S[i + 10], S[i + 11], t)) * Math.max(0, d - hw)); if (c <= 2 && S[i + 9] >= STREAM_A && S[i + 9] < 5e7 && d < 1.4 * hw + 2.2 && t0 >= 0 && t0 <= 1) { RIM[rims++] = i; RIM[rims++] = t; RIM[rims++] = d; } if (S[i + 9] < STREAM_A) { if (s < dry_) { dry_ = s; gi = i; gt = t; gd = d; } } else if (s < best) { best = s; bi = i; bt = t; bd = d; }
      }
      by = bi; if (bi >= 0) {
        const i = bi, hw0 = lerp(S[i + 3], S[i + 7], bt), hw = Math.max(hw0, c * 0.7), side = Math.sign((S[i + 4] - S[i]) * (z - S[i + 1]) - (S[i + 5] - S[i + 1]) * (x - S[i])) * S[i + 8];
        sw = hw0; level = lerp(S[i + 2], S[i + 6], bt); area = S[i + 9]; gorge = lerp(S[i + 10], S[i + 11], bt); let fi = i, pool = lerp(S[i + 12], S[i + 13], bt); const rag = ragged(gorge, hw0, area); if (rag > 0.02 && bd < hw0 * 1.6 + 6) { this.breaks(x, z, rag * Math.min(1, 0.25 + hw0 / 5)); const e = this.surf(x, z, i, bt, rag, bd / hw0); level = e.level; fi = e.i; pool = e.pool; }
        const fall = smooth(0.7, 1.6, (S[fi + 2] - S[fi + 6]) / (Math.hypot(S[fi + 4] - S[fi], S[fi + 5] - S[fi + 1]) + 1e-6)); falls = fall; const edge = 1 + 0.16 * gnoise(x / (2 + hw0 * 0.5), z / (2 + hw0 * 0.5), 225), hq = hw * edge; q = bd - hq; let open = 0; if (q < 0) pool_ = pool; if (gorge > 0.02 && q > 0) q = Math.max(0.01, q + gorge * smooth(0, 1.5, q) * (2.6 * block(2.5 * gnoise(x / 11, z / 11, 252), bk) / 2.5 * f(11) + 1.2 * block(2 * gnoise(x / 4.1, z / 4.1, 253), bk) / 2 * f(4.1)));   /* the walls of a gorge stand forward and back */
        if (gorge > 0.02 && q > 0) {   /* neither bank is like the other, nor like itself for long: here sheer rock, there a broken slope, its edge now high and now low */
          const on = Math.sign((S[i + 4] - S[i]) * (z - S[i + 1]) - (S[i + 5] - S[i + 1]) * (x - S[i])) * 0.5 + 0.5, reach = hw * 1.5 + 6 + 14 * gorge; open = gorge * smooth(-0.12, 0.3, gnoise(x / 47 + on * 37.3, z / 47 - on * 21.7, 260));
          const ed = 1 - smooth(reach * 0.35, reach, q), up = h - level; if (up > 0.5) h = level + Math.max(0.5, up * (1 + gorge * ed * clamp(0.95 * gnoise(x / 33 + on * 11.9, z / 33, 261) + 0.45 * gnoise(x / 12, z / 12, 262) - 0.12, -0.72, 0.6)));
        }
        {
          const dep = 0.1 + 0.3 * Math.pow(hw0, 0.7) + pool * (0.6 + 0.1 * hw0), outer = Math.max(0, -side), inner = Math.max(0, side), top = Math.max(h, level + 0.26 + 0.1 * hw0);
          flowX = S[i + 4] - S[i]; flowZ = S[i + 5] - S[i + 1]; const under = lk > 0.5 && Math.abs(level - lv) < 0.3 && h < level;   /* on the bed of a lake a channel may be cut, but nothing is built up */
          if (q < 0) { const u = bd / hq, h0 = h; h = level - dep * Math.pow(1 - u * u, 0.75) * (1 + 0.25 * gnoise(x / (1 + hw0), z / (1 + hw0), 226)) * (1 - 0.4 * side * u); if (under) h = Math.min(h, h0); else if (gorge > 0.05) { const n = gnoise(x / 4.6, z / 4.6, 256) + 0.45 * gnoise(x / 1.7, z / 1.7, 257) * f(1.7) + 0.3 * gnoise(x / 24, z / 24, 258), up = smooth(0.13, 0.48, n) * (1 - smooth(0.02, 0.3, fall)); h -= 0.35 * fall; h += gorge * (1 - smooth(0.1, 0.5, pool)) * f(4.6) * (up * (dep + 0.16 + 0.35 * Math.max(0, n)) - 0.3 * (1 - up)); }   /* ribs of the bed stand through the rapids, with deeper channels between them */ wet = 1; gravel = (1 - fall) * (1 - 0.6 * gorge); rock = Math.max(rock, fall, 0.5 * gorge); }
          else if (!under) {
            const bw = (0.45 + 0.3 * hw0 + Math.min(top - level, 6) * 0.95) * (1 - 0.7 * outer) * (1 + 1.5 * inner) * (1 - gorge) + gorge * Math.min(lerp(0.6 + 0.36 * (top - level), 2 + 1.7 * (top - level), open), hw + 5 + 12 * gorge), t0 = smooth(0, bw, q), tiers = Math.max(1.5, (top - level) / 2.9), w0 = gorge > 0.02 ? block(2.5 * gnoise(x / 14, z / 14, 254), bk) * 0.45 + 0.35 * gnoise(x / 5, z / 5, 255) : 0, v = t0 * tiers + w0, e0 = Math.floor(v), t = gorge > 0.02 ? lerp(t0, clamp((e0 + smooth(0.45, 0.95, v - e0) - w0) / tiers, 0, 1), 0.9 * gorge * (1 - 0.9 * open) * smooth(0, 0.1, t0) * (1 - smooth(0.9, 1, t0)) * f(6)) : t0, keep = 1 - smooth(hw0 + 3, hw0 * 1.5 + 5, q);
            const bed = level + (top - level) * (inner > 0.15 ? t * t : t); h = q < bw ? bed : Math.max(h, lerp(h, level + 0.26 + 0.1 * hw0, keep));
            const e = (1 - t) * smooth(0, 0.35, top - level); gravel = Math.max(gravel * smooth(0.4, 3 + 0.5 * hw0, q), (1 - smooth(0, 0.35, q)) * 0.8, inner * 1.4 * (1 - smooth(bw * 0.35, bw * 0.8, q))); bare = Math.max(bare, e * (0.35 + 0.65 * outer + 0.25 * gnoise(x / 4, z / 4, 227)) * (1 - gravel) * (1 - gorge));
            if (gorge > 0.02) { const w = smooth(0.1, 0.45, gorge) * smooth(0.5, 1.6, top - level) * (1 - smooth(0.25, 0.6, open + 0.5 * gnoise(x / 7, z / 7, 263))) * (1 - smooth(bw * 0.9 + 1.2 * c, bw * 1.25 + 0.6 + 1.8 * c, q)); wall = Math.max(wall, w); rock = Math.max(rock, w); gravel *= 1 - w; glen = gorge * (1 - smooth(bw + 1, bw + 9, q)); }
            wet = Math.max(wet, 0.85 * (1 - smooth(0, 3 + hw0, q))); if (fall > 0) rock = Math.max(rock, fall * (1 - smooth(1, 2.5 + hw0, q)));
          }
        }
      }
      if (gi >= 0 && q > 0) {                               // a gully, dry but for rain, cut into whatever bank it comes down
        const i = gi, hw0 = lerp(S[i + 3], S[i + 7], gt), hw = Math.max(hw0, c * 0.7), a = S[i + 9] / STREAM_A, near = smooth(0, 2.5, q), e = (0.12 + 0.85 * a * a) * Math.min(1, hw0 / hw) * near, wd = 0.5 + 1.5 * a, t = 1 - smooth(0, wd + hw, gd);
        h -= e * t; bare = Math.max(bare, t * t * (0.25 + 0.6 * a) * (1 - wood * 0.5) * near); if (bi < 0) { sw = hw0; area = S[i + 9]; level = h + e * t - e + 0.02; }
      }
      // (each piece of stream counts only beside and below itself, never up the slope behind where it begins: the pool at the
      //  foot of a fall would otherwise cut the ground away from either side of the stream above it, and leave that on a ridge)
      if (q > 0 && cap < h) h = cap;                        // no bank is steeper than earth will stand, nor the point of land between two streams
      /* a stream keeps a bed and a rim of rock of its own where a lower one runs close beside it, or comes in beneath it, and would have cut them away; but the water just below, at the foot of its own fall, is let be */
      for (let k = 0; k < rims; k += 3) {
        const i = RIM[k], t = RIM[k + 1], d = RIM[k + 2]; if (i === bi) continue; if (Math.max(S[i + 2], S[i + 6]) - h < 1) continue; const hw = lerp(S[i + 3], S[i + 7], t); if (this.leads(i, bi, 14 + 3 * hw)) continue; const rag = ragged(lerp(S[i + 10], S[i + 11], t), hw, S[i + 9]); let lv = lerp(S[i + 2], S[i + 6], t);
        if (rag > 0.02) { this.breaks(x, z, rag * Math.min(1, 0.25 + hw / 5)); lv = Math.min(lv, this.surf(x, z, i, t, rag, d / hw).level); } const out = d - hw, f = out < 0 ? lv - (0.1 + 0.3 * Math.pow(hw, 0.7)) * Math.pow(1 - d * d / (hw * hw), 0.75) : lv + 0.2 * smooth(0, 0.3, out) - 6 * Math.max(0, out - 0.6 - 0.4 * hw - 0.4 * c);
        if (f > h + 0.8) { h = f; by = i; q = out < 0 ? out : Math.max(0.05, out); sw = hw; level = lv; area = S[i + 9]; rock = 1; gravel = bare = 0; wall = Math.max(wall, out > 0 ? 1 : 0); }
      }
      if (b[1].length && q > -0.2) {
        let pd = 1e9, pi = -1; for (const i of b[1]) {
          const ax = P[i], az = P[i + 1], ex = P[i + 2] - ax, ez = P[i + 3] - az, t = clamp(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez + 1e-9), 0, 1), d = Math.hypot(x - ax - ex * t, z - az - ez * t) / P[i + 4]; if (d < pd) { pd = d; pi = i; }
        }
        if (pi >= 0) {
          const hw = P[pi + 4], d = pd * hw; PD = d; const e = Math.max(hw, c * 0.62) * (1 + 0.3 * gnoise(x / 2.3, z / 2.3, 228)), t = (1 - smooth(e * 0.55, e * 1.6, d)) * P[pi + 5] * Math.min(1, 1.15 * hw / Math.max(hw, c * 0.5));
          path = t * smooth(-0.2, 0.3, q); h -= path * (0.07 + 0.2 * smooth(0.1, 0.4, slope) + 0.16 * smooth(0.45, 0.8, wet)) * (1 - rock) * (q < 4 ? smooth(0, 4, q) : 1);
        }
      }
    }
    // a lake: its shore is a strip of washed stones, and the ground goes on down beneath the water
    if (lk > 0.5) {
      const up = h - lv, d = up > 0 ? up / Math.max(slope, 0.06) : Math.max(up * 3, -30); gravel = Math.max(gravel, (1 - smooth(0.25, 0.9, Math.abs(up) - 0.35 * gnoise(x / 9, z / 9, 242))) * smooth(-0.35, 0.15, gnoise(x / 70, z / 70, 243)), up < 0 ? 0.6 : 0);
      if (up < 0) { bare = 0; rock *= 0.4; } if (d < q) { q = d; sw = 14; level = lv; area = 1e9; } if (up < 0.35) path = 0;
    }
    o.h = h; o.wood = wood * (1 - rock) * (1 - 0.8 * bare) * (q < 0.5 ? smooth(-0.5, 0.5, q) : 1); o.moor = moor; o.rock = rock; o.wet = wet; o.path = path; o.pd = PD; PD = 1e9; o.gravel = gravel; o.bare = clamp(bare, 0, 1); o.rough = rough;
    o.fall = q < 0.6 ? falls : 0; o.q = q; o.sw = sw; o.level = level; o.area = area; o.slope = slope; o.rel = rel; o.flood = flood; o.reg = reg; o.crag = wall; o.foot = foot; o.gorge = q < 3 ? gorge : 0; o.glen = glen; o.pool = pool_; o.fx = flowX; o.fz = flowZ; o.by = by; return o;
  }
}

/* ---------- a piece of ground for drawing ----------
   65 x 65 points and a skirt. Each point also carries the height and slope that the next coarser piece has there, towards
   which it is drawn as it recedes, so that no step shows where one level gives way to the next. */
export const Q = 64, VERTS = 65 * 65 + 4 * 65, nearestLevelCell = 0.5;
const O = {};
export function ground(x0, z0, size) {
  const c = size / Q, R = new Region(x0 - c, z0 - c, size + 2 * c, c), M = Q + 3, h = new Float32Array(M * M), m = new Uint8Array(65 * 65 * 8), b = v => clamp(Math.round(v * 255), 0, 255);
  const grass = c <= 1 ? new Float32Array(65 * 65 * 4) : null; let lo = 1e9, hi = -1e9;
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const x = x0 + (i - 1) * c, z = z0 + (j - 1) * c; R.at(x, z, O); h[j * M + i] = O.h;
    if (i && j && i < M - 1 && j < M - 1) {
      const k = ((j - 1) * 65 + i - 1) * 8; lo = Math.min(lo, O.h); hi = Math.max(hi, O.h);
      m[k] = b(O.wood); m[k + 1] = b(O.moor); m[k + 2] = b(O.rock); m[k + 3] = b(O.wet); m[k + 4] = b(O.path); m[k + 5] = b(O.gravel); m[k + 6] = b(O.bare); m[k + 7] = b(O.rough); if (c >= 1 && O.q < 0 && O.area >= STREAM_A && O.fall < 0.3) m[k + 5] = m[k + 6] = 255;   /* gravel and bare earth together mark the bed of a stream or a lake, which far off is drawn as water */
      if (grass) {
        const g = k / 2; grass[g] = O.h; let d = (1 - smooth(0.15, 0.5, O.path)) * (1 - smooth(0.1, 0.4, O.rock)) * (1 - smooth(0.25, 0.6, O.bare)) * (1 - smooth(0.1, 0.35, O.gravel)) * smooth(-0.05, 0.25, O.q);
        grass[g + 1] = d * (1 - 0.72 * O.wood) * lerp(1, 0.75, O.moor); grass[g + 2] = clamp(O.moor + 0.45 * O.rough, 0, 1); grass[g + 3] = clamp(0.55 * O.wet + 0.45 * (1 - O.rel / 160) - 0.2 * O.wood, 0, 1);
      }
    }
  }
  const C = 2 * c, K = Q / 2 + 3, p = new Float32Array(K * K), R2 = new Region(x0 - C, z0 - C, size + 2 * C, C);
  for (let j = 0; j < K; j++) for (let i = 0; i < K; i++) p[j * K + i] = R2.at(x0 + (i - 1) * C, z0 + (j - 1) * C, O).h;
  const y = new Float32Array(VERTS * 2), n = new Int16Array(VERTS * 4), mk = new Uint8Array(VERTS * 8), s = v => Math.round(clamp(v, -1, 1) * 32767);
  const put = (k, i, j, drop) => {
    const a = (j + 1) * M + i + 1, ny = 1 / Math.hypot(1, (h[a + 1] - h[a - 1]) / C, (h[a + M] - h[a - M]) / C);
    const i2 = i >> 1, j2 = j >> 1, e = (j2 + 1) * K + i2 + 1, g = (q) => { const gx = (p[q + 1] - p[q - 1]) / (2 * C), gz = (p[q + K] - p[q - K]) / (2 * C), l = 1 / Math.hypot(1, gx, gz); return [p[q], -gx * l, -gz * l]; };
    // the coarser piece's squares are cut from lower left to upper right, as these are
    const ci = i & 1, cj = j & 1, A = g(e + (ci && cj ? 1 : 0)), E = ci || cj ? g(e + (ci && cj ? K : ci ? 1 : K)) : A;
    y[k * 2] = h[a] - drop; y[k * 2 + 1] = (A[0] + E[0]) / 2 - drop; n[k * 4] = s(-(h[a + 1] - h[a - 1]) / C * ny); n[k * 4 + 1] = s(-(h[a + M] - h[a - M]) / C * ny); n[k * 4 + 2] = s((A[1] + E[1]) / 2); n[k * 4 + 3] = s((A[2] + E[2]) / 2);
    for (let q = 0; q < 8; q++) mk[k * 8 + q] = m[(j * 65 + i) * 8 + q];
  };
  for (let j = 0; j < 65; j++) for (let i = 0; i < 65; i++) put(j * 65 + i, i, j, 0);
  /* the skirt hides the join with a piece of another level, whose ground may stand higher or lower: it hangs as far as the two differ there and as the ground falls between one point and the next, which on a cliff is many metres */
  let deep = 0; const sk = (i, j) => { const a = (j + 1) * M + i + 1, k = j * 65 + i, d = c * 2.5 + 0.2 + 1.5 * Math.abs(y[k * 2] - y[k * 2 + 1]) + 1.2 * Math.max(Math.abs(h[a + 1] - h[a]), Math.abs(h[a - 1] - h[a]), Math.abs(h[a + M] - h[a]), Math.abs(h[a - M] - h[a])); deep = Math.max(deep, d); return d; }, hung = new Float32Array(65); for (const [o, at] of [[0, i => [i, 0]], [65, i => [i, 64]], [130, i => [0, i]], [195, i => [64, i]]]) { for (let i = 0; i < 65; i++) hung[i] = sk(...at(i)); for (let i = 0; i < 65; i++) { let d = 0; for (let e = Math.max(0, i - 2); e <= Math.min(64, i + 2); e++) d = Math.max(d, hung[e]); put(65 * 65 + o + i, ...at(i), d); } }
  return { y, n, m: mk, grass, lo: lo - deep, hi };
}

/* ---------- water ---------- */
/* The drawn water reaches a little way into either bank, which hides its edge. Where the bank is only a narrow ridge, with the
   channel of another, lower stream beyond it, the water would come out over that and hang in the air: there it ends at the
   crest of the ridge, its edge just within the ground. x, z a point of the middle of piece me, dx, dz the way to the bank,
   level(w) the water at the distance w; gives the distance of the crest and the height of the edge there, or null where the
   bank is whole */
const EDGE = {}, ridge = (R, me, x, z, dx, dz, hw, wide, level) => {
  const over = w => { R.at(x + dx * w, z + dz * w, EDGE); return EDGE.h < level(w) - 0.2 && EDGE.by >= 0 && !R.same(me, EDGE.by, 60); }; if (me < 0 || !(over(wide) || over((hw + wide) / 2))) return null;
  let top = -1e9, at = 0, h = 0; for (let w = hw * 0.8; w < wide + 0.01; w += 0.2) { const off = over(w), up = EDGE.h - level(w); if (off && top > -1e8) break; if (up > top) { top = up; at = w; h = EDGE.h; } if (off) break; } return [at, h - 0.04];
};
/* The same, seeing to it that the edge has the ground beneath it as that is drawn. Where it has not, as where a stream comes at a
   slant into a larger one that runs steeply down past its end, the water is drawn in to where the ground still holds it, or if
   there is no such place runs down to the ground */
const crest = (R, me, x, z, dx, dz, hw, wide, level, steep) => {
  const e = ridge(R, me, x, z, dx, dz, hw, wide, level); if (me < 0 || steep) return e; const over = w => level(w) - R.land(x + dx * w, z + dz * w), far = e ? e[0] : wide, y = e ? Math.min(level(far), e[1]) : level(far), low = R.land(x + dx * far, z + dz * far); if (y - low < 0.08) return e;
  for (let w = far - 0.15; w > hw * 0.8; w -= 0.15) if (over(w) < -0.02) return [w, level(w)]; return [far, low - 0.03];
};
/* The surface of a stream where it goes over falls with ragged lips: rows of points from bank to bank, close enough together
   to carry the curves, laid along each piece in place of its flat strip. */
function sheet(R, me, s, a, b, x0, z0, M, step, ha, hb, flat0, flat1, hold0, hold1) {
  /* the number of points across a row is settled by the width at its place alone, so that where two pieces meet their rows are one and the same and no gap opens between them */
  const wide = hw => hw * 1.55 + 1.1 * smooth(0.2, 1, hw) + 0.15, across = hw => clamp(Math.ceil(2 * wide(hw) / 0.85), 6, 32), l = Math.hypot(s[4] - s[0], s[5] - s[1]) + 1e-6, rows = Math.max(1, Math.round(l / step)), d0 = s[2] - R.S[me + 2], d1 = s[6] - R.S[me + 6], ease = Math.min(l, 2), row = [0, 0, 0]; let was = 0, wasN = 0;   /* d0, d1: what the joints at the two ends have been lowered by. Where a sheet meets a flat strip (flat0, flat1) it comes down to the level of the joint, straight across */
  for (let j = 0; j <= rows; j++) {
    const t = j / rows, hw = lerp(ha, hb, t), n = across(j ? hb : ha), k = ragged(lerp(s[10], s[11], t), hw, s[9]) * Math.min(1, 0.25 + hw / 5), at = M.pos.length / 3; let tx = lerp(a[0], b[0], t), tz = lerp(a[1], b[1], t); const tl = Math.hypot(tx, tz) + 1e-6; tx /= tl; tz /= tl; const e0 = flat0 ? 1 - smooth(0, ease, t * l) : 0, e1 = flat1 ? 1 - smooth(0, ease, (1 - t) * l) : 0, by_ = lerp(d0, d1, t), cx = lerp(s[0], s[4], t), cz = lerp(s[1], s[5], t);
    const high = sg => w => { const x = cx - tz * w * sg, z = cz + tx * w * sg, u = w / hw; R.breaks(x, z, k); const by = R.lip(x, z, k, u < 1 ? (1 - u * u) * hw : 0), e = R.beside(me, x, z, 2 + 1.8 * hw); return lerp(lerp(R.level(e.i, e.t, by, true).level + by_, s[2], e0), s[6], e1); }, ends = [-1, 1].map(sg => crest(R, me, cx, cz, -tz * sg, tx * sg, hw, wide(hw), high(sg), s[2] - s[6] > 1.2 * l));
    for (let i = 0; i <= n; i++) {
      const v = i / n * 2 - 1, end = ends[v < 0 ? 0 : 1], w = (end ? end[0] : wide(hw)) * v, x = lerp(s[0], s[4], t) - tz * w, z = lerp(s[1], s[5], t) + tx * w, u_ = w / hw, by = (R.breaks(x, z, k), R.lip(x, z, k, u_ * u_ < 1 ? (1 - u_ * u_) * hw : 0)), at_ = R.beside(me, x, z, 2 + 1.8 * hw), mi = at_.i, mt = at_.t, L = d => R.level(mi, mt, by + d, true).level, y = L(0), u = L(-0.6), o = L(0.6), up = L(-2.4), sl = Math.max(0, u - y, y - o) / 0.6;   /* a point falls if the water drops either above it or below */
      let Y = lerp(lerp(y + by_, s[2], e0), s[6], e1); if (end && (!i || i === n)) Y = Math.min(Y, end[1]); M.pos.push(x - x0, Y, z - z0); M.flow.push(tx, tz, sl, hw); M.side.push(v); if (!i) for (let e = 0; e < 3; e++) row[e] = lerp(hold0[e], hold1[e], t); if (!i || i === n) { const e = i ? 2 : 1, r = row[e] = end ? 0 : reachOf(R, x, z, Y, -tz * v, tx * v, row, e); if (i) for (let q = M.hold.length - 3 * n + 2; q < M.hold.length; q += 3) M.hold[q] = r; } M.hold.push(...row); M.foam.push(Math.min(1.3, 0.2 * Math.max(0, u - y) + 0.45 * Math.max(0, up - y) + 0.6 * (s[10] + s[11]) / 2 * smooth(0.04, 0.2, sl))); M.lo = Math.min(M.lo, Y); M.hi = Math.max(M.hi, Y);
    }
    if (j) for (let p = 0, q = 0; p < wasN || q < n;) if (q === n || (p < wasN && (p + 1) / wasN <= (q + 1) / n)) { M.idx.push(was + p, was + p + 1, at + q); p++; } else { M.idx.push(at + q, was + p, at + q + 1); q++; }
    was = at; wasN = n;
  }
}
/* how far the raised water spreads from an edge point (x, z), whose level is y, along (dx, dz): as far as it was given, unless the ground has fallen away by there */
const reachOf = (R, x, z, y, dx, dz, hold, k) => { let r = hold[k]; if (hold[0] > 90) return r; const up = hold[0], top = Math.min(r, up * 12); r = top; for (let n = 0; n < 5 && r > 0.05; n++) { if (R.at(x + dx * r, z + dz * r, O).h > y + up - 0.3) return n ? r : hold[k]; r *= 0.6; } return 0; };
export function water(x0, z0, size) {
  const still = new Float32Array(1024).fill(-1e9), margin = new Float32Array(1024).fill(-1e9), pools = [];   // margin: the ground about a lake that its water covers only when the level is raised
  for (let b = 0; b < 32; b++) for (let a = 0; a < 32; a++) { const x = x0 + a * 16, z = z0 + b * 16; let m = 0; for (let e = 0; e < 4; e++) m = Math.max(m, lakeAt(x + (e & 1) * 15.99, z + (e >> 1) * 15.99)); if (m > 0.25) { lakeAt(x + 8, z + 8); if (LK.level < -1e8) continue; margin[b * 32 + a] = LK.level; if (m > 0.7) still[b * 32 + a] = LK.level; pools.push([a * 16, b * 16, LK.level]); } }
  const list = [], ends = new Map(), key = (x, z) => Math.round(x * 20) + ',' + Math.round(z * 20), R = new Region(x0 - 40, z0 - 40, size + 80, 0.5);
  /* the joints between the pieces of the streams, each with one level for all the pieces that meet there, so that the water is whole
     across it, and across the edges of the squares in which it is made. A small stream, as near its source, keeps to its bed;
     and below a place where the bed lies low the water rises again only by a hair's breadth in each metre, unless that would
     leave the bed dry. About the falls, where the bed is cut to the water, the water keeps its own level */
  const joints = new Map(), RISE = 0.015, joint = (t, s, q, e) => { const k = key(s[q + e], s[q + e + 1]), y = streamLevel(t, s[q + e], s[q + e + 1], s[q + e + 2]); let n = joints.get(k); if (!n) joints.set(k, n = { x: s[q + e], z: s[q + e + 1], y, hw: 0, from: [], own: null, low: null, level: null, by: [] }); n.y = Math.min(n.y, y); n.hw = Math.max(n.hw, s[q + e + 3]); return n; };
  /* how far the water falls about a piece, or nothing if it is drawn flat */
  const drops = new Map(), drop = s => { const k = s[0] + ',' + s[1] + ',' + s[4]; let d = drops.get(k); if (d !== undefined) return d; d = 0; if (s[9] >= STREAM_A && ragged(Math.min(s[10], s[11]), Math.min(s[3], s[7]), s[9]) >= 0.02) { const me = R.find(s); if (me >= 0) { let lo = 1e9, hi = -1e9; for (const d of [-14, -10, -6, -3, 0, 3, 6, 10, 14]) { const y = R.level(me, 0.5, d).level; lo = Math.min(lo, y); hi = Math.max(hi, y); } if (hi - lo >= 0.1) d = hi - lo; } } drops.set(k, d); return d; };
  const own = n => { if (n.own !== null) return n.own; let y = n.y; n.low = y - 0.1; if (n.hw < 1.5 && !n.by.some(p => drop(p))) { const c = R.at(n.x, n.z, O).h; let h = c; for (let a = 0; a < 4; a++) h = Math.min(h, R.at(n.x + 0.35 * Math.cos(a * 1.571), n.z + 0.35 * Math.sin(a * 1.571), O).h); y = Math.min(y, (c + h) / 2 + 0.1 + 0.45 * n.hw); n.low = Math.min(y, c + 0.1 + 0.2 * n.hw); } return n.own = y; };
  const above = (n, run) => { let y = own(n); if (run < 30) for (const [m, l] of n.from) y = Math.min(y, above(m, run + l) + RISE * l); return y; }, settled = n => n.level ??= Math.max(above(n, 0), n.low);
  for (let j = Math.floor((z0 - 60) / TILE); j <= Math.floor((z0 + size + 60) / TILE); j++) for (let i = Math.floor((x0 - 60) / TILE); i <= Math.floor((x0 + size + 60) / TILE); i++) {
    const t = tiles.get(tileKey(i, j)); if (!t) continue; const s = t.segs;
    for (let q = 0; q < s.length; q += SEG) {
      const mx = (s[q] + s[q + 4]) / 2 - x0, mz = (s[q + 1] + s[q + 5]) / 2 - z0; if (mx < -40 || mz < -40 || mx > size + 40 || mz > size + 40) continue;
      const dx = s[q + 4] - s[q], dz = s[q + 5] - s[q + 1], l = Math.hypot(dx, dz) + 1e-6, w = Math.sqrt(s[q + 9]);
      for (const e of [0, 4]) { const k = key(s[q + e], s[q + e + 1]), v = ends.get(k); if (!v) ends.set(k, [dx / l * w, dz / l * w, (s[q + 2] - s[q + 6]) / l * w, w]); else { v[0] += dx / l * w; v[1] += dz / l * w; v[2] += (s[q + 2] - s[q + 6]) / l * w; v[3] += w; } }
      const stream = s[q + 9] >= STREAM_A && s[q + 9] < 5e7; if (stream) { const a = joint(t, s, q, 0), b = joint(t, s, q, 4), p = s.slice(q, q + SEG); if (a !== b) b.from.push([a, l]); a.by.push(p); b.by.push(p); }
      if (mx >= 0 && mz >= 0 && mx < size && mz < size) { const p = s.slice(q, q + SEG); if (p[9] < STREAM_A) { p[2] = streamLevel(t, p[0], p[1], p[2]); p[6] = Math.min(p[2], streamLevel(t, p[4], p[5], p[6])); } if (p[9] < 5e7 && [0, 4].every(e => lakeAt(p[e], p[e + 1]) > 0.62)) continue;   /* the lake's own surface lies over any stream or rill within it */ list.push(p); }
    }
  }
  if (!list.length && !pools.length) return null;
  const at = (s, e) => joints.get(key(s[e], s[e + 1])); for (const p of list) if (p[9] >= STREAM_A && p[9] < 5e7) { p[2] = settled(at(p, 0)); p[6] = settled(at(p, 4)); }
  /* How far the water at each joint can rise when its level is raised, and how far it then spreads to the left and the right: as
     far as the banks hold it. Where a stream runs along a ledge or a ridge the ground falls away beside it, and there the water
     stays at the brim. The brim changes only gradually along the stream; and a stream that leaves a lake rises with the lake */
  const holds = new Map(), OPEN = [99, 10, 10], TURN = [0, 0.6, -0.6].map(a => [Math.cos(a), Math.sin(a)]); {
    const all = [...joints.values()].filter(n => ends.has(key(n.x, n.z))); for (const n of all) {
      n.lake = lakeAt(n.x, n.z) > 0.5 ? 99 : 0; n.cap = 2; n.rays = null; if (n.lake) continue; const y = settled(n), v = ends.get(key(n.x, n.z)), l = Math.hypot(v[0], v[1]) + 1e-6, sx = -v[1] / l, sz = v[0] / l, wide = n.hw * 1.55 + 1.1 * smooth(0.2, 1, n.hw) + 0.15; n.wide = wide; n.rays = [];
      for (const sg of [-1, 1]) { const rays = TURN.map(([c, s]) => { const dx = (sx * c - sz * s) * sg, dz = (sz * c + sx * s) * sg, r = []; for (const d of [(n.hw + wide) / 2, wide + 0.4, wide + 2, wide + 4, wide + 7, wide + 10]) { const h = R.at(n.x + dx * d, n.z + dz * d, O).h - y; r.push([d - wide, h]); if (h > 2) break; } return r; }), tops = rays.map(r => Math.max(...r.map(e => e[1]))); n.rays.push(rays); n.cap = Math.min(n.cap, Math.max(0.03, Math.min(tops[0], Math.max(tops[1], tops[2])) - 0.05)); }
    }
    const near = []; for (const n of all) for (const [m, l] of n.from) if (m.cap !== undefined) near.push([m, n, l]);
    for (let again = true, k = 0; again && k < 40; k++) { again = false; for (const [a, b, l] of near) for (const [p, q] of [[a, b], [b, a]]) { if (!p.lake && q.cap > p.cap + 0.15 * l + 1e-4) { q.cap = p.cap + 0.15 * l; again = true; } } }
    for (let again = true, k = 0; again && k < 40; k++) { again = false; for (const [a, b, l] of near) { const v = Math.min(2, a.lake || a.cap) - 0.3 * l; if ((a.lake || a.out) && v > b.cap) { b.cap = v; b.out = again = true; } } }
    for (const n of all) holds.set(key(n.x, n.z), n.lake ? OPEN : [n.cap, ...n.rays.map(rays => { let far = 1e9; for (const r of rays) { const e = r.find(e => e[1] >= n.cap); if (e) far = Math.min(far, Math.max(0, e[0]) + 0.4); if (r === rays[0] && far < 1e9) break; } return far < 1e9 ? far : Math.min(10, n.cap * 5); })]);
  }
  const holdAt = (s, e) => (s[9] >= STREAM_A && s[9] < 5e7 && holds.get(key(s[e], s[e + 1]))) || OPEN;
  // falls: how far the water has just dropped at each point, which wears off along the pool below
  const churn = new Map(), falls = []; list.sort((a, b) => b[2] - a[2]); for (const s of list) {
    if (s[9] < STREAM_A) continue; const a = key(s[0], s[1]), b = key(s[4], s[5]), l = Math.hypot(s[4] - s[0], s[5] - s[1]) + 1e-6, d = s[2] - s[6], c = churn.get(a) || [0, 0, 0], steep = d / l > 0.75;
    const wild = (s[10] + s[11]) / 2, v = steep ? [Math.min(1.3, c[0] + d * 0.42 * smooth(0.12, 0.6, s[3])), c[1] + d, 0] : [c[0] * Math.exp(-l / 2.4), 0, 0]; if (!steep && c[1] > 1 && s[3] > 0.25) falls.push(s[0] - x0, s[2], s[1] - z0, c[1], Math.max(s[3], 0.3), (s[4] - s[0]) / l, (s[5] - s[1]) / l, s[9]); v[0] = Math.max(v[0], 0.75 * wild * smooth(0.03, 0.2, d / l)); if (v[0] > (churn.get(b)?.[0] || 0)) churn.set(b, v);
  }
  // the pieces near a drop, where the water is wide enough for its lip to be seen, are drawn as sheets
  const M = { pos: [], flow: [], side: [], hold: [], foam: [], idx: [], lo: 1e9, hi: -1e9 }, fine = new Set(), dir = (s, e) => { const v = ends.get(key(s[e], s[e + 1])), l = Math.hypot(v[0], v[1]) + 1e-6, sl = Math.hypot(s[4] - s[0], s[5] - s[1]) + 1e-6, ux = (s[4] - s[0]) / sl, uz = (s[5] - s[1]) / sl; return (v[0] * ux + v[1] * uz) / l > 0.5 ? [v[0] / l, v[1] / l] : [ux, uz]; };
  const HW = new Map(); for (const s of list) for (const e of [0, 4]) { const k = key(s[e], s[e + 1]); HW.set(k, Math.max(HW.get(k) || 0, s[e + 3])); }
  // whether any flat strip, or any sheet, comes to a joint
  const meets = (s, e, sheets) => !!at(s, e)?.by.some(p => !!drop(p) === sheets);
  for (const s of list) { const d = drop(s); if (!d) continue; fine.add(s); sheet(R, R.find(s), s, dir(s, 0), dir(s, 4), x0, z0, M, d > 1 ? 0.45 : 1.2, HW.get(key(s[0], s[1])), HW.get(key(s[4], s[5])), meets(s, 0, false), meets(s, 4, false), holdAt(s, 0), holdAt(s, 4)); }
  const strips = list.length, n = strips + pools.length, pos = new Float32Array(n * 12), flow = new Float32Array(n * 16), foam = new Float32Array(n * 4), hold = new Float32Array(n * 12).fill(99), idx = new Uint32Array(n * 6); let lo = 1e9, hi = -1e9;
  list.forEach((s, i) => {
    let y0 = 0; for (let e = 0; e < 2; e++) {
      const o = e * 4, v = ends.get(key(s[o], s[o + 1])), l = Math.hypot(v[0], v[1]) + 1e-6, sl = Math.hypot(s[4] - s[0], s[5] - s[1]) + 1e-6, ok = (v[0] * (s[4] - s[0]) + v[1] * (s[5] - s[1])) / (l * sl) > 0.5, tx = ok ? v[0] / l : (s[4] - s[0]) / sl, tz = ok ? v[1] / l : (s[5] - s[1]) / sl, hw = s[o + 3], rill = s[9] < STREAM_A, wide = rill ? hw + 0.25 : hw * 1.55 + 1.1 * smooth(0.2, 1, hw) + 0.15; let y = s[o + 2];
      if (rill) { y = R.at(s[o], s[o + 1], O).h + 0.015; if (e) y = Math.min(y, y0); y0 = y; }
      for (let d = 0; d < 2; d++) {
        const k = i * 4 + e * 2 + d, sg = d ? 1 : -1, end = rill || s[9] >= 5e7 || fine.has(s) ? null : crest(R, R.find(s), s[o], s[o + 1], -tz * sg, tx * sg, hw, wide, () => y, v[2] / v[3] > 1.2), to = end ? end[0] : wide; pos[k * 3] = s[o] - x0 - tz * to * sg; pos[k * 3 + 1] = end ? Math.min(y, end[1]) : y; pos[k * 3 + 2] = s[o + 1] - z0 + tx * to * sg; lo = Math.min(lo, pos[k * 3 + 1]); hi = Math.max(hi, y); foam[k] = rill ? 0 : churn.get(key(s[o], s[o + 1]))?.[0] || 0; { const out = rill || meets(s, o, true) ? 0 : smooth(0.5, 1.8, v[2] / v[3]) * 0.3; pos[k * 3] += tx * out; pos[k * 3 + 2] += tz * out; }
        const held = holdAt(s, o); hold.set(held, k * 3); if (!rill) hold[k * 3 + 1 + d] = end ? 0 : reachOf(R, pos[k * 3] + x0, pos[k * 3 + 2] + z0, y, -tz * sg, tx * sg, held, 1 + d);
        flow[k * 4] = tx; flow[k * 4 + 1] = tz; flow[k * 4 + 2] = v[2] / v[3]; flow[k * 4 + 3] = rill ? -(0.2 + s[9] / STREAM_A) : hw;
      }
    }
    const k = i * 4; if (!fine.has(s)) idx.set([k, k + 1, k + 2, k + 2, k + 1, k + 3], i * 6);
  });
  pools.forEach(([x, z, y], i) => { const k = (strips + i) * 4; for (let e = 0; e < 4; e++) { pos.set([x + (e & 1) * 16, y, z + (e >> 1) * 16], (k + e) * 3); flow.set([1, 0, 0, 99], (k + e) * 4); foam[k + e] = lakeAt(x0 + x + (e & 1) * 15.999, z0 + z + (e >> 1) * 15.999); } idx.set([k, k + 2, k + 1, k + 2, k + 3, k + 1], (strips + i) * 6); lo = Math.min(lo, y); hi = Math.max(hi, y); });
  // how clear the water is: high streams and tarns let the light far down, and the water clouds with peat and silt on its way to the valley rivers
  const clearOf = P => { const r = new Float32Array(P.length / 3); for (let q = 0; q < r.length; q++) r[q] = smooth(18, 150, P[q * 3 + 1] - baseLevel(x0 + P[q * 3])); return r; };
  // (the large rivers, which alone have a plain to flood, are marked with -1)
  const rivers = r => { list.forEach((s, i) => { if (s[9] >= 5e7) r.fill(-1, i * 4, i * 4 + 4); }); return r; };
  const side = new Float32Array(n * 4); for (let q = 0; q < n * 4; q++) side[q] = q & 1 ? 1 : -1;
  if (M.idx.length) {   // the strips stay in the list, for finding the water's level; only the sheets are drawn in their place
    const join = (a, b, T) => { const r = new T(a.length + b.length); r.set(a); r.set(b, a.length); return r; }, v = n * 4;
    const all = join(pos, M.pos, Float32Array); return { pos: all, clear: rivers(clearOf(all)), flow: join(flow, M.flow, Float32Array), foam: join(foam, M.foam, Float32Array), side: join(side, M.side, Float32Array), hold: join(hold, M.hold, Float32Array), falls: new Float32Array(falls), fine: v, idx: join(idx, M.idx.map(q => q + v), Uint32Array), lo: Math.min(lo, M.lo), hi: Math.max(hi, M.hi), strips, still: pools.length ? still : null, margin: pools.length ? margin : null };
  }
  return { pos, clear: rivers(clearOf(pos)), flow, foam, side, hold, falls: new Float32Array(falls), idx, lo, hi, strips, still: pools.length ? still : null, margin: pools.length ? margin : null };
}

/* ---------- what grows where ---------- */
export const SPECIES = ['oak', 'ash', 'beech', 'birch', 'alder', 'willow', 'hawthorn', 'holly', 'hazel', 'pine', 'rowan', 'gorse', 'weeping'];
const SP = Object.fromEntries(SPECIES.map((s, i) => [s, i])), BOULDER = SP.boulder = SPECIES.length;
const choose = (r, list) => { let t = 0; for (const e of list) t += Math.max(0, e[1]); r *= t; for (const e of list) { r -= Math.max(0, e[1]); if (r <= 0) return e[0]; } return list[0][0]; };
export const TREE_TILE = 256, TREE_N = 8;                 // x, y, z, species, scale, turn, tint, chance (its fraction) and exposure to the wind (its whole part, 0 to 15)
function springs(x0, z0, size, f) {
  for (let j = Math.floor((z0 - 5) / TILE); j <= Math.floor((z0 + size + 5) / TILE); j++) for (let i = Math.floor((x0 - 5) / TILE); i <= Math.floor((x0 + size + 5) / TILE); i++) {
    const s = tiles.get(tileKey(i, j))?.springs; if (s) for (let q = 0; q < s.length; q += 5) if (s[q] > x0 - 5 && s[q + 1] > z0 - 5 && s[q] < x0 + size + 5 && s[q + 1] < z0 + size + 5) f(s[q], s[q + 1], s[q + 2], s[q + 3], s[q + 4], hashi(Math.round(s[q]), Math.round(s[q + 1]), 360));
  }
}
/* how deep a boulder of size b lies at a point where the ground stands at h: down to where its lower side goes into the ground
   on the side the land falls to, so that none hangs over a slope or the edge of a bank */
const DUG = {}, dug = (R, x, z, h, b) => { let low = h; for (let a = 0; a < 8; a++) low = Math.min(low, R.at(x + Math.cos(a * 0.785) * b * 0.85, z + Math.sin(a * 0.785) * b * 0.85, DUG).h); return b * 0.14 + Math.min(Math.max(0, h - low - 0.12 * b) * 0.85, 0.52 * b); };
export function trees(x0, z0) {
  const out = [], R = new Region(x0, z0, TREE_TILE, 1), st = 4.9, n0 = Math.ceil(x0 / st), m0 = Math.ceil(z0 / st);
  for (let j = m0; j * st < z0 + TREE_TILE; j++) for (let i = n0; i * st < x0 + TREE_TILE; i++) {
    const x = (i + (hash(i, j, 300) - 0.5) * 0.92) * st, z = (j + (hash(i, j, 301) - 0.5) * 0.92) * st, r = hash(i, j, 302), k = hash(i, j, 303); if (x < x0 || z < z0 || x >= x0 + TREE_TILE || z >= z0 + TREE_TILE) continue;
    const o = R.at(x, z, O);
    const sheer = () => { const e = {}; let v = 0; for (const [a, b] of [[0.9, 0], [-0.9, 0], [0, 0.9], [0, -0.9]]) v = Math.max(v, Math.abs(R.at(x + a, z + b, e).h - o.h)); return v > 0.95; };   // no stone lies where it would roll away
    /* in a gorge great stones lie in the rapids and along the edge of the water, and beneath a cliff what has fallen from it */
    if (o.gorge > 0.25 && o.q < 1.2 && o.fall < 0.3 && o.path < 0.05) { if (r < 0.3 * o.gorge * (1 - 0.9 * o.pool) && (o.q > 0 || o.h < o.level - 0.1) && !sheer()) { const b = 0.4 + 1.25 * k * k + 0.25 * o.gorge; out.push(x - x0, o.h - dug(R, x, z, o.h, b), z - z0, BOULDER, b, hash(i, j, 310) * 6.2832, hash(i, j, 311), hash(i, j, 312)); } continue; }
    if (o.foot > 0.35 && o.crag < 0.3 && o.path < 0.05 && o.q > 1 && r < 0.03 + 0.09 * o.foot * (1 - o.foot) * 4 && !sheer()) { const b = 0.35 + (0.7 + 2 * (1 - o.foot)) * k * k * k;   /* the largest have rolled the furthest */ out.push(x - x0, o.h - dug(R, x, z, o.h, b), z - z0, BOULDER, b, hash(i, j, 310) * 6.2832, hash(i, j, 311), hash(i, j, 312)); continue; }
    /* some gorges are wooded: birch, rowan, ash and holly on the broken banks, and small ones that have taken root on the ledges */
    if (o.glen > 0.25 && o.q > 1 && o.path < 0.06 && o.fall < 0.1) {
      const leafy = smooth(-0.12, 0.2, gnoise(x / 260, z / 260, 319)) * smooth(0.25, 0.6, o.glen), ledge = o.crag > 0.35;
      if (leafy > 0 && r < leafy * (ledge ? 0.13 : 0.4)) {
        const hi_ = smooth(90, 200, o.rel), s = choose(k, [[SP.birch, 2.6 + 2 * hi_], [SP.rowan, 1.8 + 2 * hi_], [SP.ash, 1.6 * (1 - hi_)], [SP.holly, 0.9], [SP.oak, ledge ? 0 : 1.6 * (1 - hi_)], [SP.hazel, 1.1 * (1 - hi_)], [SP.pine, 0.5 * hi_]]), sc = (ledge ? 0.28 + 0.26 * hash(i, j, 306) : 0.5 + 0.5 * hash(i, j, 306)) * (1 - 0.35 * hi_);
        out.push(x - x0, o.h - (ledge ? 0.25 : 0.12), z - z0, s, sc, hash(i, j, 310) * 6.2832, hash(i, j, 311), hash(i, j, 312)); continue;
      }
    }
    if (o.q < 0.6 || o.path > 0.06 || o.fall > 0.1 || o.crag > 0.3) continue;
    const bank = o.sw > 0.5 ? 1 - smooth(2, 7 + o.sw, o.q) : 0, weep = smooth(1.8, 4, o.sw) * (1 - smooth(1.5, 7, o.q)) * (1 - smooth(40, 90, o.rel)) * (1 - o.moor), com = gnoise(x / 230, z / 230, 304), high = smooth(60, 130, o.rel); let s = -1, sc = 1;
    /* Scots pines on the moor, in clumps on the slopes below the ridges, and only now and then one alone; the exposed tops are bare */
    const clump = o.moor > 0.25 && o.rock < 0.1 && o.slope < 0.45 && o.wet < 0.7 ? smooth(0.55, 0.75, gnoise(x / 130, z / 130, 316) + 0.3 * gnoise(x / 22, z / 22, 318)) : -1, ph = hash(i, j, 317);
    if (clump >= 0 && ph < o.moor * (0.0002 + 0.09 * smooth(0.35, 1, clump)) * smooth(15, 50, o.rel) * (1 - smooth(105, 150, o.rel))) { s = SP.pine; sc = 0.8 + 0.4 * hash(i, j, 306); }
    else if (o.rock > 0.15 || (o.slope > 0.2 && o.rel > 70 && r < 0.012) || (o.moor > 0.4 && r < 0.004 + 0.03 * smooth(0.35, 0.6, gnoise(x / 80, z / 80, 305)))) {
      if (o.rock > 0.15 ? r < 0.05 && o.slope < 0.62 && !sheer() : 1) { s = BOULDER; sc = 0.35 + 1.5 * k * k * k + (o.rock > 0.15 ? 0.3 : 0); }
    } else if (o.bare > 0.5 || o.gravel > 0.2) continue;
    else if (r < o.wood * 0.62) {
      const dry = 1 - smooth(0.4, 0.7, o.wet), edge = 1 - smooth(0.5, 1, o.wood);
      s = choose(k, [[SP.oak, 3.2 * (1 - high) * (1 - edge * 0.5)], [SP.ash, 1.6 * (1 - high) + com], [SP.beech, dry * (com > 0.15 ? 9 * (com - 0.15) * 4 : 0) * (1 - high)], [SP.birch, 0.7 + 3 * high + (com < -0.3 ? 2 : 0)],
        [SP.pine, com < -0.25 ? 5 * high + 0.7 : 0.15], [SP.hazel, 1.9 * (1 - high)], [SP.holly, 0.9], [SP.hawthorn, 0.35 + 3 * edge], [SP.rowan, 0.2 + 1.2 * high], [SP.weeping, 1.5 * weep], [SP.alder, 5 * smooth(0.55, 0.8, o.wet) * (1 - high)], [SP.willow, 2 * bank]]);
      sc = 0.72 + 0.5 * hash(i, j, 306);
    } else if (r < o.wood * 0.62 + bank * 0.2 * (1 - 0.8 * o.moor)) { s = choose(k, [[SP.weeping, 3 * weep], [SP.alder, 3], [SP.willow, 2.2 * (1 - high)], [SP.hawthorn, 0.8], [SP.ash, 0.5], [SP.rowan, 2 * high]]); sc = 0.6 + 0.55 * hash(i, j, 306); }
    else {
      const u = 1 - (r - o.wood * 0.62), scrub = smooth(0.1, 0.45, gnoise(x / 120, z / 120, 307) + 0.3 * gnoise(x / 28, z / 28, 308)) * (1 - o.flood), gz = o.rough * smooth(0.12, 0.4, gnoise(x / 70, z / 70, 309)) * (1 - smooth(0.3, 0.6, o.wet));
      if (u > 1 - 0.0016 * (1 - o.moor)) { s = choose(k, [[SP.oak, 3], [SP.ash, 1.4], [SP.hawthorn, 2 + 2 * o.rough], [SP.beech, 0.6]]); sc = 0.95 + 0.35 * hash(i, j, 306); }
      else if (u > 1 - 0.0016 - 0.055 * scrub * (1 - o.moor)) { s = choose(k, [[SP.hawthorn, 4], [SP.hazel, 0.8 * (1 - high)], [SP.birch, 0.7], [SP.rowan, high]]); sc = 0.5 + 0.6 * hash(i, j, 306); }
      else if (u > 1 - 0.06 - 0.26 * gz) { s = SP.gorse; sc = 0.55 + 0.75 * hash(i, j, 306); }
      else if (o.moor > 0.2 && u > 1 - 0.0012) { s = k < 0.65 ? SP.hawthorn : SP.rowan; sc = 0.45 + 0.3 * k; }
    }
    // trees and bushes grow smaller and fewer towards the high ground, and stop below the tops
    if (s === SP.weeping) { if (hash(i, j, 315) > 0.4) continue; sc = 0.85 + 0.4 * hash(i, j, 306); }   /* weeping willows by rivers and lakes, each standing on its own */
    if (s >= 0 && s !== BOULDER) { const up = smooth(112, 165, o.rel + 22 * gnoise(x / 140, z / 140, 313)); if (hash(i, j, 314) < up) continue; sc *= 1 - 0.4 * up; }
    /* a tree on high or open ground, out of the shelter of a wood, leans and grows away from the prevailing south-westerly */
    const ex = s >= 0 && s !== BOULDER ? clamp(smooth(30, 200, o.rel) * (0.65 + 0.35 * o.moor) + 0.3 * o.moor * smooth(15, 90, o.rel), 0, 1) * (1 - smooth(0.3, 0.85, o.wood)) : 0;
    if (s >= 0) out.push(x - x0, o.h - (s === BOULDER ? dug(R, x, z, o.h, sc) : 0.08), z - z0, s, sc, hash(i, j, 310) * 6.2832, hash(i, j, 311), hash(i, j, 312) + Math.round(ex * 15));
  }
  // streams rise from among rocks: a ring of them, open on the side the water leaves by
  springs(x0, z0, TREE_TILE, (sx, sz, level, dx, dz, n) => {
    for (let k = 0; k < 6; k++) {
      const a = (k - 2.5) * 0.62 + 0.3 * (hash(n, k, 361) - 0.5), ux = -dx * Math.cos(a) + dz * Math.sin(a), uz = -dz * Math.cos(a) - dx * Math.sin(a), sc = (0.34 + 0.34 * hash(n, k, 362)) * (k === 2 || k === 3 ? 1.35 : 1), r = 0.2 + sc * 0.95 + 0.35 * hash(n, k, 363), x = sx + ux * r, z = sz + uz * r;
      if (x < x0 || z < z0 || x >= x0 + TREE_TILE || z >= z0 + TREE_TILE) continue; const h = R.at(x, z, O).h; out.push(x - x0, h - 0.06 * sc - dug(R, x, z, h, sc), z - z0, BOULDER, sc, hash(n, k, 364) * 6.2832, hash(n, k, 365), hash(n, k, 366));
    }
  });
  return new Float32Array(out);
}

// plants of the ground, drawn near the eye only
export const PLANTS = ['bluebell', 'fern', 'bracken', 'bramble', 'parsley', 'buttercup', 'daisy', 'poppy', 'clover', 'foxglove', 'heather', 'bilberry', 'cotton', 'rush', 'reed', 'iris', 'garlic', 'stone', 'cobble', 'log', 'thistle', 'nettle', 'daffodil', 'snowdrop', 'dandelion',
  'primrose', 'cowslip', 'anemone', 'marigold', 'campion', 'forgetmenot', 'orchid', 'trefoil', 'harebell', 'knapweed', 'scabious', 'willowherb', 'meadowsweet', 'cornflower', 'lily', 'crowfoot', 'ribbon', 'starwort', 'milfoil'];
const PL = Object.fromEntries(PLANTS.map((s, i) => [s, i]));
export const PLANT_TILE = 32, PLANT_N = 8;                // x, y, z, kind, scale, turn, tint, lean of the ground (packed)
let PD = 1e9;                                             // the distance of the point last read from the middle of the nearest path
// plants that stand tall or spread wide, kept back from the paths so that they do not grow across them
const SPREAD = new Set(['bracken', 'fern', 'bramble', 'nettle', 'foxglove', 'parsley', 'thistle', 'reed', 'rush', 'iris', 'log', 'garlic', 'bilberry', 'heather', 'willowherb', 'meadowsweet'].map(n => PLANTS.indexOf(n)));
const TALLER = { [PL.cowslip]: 1.55, [PL.trefoil]: 1.6, [PL.forgetmenot]: 1.4, [PL.orchid]: 1.3, [PL.harebell]: 1.3, [PL.primrose]: 1.2 };   // the small ones, drawn up by the grass they grow in
const LAY = {}, COMMON = new Set(['buttercup', 'daisy', 'clover', 'dandelion', 'thistle'].map(n => PL[n]));
export function plants(x0, z0) {
  const out = [], R = new Region(x0, z0, PLANT_TILE, 0.5), st = 0.8, a0 = Math.ceil(x0 / st), b0 = Math.ceil(z0 / st);
  for (let j = b0; j * st < z0 + PLANT_TILE; j++) for (let i = a0; i * st < x0 + PLANT_TILE; i++) {
    const x = (i + (hash(i, j, 320) - 0.5) * 0.95) * st, z = (j + (hash(i, j, 321) - 0.5) * 0.95) * st; if (x < x0 || z < z0 || x >= x0 + PLANT_TILE || z >= z0 + PLANT_TILE) continue;
    const r = hash(i, j, 322), k = hash(i, j, 323), o = R.at(x, z, O), w = o.wood, open = (1 - w) * (1 - o.moor), p = (l, s) => gnoise(x / l, z / l, s); let list = null, s = -1, sc = 0.75 + 0.5 * hash(i, j, 324);
    /* water lilies on still water in the lower country, in rafts over the shallows; they float, and keep the depth beneath them in place of a lean */
    if (o.q < 0.05 && o.area === 1e9 && o.rel < 130 && o.fall < 0.1) { const dep = o.level - o.h; if (dep > 0.3 && dep < 2.4 && r < 0.62 * smooth(0.02, 0.24, p(21, 273) + 0.35 * p(6, 274)) * smooth(0.3, 0.6, dep) * (1 - smooth(1.7, 2.4, dep))) { out.push(x - x0, o.level + 0.03, z - z0, PL.lily, 0.8 + 0.5 * hash(i, j, 324), hash(i, j, 326) * 6.2832, hash(i, j, 327), clamp(Math.round(dep / 2.5 * 254), 0, 254) * 256 + 127); continue; } }
    /* plants of the bed, which stand or stream wholly under water: in running water crowfoot, ribbon weed and starwort, their
       strands laid down the current; in pools and lakes water milfoil, upright. Each is no taller than the water it stands in, and keeps its depth as the lilies do */
    if (o.q < 0.05 && o.area >= STREAM_A && o.fall < 0.05 && o.moor < 0.9) {
      const dep = o.level - o.h, still = o.area === 1e9 || o.pool > 0.35, big = o.area >= 5e7 && o.area !== 1e9, r2 = hash(i, j, 396), bed = (l, q) => smooth(-0.02, 0.24, p(l, q) + 0.4 * p(l * 0.3, q + 7)); let w = -1, tall = 0;
      if (dep > 0.22 && dep < 6) { if (still) { if (dep > 0.6 && r2 < 0.42 * bed(15, 276) * (1 - smooth(3.5, 6, dep))) { w = PL.milfoil; tall = 1.15; } else if (r2 > 0.93 && dep < 2.5) { w = PL.starwort; tall = 0.2; } }
        else if (o.gorge < 0.5) { const c = 0.5 * bed(13, 277) * (1 - smooth(1.6, 2.6, dep)), b = (big ? 0.5 : 0.28) * bed(17, 278) * smooth(0.35, 0.7, dep), s = 0.22 * bed(7, 279); if (r2 < c) { w = PL.crowfoot; tall = 0.42; } else if (r2 < c + b) { w = PL.ribbon; tall = 0.5; } else if (r2 < c + b + s) { w = PL.starwort; tall = 0.2; } } }
      if (w >= 0) { const sc = Math.min((0.7 + 0.7 * hash(i, j, 324)) * (still ? 1 + 0.5 * smooth(1.2, 3, dep) : 1), 0.82 * dep / tall), way = still ? hash(i, j, 326) * 6.2832 : Math.atan2(o.fx, o.fz) + 0.5 * (hash(i, j, 326) - 0.5); if (sc > 0.28) { out.push(x - x0, o.h - 0.02, z - z0, w, sc, (way + 6.2832) % 6.2832, hash(i, j, 327), 127 * 256 + 127); continue; } }
    }
    if (o.q < 0.05) {
      if (o.area >= STREAM_A) {
        const dep = o.level - o.h; if (o.fall > 0.1) { /* nothing lies on a fall */ } else if (dep < 1.6 && r < (o.sw < 3 ? 0.2 : 0.05 + 0.2 * o.gorge) * (1 - 0.8 * o.pool)) { s = PL.stone; sc = (0.3 + 1.1 * k * k) * Math.min(1, 0.45 + o.sw * 0.35); } else if (r > 0.45 && o.gorge < 0.1 && dep < 0.4 && o.sw > 2 && p(14, 330) > 0.1 && o.q > -2) s = PL.reed;
      }
    } else if (o.foot > 0.3 && o.gravel > 0.25) { if (r < 0.85) { s = r < 0.4 ? PL.stone : PL.cobble; sc = s === PL.stone ? 0.16 + (0.3 + 0.5 * (1 - o.foot)) * k * k : 0.8 + 0.9 * k; } }   /* scree */
    else if (o.gravel > 0.25) { if (r < 0.5) { s = r < 0.1 ? PL.stone : PL.cobble; sc = 0.4 + 0.8 * k; } }
    else if (o.crag > 0.4 && r > 0.93 && o.rel < 260) { s = o.gorge > 0.2 || o.wood > 0.1 || k < 0.4 ? PL.fern : PL.heather; sc *= 0.75; }   /* what has taken root on the ledges */
    else if (o.rock > 0.2) { const lie = smooth(0.05, 0.4, p(17, 356) + 0.5 * p(5, 357)); if (o.fall < 0.1 && r < 0.004 + 0.1 * lie) { s = PL.stone; sc = 0.22 + 1.1 * k * k * k; } }
    else if (o.path > 0.12) { if (r < 0.06) { s = PL.cobble; sc = 0.3 + 0.35 * k; } }
    else if (o.bare > 0.45) { if (r < 0.13) { s = PL.stone; sc = 0.25 + 0.6 * k * k; } else if (o.moor > 0.5 && r > 0.8) s = PL.cotton; }
    else {
      const bank = o.sw > 0.4 && o.gorge < 0.15 ? 1 - smooth(0.3, 2.5 + o.sw * 0.3, o.q) : 0, edge = 4 * w * (1 - w), damp = smooth(0.45, 0.75, o.wet), up = 1 - o.rough;
      list = [[PL.bluebell, 1.5 * w * smooth(-0.05, 0.25, p(38, 331))], [PL.garlic, 1.6 * w * damp * smooth(0, 0.3, p(30, 332))], [PL.fern, (0.55 * w * (0.4 + damp) + 0.25 * w * p(16, 333) + 0.2 * edge) * smooth(0.15, 0.45, p(9, 338) + 0.5 * p(2.2, 339))], [PL.bramble, 0.1 * edge + 0.05 * w * smooth(0, 0.3, p(21, 334))],
        [PL.bracken, 0.85 * smooth(0.05, 0.3, p(55, 335) + 0.3 * p(13, 336)) * o.rough * (1 - damp) * (1 - 0.65 * w) + 0.3 * edge * smooth(0, 0.3, p(24, 337))],
        [PL.parsley, 0.28 * edge * up + 0.35 * bank * (1 - o.moor) * smooth(-0.1, 0.2, p(17, 338)) + 0.12 * open * up * smooth(0.2, 0.45, p(44, 339))], [PL.buttercup, open * (0.06 + 0.55 * smooth(0.05, 0.4, p(48, 340))) * (0.5 + 0.5 * up)], [PL.daisy, open * up * 0.6 * smooth(0.12, 0.45, p(37, 341))],
        [PL.poppy, open * up * (1 - damp) * 0.15 * smooth(0.42, 0.62, p(60, 342))], [PL.clover, open * 0.32 * smooth(0, 0.4, p(29, 343))], [PL.foxglove, 0.1 * edge * smooth(0, 0.3, p(20, 344)) + 0.02 * o.rough], [PL.thistle, 0.05 * open * smooth(0.2, 0.45, p(26, 352))], [PL.nettle, 2.6 * (0.4 * open + 1.8 * edge + 1.8 * bank + 0.7 * damp * (1 - w) + 0.35 * w * damp) * (1 - o.moor) * up * smooth(0.3, 0.5, p(14, 345) + 0.65 * p(2.6, 353))],
        [PL.heather, o.moor * (1 - 0.8 * damp) * 1.6 * smooth(-0.3, 0.1, p(41, 346) + 0.5 * p(9, 347))], [PL.bilberry, o.moor * 0.45 * smooth(-0.1, 0.3, p(26, 348)) + 0.1 * w * o.rough], [PL.cotton, o.moor * damp * 0.5 * smooth(0, 0.3, p(19, 349))],
        [PL.rush, (1 - w) * damp * 0.4 * smooth(-0.1, 0.25, p(12, 350))], [PL.reed, bank * (o.sw > 2.5 ? 1.2 : 0.1) * smooth(0, 0.3, p(14, 330))], [PL.iris, bank * (1 - o.moor) * 0.4 * smooth(0.1, 0.35, p(11, 351))], [PL.stone, 0.004 + 0.02 * o.moor + 0.012 * o.rough], [PL.log, 0.0035 * w],
        [PL.daffodil, 2.6 * (0.6 * edge + 0.3 * w + 0.12 * open * up + 1.3 * bank * (1 - o.moor)) * (1 - damp * 0.5 * (1 - bank)) * smooth(0.32 - 0.3 * bank, 0.55 - 0.2 * bank, p(36, 358) + 0.3 * p(7, 360))], [PL.snowdrop, 3 * (0.7 * w + 0.6 * edge + 0.5 * bank) * (1 - o.moor) * smooth(0.3, 0.52, p(23, 359) + 0.3 * p(6, 361))],
        [PL.dandelion, 1.1 * open * (1 - 0.6 * damp) * (1 - 0.5 * o.rough) * smooth(0.02, 0.4, p(18, 362) + 0.4 * p(5, 363))]];;
      const clear = smooth(1.3, 2.8, o.pd); if (clear < 1) for (const e of list) if (SPREAD.has(e[0])) e[1] *= clear; else if (e[0] === PL.stone) e[1] *= smooth(0.9, 1.8, o.pd);
      let t = 0; for (const e of list) t += Math.max(0, e[1]); if (r < Math.min(0.96, t)) s = choose(k, list); if (s === PL.stone) sc = 0.3 + 1.2 * hash(i, j, 325) ** 3; else if (s === PL.nettle) sc = 0.8 + 0.6 * hash(i, j, 325);
      /* the rarer flowers stand where nothing else does, and here and there among the commonest, each in patches of its own */
      if ((s < 0 || (COMMON.has(s) && hash(i, j, 380) < 0.4)) && o.pd > 0.9) {
        const f = (l, q, a = 0.1, b = 0.38) => smooth(a, b, p(l, q) + 0.3 * p(l * 0.22, q + 20)), low = 1 - o.moor, dry = 1 - damp, more = [[PL.primrose, (0.5 * edge + 0.22 * w + 0.7 * bank) * low * f(15, 381)], [PL.cowslip, 0.5 * open * up * dry * f(34, 382)], [PL.anemone, 0.9 * w * f(28, 383)], [PL.marigold, (0.9 * bank + 0.45 * damp * (1 - w)) * low * f(10, 384)],
          [PL.campion, (0.6 * edge + 0.25 * bank) * low * f(19, 385)], [PL.forgetmenot, (0.6 * bank + 0.25 * damp * (1 - w) + 0.12 * edge) * low * f(8, 386)], [PL.orchid, open * (0.22 * damp + 0.1 * up) * f(40, 387, 0.16, 0.42)], [PL.trefoil, 0.6 * open * dry * f(22, 388)], [PL.harebell, (0.45 * open * o.rough + 0.1 * o.moor * dry) * f(17, 389)],
          [PL.knapweed, 0.45 * open * f(31, 390)], [PL.scabious, 0.38 * open * dry * f(27, 391)], [PL.willowherb, (0.5 * edge + 0.14 * open * o.rough) * f(24, 392, 0.16, 0.42)], [PL.meadowsweet, (0.5 * damp * (1 - w) + 0.5 * bank) * low * f(16, 393)], [PL.cornflower, 0.2 * open * up * dry * smooth(0.36, 0.56, p(60, 342))]];
        if (clear < 1) for (const e of more) if (SPREAD.has(e[0])) e[1] *= clear; let u = 0; for (const e of more) u += e[1]; if (hash(i, j, 394) < Math.min(0.9, u)) { s = choose(hash(i, j, 395), more); sc = (0.75 + 0.5 * hash(i, j, 324)) * (TALLER[s] || 1); }
      }
    }
    /* a stone lies to the slope directly beneath it, which on a cliff or a scree is not that of the hillside; none stays where it would roll away */
    let lx = V.gx, lz = V.gz, X = x, Z = z, y = o.h - (s === PL.stone ? 0.13 * sc : 0);
    if ((s === PL.stone || s === PL.cobble) && (o.slope > 0.2 || o.crag > 0.02 || o.foot > 0.02 || o.gorge > 0.02 || o.q < 3)) {
      const rock = s === PL.stone, e = rock ? Math.max(0.3, sc * 0.8) : 0.22 + 0.2 * sc; let h = o.h, off = 0;
      for (let go = 0; go < 2; go++) {
        const a = R.at(X + e, Z, LAY).h, b = R.at(X - e, Z, LAY).h, u = R.at(X, Z + e, LAY).h, w = R.at(X, Z - e, LAY).h; lx = (a - b) / (2 * e); lz = (u - w) / (2 * e); off = Math.max(0, 2 * h - a - b, 2 * h - u - w) / 2; if (Math.max(Math.abs(a + b - 2 * h), Math.abs(u + w - 2 * h)) > 0.4) off = 9;
        /* pebbles on the very edge of a bank have come to rest a little way down it */
        if (rock || go || off < 0.03 || off > 1) break; const l = Math.hypot(lx, lz) + 1e-6, d = e + 0.05; X -= lx / l * d; Z -= lz / l * d; h = R.at(X, Z, LAY).h; sc = Math.min(sc, 0.75);
      }
      y = h - (rock ? 0.13 * sc + Math.min(off, 0.25 * sc) : Math.min(off, 0.03));   /* over an edge a stone lies deeper, as the ground falls away beneath it; where it would still stand clear there is none */
      if (Math.hypot(lx, lz) > 1.25 || off > (rock ? 0.4 * sc : 0.06)) s = -1;
    }
    if (s >= 0) { const c = v => clamp(Math.round((v + 1) * 127), 0, 254); out.push(X - x0, y, Z - z0, s, sc, hash(i, j, 326) * 6.2832, hash(i, j, 327), s === PL.stone || s === PL.cobble ? c(-lx / 2) * 256 + c(-lz / 2) : c(-V.gx) * 256 + c(-V.gz)); }   /* (the lean of a stone is kept at half its size, to hold the steeper slopes) */
  }
  // ferns, rushes and stones close in over a stream's source
  springs(x0, z0, PLANT_TILE, (sx, sz, level, dx, dz, n) => {
    for (let k = 0; k < 26; k++) {
      const a = (hash(n, k, 371) - 0.5) * 4.6, r = 0.35 + 1.7 * hash(n, k, 372), x = sx + (-dx * Math.cos(a) + dz * Math.sin(a)) * r, z = sz + (-dz * Math.cos(a) - dx * Math.sin(a)) * r; if (x < x0 || z < z0 || x >= x0 + PLANT_TILE || z >= z0 + PLANT_TILE) continue;
      const o = R.at(x, z, O), u = hash(n, k, 373), s = o.q < 0.1 ? PL.stone : o.moor > 0.5 ? (u < 0.45 ? PL.rush : u < 0.75 ? PL.heather : PL.stone) : u < 0.4 ? PL.fern : u < 0.72 ? PL.rush : u < 0.82 ? PL.iris : PL.stone, c = v => clamp(Math.round((v + 1) * 127), 0, 254);
      out.push(x - x0, o.h - (s === PL.stone ? 0.12 : 0), z - z0, s, (s === PL.stone ? 0.5 : 0.65) + 0.5 * hash(n, k, 374), hash(n, k, 375) * 6.2832, hash(n, k, 376), s === PL.stone ? c(-V.gx / 2) * 256 + c(-V.gz / 2) : c(-V.gx) * 256 + c(-V.gz));
    }
  });
  return new Float32Array(out);
}
// the height of the ground, or of a lake's water, and the woodland, at each of a line of points (x, z, x, z ...): for the camera of the attract mode
export function line(p) {
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); }
  const R = new Region(x0 - 1, z0 - 1, Math.max(x1 - x0, z1 - z0) + 2, 16), o = {}, out = new Float32Array(p.length);
  for (let i = 0; i < p.length; i += 2) { R.at(p[i], p[i + 1], o); out[i] = lakeAt(p[i], p[i + 1]) > 0.3 ? Math.max(o.h, LK.level) : o.h; out[i + 1] = o.wood; }
  return out;
}
// for the attract mode: at each of a line of points (x, z, x, z ...) the height, woodland, moorland, rock and slope
export function scout(p) {
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); }
  const R = new Region(x0 - 1, z0 - 1, Math.max(x1 - x0, z1 - z0) + 2, 16), o = {}, n = p.length / 2, out = new Float32Array(n * 5);
  for (let i = 0; i < n; i++) { R.at(p[i * 2], p[i * 2 + 1], o); out.set([lakeAt(p[i * 2], p[i * 2 + 1]) > 0.3 ? Math.max(o.h, LK.level) : o.h, o.wood, o.moor, o.rock, o.slope], i * 5); }
  return out;
}
// for the attract mode: a stream through a wood within r of (x, z), followed downstream for some way (x, z, level ...); or null
export function brook(x, z, r, len = 130) {
  const key = (a, b) => Math.round(a * 4) + ',' + Math.round(b * 4), from = new Map(), some = [];
  for (const t of tiles.values()) { const g = t.segs; for (let q = 0; q < g.length; q += SEG) { if (g[q + 9] < STREAM_A || g[q + 9] >= 5e7) continue; from.set(key(g[q], g[q + 1]), [t, q]); if (Math.abs(g[q] - x) < r && Math.abs(g[q + 1] - z) < r && Math.min(g[q + 3], g[q + 7]) > 0.55 && Math.max(g[q + 3], g[q + 7]) < 2.6) some.push([t, q]); } }
  if (!some.length) return null; const R = new Region(x - r - len, z - r - len, 2 * (r + len), 16), o = {}, made = new Map();
  const open = pts => {                                   // no trunk or stone within a little way of the water's line
    for (let i = 0; i < pts.length; i += 3) { const ti = Math.floor(pts[i] / TREE_TILE), tj = Math.floor(pts[i + 1] / TREE_TILE), k = ti + ',' + tj; if (!made.has(k)) made.set(k, trees(ti * TREE_TILE, tj * TREE_TILE)); }
    for (const [k, a] of made) { const [ti, tj] = k.split(',').map(Number); for (let q = 0; q < a.length; q += TREE_N) { const tx = ti * TREE_TILE + a[q], tz = tj * TREE_TILE + a[q + 2]; for (let i = 0; i < pts.length; i += 3) if (Math.abs(pts[i] - tx) < 2.4 && Math.abs(pts[i + 1] - tz) < 2.4 && Math.hypot(pts[i] - tx, pts[i + 1] - tz) < 2.4) return false; } }
    return true;
  };
  for (let k = 0; k < 160 && some.length; k++) {
    const [t0, q0] = some.splice(Math.floor(Math.random() * some.length), 1)[0], pts = [t0.segs[q0], t0.segs[q0 + 1], streamLevel(t0, t0.segs[q0], t0.segs[q0 + 1], t0.segs[q0 + 2])]; let t = t0, q = q0, run = 0, wood = 0, low = 1, n = 0, ok = true;
    while (run < len) {
      const g = t.segs, bx = g[q + 4], bz = g[q + 5]; run += Math.hypot(bx - pts[pts.length - 3], bz - pts[pts.length - 2]); pts.push(bx, bz, streamLevel(t, bx, bz, g[q + 6]));
      if (pts.length % 15 === 0) { R.at(bx, bz, o); wood += o.wood; low = Math.min(low, o.wood); n++; if (lakeAt(bx, bz) > 0.2 || o.fall > 0.1) { ok = false; break; } }
      const nx = from.get(key(bx, bz)); if (!nx) { ok = false; break; } [t, q] = nx;
    }
    if (ok && n && wood / n > 0.4 && low > 0.15 && open(pts)) return new Float32Array(pts);
  }
  return null;
}
// one point, for finding a place to stand
// the pieces of path within a box, as ax, az, bx, bz; a path is held by the tile its middle lies in, and may reach some way beyond it
export function paths(x0, z0, x1, z1) {
  const out = []; for (let j = Math.floor((z0 - 900) / TILE); j <= Math.floor((z1 + 900) / TILE); j++) for (let i = Math.floor((x0 - 900) / TILE); i <= Math.floor((x1 + 900) / TILE); i++) {
    const t = tiles.get(tileKey(i, j)); if (!t) continue; const p = t.paths;
    for (let q = 0; q < p.length; q += PSEG) if (Math.max(p[q], p[q + 2]) >= x0 && Math.min(p[q], p[q + 2]) <= x1 && Math.max(p[q + 1], p[q + 3]) >= z0 && Math.min(p[q + 1], p[q + 3]) <= z1) out.push(p[q], p[q + 1], p[q + 2], p[q + 3]);
  }
  return new Float64Array(out);
}
export function probe(x, z) { const o = new Region(x - 1, z - 1, 2, 0.5).at(x, z, {}); return o; }
// open ground beside a path with a stream near and a view: where a visitor first stands
export function findStart(tx, tz) {
  const t = tiles.get(tileKey(tx, tz)); let best = null, bs = -1e9; const p = t.paths;
  for (let q = 0; q < p.length; q += PSEG * 7) {
    const x = p[q], z = p[q + 1]; if (Math.abs(x - (tx + 0.5) * TILE) > 1500 || Math.abs(z - (tz + 0.5) * TILE) > 1500) continue;
    valley(x, z); const rel = V.h - baseLevel(x); if (rel < 25 || rel > 130) continue; const g = [V.gx, V.gz], o = probe(x, z); if (o.wood > 0.25 || o.q < 3) continue;
    let s = 1.4 - Math.abs(rel - 70) / 60 - Math.abs(Math.hypot(...g) - 0.15) * 3 + (hash(x | 0, z | 0, 360)) * 0.4; let near = 0; for (let a = 0; a < 8; a++) near += probe(x + 70 * Math.cos(a * 0.785), z + 70 * Math.sin(a * 0.785)).wood; s += near > 0.6 && near < 4 ? 0.8 : 0;
    const l = Math.hypot(...g) + 1e-6, v0 = V.h; valley(x - g[0] / l * 500, z - g[1] / l * 500); s += Math.min(1, (v0 - V.h) / 60); if (s > bs) { bs = s; best = { x, z, yaw: Math.atan2(g[0], g[1]) }; }
  }
  return best || { x: (tx + 0.5) * TILE, z: (tz + 0.5) * TILE, yaw: 0 };
}
