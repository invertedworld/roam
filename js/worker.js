import { setSeed } from './util.js';
import { makeTile } from './landform.js';
import * as L from './landscape.js';
import { addSection, dropSection } from './rail/route.js';
onmessage = e => {
  const m = e.data; let r = null, move = [];
  if (m.t === 'seed') { setSeed(m.seed); return; }
  if (m.t === 'addTile') { L.addTile(m.tile); return; }
  if (m.t === 'dropTile') { L.dropTile(m.key); return; }
  if (m.t === 'addSection') { addSection(m.s); return; }
  if (m.t === 'dropSection') { dropSection(m.key); return; }
  if (m.t === 'tile') { r = makeTile(m.tx, m.tz); L.addTile(r); }
  else if (m.t === 'ground') { r = L.ground(m.x, m.z, m.size); move = [r.y.buffer, r.n.buffer, r.m.buffer]; if (r.grass) move.push(r.grass.buffer); }
  else if (m.t === 'water') { r = L.water(m.x, m.z, m.size, m.step); if (r) move = [r.pos.buffer, r.flow.buffer, r.idx.buffer, r.foam.buffer, r.side.buffer, r.hold.buffer, r.clear.buffer, r.falls.buffer]; }
  else if (m.t === 'trees') { r = L.trees(m.x, m.z); move = [r.buffer]; }
  else if (m.t === 'plants') { r = L.plants(m.x, m.z); move = [r.buffer]; }
  else if (m.t === 'paths') { r = L.paths(m.x0, m.z0, m.x1, m.z1); move = [r.buffer]; }
  else if (m.t === 'survey') r = L.survey(m.k, m.i);
  else if (m.t === 'none') r = 0;
  else if (m.t === 'start') r = L.findStart(m.tx, m.tz);
  else if (m.t === 'probe') r = L.probe(m.x, m.z);
  else if (m.t === 'line') { r = L.line(m.p); move = [r.buffer]; }
  else if (m.t === 'scout') { r = L.scout(m.p); move = [r.buffer]; }
  else if (m.t === 'brook') { r = L.brook(m.x, m.z, m.r); if (r) move = [r.buffer]; }
  postMessage({ id: m.id, r }, move);
};
