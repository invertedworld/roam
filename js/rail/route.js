/* The course of the railway. One line of two tracks runs along the valley of each large river, from west to east without end.

   A line is surveyed in sections, each from the middle of one tile of land to the middle of the next. At a node, where two
   sections meet, the place of the line, its height, its bearing and its gradient are settled from the ground there alone,
   so that every section can be surveyed by itself and still joins its neighbours without a step. Between the nodes the
   course is found as an engineer would find it. Of all the ways across the ground that bend no more sharply than a train
   can follow, the one is taken that costs least in earthworks; then of all the profiles no steeper than the ruling gradient,
   the cheapest again. A shallow spur is cut through and a deep one tunnelled, a shallow hollow is filled and a deep one
   crossed on arches. Runs in the workers, but for box, sectionsIn and guide, which the page uses too. */
import { clamp, lerp, smooth, hash, gnoise } from '../util.js';
import { TILE, STREAM_A, SEG, baseLevel, valleyZ, riverAt } from '../landform.js';

export const RAIL = 0.72;                                 // the top of the rails above the formation, on which the ballast lies
export const HALF = 5.2;                                  // half the width of the formation
export const TRACK = 1.75;                                // from the middle of the line to the middle of each track
export const SAMPLE = 4, REC = 8;                         // metres between the points kept of a section, and the numbers kept of each: x, height of the formation, z, yaw, gradient, curvature, kind, how rocky
export const OPEN = 0, ARCHES = 1, TUNNEL = 2;
export const PORTAL = 8.3, WING = 7.4;                     // the height of a tunnel's face above the formation, and how far from the middle its wings begin to slope down
const SPACE = 5200, WIDE = 640, ROW = 16, LEG = 128, LEGS = TILE / LEG, MOST = 7, FALL = 0.0021;
export const nodeX = i => (i + 0.5) * TILE;

// where the line would run if the ground did not matter: along one flank of the valley, and here and there over to the other
export function guide(k, x) {
  const o = 1050 * gnoise(x / 6100, k * 3.37, 500) + 330 * gnoise(x / 2300, k * 5.11, 501), s = o < 0 ? -1 : 1;
  return valleyZ(k, x) + (Math.abs(o) < 300 ? 300 * Math.sin(clamp(o / 300, -1, 1) * 1.5708) : o + s * 0);
}
// the ground a section may take up, as x0, z0, x1, z1
const boxes = new Map();
export function box(k, i) {
  const key = k + ':' + i; let b = boxes.get(key); if (b) return b;
  let lo = 1e9, hi = -1e9; for (let q = -1; q <= 33; q++) { const z = guide(k, nodeX(i) + q * LEG); lo = Math.min(lo, z); hi = Math.max(hi, z); }
  b = [nodeX(i) - 60, lo - WIDE - 60, nodeX(i + 1) + 60, hi + WIDE + 60]; if (boxes.size > 4000) boxes.clear(); boxes.set(key, b); return b;
}
// the sections that may touch a piece of ground
export function sectionsIn(x0, z0, x1, z1) {
  const out = []; for (let k = Math.floor((z0 - 4400) / SPACE); k <= Math.ceil((z1 + 4400) / SPACE); k++) for (let i = Math.floor(x0 / TILE - 0.52); i <= Math.floor(x1 / TILE - 0.48); i++) { const b = box(k, i); if (b[0] < x1 && b[2] > x0 && b[1] < z1 && b[3] > z0) out.push([k, i]); } return out;
}

/* env: height(x, z) the valleys' ground with its slope and cliffs, as { h, gx, gz, crag }; lake(x, z) how near a lake is, 0 to 1;
   segs(x0, z0, x1, z1, f) every piece of stream in a box; at(x, z) the finished ground, without the railway */
