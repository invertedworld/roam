/* Finds where the outline of the drawn water, its edges and its ends, hangs clear of the ground as that is drawn, half a metre
   between points, and of any other water: node tests/outline.mjs [seed] [x0 z0 size] [least height] */
const D = process.env.ROAM || new URL('..', import.meta.url).pathname, { setSeed, seedNumber } = await import(D + '/js/util.js'), lf = await import(D + '/js/landform.js'), L = await import(D + '/js/landscape.js');
const [seed = 'ALBION', X = 0, Z = 0, S = 1024, LEAST = 0.15] = process.argv.slice(2).map((v, i) => i ? +v : v), T = lf.TILE, N = 512, SEG = lf.SEG; setSeed(seedNumber(seed));
for (let j = Math.floor((Z - 1000) / T); j <= Math.floor((Z + S + 1000) / T); j++) for (let i = Math.floor((X - 1000) / T); i <= Math.floor((X + S + 1000) / T); i++) L.addTile(lf.makeTile(i, j));
let n = 0, ms = 0; const bad = [], o = {};
for (let pz = Math.floor(Z / N) * N; pz < Z + S; pz += N) for (let px = Math.floor(X / N) * N; px < X + S; px += N) {
  const t0 = performance.now(), w = L.water(px, pz, N); ms += performance.now() - t0; if (!w) continue; const R = new L.Region(px - 20, pz - 20, N + 40, 0.5), seen = new Map(), P = w.pos;
  // the ground as it is drawn: the triangles between points half a metre apart
  const H = (i, j) => { const k = i * 4096 + j; let h = seen.get(k); if (h === undefined) seen.set(k, h = R.at(px + i / 2, pz + j / 2, o).h); return h; };
  const land = (x, z) => { const u = x * 2, v = z * 2, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j; return a + b < 1 ? H(i, j) + a * (H(i + 1, j) - H(i, j)) + b * (H(i, j + 1) - H(i, j)) : H(i + 1, j + 1) + (1 - a) * (H(i, j + 1) - H(i + 1, j + 1)) + (1 - b) * (H(i + 1, j) - H(i + 1, j + 1)); };
  // the drawn water, in squares of 4 m, so that what lies over other water can be told
  const bins = new Map(), tri = w.idx.length / 3, key = v => Math.round(P[v * 3] * 50) + ',' + Math.round(P[v * 3 + 1] * 50) + ',' + Math.round(P[v * 3 + 2] * 50), edges = new Map();
  for (let t = 0; t < tri; t++) {
    const q = [0, 1, 2].map(e => w.idx[t * 3 + e]); if (q[0] === q[1]) continue; const xs = q.map(v => P[v * 3]), zs = q.map(v => P[v * 3 + 2]);
    for (let a = Math.floor(Math.min(...xs) / 4); a <= Math.floor(Math.max(...xs) / 4); a++) for (let b = Math.floor(Math.min(...zs) / 4); b <= Math.floor(Math.max(...zs) / 4); b++) { const k = a * 4096 + b; if (!bins.has(k)) bins.set(k, []); bins.get(k).push(t); }
    for (let e = 0; e < 3; e++) { const a = q[e], b = q[(e + 1) % 3], ka = key(a), kb = key(b); if (ka === kb) continue; const k = ka < kb ? ka + '|' + kb : kb + '|' + ka, g = edges.get(k); if (g) g.n++; else edges.set(k, { a, b, t, n: 1 }); }
  }
  const under = (x, y, z, me) => { let best = -1e9; for (const t of bins.get(Math.floor(x / 4) * 4096 + Math.floor(z / 4)) || []) { if (t === me) continue; const [a, b, c] = [0, 1, 2].map(e => w.idx[t * 3 + e] * 3), d = (P[b + 2] - P[c + 2]) * (P[a] - P[c]) + (P[c] - P[b]) * (P[a + 2] - P[c + 2]); if (Math.abs(d) < 1e-9) continue; const u = ((P[b + 2] - P[c + 2]) * (x - P[c]) + (P[c] - P[b]) * (z - P[c + 2])) / d, v = ((P[c + 2] - P[a + 2]) * (x - P[c]) + (P[a] - P[c]) * (z - P[c + 2])) / d; if (u < -0.02 || v < -0.02 || u + v > 1.02) continue; const h = u * P[a + 1] + v * P[b + 1] + (1 - u - v) * P[c + 1]; if (h < y + 0.1) best = Math.max(best, h); } return best; };
  for (const { a, b, t, n: uses } of edges.values()) {
    const hw = w.flow[a * 4 + 3]; if (uses > 1 || hw <= 0 || hw >= 40) continue; const steep = Math.max(w.flow[a * 4 + 2], w.flow[b * 4 + 2]) > 1.2, l = Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 2] - P[b * 3 + 2]), m = Math.max(2, Math.ceil(l / 0.25));
    for (let e = 0; e <= m; e++) { const f = e / m, x = P[a * 3] + f * (P[b * 3] - P[a * 3]), y = P[a * 3 + 1] + f * (P[b * 3 + 1] - P[a * 3 + 1]), z = P[a * 3 + 2] + f * (P[b * 3 + 2] - P[a * 3 + 2]); if (x < 16 || z < 16 || x > N - 16 || z > N - 16) continue;   /* the water of the next square is not to hand */ n++; let c = y - land(x, z); if (c > LEAST) c = Math.min(c, y - under(x, y, z, t)); if (c > LEAST) bad.push([c, x + px, z + pz, hw, steep]); }
  }
}
const groups = []; bad.sort((a, b) => b[0] - a[0]); for (const b of bad) { const g = groups.find(g => Math.hypot(g[1] - b[1], g[2] - b[2]) < 6); if (g) g.n++; else groups.push(Object.assign(b, { n: 1 })); }
const calm = groups.filter(g => !g[4]);
console.log(seed, 'outline points', n, 'clear of the ground', bad.length, 'in', groups.length, 'places,', calm.length, 'of them not at a fall; water built in', Math.round(ms), 'ms'); for (const g of calm.slice(0, +process.env.SHOW || 8)) console.log(`  ${g[0].toFixed(2)} m at ${g[1].toFixed(1)},${g[2].toFixed(1)}; half width ${g[3].toFixed(1)}, ${g.n} points`);
