/* Finds towers of rock that stand clear of the hill on every side, away from the streams: node tests/spires.mjs [seed] [x0 z0 size] */
const D = process.env.ROAM || new URL('..', import.meta.url).pathname, { setSeed, seedNumber } = await import(D + '/js/util.js'), lf = await import(D + '/js/landform.js'), L = await import(D + '/js/landscape.js');
const [seed = 'ALBION', X = 0, Z = 0, S = 512] = process.argv.slice(2).map((v, i) => i ? +v : v), T = lf.TILE; setSeed(seedNumber(seed));
for (let j = Math.floor((Z - 1000) / T); j <= Math.floor((Z + S + 1000) / T); j++) for (let i = Math.floor((X - 1000) / T); i <= Math.floor((X + S + 1000) / T); i++) L.addTile(lf.makeTile(i, j));
const c = 0.5, N = 256, P = 16, M = N / c + 2 * P + 1, h = new Float32Array(M * M), q = new Float32Array(M * M), k = new Float32Array(M * M), o = {}, found = []; let faces = 0, ms = 0;
for (let z0 = Z; z0 < Z + S; z0 += N) for (let x0 = X; x0 < X + S; x0 += N) {
  const R = new L.Region(x0 - P * c, z0 - P * c, N + 2 * P * c, c), t = performance.now(); for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { R.at(x0 + (i - P) * c, z0 + (j - P) * c, o); h[j * M + i] = o.h; q[j * M + i] = o.q; k[j * M + i] = o.crag; } ms += performance.now() - t;
  for (let j = P; j < M - P; j++) for (let i = P; i < M - P; i++) {
    const p = j * M + i; if (k[p] > 0.3) faces++; if (q[p] < 12) continue; let best = 0, wide = 0;
    if (h[p] < h[p - 1] || h[p] < h[p + 1] || h[p] < h[p - M] || h[p] < h[p + M]) continue;
    for (const r of [4, 8, 14]) { let top = -1e9; for (let a = 0; a < 24; a++) top = Math.max(top, h[(j + Math.round(r * Math.sin(a * Math.PI / 12))) * M + i + Math.round(r * Math.cos(a * Math.PI / 12))]); if (h[p] - top > best) { best = h[p] - top; wide = r * c; } }
    if (best > 1) found.push([best, x0 + (i - P) * c, z0 + (j - P) * c, wide]);
  }
}
found.sort((a, b) => b[0] - a[0]); console.log(seed, X, Z, 'points on cliffs', faces, 'towers over 1 m', found.length, 'over 2 m', found.filter(f => f[0] > 2).length, 'over 4 m', found.filter(f => f[0] > 4).length, '; built in', Math.round(ms), 'ms');
for (const f of found.slice(0, 5)) console.log(`  ${f[0].toFixed(1)} m clear within ${f[3]} m at ${f[1]},${f[2]}`);