const nodes = new Map();
function node(k, i, env) {
  const key = k + ':' + i; if (nodes.has(key)) return nodes.get(key);
  const x = nodeX(i), g = guide(k, x), want = 17 + 30 * hash(i, k, 502), wet = []; env.segs(x - 90, g - WIDE, x + 90, g + WIDE, (s, q) => { if (s[q + 9] >= STREAM_A) wet.push((s[q] + s[q + 4]) / 2, (s[q + 1] + s[q + 5]) / 2); });
  let best = null, bv = 1e9; for (let r = Math.ceil((g - 400) / ROW); r * ROW <= g + 400; r++) {
    const z = r * ROW, V = env.height(x, z), rel = V.h - baseLevel(x), sl = Math.hypot(V.gx, V.gz), lake = env.lake(x, z); let near = 1e9; for (let q = 0; q < wet.length; q += 2) near = Math.min(near, Math.hypot(wet[q] - x, wet[q + 1] - z));
    const v = Math.abs(rel - want) / 9 + 5 * Math.max(0, sl - 0.12) + 40 * lake + 4 * V.crag + 6 * (1 - smooth(20, 75, near)) + Math.abs(z - g) / 260 + (rel < 8 ? (8 - rel) * 0.6 : 0); if (v < bv) { bv = v; best = { r, z, y: Math.max(V.h + 0.3, baseLevel(x) + 6) }; }
  }
  best.x = x; best.m = clamp(Math.round((guide(k, x + 420) - guide(k, x - 420)) / 840 * LEG / ROW), -4, 4); if (nodes.size > 400) nodes.clear(); nodes.set(key, best); return best;
}
/* what the works cost, in the terms of one sample of the line: a turn of the course, the most that ground above the line and below it can cost, the same for the profile, and a change of gradient.
   They are set so that a tunnel comes about once in four kilometres and a tall viaduct a little oftener */
export const T = { bend: 0.5, deep: 0.5, high: 1.1, bore: 0.3, arch: 0.6, change: 0.12 };
const spline = (a, b, c, d, t, o) => {                     // a uniform cubic B-spline and its first two slopes
  const t2 = t * t, t3 = t2 * t; o[0] = ((1 - 3 * t + 3 * t2 - t3) * a + (4 - 6 * t2 + 3 * t3) * b + (1 + 3 * t + 3 * t2 - 3 * t3) * c + t3 * d) / 6;
  o[1] = (-(1 - 2 * t + t2) * a + (3 * t2 - 4 * t) * b + (1 + 2 * t - 3 * t2) * c + t2 * d) / 2; o[2] = (1 - t) * a + (3 * t - 2) * b + (1 - 3 * t) * c + t * d; return o;
};

