/* The surface of the streams, on the points of the ground as it is drawn close by, half a metre apart, and at the wider spacing of the ground farther off. The ground and its water
   come from one function (Region.at), so that at each point there is one height of ground and one of water. The surface is drawn
   over every square of four points with water at any of them. A point on the bank takes the level of the water beside it, held
   beneath its ground: so the edge of what is drawn lies under the ground all the way round, and the shore that is seen is where
   the two surfaces meet. The surface runs on under the banks as far as the water can come when its level is raised, and each point
   of it knows how far it can rise: where the ground beyond is too low to hold the water, it comes down to that ground. */
import { clamp, lerp, smooth } from './util.js';
const WIDE = 10, NEAR = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
export const wideOf = hw => hw * 1.55 + 1.1 * smooth(0.2, 1, hw) + 0.15;
/* R the region, segs its pieces of stream, SEG their length in it, lo and hi the areas drained between which a course is a
   stream; along(e, t) how far the water has dropped just above a place along piece e */
export function streamSurface(R, x0, z0, size, SEG, lo, hi, along) {
  const STEP = R.cell, REACH = Math.ceil(WIDE / STEP), LEAN = 0.2 * STEP, APRON = REACH + Math.ceil(2.5 / LEAN) + 2;   /* the margin takes in all that can bear on a point of the square: how far the banks are followed, and from there how far the lean runs back */
  const n = size / STEP, S = R.S, W = n + 1 + 2 * APRON, P = new Map(), o = {}, id = (i, j) => (j + APRON) * W + i + APRON, unbanked = [];
  const at = (i, j) => {
    const k = id(i, j); let p = P.get(k); if (p) return p; R.at(x0 + i * STEP, z0 + j * STEP, o); const water = o.level > o.h && o.q < 0.6, ours = o.area >= lo && o.area < hi;
    p = { i, j, h: o.h, y: o.level, own: o.level, wet: water && ours, other: water && !ours && o.area >= hi, room: 0, by: o.by, sw: o.sw, q: o.q, fall: o.fall, fx: o.fx, fz: o.fz, v: -1 }; P.set(k, p); return p;
  };
  // the points within reach of a stream's bed
  const wet = []; for (let e = 0; e < S.length; e += SEG) {
    if (S[e + 9] < lo || S[e + 9] >= hi) continue; const r = Math.max(S[e + 3], S[e + 7]) * 1.2 + 1, a = [S[e] - x0, S[e + 4] - x0], b = [S[e + 1] - z0, S[e + 5] - z0], ex = a[1] - a[0], ez = b[1] - b[0], ll = ex * ex + ez * ez + 1e-9;
    for (let j = Math.max(-APRON, Math.floor((Math.min(...b) - r) / STEP)); j <= Math.min(n + APRON, Math.ceil((Math.max(...b) + r) / STEP)); j++) for (let i = Math.max(-APRON, Math.floor((Math.min(...a) - r) / STEP)); i <= Math.min(n + APRON, Math.ceil((Math.max(...a) + r) / STEP)); i++) {
      const k = id(i, j); if (P.has(k)) continue; const px = i * STEP - a[0], pz = j * STEP - b[0], t = clamp((px * ex + pz * ez) / ll, 0, 1); if (Math.hypot(px - ex * t, pz - ez * t) < r) { const p = at(i, j); if (p.wet) wet.push(p); }
    }
  }
  // the height that the water at a point can gain, from its course and its width; and how far across the stream it lies
  const course = p => { const e = p.by, hw = Math.max(0.05, p.sw); p.side = p.drop = p.room = 0; if (e < 0 || S[e + 9] < lo || S[e + 9] >= hi) return; const ex = S[e + 4] - S[e], ez = S[e + 5] - S[e + 1], px = p.i * STEP + x0 - S[e], pz = p.j * STEP + z0 - S[e + 1], l = along(e, clamp((px * ex + pz * ez) / (ex * ex + ez * ez + 1e-9), 0, 1)); p.side = clamp((ex * pz - ez * px) / Math.sqrt(ex * ex + ez * ez + 1e-9) / wideOf(hw), -1, 1); p.drop = l; p.room = Math.min(0.5, 0.1 + 0.045 * hw) + 2 * Math.min(1, 0.3 + 0.3 * hw); };
  /* the banks: ring by ring outwards from the water, each point at the mean level of those within it, until the ground stands above
     the highest that the water can come. A bank lower than the water beside it is counted; the water ends there */
  const open = []; for (const p of wet) { p.ring = 0; p.lv = p.y; course(p); }
  let edge = wet; for (let r = 1; r <= REACH && edge.length; r++) {
    const next = []; for (const p of edge) { if (r > 1 && ((p.h < p.lv - 0.02 && !p.fill) || p.h > p.lv + p.room + 0.05)) continue; for (const [a, b] of NEAR) { const i = p.i + a, j = p.j + b; if (i < -APRON || j < -APRON || i > n + APRON || j > n + APRON) continue; const g = at(i, j); if (g.ring === undefined && !g.other) { g.ring = r; next.push(g); } } }
    for (const g of next) { let s = 0, c = 0, up = 0, top = -1e9, from = null; for (const [a, b] of NEAR) { const m = P.get(id(g.i + a, g.j + b)); if (!m || m.ring === undefined || m.ring >= r) continue; s += m.lv; up += m.room; c++; if (m.lv > top) { top = m.lv; from = m; } } g.lv = s / c; g.from = from; g.rise = up / c; if (r === 1 && g.h < Math.min(top, g.own) - 0.1 && Math.abs(g.own - g.lv) >= 0.3) unbanked.push([top - g.h, x0 + g.i * STEP, z0 + g.j * STEP, from.sw]); }
    for (const g of next) { g.fill = r === 1 && g.own > g.h && g.lv - g.h < 1 && Math.abs(g.own - g.lv) < 0.3;   /* a hollow beside the stream, lower than its water, is filled */ g.y = g.fill ? g.lv : Math.min(g.lv, g.h - 0.02); if (g.by < 0 || g.by !== g.from.by) { g.by = g.from.by; g.sw = g.from.sw; g.fx = g.from.fx; g.fz = g.from.fz; } course(g); g.room = g.rise; if ((g.h < g.lv - 0.02 && !g.fill) || (r === REACH && g.h < g.lv + g.room + 0.05)) { g.most = Math.max(0, g.h - 0.02 - g.lv); open.push(g); } } edge = next;
  }
  // back from the low ground the water gains its full rise little by little
  for (let k = 0; k < open.length; k++) { const p = open[k], t = p.most + LEAN; for (const [a, b] of NEAR) { const m = P.get(id(p.i + a, p.j + b)); if (m && m.ring !== undefined && t < (m.most ?? 9) - 1e-6 && t < m.room) { m.most = t; open.push(m); } } }
  const M = { pos: [], flow: [], side: [], hold: [], foam: [], big: [], idx: [], lo: 1e9, hi: -1e9, unbanked };
  const level = (i, j) => { const p = P.get(id(i, j)); return p && (p.ring !== undefined || p.other) ? p.y : null; };
  const vertex = p => {
    if (p.v >= 0) return p.v; p.v = M.side.length; const x = p.i * STEP, z = p.j * STEP; let fl = Math.hypot(p.fx, p.fz), fx = 1, fz = 0; if (fl > 1e-6) { fx = p.fx / fl; fz = p.fz / fl; }
    // how steeply the water runs, and how far it has dropped in the last metres, from the surface itself
    const look = d => level(Math.round(p.i + fx * d / STEP), Math.round(p.j + fz * d / STEP)) ?? p.y, s = Math.max(0.75, STEP), a = look(-s), b = look(s), up = look(-2.4), hw = Math.max(0.05, p.sw), e = p.by, side = p.side ?? 0, drop = p.drop ?? 0, rise = p.other ? 99 : Math.max(0, (p.most === 0 ? p.y : p.lv) + Math.min(p.room, p.most ?? 9) - p.y);
    M.pos.push(x, p.y, z); M.flow.push(fx, fz, clamp(Math.max((a - b) / (2 * s), STEP > 1 ? 1.5 * p.fall : 0), 0, 4), hw); M.side.push(side); M.hold.push(rise); if (e >= 0 && S[e + 9] >= 5e7 && S[e + 9] < hi) M.big.push(p.v); { const over = smooth(0.8, 1.6, Math.max((a - p.y) / s, (up - p.y) / 2.4 / 0.75)); M.foam.push(Math.min(1.3, Math.max(drop, over * (0.2 * Math.max(0, a - p.y) + 0.45 * Math.max(0, up - p.y))))); }   /* white where the water breaks over a drop; a stream that runs evenly down a slope stays clear */ M.lo = Math.min(M.lo, p.y); M.hi = Math.max(M.hi, p.y); return p.v;
  };
  // the squares, cut across as those of the ground are, so that the two surfaces meet as straight lines within each half
  const done = new Set(); for (const p of P.values()) for (const [a, b] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) {
    if (p.ring === undefined) continue; const i = p.i + a, j = p.j + b, k = id(i, j); if (i < 0 || j < 0 || i >= n || j >= n || done.has(k)) continue; done.add(k); const q = [P.get(k), P.get(k + 1), P.get(k + W), P.get(k + W + 1)]; if (q.some(c => !c || (c.ring === undefined && !c.other))) continue; if (!q.some(c => c.ring === 0 || ((c.h >= c.lv - 0.02 || c.fill) && c.h < c.lv + c.room + 0.05))) continue;
    const [A, B, C, D] = q.map(vertex); M.idx.push(A, C, B, B, C, D);
  }
  return M;
}
