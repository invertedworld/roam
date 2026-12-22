// Finds places where the surface of a stream lies over ground, or other water, far beneath it: node tests/hang.mjs [seed] [x0 z0 size]
import { setSeed, seedNumber } from '../js/util.js'; import * as lf from '../js/landform.js'; import * as L from '../js/landscape.js';
const [seed = 'ALBION', X = 0, Z = 0, S = 2048] = process.argv.slice(2).map((v, i) => i ? +v : v), T = lf.TILE, N = 512; setSeed(seedNumber(seed)); let ms = 0;
for (let j = Math.floor((Z - 1000) / T); j <= Math.floor((Z + S + 1000) / T); j++) for (let i = Math.floor((X - 1000) / T); i <= Math.floor((X + S + 1000) / T); i++) { const t = performance.now(), m = lf.makeTile(i, j); ms += performance.now() - t; L.addTile(m); }
let n = 0; const bad = [], o = {};
for (let pz = Math.floor(Z / N); pz * N < Z + S; pz++) for (let px = Math.floor(X / N); px * N < X + S; px++) {
  const w = L.water(px * N, pz * N, N); if (!w) continue; const R = new L.Region(px * N - 20, pz * N - 20, N + 40, 0.5), used = new Set(w.idx);
  for (let v = 0; v < w.side.length; v++) { if (w.flow[v * 4 + 3] <= 0 || w.flow[v * 4 + 3] >= 40 || !used.has(v)) continue; n++; const x = w.pos[v * 3] + px * N, z = w.pos[v * 3 + 2] + pz * N, h = R.at(x, z, o).h, a = w.pos[v * 3 + 1] - Math.max(h, o.q < 0.3 ? o.level : -1e9); if (a > 1.5 && w.flow[v * 4 + 2] < 1.5) bad.push([a, x, z, w.flow[v * 4 + 3], w.side[v]]); }
}
const groups = []; bad.sort((a, b) => b[0] - a[0]); for (const b of bad) { const g = groups.find(g => Math.hypot(g[1] - b[1], g[2] - b[2]) < 15); if (g) g.n++; else groups.push(Object.assign(b, { n: 1 })); }
console.log(seed, 'points', n, 'over nothing', bad.length, (bad.length / n * 100).toFixed(2) + ' % in', groups.length, 'places; land built in', Math.round(ms), 'ms'); for (const g of groups.sort((a, b) => b.n - a.n).slice(0, 6)) console.log(`  ${g.n} points, up to ${g[0].toFixed(1)} m at ${g[1].toFixed(1)},${g[2].toFixed(1)}; half width ${g[3].toFixed(1)}, side ${g[4].toFixed(2)}`);