const COLS = 4, CS = LEG / COLS;                          // samples of the ground to a leg
function plan(k, A, B, x0, env, want) {                    // the rows of the course at every leg, from node A to node B; want(x): the height the line would have
  const lo = Math.floor((Math.min(...Array.from({ length: LEGS + 1 }, (_, q) => guide(k, x0 + q * LEG))) - WIDE) / ROW), hi = Math.ceil((Math.max(...Array.from({ length: LEGS + 1 }, (_, q) => guide(k, x0 + q * LEG))) + WIDE) / ROW), R = hi - lo + 1, N = LEGS * COLS + 1;
  const G = env.grid ||= (() => {
    const c = new Float32Array(N * R), h = new Float32Array(N * R);
    for (let i = 0; i < N; i++) for (let r = 0; r < R; r++) { const x = x0 + i * CS, z = (lo + r) * ROW, g = guide(k, x), d = Math.abs(z - g); if (d > WIDE + 40) { c[i * R + r] = 9; continue; } const V = env.height(x, z), sl = Math.hypot(V.gx, V.gz); h[i * R + r] = V.h; c[i * R + r] = 2.2 * Math.max(0, sl - 0.3) + 7 * env.lake(x, z) + 0.8 * V.crag + 0.35 * smooth(WIDE * 0.55, WIDE, d); }
    env.segs(x0 - 20, lo * ROW, x0 + TILE + 20, hi * ROW, (s, q) => { if (s[q + 9] < STREAM_A) return; const big = s[q + 9] > 5e7, i = Math.round((s[q] - x0) / CS), r = Math.round(s[q + 1] / ROW) - lo, n = big ? 6 : 1; for (let b = -n; b <= n; b++) for (let a = big ? -2 : 0; a <= (big ? 2 : 0); a++) { const e = (i + a) * R + r + b; if (i + a >= 0 && i + a < N && r + b >= 0 && r + b < R) c[e] = Math.max(c[e], big ? 1.1 : 0.7); } });
    return { c, h };
  })();
  const M = 2 * MOST + 1, S = R * M, INF = 1e9; let was = new Float32Array(S).fill(INF), now = new Float32Array(S); const from = new Int8Array((LEGS + 1) * S), H = Array.from({ length: N }, (_, i) => want(x0 + i * CS));
  const cost = (i, r) => { const e = i * R + r, d = G.h[e] - H[i]; return G.c[e] + (d > 0 ? Math.min((d / 13) ** 2, T.deep) : d > -9 ? T.high * (d / 9) ** 2 : T.high + 0.01 * (-d - 9)); };
  // the first leg and the last lie straight on the node's own bearing
  const leg = (q, r, m) => { let v = 0; for (let e = 1; e <= COLS; e++) { const f = r + m * e / COLS, a = Math.floor(f), u = f - a, i = q * COLS + e; if (a < 0 || a + 1 >= R) return INF; v += cost(i, a) * (1 - u) + (u ? cost(i, a + 1) * u : 0); } return v; };
  was[(A.r - lo + A.m) * M + A.m + MOST] = 0;
  for (let q = 1; q < LEGS; q++) {
    now.fill(INF); for (let r = 0; r < R; r++) for (let m = -MOST; m <= MOST; m++) {
      const v0 = was[r * M + m + MOST]; if (v0 >= INF) continue; const last = q === LEGS - 1;
      for (let d = -2; d <= 2; d++) { const n = m + d; if (n < -MOST || n > MOST || (last && n !== B.m)) continue; const e = r + n; if (e < 0 || e >= R) continue; const v = v0 + leg(q, r, n) + (d === 0 ? 0 : d * d === 1 ? T.bend : T.bend * 5); const o = e * M + n + MOST; if (v < now[o]) { now[o] = v; from[(q + 1) * S + o] = d; } }
    }
    const t = was; was = now; now = t;
  }
  let r = B.r - lo, m = B.m; const rows = new Array(LEGS + 1); rows[LEGS] = r; if (was[r * M + m + MOST] >= INF) return null;
  for (let q = LEGS; q > 1; q--) { const d = from[q * S + r * M + m + MOST]; r -= m; m -= d; rows[q - 1] = r; } rows[0] = A.r - lo; return rows.map(v => (v + lo) * ROW);
}
// points at even distances along the course
function trace(z, A, B, x0) {
  const P = [z[0] - A.m * ROW, ...z, z[LEGS] + B.m * ROW], K = 16, o = [0, 0, 0], fine = [[x0, z[0], 0]]; let run = 0;
  for (let q = 0; q < LEGS; q++) for (let e = 1; e <= K; e++) { spline(P[q], P[q + 1], P[q + 2], P[q + 3], e / K, o); const x = x0 + (q + e / K) * LEG, l = fine[fine.length - 1]; run += Math.hypot(x - l[0], o[0] - l[1]); fine.push([x, o[0], run]); }
  const n = Math.round(run / SAMPLE), ds = run / n, X = new Float64Array(n + 1), Z = new Float64Array(n + 1), T = new Float64Array(n + 1), C = new Float64Array(n + 1);
  for (let i = 0, f = 0; i <= n; i++) {
    const s = i * ds; while (f < fine.length - 2 && fine[f + 1][2] < s) f++; const a = fine[f], b = fine[f + 1], t = clamp((s - a[2]) / (b[2] - a[2]), 0, 1), u = (a[0] + (b[0] - a[0]) * t - x0) / LEG, q = Math.min(LEGS - 1, Math.floor(u));
    spline(P[q], P[q + 1], P[q + 2], P[q + 3], u - q, o); const g = o[1] / LEG; X[i] = x0 + u * LEG; Z[i] = o[0]; T[i] = Math.atan2(-1, -g); C[i] = o[2] / (LEG * LEG) / Math.pow(1 + g * g, 1.5);
  }
  return { n, ds, L: run, X, Z, T, C };
}
/* The profile. ground: at each point of the course what lies there: its height, the level of any water that must be crossed, and how
   far below the ground a tunnel would have to pass */
