// Finds places where two pieces of a stream's surface meet at different heights or leave a gap: node tests/joints.mjs [seed] [x0 z0 size]
import { setSeed, seedNumber } from '../js/util.js'; import * as lf from '../js/landform.js'; import * as L from '../js/landscape.js';
const [seed = 'ALBION', X = 0, Z = 0, S = 2048] = process.argv.slice(2).map((v, i) => i ? +v : v), T = lf.TILE, N = 512; setSeed(seedNumber(seed));
for (let j = Math.floor((Z - 1000) / T); j <= Math.floor((Z + S + 1000) / T); j++) for (let i = Math.floor((X - 1000) / T); i <= Math.floor((X + S + 1000) / T); i++) L.addTile(lf.makeTile(i, j));
const ends = new Map(), key = (x, z) => Math.round(x * 5) + ',' + Math.round(z * 5);
for (let pz = Math.floor(Z / N); pz * N < Z + S; pz++) for (let px = Math.floor(X / N); px * N < X + S; px++) {
  const w = L.water(px * N, pz * N, N); if (!w) continue; const p = w.pos, I = w.idx, used = new Set(I);
  // the middle of each strip's two ends, and the middle of each end row of a sheet
  for (let i = 0; i < w.strips; i++) { if (!(w.flow[i * 16 + 3] > 0 && w.flow[i * 16 + 3] < 40) || !used.has(i * 4 + 3)) continue; for (const e of [0, 6]) { const q = i * 12 + e, x = (p[q] + p[q + 3]) / 2 + px * N, z = (p[q + 2] + p[q + 5]) / 2 + pz * N; (ends.get(key(x, z)) || ends.set(key(x, z), []).get(key(x, z))).push([x, p[q + 1], z, 'strip', w.flow[i * 16 + 3]]); } }
  if (w.fine) { let a = w.fine; while (a < p.length / 3) { let b = a + 1; while (b < p.length / 3 && w.side[b] > w.side[b - 1]) b++; const x = (p[a * 3] + p[b * 3 - 3]) / 2 + px * N, z = (p[a * 3 + 2] + p[b * 3 - 1]) / 2 + pz * N; let lo = 1e9, hi = -1e9; for (let k = a; k < b; k++) { lo = Math.min(lo, p[k * 3 + 1]); hi = Math.max(hi, p[k * 3 + 1]); } (ends.get(key(x, z)) || ends.set(key(x, z), []).get(key(x, z))).push([x, (lo + hi) / 2, z, 'sheet', w.flow[a * 4 + 3], hi - lo]); a = b; } }
}
let n = 0, bad = []; for (const l of ends.values()) if (l.length > 1 && l.some(e => e[3] === 'strip')) { n++; const s = l.filter(e => e[3] === 'strip').map(e => e[1]), lo = Math.min(...l.map(e => e[1])), hi = Math.max(...l.map(e => e[1])); if (hi - lo > 0.015) bad.push([hi - lo, l[0][0], l[0][2], l.map(e => e[3] + ' ' + e[1].toFixed(2)).join(', ')]); }
bad.sort((a, b) => b[0] - a[0]); console.log('joints', n, 'broken', bad.length, (bad.length / n * 100).toFixed(2) + ' %'); for (const b of bad.slice(0, 8)) console.log(`  ${b[0].toFixed(2)} m at ${b[1].toFixed(1)},${b[2].toFixed(1)}: ${b[3]}`);
