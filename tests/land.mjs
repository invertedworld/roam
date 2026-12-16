// Times the making of the land and checks it for faults: node tests/land.mjs [seed]
import { setSeed, seedNumber } from '../js/util.js'; import { makeTile } from '../js/landform.js'; import * as L from '../js/landscape.js';
setSeed(seedNumber(process.argv[2] || 'ALBION')); for (const j of [0, 1]) for (const i of [0, 1]) L.addTile(makeTile(i, j));
const time = (n, f) => { const t = performance.now(); let r; for (let i = 0; i < 12; i++) r = f(i); console.log(n, ((performance.now() - t) / 12).toFixed(1), 'ms'); return r; };
for (const s of [32, 64, 256, 1024, 4096]) time('ground ' + s, i => L.ground(Math.floor(1500 / s) * s + (s < 1000 ? i * s : 0), Math.floor(2048 / s) * s, s));
const tr = {}, pl = {}; time('trees', i => { const r = L.trees(1024 + 256 * (i % 4), 1024 + 256 * (i >> 2)); for (let k = 3; k < r.length; k += 8) { const n = L.SPECIES[r[k]] || 'boulder'; tr[n] = (tr[n] || 0) + 1; } });
time('plants', i => { const r = L.plants(1024 + 256 * (i % 4), 1024 + 256 * (i >> 2)); for (let k = 3; k < r.length; k += 8) pl[L.PLANTS[r[k]]] = (pl[L.PLANTS[r[k]]] || 0) + 1; }); console.log(tr, pl);
const w = time('water', i => L.water(1024, 0, 512)); console.log('water quads', w.idx.length / 6);
// cover over the tiles, and water standing above its banks
const c = { wood: 0, moor: 0, rock: 0, bare: 0, path: 0, rough: 0 }; let n = 0, bad = 0, nan = 0, st = 0; const o = {};
for (let a = 0; a < 60; a++) { const x0 = 300 + (a * 733) % 7200, z0 = 300 + (a * 1291) % 7200, R = new L.Region(x0, z0, 64, 0.5); for (let k = 0; k < 900; k++) { R.at(x0 + (k % 30) * 2, z0 + ((k / 30) | 0) * 2, o); n++; for (const q in c) c[q] += o[q]; if (!isFinite(o.h)) nan++; if (o.area > 48000 && o.q > 0.8 && o.q < 3) { st++; if (o.h < o.level) bad++; } } }
for (const q in c) c[q] = +(c[q] / n).toFixed(3); console.log('cover', c, 'not finite', nan, 'bank points below water', bad, 'of', st); console.log('start', L.findStart(0, 0));