function profile(c, G, y0, y1) {
  const ST = 16, N = Math.round(c.n / ST), len = c.L / N, D = y1 - y0 + FALL * c.L, q = 0.2, J = Math.round(D / q), odd = D - J * q, SPAN = 230, off = SPAN - Math.min(0, J), S = off + Math.max(0, J) + SPAN + 1, LO = -4, HI = 5, M = HI - LO + 1, INF = 1e9;
  const per = c.n / N, E = 6, cost = new Float32Array(S * (N * E + 1));
  for (let i = 0; i <= N * E; i++) {
    const at = Math.min(c.n, Math.round(i / E * per)), s = i / E * len, g = G.h[at], w = G.w[at];
    for (let j = 0; j < S; j++) {
      const y = y0 - FALL * s + (j - off) * q, d = g - y; let v = d > 0 ? d < 12 ? 0.55 * (d / 12) ** 2 : d < 15 ? 0.55 + (d - 12) * 0.1 : T.bore : d > -8 ? T.arch * (d / 8) ** 2 : T.arch + 0.008 * (-d - 8);
      if (w > -1e8 && y < w && d < 15) v += 3 + (w - y) * 0.6; cost[i * S + j] = v;
    }
  }
  let was = new Float32Array(S * M).fill(INF), now = new Float32Array(S * M); const from = new Int8Array((N + 1) * S * M); was[off * M - LO] = 0;
  for (let i = 0; i < N; i++) {
    now.fill(INF); const last = i === N - 1; for (let j = 0; j < S; j++) for (let m = 0; m < M; m++) {
      const v0 = was[j * M + m]; if (v0 >= INF) continue; for (let d = -1; d <= 1; d++) {
        const n = m + d; if (n < 0 || n >= M || ((last || !i) && n !== -LO)) continue; const e = j + n + LO; if (e < 0 || e >= S) continue; let v = v0 + (d ? T.change : 0) + 0.006 * (n + LO) ** 2; for (let t = 1; t <= E; t++) v += cost[(i * E + t) * S + Math.round(j + (n + LO) * t / E)];
        const o = e * M + n; if (v < now[o]) { now[o] = v; from[(i + 1) * S * M + o] = d; }
      }
    }
    const t = was; was = now; now = t;
  }
  const y = new Array(N + 1); let j = off + J, m = -LO; if (was[j * M + m] >= INF) return null; for (let i = N; i >= 0; i--) { y[i] = y0 - FALL * i * len + (j - off) * q + odd * smooth(1, N - 1, i); if (i) { const d = from[i * S * M + j * M + m]; j -= m + LO; m -= d; } }
  const P = [y[0] + FALL * len, ...y, y[N] - FALL * len], F = new Float64Array(c.n + 1), I = new Float64Array(c.n + 1), o = [0, 0, 0];
  for (let i = 0; i <= c.n; i++) { const u = i / c.n * N, e = Math.min(N - 1, Math.floor(u)); spline(P[e], P[e + 1], P[e + 2], P[e + 3], u - e, o); F[i] = o[0]; I[i] = o[1] / len; } return { F, I };
}
const line = (A, B) => x => lerp(A.y, B.y, (x - A.x) / (B.x - A.x));

