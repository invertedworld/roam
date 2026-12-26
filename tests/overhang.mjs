/* Measures how far the trees of the woods hang over the footpaths or stand in them: the leaves and wood of every tree, as it is
   drawn near by, that lie where a walker's body passes: node tests/overhang.mjs [seed] [x0 z0 size]
   ROAM names another copy of the game to measure in place of this one. */
import http from 'node:http'; import { readFile } from 'node:fs/promises'; import { extname, join, normalize } from 'node:path'; import { pathToFileURL } from 'node:url'; import os from 'node:os';
const D = process.env.ROAM || new URL('..', import.meta.url).pathname, { setSeed, seedNumber } = await import(join(D, 'js/util.js')), lf = await import(join(D, 'js/landform.js')), L = await import(join(D, 'js/landscape.js'));
const [seed = 'ALBION', X = 512, Z = 512, S = 2048] = process.argv.slice(2).map((v, i) => i ? +v : v), T = lf.TILE;
// the shapes of the trees, from the game itself: the middle of each spray, and the points of the wood
const P = await import(pathToFileURL(process.env.PUPPETEER || join(os.homedir(), 'code/village/tests/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js'))), puppeteer = P.default || P, TY = { '.html': 'text/html', '.js': 'text/javascript' };
const srv = http.createServer(async (q, r) => { const p = normalize(decodeURIComponent(q.url.split('?')[0])); try { const b = await readFile(join(D, p === '/' ? 'index.html' : p)); r.writeHead(200, { 'content-type': TY[extname(p === '/' ? 'x.html' : p)] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); } }); await new Promise(r => srv.listen(0, '127.0.0.1', r));
const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] }), pg = await b.newPage();
await pg.goto(`http://127.0.0.1:${srv.address().port}/?test=1`); await pg.waitForFunction(() => window.__albion?.trees?.models, { timeout: 90000 });
const shapes = await pg.evaluate(n => __albion.trees.models.slice(0, n * 2).map(m => { const p = m.geo[0].attributes.position.array, x = m.geo[0].attributes.aX.array, leaf = [], wood = [], r = v => Math.round(v * 100) / 100; for (let i = 0; i < p.length / 3; i++) { const l = x[i * 4] > 0.5 && x[i * 4] < 1.5; if (l) { const c = [0, 1, 2].map(k => (p[i * 3 + k] + p[i * 3 + 3 + k] + p[i * 3 + 6 + k] + p[i * 3 + 9 + k]) / 4); if (c[1] < 14) leaf.push(...c.map(r)); i += 3; } else if (p[i * 3 + 1] < 7) wood.push(r(p[i * 3]), r(p[i * 3 + 1]), r(p[i * 3 + 2])); } return { leaf, wood }; }), L.SPECIES.length);
await b.close(); srv.close(); srv.closeAllConnections();
// how far each form of each species reaches from its stem below 1, 2, 3, 4, 5 and 6 m, at its usual size; SHAPES=1 prints them, for the table REACH in landscape.js
const HEAD = 2.1, spread = (s, y) => { const d = []; for (const V of [s.leaf, s.wood]) for (let i = 0; i < V.length; i += 3) if (V[i + 1] < y && V[i + 1] > 0.2) d.push(Math.hypot(V[i], V[i + 2])); d.sort((a, b) => a - b); return d.length ? +d[Math.floor(d.length * 0.95)].toFixed(1) : 0; };
if (process.env.SHAPES) for (const [i, s] of L.SPECIES.entries()) console.log(s.padEnd(9), [0, 1].map(v => '[' + [1, 2, 3, 4, 5, 6].map(y => spread(shapes[i * 2 + v], y)).join(', ') + ']').join(', '));
setSeed(seedNumber(seed)); for (let j = Math.floor((Z - 1000) / T); j <= Math.floor((Z + S + 1000) / T); j++) for (let i = Math.floor((X - 1000) / T); i <= Math.floor((X + S + 1000) / T); i++) L.addTile(lf.makeTile(i, j));
const N = L.TREE_TILE, bins = new Map(), all = []; let ms = 0; for (let z = Math.floor(Z / N) * N - N; z < Z + S + N; z += N) for (let x = Math.floor(X / N) * N - N; x < X + S + N; x += N) { const t0 = performance.now(), a = L.trees(x, z); ms += performance.now() - t0; for (let o = 0; o < a.length; o += L.TREE_N) if (a[o + 3] < L.SPECIES.length) { const t = [x + a[o], a[o + 1], z + a[o + 2], a[o + 3], a[o + 4], a[o + 5], a[o + 6]], k = Math.floor(t[0] / 16) + ',' + Math.floor(t[2] / 16); all.push(t); if (!bins.has(k)) bins.set(k, []); bins.get(k).push(t); } }
const seg = L.paths(X, Z, X + S, Z + S), o = {}; let R = null, rk = '', left = 0, m = 0, touched = 0, blocked = 0, stem = 0, roof = 0, stand = 0; const by = {}, worst = [];
for (let q = 0; q < seg.length; q += 4) {
  const [ax, az, bx, bz] = seg.slice(q, q + 4), l = Math.hypot(bx - ax, bz - az); let at = left; for (; at < l; at += 2) {
    const x = ax + (bx - ax) * at / l, z = az + (bz - az) * at / l; if (x < X || z < Z || x >= X + S || z >= Z + S) continue; const k = Math.floor(x / 64) + ',' + Math.floor(z / 64); if (k !== rk) { rk = k; R = new L.Region(Math.floor(x / 64) * 64, Math.floor(z / 64) * 64, 64, 0.5); } R.at(x, z, o); if (o.wood < 0.4) continue; m++;
    let leaf = 0, wood = 0, over = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) for (const t of bins.get(Math.floor(x / 16) + i + ',' + (Math.floor(z / 16) + j)) || []) {
      const dx = x - t[0], dz = z - t[2], d = Math.hypot(dx, dz); if (d > 13) continue; if (d < 10) stand++; const s = shapes[t[3] * 2 + (t[6] >= 0.5 ? 1 : 0)], c = Math.cos(t[5]), e = Math.sin(t[5]), tall = 0.86 + 0.28 * ((t[6] * 31.71) % 1), ux = (dx * c + dz * e) / t[4], uz = (-dx * e + dz * c) / t[4], w = 0.65 / t[4], y0 = (o.h - t[1]) / t[4] / tall; let n = 0;
      // turned as the shader turns them: mat2(c, s, -s, c) takes (x, z) to (c x - s z, s x + c z), so the way back is (c x + s z, -s x + c z)
      const lo = y0 + 0.4 / t[4] / tall, hi = y0 + HEAD / t[4] / tall, V = s.leaf; for (let i = 0; i < V.length; i += 3) { const a = V[i] - ux, b = V[i + 2] - uz; if (a * a + b * b > w * w) continue; if (V[i + 1] > hi) over++; else if (V[i + 1] > lo) n++; } const W = s.wood; for (let i = 0; i < W.length; i += 3) { const a = W[i] - ux, b = W[i + 2] - uz; if (a * a + b * b < w * w && W[i + 1] > lo && W[i + 1] < hi) wood++; }
      leaf += n; if (n) by[L.SPECIES[t[3]]] = (by[L.SPECIES[t[3]]] || 0) + n;
    }
    if (leaf) touched++; if (leaf >= 8) blocked++; if (wood) stem++; if (over) roof++; worst.push([leaf, Math.round(x), Math.round(z)]);
  } left = at - l;
}
worst.sort((a, b) => b[0] - a[0]); const pc = v => (v / m * 100).toFixed(1) + ' %', apart = []; for (const w of worst) if (apart.length < 6 && !apart.some(a => Math.hypot(a[1] - w[1], a[2] - w[2]) < 40)) apart.push(w);
console.log(seed, 'woodland path', m * 2, 'm; leaves in the way on', pc(touched), '; thick with them', pc(blocked), '; wood in the way', pc(stem), '; leaves overhead', pc(roof), '; trees within 10 m', (stand / m).toFixed(1), '; trees in all', all.length, 'made in', Math.round(ms), 'ms');
console.log('sprays by species', by); console.log('worst', apart.map(w => `${w[0]} at ${w[1]},${w[2]}`).join('; '));
