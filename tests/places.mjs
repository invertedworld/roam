// Finds examples of each kind of place near the start: node tests/places.mjs [seed]
import { setSeed, seedNumber } from '../js/util.js'; import { makeTile } from '../js/landform.js'; import * as L from '../js/landscape.js';
setSeed(seedNumber(process.argv[2] || 'ALBION')); for (const j of [0, 1]) for (const i of [0, 1]) L.addTile(makeTile(i, j));
const best = {}, put = (k, s, x, z, o, extra = '') => { if (s > (best[k]?.s ?? 0)) best[k] = { s: +s.toFixed(2), x: Math.round(x), z: Math.round(z), h: Math.round(o.h), area: Math.round(o.area), q: +o.q.toFixed(1), sw: +o.sw.toFixed(1), extra }; };
const R = new L.Region(700, 700, 2900, 4), o = {};
for (let x = 800; x < 3500; x += 9) for (let z = 800; z < 3500; z += 9) {
  R.at(x, z, o); if (!isFinite(o.q)) continue; const out = o.q > 1 && o.q < 4 ? 1 : 0;
  put('river', out * o.sw * (1 - o.wood), x, z, o); if (o.sw > 1 && o.sw < 4) { put('woodstream', out * o.wood * (1 + o.slope), x, z, o); put('moorstream', out * o.moor * (1 + o.slope), x, z, o); put('meadowstream', out * (1 - o.wood) * (1 - o.moor) * (1 - o.rough), x, z, o); }
  put('crag', o.rock * (1 + o.slope), x, z, o); put('bare', o.bare * (1 + o.slope), x, z, o); put('moor', o.moor * (1 - o.wet) * (o.h / 200), x, z, o); put('path', o.path * (1 - o.wood), x, z, o); put('woodpath', o.path * o.wood, x, z, o); put('meadow', (1 - o.wood) * (1 - o.moor) * (1 - o.rough) * (o.q > 30 ? 1 : 0), x, z, o); put('deepwood', o.wood * (o.q > 20 ? 1 : 0), x, z, o);
}
console.table(best);
