/* A flight as a file, by which it is taken to another browser or another machine: JSON holding the flight, with every key
   frame, handle and lane, and its picture as a JPEG no more than 1600 pixels wide or high.

   { format: 'roam-flight', version: 1, made, flight, fov, picture: 'data:image/jpeg;base64,…' }

   A file may have been changed or damaged on the way, so what is read from one is made afresh from the values that are
   known, each of the kind and within the limits it should have; without its key frames it is refused. */
import { KINDS, Weather } from './weather.js';
import { clamp } from './util.js';
const FORMAT = 'roam-flight', VERSION = 1, SIDE = 1600, SEASONS = ['spring', 'summer', 'autumn', 'winter'];
const num = v => typeof v === 'number' && Number.isFinite(v), obj = v => !!v && typeof v === 'object' && !Array.isArray(v), known = k => typeof k === 'string' && Object.hasOwn(KINDS, k);

export function writeFlight(flight, canvas, fov) {
  const k = Math.min(1, SIDE / Math.max(canvas.width, canvas.height)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(canvas.width * k)); c.height = Math.max(1, Math.round(canvas.height * k));
  const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(canvas, 0, 0, c.width, c.height);
  return new Blob([JSON.stringify({ format: FORMAT, version: VERSION, made: Date.now(), flight, fov, picture: c.toDataURL('image/jpeg', 0.88) })], { type: 'application/json' });
}

function weatherOf(w) {
  const out = new Weather().save(); delete out.lie; if (!obj(w)) return out;
  for (const k of Object.keys(out)) if (num(out[k]) && num(w[k])) out[k] = w[k];
  out.manual = known(w.manual) ? w.manual : null; if (known(w.kind)) out.kind = w.kind; if (Array.isArray(w.plan)) out.plan = w.plan.filter(known).slice(0, 20); if (Array.isArray(w.off) && num(w.off[0]) && num(w.off[1])) out.off = [w.off[0], w.off[1]];
  if (obj(w.now)) for (const [k, v] of Object.entries(w.now)) if (num(v) && /^[a-zA-Z]{1,20}$/.test(k)) out.now[k] = v;
  if (w.lie === null || (typeof w.lie === 'string' && w.lie.length < 12)) out.lie = w.lie; return out;
}
function keyOf(k) {
  if (!obj(k) || !['x', 'y', 'z', 'yaw', 'pitch', 'hour'].every(q => num(k[q])) || Math.max(Math.abs(k.x), Math.abs(k.z)) > 1e8 || Math.abs(k.y) > 1e5) return null;
  const out = { x: k.x, y: k.y, z: k.z, yaw: k.yaw, pitch: clamp(k.pitch, -1.55, 1.55), roll: num(k.roll) ? k.roll : 0, fly: k.fly !== false, hour: k.hour, season: SEASONS.includes(k.season) ? k.season : 'summer', weather: weatherOf(k.weather) };
  if (typeof k.seed === 'string' && k.seed) out.seed = k.seed.toUpperCase().slice(0, 40); if (num(k.eye)) out.eye = clamp(k.eye, 0, 10); if (num(k.level)) out.level = k.level; if (typeof k.swim === 'boolean') out.swim = k.swim; if (num(k.speed) && k.speed > 0) out.speed = k.speed;
  if (Array.isArray(k.hand) && k.hand.length === 3 && k.hand.every(num)) out.hand = [...k.hand]; return out;
}
export function flightOf(f) {
  const keys = obj(f) && Array.isArray(f.keys) && f.keys.length >= 2 && f.keys.length <= 2000 ? f.keys.map(keyOf) : [null]; if (keys.includes(null) || keys.some(k => k.seed !== keys[0].seed)) return null;
  const nodes = (l, lo, hi) => l.filter(q => Array.isArray(q) && num(q[0]) && num(q[1])).slice(0, 5000).map(q => [clamp(q[0], 0, keys.length - 1), clamp(q[1], lo, hi)]).sort((a, b) => a[0] - b[0]);
  const out = { v: 1, keys, dur: num(f.dur) ? clamp(f.dur, 0, 1e7) : 0 }; if (Array.isArray(f.speeds)) out.speeds = nodes(f.speeds, 0.1, 50); for (const k of ['speed', 'pace']) if (num(f[k]) && f[k] > 0) out[k] = f[k];
  if (obj(f.turns)) out.turns = { pitch: [], roll: [], yaw: [], ...Object.fromEntries(['pitch', 'roll', 'yaw'].filter(k => Array.isArray(f.turns[k])).map(k => [k, nodes(f.turns[k], k === 'pitch' ? -90 : -180, k === 'pitch' ? 90 : 180)])) }; return out;
}

// the flight of a file, with its picture on a canvas; what cannot be read is refused with the reason
export async function readFlight(file) {
  if (file.size > 40e6) throw new Error('This file is too large to be a flight.');
  let m = null; try { m = JSON.parse(await file.text()); } catch { /* told below */ }
  if (!obj(m) || m.format !== FORMAT) throw new Error('This file does not hold a flight exported from Roam.');
  if (!(m.version <= VERSION)) throw new Error('This flight was exported by a later version of Roam. Reload the page and import it again.');
  const flight = flightOf(m.flight); if (!flight) throw new Error('The key frames of this flight are missing or damaged.');
  const c = document.createElement('canvas'); c.width = 960; c.height = 540; let im = null;
  if (typeof m.picture === 'string' && /^data:image\/(jpeg|png);base64,/.test(m.picture)) { im = new Image(); im.src = m.picture; try { await im.decode(); } catch { im = null; } }
  if (im?.naturalWidth) { const k = Math.min(1, SIDE / Math.max(im.naturalWidth, im.naturalHeight)); c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k)); }
  const g = c.getContext('2d'); if (im?.naturalWidth) g.drawImage(im, 0, 0, c.width, c.height); else { g.fillStyle = '#27331f'; g.fillRect(0, 0, c.width, c.height); }   /* a flight without its picture is still a flight */
  const { hand, speed, ...scene } = flight.keys[0]; c.photo = { time: Date.now(), width: c.width, height: c.height, ...(num(m.fov) ? { fov: clamp(m.fov, 5, 120) } : {}), scene, flight }; return c;
}
