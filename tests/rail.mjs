// Surveys lines of railway and checks them: node tests/rail.mjs [seed] [sections] [valley]
import { setSeed, seedNumber } from '../js/util.js'; import { makeTile, TILE } from '../js/landform.js'; import * as L from '../js/landscape.js'; import * as R from '../js/rail/route.js';
const [seed = 'ALBION', count = 4, valley = 0] = process.argv.slice(2); setSeed(seedNumber(seed)); const have = new Set(), all = []; let t = 0, worst = 0;
for (let i = 0; i < +count; i++) {
  const b = R.box(+valley, i); for (let z = Math.floor((b[1] - 200) / TILE); z <= Math.floor((b[3] + 200) / TILE); z++) for (let x = Math.floor((b[0] - 200) / TILE); x <= Math.floor((b[2] + 200) / TILE); x++) { const k = x + ',' + z; if (!have.has(k)) { have.add(k); L.addTile(makeTile(x, z)); } }
  const a = performance.now(), s = L.survey(+valley, i); const ms = performance.now() - a; t += ms; worst = Math.max(worst, ms); all.push(s);
}
const E = R.REC, len = { open: 0, arches: 0, tunnel: 0, cutting: 0, bank: 0 }; let total = 0, radius = 1e9, grade = 0, wet = 0, jump = 0, turn = 0;
for (const [n, s] of all.entries()) {
  const r = s.rec; total += s.L; for (let q = 0; q < s.n; q++) { const o = q * E, d = r[o + 1] - s.low[q], k = r[o + 6]; if (k === 1) len.arches += s.ds; else if (k === 2) len.tunnel += s.ds; else if (d < -2) len.cutting += s.ds; else if (d > 2) len.bank += s.ds; else len.open += s.ds; if (Math.abs(r[o + 5]) > 1e-6) radius = Math.min(radius, 1 / Math.abs(r[o + 5])); grade = Math.max(grade, Math.abs(r[o + 4])); }
  if (n) { const p = all[n - 1].rec, e = all[n - 1].n * E; jump = Math.max(jump, Math.hypot(p[e] - r[0], p[e + 1] - r[1], p[e + 2] - r[2])); turn = Math.max(turn, Math.abs(p[e + 3] - r[3]), Math.abs(p[e + 4] - r[4]), 100 * Math.abs(p[e + 5] - r[5])); }
  console.log(`section ${s.i}: ${s.L.toFixed(0)} m, ` + s.zones.map(z => `${z.kind === 1 ? 'viaduct' : 'tunnel'} ${(z.b - z.a).toFixed(0)} m (${z.top.toFixed(0)})`).join(', '));
}
// the land made with the line in it: the ground meets the formation, and nothing grows where it could foul a train
{ for (const s of all) R.addSection(s); const o = {}; let off = 0, seen = 0, nan = 0, grown = 0, made = 0; const S = all[0], at = [0.12, 0.35, 0.6, 0.85].map(f => Math.round(f * S.n) * E).concat(S.zones.map(z => Math.round(z.a / S.ds) * E));
  for (const e of at) { const x = S.rec[e], z = S.rec[e + 2], x0 = Math.floor(x / 256) * 256, z0 = Math.floor(z / 256) * 256; for (const size of [64, 256, 1024]) { const g = L.ground(Math.floor(x / size) * size, Math.floor(z / size) * size, size); made++; for (const h of g.y) if (!isFinite(h)) nan++; } L.water(Math.floor(x / 512) * 512, Math.floor(z / 512) * 512, 512);
    const G = new L.Region(x0, z0, 256, 0.5); for (let q = 0; q < S.n; q++) { const b = q * E, px = S.rec[b], pz = S.rec[b + 2]; if (S.rec[b + 6] !== 0 || px < x0 || px > x0 + 256 || pz < z0 || pz > z0 + 256) continue; G.at(px, pz, o); seen++; off = Math.max(off, Math.abs(o.h - S.rec[b + 1])); }
    for (const list of [L.trees(x0, z0), L.plants(x0, z0)]) for (let k = 0; k < list.length; k += 8) { const tx = x0 + list[k], tz = z0 + list[k + 2]; for (let q = 0; q < S.n; q++) { const b = q * E; if (S.rec[b + 6] === 0 && Math.hypot(S.rec[b] - tx, S.rec[b + 2] - tz) < 4.4) { grown++; break; } } } }
  console.log('ground made', made, 'points on the line', seen, 'farthest from the formation', off.toFixed(2), 'm, not finite', nan, 'growing on the line', grown); if (nan || !seen || off > 0.4 || grown) { console.log('FAIL: the ground and the line do not agree'); process.exitCode = 1; } }
for (const k in len) len[k] = (100 * len[k] / total).toFixed(1) + '%'; console.log(seed, 'length', total.toFixed(0), len, 'least radius', radius.toFixed(0), 'steepest 1 in', (1 / grade).toFixed(0), 'step at a join', jump.toExponential(1), turn.toExponential(1), 'survey', (t / all.length).toFixed(0), 'ms, longest', worst.toFixed(0));
if (jump > 0.001 || turn > 0.001) { console.log('FAIL: the sections do not join'); process.exit(1); } if (radius < 250) { console.log('FAIL: a curve is too sharp'); process.exit(1); } if (grade > 1 / 40) { console.log('FAIL: too steep'); process.exit(1); }
