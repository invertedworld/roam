/* Finds where neighbouring squares of water differ along the edge they share, in height or in how far they can rise: node tests/seams.mjs [seed] [x0 z0 size] */
const D = process.env.ROAM || new URL('..', import.meta.url).pathname, { setSeed, seedNumber } = await import(D + '/js/util.js'), lf = await import(D + '/js/landform.js'), L = await import(D + '/js/landscape.js');
const [seed = 'ALBION', X = 0, Z = 0, S = 1024] = process.argv.slice(2).map((v, i) => i ? +v : v), T = lf.TILE, N = 512; setSeed(seedNumber(seed));
for (let j = Math.floor((Z - 1000) / T); j <= Math.floor((Z + S + 1000) / T); j++) for (let i = Math.floor((X - 1000) / T); i <= Math.floor((X + S + 1000) / T); i++) L.addTile(lf.makeTile(i, j));
let failed = false; for (const step of [0.5, 1, 2, 4]) {
  const seen = new Map(), bad = []; let n = 0, alone = 0; for (let z = Z; z < Z + S; z += N) for (let x = X; x < X + S; x += N) {
    const w = L.water(x, z, N, step); if (!w?.fine) continue; for (let v = w.fine; v < w.side.length; v++) { const px = w.pos[v * 3], pz = w.pos[v * 3 + 2]; if (px > 0 && px < N && pz > 0 && pz < N) continue; const a = x + px, b = z + pz, k = a + ',' + b, y = w.pos[v * 3 + 1], r = w.hold[v], m = seen.get(k); if (!m) seen.set(k, [y, r, 1]); else { m[2]++; n++; const d = Math.max(Math.abs(m[0] - y), Math.abs(Math.min(m[1], 3) - Math.min(r, 3))); if (d > 0.01) bad.push([d, a, b, Math.abs(m[0] - y)]); } } }
  for (const [k, m] of seen) { const [a, b] = k.split(',').map(Number); if (m[2] === 1 && a > X && a < X + S && b > Z && b < Z + S) alone++; }
  bad.sort((a, b) => b[0] - a[0]); if (bad.length) failed = true; console.log(seed, step + ' m: points shared', n, 'different', bad.length, 'in height', bad.filter(b => b[3] > 0.01).length, 'on one side only', alone); for (const b of bad.slice(0, 3)) console.log(`  ${b[0].toFixed(2)} m at ${b[1]},${b[2]}`);
}
process.exitCode = failed ? 1 : 0;