export function survey(k, i, env) {
  const A = node(k, i, env), B = node(k, i + 1, env), x0 = nodeX(i); let c = null, p = null, G = null, want = line(A, B);
  for (let go = 0; go < 2; go++) {
    const z = plan(k, A, B, x0, env, want); if (!z) { if (p) break; throw new Error('no course for section ' + k + ':' + i); } c = trace(z, A, B, x0);
    const n = c.n + 1, h = new Float64Array(n), lo = new Float64Array(n), w = new Float64Array(n).fill(-1e9), wq = new Float64Array(n).fill(99), sw = new Float64Array(n), o = {};
    for (let q = 0; q < n; q++) {
      const tx = -Math.sin(c.T[q]), tz = -Math.cos(c.T[q]); env.at(c.X[q], c.Z[q], o); h[q] = o.h; if (o.area >= STREAM_A && o.q < 3.5) { w[q] = o.level + (o.area > 5e7 ? 6.5 : 4.4 + 0.5 * Math.min(2, o.sw)); wq[q] = o.q; sw[q] = o.sw; }
      let l = o.h; for (const e of [-7, 7]) { env.at(c.X[q] - tz * e, c.Z[q] + tx * e, o); l = Math.min(l, o.h); if (o.area >= STREAM_A && o.q < 1.5) { w[q] = Math.max(w[q], o.level + (o.area > 5e7 ? 6.5 : 4.4)); wq[q] = Math.min(wq[q], Math.max(o.q, 1)); } } lo[q] = l;
    }
    G = { h, lo, w, wq, sw }; p = profile(c, G, A.y, B.y) || p; if (!p) throw new Error('no profile for section ' + k + ':' + i);
    const { X, n: cn } = c, F = p.F; let e = 0; want = x => { if (x <= X[0]) return F[0]; if (e >= cn || X[e] > x) e = 0; while (e < cn - 1 && X[e + 1] < x) e++; return F[e]; };
  }
  return finish(k, i, c, p, G);
}
function finish(k, i, c, p, G) {
  const n = c.n + 1, ds = c.ds, F = p.F, kind = new Uint8Array(n), runs = (test, least, f) => { for (let a = 0; a < n; a++) { if (!test(a)) continue; let b = a; while (b + 1 < n && test(b + 1)) b++; if ((b - a) * ds >= least) f(a, b); a = b; } };
  const edge = q => q < 5 || q > n - 6;                    // the line is always open where two sections meet
  // tunnels, where the hill stands well over the line on both sides
  runs(q => !edge(q) && G.lo[q] - F[q] > PORTAL + 0.4, 44, (a, b) => { let top = 0; for (let q = a; q <= b; q++) top = Math.max(top, G.h[q] - F[q]); if (top > 13.5) kind.fill(TUNNEL, a, b + 1); });
  // arches: over a deep hollow from bank to bank, and over any stream
  runs(q => !edge(q) && !kind[q] && F[q] - G.lo[q] > 4.4, 26, (a, b) => { let top = 0; for (let q = a; q <= b; q++) top = Math.max(top, F[q] - G.lo[q]); if (top > 9.2) kind.fill(ARCHES, a, b + 1); });
  for (let q = 5; q < n - 5; q++) if (G.wq[q] < 2.2 && F[q] > G.w[q] - 4.6 && kind[q] !== TUNNEL) for (let e = Math.max(5, q - 2); e <= Math.min(n - 6, q + 2); e++) if (kind[e] !== TUNNEL) kind[e] = ARCHES;
  for (let a = 0; a < n; a++) if (kind[a] === ARCHES) { let b = a; while (b + 1 < n && kind[b + 1] === ARCHES) b++; let e = b + 1; while (e < n && kind[e] === OPEN && (e - b) * ds < 34) e++; if (e < n && kind[e] === ARCHES && (e - b) * ds < 34) { kind.fill(ARCHES, b, e); a--; continue; } a = b; }   // two with little between them are one
  const zones = []; for (let a = 0; a < n; a++) if (kind[a]) { let b = a; while (b + 1 < n && kind[b + 1] === kind[a]) b++; let top = 0; for (let q = a; q <= b; q++) top = Math.max(top, Math.abs(F[q] - G.h[q])); zones.push({ kind: kind[a], a: a * ds, b: b * ds, top }); a = b; }
  const rec = new Float64Array(n * REC), low = new Float32Array(n), foot = new Float32Array(n); for (let q = 0; q < n; q++) { rec.set([c.X[q], F[q], c.Z[q], c.T[q], p.I[q], c.C[q], kind[q], smooth(-0.1, 0.35, gnoise(c.X[q] / 300, k * 7.7 + c.Z[q] / 900, 503))], q * REC); low[q] = G.h[q]; foot[q] = G.lo[q]; }
  return { k, i, n: c.n, ds, L: c.L, rec, low, foot, zones };
}

/* ---------- the earthworks ----------
   Works holds the pieces of line near a piece of ground, and shapes the ground to them: down into a cutting, up on to a bank, or
   left alone under arches and over a tunnel. */
