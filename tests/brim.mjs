// Finds places where raised water stands out into the air beyond its banks: node tests/brim.mjs [seed] [level] [x0 z0 size]
import { setSeed, seedNumber } from '../js/util.js'; import * as lf from '../js/landform.js'; import * as L from '../js/landscape.js';
const [seed = 'ALBION', V = 2, X = 0, Z = 0, S = 2048] = process.argv.slice(2).map((v, i) => i ? +v : v), T = lf.TILE, N = 512; setSeed(seedNumber(seed));
for (let j = Math.floor((Z - 1000) / T); j <= Math.floor((Z + S + 1000) / T); j++) for (let i = Math.floor((X - 1000) / T); i <= Math.floor((X + S + 1000) / T); i++) L.addTile(lf.makeTile(i, j));
// (a fall hangs clear of the rock at any level, and is left out)
let n = 0, ms = 0, rise = 0; const bad = [], o = {};
for (let pz = Math.floor(Z / N); pz * N < Z + S; pz++) for (let px = Math.floor(X / N); px * N < X + S; px++) {
  const t0 = performance.now(), w = L.water(px * N, pz * N, N); ms += performance.now() - t0; if (!w) continue; const R = new L.Region(px * N - 20, pz * N - 20, N + 40, 0.5), used = new Set(w.idx);
  // the streams' own surface: the points along its edge, at the height to which each has risen
  if (w.fine) { const edges = new Map(), I = w.idx; for (let k = 0; k < I.length; k += 3) for (let e = 0; e < 3; e++) { const a = I[k + e], b = I[k + (e + 1) % 3]; if (a < w.fine) continue; const q = Math.min(a, b) * 4e6 + Math.max(a, b); edges.set(q, (edges.get(q) || 0) + 1); }
    const rim = new Set(); for (const [q, c] of edges) if (c === 1) { rim.add(Math.floor(q / 4e6)); rim.add(q % 4e6); }
    for (const v of rim) { const X = w.pos[v * 3], Z = w.pos[v * 3 + 2]; if (X <= 0 || Z <= 0 || X >= N || Z >= N || w.hold[v] > 90) continue; const hw = w.flow[v * 4 + 3], up = Math.min(Math.min(V, 2) * Math.min(1, 0.3 + 0.3 * hw) + Math.min(0.5, 0.1 + 0.045 * hw), w.hold[v]), a = w.pos[v * 3 + 1] + up - R.at(X + px * N, Z + pz * N, o).h; n++; rise += up; if (a > 0.02) bad.push([a, X + px * N, Z + pz * N, hw, up]); } }
  for (let v = 0; v < (w.fine || w.side.length); v++) {
    const hw = w.flow[v * 4 + 3], s = w.side[v]; if (hw <= 0 || hw >= 40 || Math.abs(s) < 1 || !used.has(v)) continue; const full = Math.min(V, 2) * Math.min(1, 0.3 + 0.3 * hw), H = w.hold, up = H ? Math.min(full, H[v * 3]) : full, out = H ? Math.min(up * 12, H[v * 3 + (s < 0 ? 1 : 2)]) : up * 5;
    const x = w.pos[v * 3] + px * N - w.flow[v * 4 + 1] * s * out, z = w.pos[v * 3 + 2] + pz * N + w.flow[v * 4] * s * out, y = w.pos[v * 3 + 1] + up, a = y - R.at(x, z, o).h, b = y - up - R.at(w.pos[v * 3] + px * N, w.pos[v * 3 + 2] + pz * N, o).h; n++; rise += up; if (a > 0.5 && b < 0.4) bad.push([a, x, z, hw, up]);
  }
}
bad.sort((a, b) => b[0] - a[0]); console.log(seed, 'edge points', n, 'in the air', bad.length, (bad.length / n * 100).toFixed(2) + ' %', 'mean rise', (rise / n).toFixed(2), 'm; built in', Math.round(ms), 'ms'); for (const b of bad.slice(0, 5)) console.log(`  ${b[0].toFixed(2)} m over the ground at ${b[1].toFixed(1)},${b[2].toFixed(1)}; half width ${b[3].toFixed(1)}, risen ${b[4].toFixed(2)}`);