const sections = new Map();
export const addSection = s => sections.set(s.k + ':' + s.i, s), section = (k, i) => sections.get(k + ':' + i), dropSection = key => sections.delete(key);
export const REACH = 46; const TWO = 2, PS = 12;           // samples to a piece; the numbers of a piece: ax, ay, az, bx, by, bz, kind, rocky, end before, end after, length, 0
const side = (d, k) => d <= 0 ? 0 : d < 20 ? d * k : 20 * k + (d - 20) * (k + 1.6);   // the slope of a cutting, drawn in more steeply when it has run far, so that it always meets the hill
export class Works {
  static near(x0, z0, size, cell) { if (!sections.size || cell > 32) return null; const P = [], M = REACH + cell; for (const [k, i] of sectionsIn(x0 - M, z0 - M, x0 + size + M, z0 + size + M)) {
      const s = section(k, i); if (!s) continue; const r = s.rec, step = cell >= 8 ? 4 : TWO, find = x => { let a = 0, b = s.n; while (a < b) { const m = (a + b) >> 1; if (r[m * REC] < x) a = m + 1; else b = m; } return a; };   /* x grows all the way along a section */
      for (let q = Math.max(0, Math.floor(find(x0 - M) / step) * step - step), end = Math.min(s.n, find(x0 + size + M) + step); q < end; q += step) {
        const a = q * REC, e = Math.min(s.n, q + step), b = e * REC, R = REACH + cell; if (Math.max(r[a], r[b]) < x0 - R || Math.min(r[a], r[b]) > x0 + size + R || Math.max(r[a + 2], r[b + 2]) < z0 - R || Math.min(r[a + 2], r[b + 2]) > z0 + size + R) continue;
        // a piece within which the kind changes is parted there
        for (let u = q; u < e;) { let v = u + 1; const kd = Math.max(r[u * REC + 6], r[v * REC + 6]) ; while (v < e && Math.max(r[v * REC + 6], r[(v + 1) * REC + 6]) === kd) v++; const A = u * REC, B = v * REC, open = kd === OPEN; P.push(r[A], r[A + 1], r[A + 2], r[B], r[B + 1], r[B + 2], kd, r[A + 7], open ? r[A + 6] : 0, open ? r[B + 6] : 0, Math.hypot(r[B] - r[A], r[B + 2] - r[A + 2]), 0); u = v; }
      }
    } return P.length ? new Works(P, x0, z0, size, cell) : null; }
  constructor(P, x0, z0, size, cell) {
    this.P = P; this.x0 = x0; this.z0 = z0; this.cell = cell; const bin = this.bin = Math.max(16, size / 24), B = this.B = Math.ceil(size / bin) + 2; this.bins = new Array(B * B); const f = v => clamp(Math.floor(v / bin) + 1, 0, B - 1), R = REACH + cell;
    for (let p = 0; p < P.length; p += PS) for (let j = f(Math.min(P[p + 2], P[p + 5]) - R - z0); j <= f(Math.max(P[p + 2], P[p + 5]) + R - z0); j++) for (let i = f(Math.min(P[p], P[p + 3]) - R - x0); i <= f(Math.max(P[p], P[p + 3]) + R - x0); i++) (this.bins[j * B + i] ||= []).push(p);
    this.d = 99; this.y = 0; this.kind = 0;
  }
  /* shapes the ground at a point: gives its new height. d becomes how far the point lies from the middle of the line, kind what the line is there,
     moved how far the ground was raised or lowered */
  shape(x, z, h, q, level) {
    this.d = 99; this.moved = 0; this.rocky = 0; const { bin, B, P, cell: c } = this, L = this.bins[clamp(Math.floor((z - this.z0) / bin) + 1, 0, B - 1) * B + clamp(Math.floor((x - this.x0) / bin) + 1, 0, B - 1)]; if (!L) return h;
    let best = 1e9, bp = -1, bt = 0, lat = 0, past = 0, how = 0, any = 1e9, ak = 0;
    for (const p of L) {
      const ax = P[p], az = P[p + 2], ex = P[p + 3] - ax, ez = P[p + 5] - az, l = P[p + 10], u = ((x - ax) * ex + (z - az) * ez) / (l * l), t = clamp(u, 0, 1), d = Math.hypot(x - ax - ex * t, z - az - ez * t);
      if (d < any) { any = d; ak = P[p + 6]; } if (P[p + 6] !== OPEN) continue;
      if (d < best) { best = d; bp = p; bt = t; const over = u < 0 ? -u * l : u > 1 ? (u - 1) * l : 0, end = u < 0 ? P[p + 8] : u > 1 ? P[p + 9] : 0; past = end ? over : 0; how = end; lat = end ? Math.abs((x - ax) * ez - (z - az) * ex) / l : d; }
    }
    this.d = any; this.kind = ak; this.best = best; if (bp < 0 || best > REACH + c) return h;
    const F = lerp(P[bp + 1], P[bp + 4], bt) - (c > 1 ? 0.05 * c : 0), rocky = this.rocky = P[bp + 7], w = Math.max(HALF, 3.2 + 0.8 * c), k = lerp(0.74, 1.75, rocky); let r = h;
    // the cutting, which ends at a tunnel in a face as high as its portal
    if (past <= 0 || how === TUNNEL) { let s = F + side(lat - w, k); if (past > c * 1.01 + 0.3) s = Math.max(s, F + PORTAL - 0.35 + (past - c) * 0.75 - Math.max(0, lat - WING)); if (s < r) { r = s; if (q < 3 && q > 0 && lat > w) r = Math.min(h, Math.max(r, level + 0.3)); if (q <= 0 && lat > w) r = h; } }
    // the bank, whose end slopes down more steeply beneath the first of the arches
    if (past <= 0 || how === ARCHES) { const s = F - Math.max(0, lat - w) * 0.62 - past * 1.25; if (s > r && !(q < 0.4 && best > w)) r = s; }
    this.moved = r - h; return r;
  }
}
