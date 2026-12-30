/* The railway as the page has it: the train at large on its line, the ways of seeing it and riding on it, the bar by which it is driven,
   and the footing of anyone who walks on the line. The page asks for this module only when its address has ?railway.

   There is one train. It runs along the line of the valley nearest to the eye, eastward and without end. While one is on foot
   and it has gone well past, it is brought round to come by again.

   The views: Passenger is within the carriages, where one sits at a window or walks about; Front looks along the line from before the
   smokebox; Chase follows beside the engine and is turned about it with the mouse; Trackside stands beside the line, watches the train by, and goes on
   ahead of it; and On foot is the page's own walker, who may walk along the line, over the viaducts and through the tunnels. */
import * as THREE from 'three';
import { TILE } from '../landform.js';
import { clamp, lerp, smooth } from '../util.js';
import { TRACK, RAIL, REC, OPEN, ARCHES, TUNNEL, guide, sectionsIn, section } from './route.js';
import { Line, BORE, pose, settle, daylight } from './line.js';
import { Train, LENGTH, MPH } from './train.js';
import { TrainShade, lamps, fire } from './stuff.js';
import { Steam } from './steam.js';
import { Drive, TOP } from './drive.js';
import { Noise, BOGIE_WHEELS } from './noise.js';
import * as Coach from './coach.js';
import * as Loco from './loco.js';

export const VIEWS = [['seat', 'Passenger'], ['front', 'Front'], ['chase', 'Chase'], ['side', 'Trackside'], ['foot', 'On foot']];
const V = () => new THREE.Vector3(), R = Math.random, rr = (a, b) => a + (b - a) * R(), turn = a => ((a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
const FIRST = 3, WINDOW = Coach.SEATS.coach.findIndex(s => s.room === 3 && s.window && !s.yaw), P = {}, E = new THREE.Euler(0, 0, 0, 'YXZ'), Q = new THREE.Quaternion(), M = new THREE.Matrix4(), W = V();
const CSS = `#train{position:fixed;z-index:3;left:50%;bottom:calc(16px + env(safe-area-inset-bottom));transform:translateX(-50%);display:flex;flex-wrap:wrap;justify-content:center;gap:6px 18px;max-width:calc(100vw - 20px);box-sizing:border-box;padding:7px 10px;background:var(--panel);border:1px solid var(--line);border-radius:4px;backdrop-filter:blur(8px);transition:opacity .35s;user-select:none;-webkit-user-select:none}#train.idle{opacity:0;pointer-events:none}#train div{display:flex;align-items:center;gap:4px}#train button{white-space:nowrap;touch-action:manipulation}#train button:disabled{opacity:.4;cursor:default}#train .v button{border-color:transparent;background:none}#train .v button[aria-pressed=true]{border-color:var(--line);background:rgba(255,255,255,.1)}#train .d button{min-width:36px}#train output{position:relative;width:74px;padding-bottom:5px;text-align:center;font-variant-numeric:tabular-nums}#train output i,#train output b{position:absolute;bottom:0;left:6px;height:3px;border-radius:2px}#train output i{right:6px;background:rgba(238,240,230,.18)}#train output b{width:0;background:var(--on)}#train output u{position:absolute;bottom:-2px;width:2px;height:7px;margin-left:-1px;background:var(--ink)}#note{bottom:max(9%,84px)}body.attract #train{visibility:hidden}@media(pointer:coarse){#train button{min-height:40px}}@media(max-width:560px){#train{gap:6px;padding:6px}#train .v button{padding:4px 7px}#note{bottom:max(9%,132px)}}`;

export class Railway {
  constructor(o) {
    this.o = o; this.ox = this.oz = 0; this.pos = null; this.view = 'chase'; this.riding = true; this.near = 0; this.dark = 0; this.bore = 0; this.look = { yaw: 0.85, pitch: -0.03 }; this.orb = { yaw: -0.42, pitch: -0.15, dist: 36 }; this.ahead = { yaw: 0, pitch: -0.04 }; this.car = FIRST; this.sat = WINDOW; this.p = { x: 0, z: 0 }; this.at = V(); this.stride = 0; this.ease = 0; this.put = null; this.lift = 0; this.tick = 0; this.held = new Map(); this.shown = 0;
    this.shadeMap = new TrainShade(o.small ? 1024 : 2048); o.renderer.setRenderTarget(this.shadeMap.map); o.renderer.clear(); o.renderer.setRenderTarget(null); this.line = new Line(o.scene, o.wet, o.shadows.scene, (x, z) => o.ground.heightAt(x, z), o.uDepth, o.uNF); this.train = new Train(o.scene, this.shadeMap.scene, o.wet, o.uDepth, o.uNF); this.steam = new Steam(o.wet, this.shadeMap.scene, o.uDepth, o.uNF); this.drive = new Drive(30); this.noise = new Noise(o.sound);
    // no rain or snow falls within the carriage one is in, nor in a tunnel
    this.dry = { uCabin: { value: new THREE.Matrix4().multiplyScalar(0) }, uOpen: { value: 1 } }; for (const m of o.rains) { Object.assign(m.uniforms, this.dry); m.vertexShader = m.vertexShader.replace('void main(){', 'uniform mat4 uCabin; uniform float uOpen; void main(){').replace('vec4 c=viewMatrix*', 'if(uOpen<.02) return; { vec3 k=(uCabin*vec4(p,1.)).xyz; if(abs(k.x)<1.44&&abs(k.z)<1.&&k.y>0.&&k.y<3.95) return; } vec4 c=viewMatrix*').replace(/gl_Position=projectionMatrix\*c; }$/, 'vA*=uOpen; gl_Position=projectionMatrix*c; }'); }
    this.bar();
  }
  /* host: the page's walker, its keys and thumb-stick, and what it can be asked: note(text), moving(), allowed() whether the bar may be shown, journey() to wait for the land at a far place */
  take(host) { this.host = host; }

  /* ---------- where the train is ---------- */
  // how far along the line a place lies ahead of the engine, or null where that cannot be told
  ahead_(p) { const a = this.pos; if (!a || p.k !== a.k) return null; if (p.i === a.i) return p.s - a.s; const A = section(a.k, a.i); if (p.i === a.i + 1) return A.L - a.s + p.s; const B = section(a.k, a.i - 1); return p.i === a.i - 1 && B ? p.s - B.L - a.s : null; }
  valley(x, z) { let best = 0, d = 1e9; for (const [k] of sectionsIn(x - 10, z - 3200, x + 10, z + 3200)) { const e = Math.abs(guide(k, x) - z); if (e < d) { d = e; best = k; } } return best; }
  // the place on line k at a given x; its section must have been surveyed
  byX(k, x) { const i = Math.floor(x / TILE - 0.5), S = section(k, i); if (!S) return null; let a = 0, b = S.n; while (b - a > 1) { const m = (a + b) >> 1; if (S.rec[m * REC] <= x) a = m; else b = m; } return { k, i, s: a * S.ds }; }
  survey(k, i, pri = 0) { return this.o.pool.survey(k, i, pri); }
  async ready(p) { await this.survey(p.k, p.i).done; if (p.s < LENGTH + 40) await this.survey(p.k, p.i - 1).done; else this.survey(p.k, p.i - 1, 2); const S = section(p.k, p.i); if (p.s > S.L - 60) await this.survey(p.k, p.i + 1).done; else this.survey(p.k, p.i + 1, 2); }
  /* the start: where it was left, or else a little short of the next viaduct along the line from (x, z) */
  async begin(kept, x, z) {
    if (kept?.k !== undefined) return this.arrive(kept); const k = this.valley(x, z), i = Math.floor(x / TILE - 0.5); await this.survey(k, i).done; const p = this.byX(k, x), S = section(k, i), next = S.zones.find(q => q.kind === ARCHES && q.a > p.s + 250); if (next && this.riding) p.s = Math.max(p.s, next.a - 420); else p.s += this.riding ? 0 : -260; if (p.s < 0) { p.s = 0; } await this.ready(p); this.pos = p; this.train.place(p.k, p.i, p.s);
  }
  async arrive(r) {
    if (!r || r.k === undefined) { this.free(); return; } const p = { k: r.k, i: r.i, s: r.s }; await this.ready(p); this.pos = p; settle(p); this.drive.want = clamp(r.mph ?? 30, 0, TOP); this.drive.v = clamp(r.v ?? this.drive.want * MPH, 0, 40); this.car = clamp(r.car ?? FIRST, 2, 6); this.sat = r.sat ?? null; Object.assign(this.p, { x: r.x || 0, z: r.z || 0 }); if (r.look) Object.assign(this.look, r.look); if (r.orb) Object.assign(this.orb, r.orb); this.post = null; this.put = null; this.settled(); this.clearAir(); this.train.place(p.k, p.i, p.s);
    this.view = VIEWS.some(v => v[0] === r.view) ? r.view : 'chase'; this.riding = this.view !== 'foot'; if (this.riding) this.ride(0); else this.free();
  }
  save() { const n = v => +v.toFixed(3), p = this.pos; return p ? { k: p.k, i: p.i, s: n(p.s), mph: this.drive.want, v: n(this.drive.v), view: this.view, car: this.car, sat: this.sat, x: n(this.p.x), z: n(this.p.z), look: { yaw: n(this.look.yaw), pitch: n(this.look.pitch) }, orb: { yaw: n(this.orb.yaw), pitch: n(this.orb.pitch), dist: n(this.orb.dist) } } : undefined; }
  clearAir() { const { d } = this.steam; for (let i = 7; i < d.length; i += 16) d[i] = 0; }
  setOrigin(ox, oz) { this.steam.shift(this.ox - ox, this.oz - oz); this.ox = this.train.ox = ox; this.oz = this.train.oz = oz; this.line.setOrigin(ox, oz); if (this.pos) this.train.place(this.pos.k, this.pos.i, this.pos.s); }
  // the train goes on by a moment. Where the line ahead has not been surveyed it waits
  step(dt) {
    const p = this.pos; if (!p) return; const { train, drive } = this; if ((this.tick -= dt) < 0 || !dt && !this.asked) { this.tick = 1; this.asked = true; const S = section(p.k, p.i); this.survey(p.k, p.i); if (p.s < LENGTH + 600) this.survey(p.k, p.i - 1, 0.5); if (S && p.s > S.L - 3200) this.survey(p.k, p.i + 1, 0.5); if (!this.riding) this.round(); }
    drive.update(dt, pose(p.k, p.i, p.s - LENGTH * 0.45, P)?.grade ?? 0); const d = drive.v * dt, to = { k: p.k, i: p.i, s: p.s + d }; train.cut = drive.cut / 0.75; train.run += d; if (settle(to) && train.place(to.k, to.i, to.s)) this.pos = to; else { train.run -= d; drive.v = 0; train.place(p.k, p.i, p.s); }
  }
  // one who is on foot sees the train come by again: when it is well past, or the walker has gone to another valley, it is set down again a mile or so before them
  round() { const me = this.host.me, k = this.valley(me.x, me.z), x = pose(this.pos.k, this.pos.i, this.pos.s, P)?.x; if (x === undefined || this.coming || (k === this.pos.k && x < me.x + 2600 && x > me.x - 4200)) return; const i = Math.floor((me.x - 1500) / TILE - 0.5); this.coming = true; this.survey(k, i).done.then(async () => { const p = this.byX(k, me.x - 1500); if (p && !this.riding) { await this.ready(p); if (!this.riding && this.train.place(p.k, p.i, p.s)) { this.pos = p; this.clearAir(); } } this.coming = false; }); }

  /* ---------- the footing on the line ---------- */
  // the nearest place on a line within reach of a point: its section, how far along, how far to the right of the middle, the height of the formation, and what the line is there
  by(x, z, reach) {
    let best = null, bd = reach; for (const [k, i] of sectionsIn(x - reach, z - reach, x + reach, z + reach)) { const S = section(k, i); if (!S) continue; const r = S.rec; let a = 0, b = S.n; while (b - a > 1) { const m = (a + b) >> 1; if (r[m * REC] <= x) a = m; else b = m; }
      for (let q = Math.max(0, a - 4); q < Math.min(S.n, a + 5); q++) { const o = q * REC, e = o + REC, ex = r[e] - r[o], ez = r[e + 2] - r[o + 2], u = clamp(((x - r[o]) * ex + (z - r[o + 2]) * ez) / (ex * ex + ez * ez), 0, 1), dx = x - r[o] - ex * u, dz = z - r[o + 2] - ez * u, d = Math.hypot(dx, dz); if (d < bd) { bd = d; const yaw = lerp(r[o + 3], r[e + 3], u); best = { S, k, i, s: (q + u) * S.ds, lat: dx * Math.cos(yaw) - dz * Math.sin(yaw), y: lerp(r[o + 1], r[e + 1], u), kind: Math.max(r[o + 6], r[e + 6]), yaw }; } } }
    return best;
  }
  // what there is to stand on at a point, for one whose feet are at y and where the ground is at g: the ballast, the deck of a viaduct, the floor of a tunnel
  floor(x, z, y, g) {
    if (g === null) return g; const p = this.by(x, z, 5); if (!p) return g; const a = Math.abs(p.lat), bed = p.y + (a < 3.1 ? 0.53 : a < 3.55 ? 0.5 : 0.5 - (a - 3.55) * 1.19);
    if (p.kind === TUNNEL) return a < BORE.half && y < p.y + BORE.top - 0.5 && y > p.y - 3 ? bed : g; if (p.kind === ARCHES) return a < 4.75 && y > p.y - 2.4 ? Math.max(g, p.y, bed) : g; return a < 4.6 ? Math.max(g, bed) : g;
  }
  // whether one walks on the ballast
  bed(me) { const p = this.by(me.x, me.z, 4.4); return !!p && Math.abs(me.y - p.y - 0.4) < 0.9; }
  // the walls of a tunnel, the parapets of a viaduct and the train itself hold a walker off
  fend(me) {
    const p = this.by(me.x, me.z, 6); if (!p) return; const within = me.y > p.y - 2 && me.y < p.y + 6; if (!within) return; let to = p.lat; if (p.kind === TUNNEL && Math.abs(to) < BORE.half + 0.4) to = clamp(to, 0.5 - BORE.half, BORE.half - 0.5); if (p.kind === ARCHES && !me.fly) to = clamp(to, -4.05, 4.05);
    const z = this.ahead_(p); if (z !== null && z < 7.9 && z > -LENGTH - 0.3 && me.y < p.y + 4.7) { const d = to + TRACK; if (Math.abs(d) < 1.78) to = -TRACK + (d < 0 ? -1.78 : 1.78); } const by = to - p.lat; if (by) { me.x += Math.cos(p.yaw) * by; me.z -= Math.sin(p.yaw) * by; }
  }
  // how far within a tunnel a place on the line is: nought thirty metres and more outside it, one within
  cover(p) { const q = { ...p }; if (!settle(q)) return 0; const S = section(q.k, q.i); let c = 0; for (const z of S.zones) if (z.kind === TUNNEL) c = Math.max(c, smooth(z.a - 30, z.a - 2, q.s) * (1 - smooth(z.b + 2, z.b + 30, q.s))); return c; }
  // a point of the world beside the line, at a distance s along it from the start of the engine's own section
  spot(s, lat, h, out) { const { k, i } = this.pos; let e = 0, p = pose(k, i, s, P); if (!p) { p = pose(k, i, this.pos.s, P); e = s - this.pos.s; } return out.set(p.x + Math.cos(p.yaw) * lat - Math.sin(p.yaw) * e, p.y + h, p.z - Math.sin(p.yaw) * lat - Math.cos(p.yaw) * e); }

  flat(s, lat) { const p = this.spot(s, lat, 0, W); return [p.x, p.z]; }

  /* ---------- the views ---------- */
  pick(view) {
    if (view === this.view || !this.pos) return; const { me } = this.host; if (view === 'foot') { this.alight(); return; } const far = Math.hypot(me.x - this.train.engine.M.elements[12] - this.ox, me.z - this.train.engine.M.elements[14] - this.oz) > 1000; this.host.board(); this.view = view; this.riding = true; this.put = null; this.post = null; me.zoom = 1; if (view === 'seat') { if (this.sat === null && !this.free_(this.p.x, this.p.z)) { this.car = FIRST; this.sat = WINDOW; } this.settled(); } if (view === 'front') Object.assign(this.ahead, { yaw: 0, pitch: -0.04 }); this.ride(0); this.wake(); this.host.moving(); if (far) this.host.journey();
  }
  next(back) { const i = VIEWS.findIndex(v => v[0] === this.view); this.pick(VIEWS[(i + (back ? VIEWS.length - 1 : 1)) % VIEWS.length][0]); }
  // out of the train, with the eye left where it is
  free() { const me = this.host?.me; if (this.riding && me) { me.roll = 0; me.zoom = 1; me.vx = me.vy = me.vz = 0; } this.riding = false; this.view = 'foot'; this.near = 0; this.put = null; this.wake(); }
  // out of the train and on to one's feet: beside the line, on the side away from the train
  alight() {
    const { me } = this.host, was = this.view, g = () => this.o.ground.heightAt(me.x, me.z); this.free(); me.fly = false; me.swim = false; me.floor = true; me.eye = 1.65; me.pitch = 0; if (was !== 'side') { const s = this.pos.s - (was === 'seat' ? this.train.cars[this.car].z + this.p.z : 0), p = pose(this.pos.k, this.pos.i, s, P), lat = p.kind === TUNNEL ? 3.2 : p.kind === ARCHES ? 3.9 : 4.4; me.x = p.x + Math.cos(p.yaw) * lat; me.z = p.z - Math.sin(p.yaw) * lat; me.y = p.y + 0.6; me.yaw = p.yaw + 0.9; }
    const f = this.floor(me.x, me.z, me.y, g()); if (f !== null) me.y = f; this.host.moving();
  }
  settled() { if (this.sat !== null) { const s = this.seats()[this.sat]; this.at.set(s.x, s.y, s.z); Object.assign(this.p, { x: s.x, z: s.z }); } else this.at.set(this.p.x, Coach.FLOOR + 1.6, this.p.z); }
  // the walker is set to the view. What the mouse, the stick and the keys have turned the view by since the last frame is told from what it was then left at
  ride(dt) {
    const { me, key } = this.host, dy = this.put ? me.yaw - this.put.yaw : 0, dp = this.put ? me.pitch - this.put.pitch : 0, q = ((key.KeyQ ? 1 : 0) - (key.KeyE ? 1 : 0)) * dt * 1.7; if (!this.pos) return; this.near = this.view === 'seat' ? 0.1 : this.view === 'front' ? 0.13 : 0; this[this.view](dt, dy + q, dp, me); me.y -= me.eye = 1.65; me.vx = me.vy = me.vz = me.bob = 0; me.fly = me.floor = me.swim = me.crouch = false; this.put = { yaw: me.yaw, pitch: me.pitch };
  }
  // the eye held in a vehicle: at a point of it, turned by yaw and pitch from the way it faces
  within(car, x, y, z, yaw, pitch, roll, me) { W.set(x, y, z).applyMatrix4(car.M); me.x = W.x + this.ox; me.y = W.y; me.z = W.z + this.oz; E.set(pitch, yaw, roll); E.setFromRotationMatrix(M.extractRotation(car.M).multiply(new THREE.Matrix4().makeRotationFromEuler(E)), 'YXZ'); me.yaw = E.y; me.pitch = E.x; me.roll = E.z; }
  // the eye at a point of the world, turned to another
  watch(from, to, me, yaw = 0, pitch = 0) { me.x = from.x; me.y = from.y; me.z = from.z; const dx = to.x - from.x, dz = to.z - from.z; me.yaw = Math.atan2(-dx, -dz) + yaw; me.pitch = clamp(Math.atan2(to.y - from.y, Math.hypot(dx, dz)) + pitch, -1.5, 1.5); me.roll = 0; }
  front(dt, dy, dp, me) { const a = this.ahead; a.yaw = turn(a.yaw + dy); a.pitch = clamp(a.pitch + dp, -1.4, 1.4); const k = smooth(0, 25, this.drive.v), r = this.train.run; this.within(this.train.engine, 0.004 * k * Math.sin(r * 0.9), 2.95 + 0.004 * k * Math.sin(r * 1.7), -6.8, a.yaw, a.pitch, 0, me); }
  chase(dt, dy, dp, me) {
    const o = this.orb, { ground } = this.o; o.yaw = turn(o.yaw + dy); o.pitch = clamp(o.pitch + dp, -1.25, 0.3); const s0 = this.pos.s - 3, cp = Math.cos(o.pitch), back = Math.cos(o.yaw) * cp * o.dist, side = Math.sin(o.yaw) * cp * o.dist, { k, i } = this.pos, in_ = Math.max(...[0, 0.5, 1].map(u => this.cover({ k, i, s: s0 - back * u }))); const thick = this.o.ground.coverAt(...this.flat(s0 - back, side < 0 ? -24 : 24))?.wood ?? 0; this.wood = lerp(this.wood ?? thick, thick, dt ? 1 - Math.exp(-dt * 0.7) : 1); let lat = side - TRACK, h = RAIL + 2.7 - Math.sin(o.pitch) * o.dist;
    // the eye keeps above the coaches it would otherwise be in, and in a tunnel goes along over the other track
    { const over = 1 - smooth(1.9, 3.4, Math.abs(side)); if (back > -9 && back < LENGTH) h = Math.max(h, lerp(h, RAIL + 4.9, over)); } lat = lerp(lat, clamp(lat, -8.5, 8.5), smooth(0.1, 0.5, this.wood)); /* in a wood the eye keeps within the clearing */ lat = lerp(lat, 1.3, in_); h = lerp(h, clamp(h, 2.2, 4.4), in_); const at = this.spot(s0 - lerp(back, clamp(back, -30, 30), in_), lat, h, this.eye ||= V()), to = this.spot(s0, lerp(-TRACK, -TRACK + 0.4, in_), RAIL + lerp(2.7, 2.4, in_), this.aim ||= V());
    if (in_ < 1) { const g = this.o.ground.heightAt(at.x, at.z), w = this.o.water.levelAt(at.x, at.z)?.y ?? -1e9, need = g === null ? 0 : Math.max(0, Math.max(g, w) + 1.5 - at.y) * (1 - in_); this.lift += (need - this.lift) * (dt ? 1 - Math.exp(-dt * 3) : 1); at.y += Math.max(this.lift, need - 1.1); } else this.lift = 0; this.watch(at, to, me);
  }
  side(dt, dy, dp, me) {
    const L = this.off ||= { yaw: 0, pitch: 0, t: 0 }; let rel = this.post && this.ahead_(this.post); if (!this.post || rel === null || rel < -LENGTH - 75 || rel > 700) { this.post = this.stand(); rel = this.ahead_(this.post); L.yaw = L.pitch = 0; dy = dp = 0; me.zoom = 0; } if (dy || dp) L.t = 4; else if ((L.t -= dt) < 0) { const k = Math.exp(-dt * 1.2); L.yaw *= k; L.pitch *= k; } L.yaw += dy; L.pitch += dp;
    // it follows the engine up to itself, lets the coaches go by, and watches the last of them away
    const z = smooth(-6, LENGTH + 40, -rel) * LENGTH * 0.8, to = this.spot(this.pos.s - z, -TRACK, RAIL + 2.3, this.aim ||= V()), d = to.distanceTo(this.post.eye), zoom = clamp(d / 48, 1, 3.2); if (!this.host.tele()) me.zoom = me.zoom ? me.zoom + (zoom - me.zoom) * Math.min(1, dt * 1.6) : zoom; this.watch(this.post.eye, to, me, L.yaw, L.pitch);
  }
  // a place beside the line some way ahead, from which the train can be seen coming and going
  stand() {
    const { ground, water } = this.o, { k, i, s } = this.pos, v = this.drive.v, eye = V(), q = V(); let best = null, bv = -1e9; for (let n = 0; n < 40; n++) {
      const a = clamp(v * 8, 42, 230) + rr(-12, 70), e = n & 1 ? 1 : -1, far = R() < 0.45, lat = e * (far ? rr(16, 46) : rr(6.5, 11)), h = far ? rr(1.6, 5) : rr(1.2, 2.3); this.spot(s + a, lat, 0, eye); const kind = P.kind, way = P.y, g = ground.heightAt(eye.x, eye.z), w = water.levelAt(eye.x, eye.z)?.y ?? -1e9; if (g === null) continue; eye.y = Math.max(g, w) + h; let c = R() * 0.8 - 14 * this.cover({ k, i, s: s + a }) - (w > g ? 0.6 : 0); if (kind === ARCHES) c += far && eye.y < way - 3 ? 2.2 : -2; if (eye.y < way - 2 && kind === OPEN) c -= 1.5; c -= 2.5 * (ground.coverAt(eye.x, eye.z)?.wood ?? 0.3);
      for (const u of [-130, -80, -40, 0, 40, 90]) { this.spot(s + a + u, -TRACK, RAIL + 2.6, q); let shut = 0; for (let t = 0.1; t < 0.95; t += 0.12) { const x = lerp(eye.x, q.x, t), z = lerp(eye.z, q.z, t), y = lerp(eye.y, q.y, t), f = ground.heightAt(x, z); if (f !== null && f > y - 0.4) shut = 1; else if (far && (ground.coverAt(x, z)?.wood ?? 0) > 0.55) shut = Math.max(shut, 0.6); } c -= shut * (u === 0 ? 2.5 : 1); } if (c > bv) { bv = c; best = { k, i, s: s + a, eye: eye.clone() }; }
    }
    best ||= { k, i, s: s + 60, eye: this.spot(s + 60, 7, 3, eye).clone() }; settle(best); return best;
  }

  /* ---------- aboard ---------- */
  seats(c = this.train.cars[this.car]) { return Coach.SEATS[c.cls ? 'coach' : 'van']; }
  // the pieces of floor that are open to the feet in the vehicle one is in: those beyond a door only while it stands open
  ground_() { const c = this.train.cars[this.car]; return Coach.WALK[c.cls ? 'coach' : 'van'].filter(r => r.gate !== undefined ? c.gate[c.ends.indexOf(r.gate)] > 0.7 : r.door !== undefined ? c.open[r.door] > 0.7 : true); }
  free_(x, z, rects = this.ground_()) { return rects.some(({ a }) => x >= a[0] - 1e-6 && x <= a[1] + 1e-6 && z >= a[2] - 1e-6 && z <= a[3] + 1e-6); }
  clamp_(x, z, rects) { let b = null, bd = 1e9; for (const { a } of rects) { const cx = clamp(x, a[0], a[1]), cz = clamp(z, a[2], a[3]), d = (cx - x) ** 2 + (cz - z) ** 2; if (d < bd) { bd = d; b = [cx, cz]; } } return b; }
  beside() { if (this.sat !== null) return null; let best = null, bd = 1.5; const c = this.train.cars[this.car], room = c.cls ? Coach.WALK.coach.find(r => r.room !== undefined && this.free_(this.p.x, this.p.z, [r]))?.room : 0; if (room === undefined) return null; this.seats().forEach((s, i) => { if (c.cls && s.room !== room) return; const d = Math.hypot(s.x - this.p.x, s.z - this.p.z) - 0.35 * Math.cos(Math.atan2(-(s.x - this.p.x), -(s.z - this.p.z)) - this.look.yaw); if (d < bd) { bd = d; best = i; } }); return best; }
  sit() { if (this.view !== 'seat') return; if (this.sat !== null) return this.rise(); const i = this.beside(); if (i === null) return; const s = this.seats()[i], to = s.yaw + (s.window ? (s.yaw ? -0.8 : 0.8) : 0); this.sat = i; this.ease = 0.9; this.swing = turn(to - this.look.yaw); this.wake(); }
  rise() { const [x, z] = this.clamp_(this.p.x, this.p.z, Coach.WALK[this.train.cars[this.car].cls ? 'coach' : 'van'].filter(r => r.gate === undefined && r.door === undefined)); Object.assign(this.p, { x, z }); this.sat = null; this.ease = 0.7; this.swing = 0; this.wake(); }
  seat(dt, dy, dp, me) {
    const { key, pad } = this.host, L = this.look, { train } = this; L.yaw = turn(L.yaw + dy); L.pitch = clamp(L.pitch + dp, -1.4, 1.4); if (this.swing && this.ease > 0) { const w = this.swing * Math.min(1, dt * 5); L.yaw = turn(L.yaw + w); this.swing -= w; }
    let f = (key.KeyW || key.ArrowUp ? 1 : 0) - (key.KeyS || key.ArrowDown ? 1 : 0) - pad.y, s = (key.KeyD ? 1 : 0) - (key.KeyA ? 1 : 0) + pad.x; const l = Math.hypot(f, s); if (l > 1) { f /= l; s /= l; } const go = Math.min(1, l) > 0.12; if (go && this.sat !== null && this.ease <= 0) this.rise();
    const run = key.ShiftLeft || key.ShiftRight || key.PadRun, sy = Math.sin(L.yaw), cy = Math.cos(L.yaw), dx = -sy * f + cy * s, dz = -cy * f - sy * s, p = this.p; let moved = 0; this.doors(dt, go ? dx : 0, go ? dz : 0);
    if (go && this.sat === null) { const v = run ? 2.6 : 1.3, rects = this.ground_(), nx = p.x + dx * v * dt, nz = p.z + dz * v * dt; let to = [nx, nz]; if (!this.free_(nx, nz, rects)) to = this.clamp_(nx, nz, rects);
      // what stands in the way is slipped round: one is drawn towards a doorway that lies nearly ahead
      const ux = dx / Math.hypot(dx, dz), uz = dz / Math.hypot(dx, dz), ax = p.x + ux * 0.45, az = p.z + uz * 0.45; if (!this.free_(ax, az, rects)) { let b = null, bv = 0.12; for (const { a } of rects) { const cx = clamp(ax, a[0], a[1]), cz = clamp(az, a[2], a[3]), on = (cx - p.x) * ux + (cz - p.z) * uz, off = Math.hypot(cx - ax, cz - az); if (off < 0.42 && on - off * 0.3 > bv) { const ex = cx - p.x, ez = cz - p.z, e = Math.hypot(ex, ez) || 1, q = Math.min(e, v * dt), t = this.clamp_(p.x + ex / e * q, p.z + ez / e * q, rects); if (Math.hypot(t[0] - p.x, t[1] - p.z) > q * 0.12) { bv = on - off * 0.3; b = t; } } } if (b) to = b; }
      // in the lobby at the end of a carriage one is led to the gangway on the way out, and to the corridor on the way in
      { const c = train.cars[this.car], e = Math.sign(p.z), out = dz * e, a = out > 0.4 ? rects.find(r => r.gate === e)?.a : out < -0.4 && c.cls ? Coach.WALK.coach[0].a : null; if (a && Math.abs(p.z) > c.half - (c.cls ? 1.15 : 3) && (to[0] < a[0] || to[0] > a[1])) { const q = clamp(clamp(to[0], a[0], a[1]) - to[0], -v * dt * 0.8, v * dt * 0.8); to = this.clamp_(to[0] + q, to[1], rects); } }
      moved = Math.hypot(to[0] - p.x, to[1] - p.z); if (moved > 0.3) moved = 0; else { p.x = to[0]; p.z = to[1]; } }
    // through a gangway into the next vehicle
    { const c = train.cars[this.car], e = Math.sign(p.z), n = train.cars[this.car + e]; if (Math.abs(p.z) > c.half + Coach.GAP - 0.02 && n?.half) { const by = n.z - c.z; p.z -= by; this.at.z -= by; this.car += e; } }
    this.stride += moved / (run ? 0.95 : 0.7); if (Math.floor(this.stride) !== this.trod) { if (this.trod !== undefined && moved) this.noise.step(run); this.trod = Math.floor(this.stride); }
    const c = train.cars[this.car], seat = this.sat === null ? null : this.seats()[this.sat], k = dt ? 1 - Math.exp(-dt * (this.ease > 0 ? 5.5 : 28)) : 0; this.ease -= dt; const tx = seat ? seat.x : p.x, ty = seat ? seat.y : Coach.FLOOR + 1.6, tz = seat ? seat.z : p.z; this.at.x += (tx - this.at.x) * k; this.at.y += (ty - this.at.y) * k; this.at.z += (tz - this.at.z) * k;
    // the carriage rides a little on its springs
    const sway = smooth(0, 26, this.drive.v), r = train.run, up = Math.abs(Math.sin(this.stride * Math.PI)) * 0.014 * (seat ? 0 : 1); this.within(c, this.at.x + sway * 0.005 * Math.sin(r * 0.19 + 1), this.at.y - up + sway * 0.0035 * Math.sin(r * 0.63), this.at.z, L.yaw, L.pitch, sway * 0.0035 * Math.sin(r * 0.13), me);
  }
  // a door slides back for one who comes up to it, and closes behind them
  doors(dt, dx, dz) {
    const { train, held, p } = this, c = train.cars[this.car], t = performance.now(), hold = k => { if (!held.has(k)) this.noise.door(k[0] === 'g' ? 0.22 : 0.34); held.set(k, t + 900); };
    if (this.sat === null) { if (c.cls) for (let i = 0; i < Coach.ROOMS; i++) { const d = Math.abs(p.z - Coach.roomZ(i)), sill = Coach.WALK.coach.find(r => r.door === i).a; if (d > 0.62) continue; const out = p.x > sill[1] - 0.25, in_ = p.x < sill[0] + 0.25; if ((out && dx < -0.45) || (in_ && dx > 0.35 && p.x > sill[0] - 0.45) || (!out && !in_)) hold(`d${this.car}:${i}`); }
      for (const e of c.ends) { const z = e * p.z - c.half; if ((Math.abs(p.x) < 0.75 && z > -0.55) || (z > -1.25 && dz * e > 0.3)) { hold(`g${this.car}:${e}`); if (train.cars[this.car + e]?.half) hold(`g${this.car + e}:${-e}`); } } }
    for (const [k, until] of held) if (t > until) held.delete(k); for (const q of train.carriages) { q.want.doors.clear(); q.want.gates.clear(); } for (const k of held.keys()) { const [a, b] = k.slice(1).split(':').map(Number); train.cars[a].want[k[0] === 'd' ? 'doors' : 'gates'].add(b); }
  }

  /* ---------- what the page is asked to draw ---------- */
  get aboard() { return this.riding && this.view === 'seat' ? this.train.cars[this.car] : null; }
  // called in each frame before the picture is drawn: everything of the railway is put in its place for an eye at a point of the scene
  prepare(renderer, eye, dt, sunY, sun) {
    if (!this.pos) return; const { train, line, drive, o } = this, { weather, pool } = o, aboard = this.aboard; let n = 0; for (const e of pool.sections.values()) if (e.s) n++; const night = 1 - smooth(-0.06, 0.1, sunY), dim = train.cars.some(c => c.day.x < 0.9 || c.day.y < 0.9) ? 1 : 0; this.dark += (Math.max(night, dim) - this.dark) * (dt ? 1 - Math.exp(-dt * 2) : 1); lamps.set(lerp(0.8, 1.1, this.dark), 1, 0, 1); fire.value = 0.9 + 0.1 * Math.sin(train.run * 3 + performance.now() * 0.009) * Math.sin(performance.now() * 0.0053);
    if (!aboard && this.held.size) this.doors(dt, 0, 0); train.dress(eye, dt, aboard, clamp(drive.v / 30, 0, 1)); const A = line.glow.uGlowA.value, B = line.glow.uGlowB.value; W.set(0, 2.2, -9).applyMatrix4(train.engine.M); A.set(W.x, W.y, W.z, 0.22 * this.dark); W.set(0, 2.2, 6).applyMatrix4(train.cars[train.cars.length - 1].M); B.set(W.x, W.y, W.z, 0);
    // a signal shows a clear line as the train comes up to it, and goes back to danger behind the engine
    line.update(eye.x + this.ox, eye.y, eye.z + this.oz, dt, s => { if (s.track > 0) return false; const d = this.ahead_(s); return d !== null && d > -14 && d < 2300; }, n, night); this.steam.update(dt, train, drive, clamp((14 - weather.temp) / 18 + 0.5 * weather.wet, 0, 1), eye);
    // how far the eye is within a tunnel, and the vehicle it is in
    const q = this.riding ? this.view === 'seat' ? { c: aboard, z: this.p.z } : null : null, by = q ? null : this.by(eye.x + this.ox, eye.z + this.oz, BORE.half + 0.3), day = q ? lerp(q.c.day.x, q.c.day.y, clamp((q.z - q.c.front) / (q.c.rear - q.c.front), 0, 1)) : by && by.kind === TUNNEL && eye.y < by.y + BORE.top + 0.3 ? daylight(by.S, by.s) : 1; this.bore = 1 - day; this.dry.uOpen.value = smooth(0.2, 0.8, day); if (aboard) this.dry.uCabin.value.makeScale(1, 1, 1 / (aboard.half + Coach.GAP)).multiply(M.copy(aboard.M).invert()); else this.dry.uCabin.value.multiplyScalar(0);
    // from within a carriage the shade is drawn for that one and its neighbours alone, so that the light through the windows is sharp
    this.shadeMap.render(renderer, sun, aboard ? train.corners.slice((this.car - 1) * 8, (this.car + 2) * 8) : train.corners); this.show();
  }
  // ear: the point of the world from which it is heard
  hear(dt, me, deaf) {
    if (!this.pos) return; const { train } = this, x = me.x - this.ox, y = me.y + me.eye, z = me.z - this.oz, to = (c, a) => W.set(...a).applyMatrix4(c.M), rel = () => [W.x - x, W.y - y, W.z - z]; to(train.engine, Loco.CHIMNEY); const engine = rel(); let near = engine, car = train.cars[1], nd = 1e9; for (const c of train.cars) { M.copy(c.M).invert(); W.set(x, y, z).applyMatrix4(M); const lz = clamp(W.z, c.front, c.rear); to(c, [0, 1, lz]); const r = rel(), d = Math.hypot(...r); if (d < nd) { nd = d; near = r; car = c; } }
    const aboard = this.aboard, at = this.p.z; let wheels; if (aboard) wheels = BOGIE_WHEELS(aboard).map(w => ({ ...w, loud: w.loud * 1.5 / (1 + Math.abs(w.z - aboard.z - at) / 5) })); else wheels = car.half ? BOGIE_WHEELS(car) : [{ z: car.z, loud: 1, pitch: 0.85 }, { z: car.z + 2, loud: 0.8, pitch: 0.9 }];
    this.far = Math.hypot(...engine); this.noise.update(dt, { drive: this.drive, train, engine, near, yaw: me.yaw, aboard, bore: this.bore, deaf, way: this.pos.s, wheels });
  }

  /* ---------- the controls ---------- */
  faster() { this.drive.faster(); this.wake(); } slower() { this.drive.slower(); this.wake(); }
  whistle(long = true) { if (this.drive.whistle > 0.2) return; this.drive.sound(long); this.noise.whistle(long, { far: this.far }); this.wake(); }
  zoom(by) { if (this.view === 'chase') this.orb.dist = clamp(this.orb.dist * Math.exp(by), 11, 160); }
  // whether a key was the railway's
  key(c, e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return false; if (c === 'Period') this.faster(); else if (c === 'Comma') this.slower(); else if (c === 'KeyX') this.whistle(!e.shiftKey); else if (c === 'KeyY') this.next(e.shiftKey); else if (/^Digit[2-6]$/.test(c)) this.pick(VIEWS[c[5] - 2][0]); else if (c === 'KeyZ' && this.riding) this.sit(); else return false; return true;
  }
  bar() {
    document.head.append(Object.assign(document.createElement('style'), { textContent: CSS })); const el = (t, p, o = {}) => { const e = Object.assign(document.createElement(t), o); p.append(e); return e; }, b = this.box = el('div', document.body, { id: 'train' }), stay = f => () => { f(); document.getElementById('scene').focus({ preventScroll: true }); }; b.setAttribute('role', 'toolbar'); b.setAttribute('aria-label', 'Railway');
    const v = el('div', b, { className: 'v' }); this.tabs = VIEWS.map(([k, t], i) => { const e = el('button', v, { textContent: t, title: `${t} (${i + 2})`, onclick: stay(() => this.pick(k)) }); return [k, e]; }); const d = el('div', b, { className: 'd' }); this.sitB = el('button', d, { textContent: 'Stand', title: 'Sit or stand (Z)', onclick: stay(() => this.sit()) }); const s = el('button', d, { textContent: '−', title: 'Slower (,)', onclick: stay(() => this.slower()) }); s.setAttribute('aria-label', 'Slower'); this.dial = el('output', d); this.mph = el('span', this.dial); el('i', this.dial); this.fill = el('b', this.dial); this.mark = el('u', this.dial); const f = el('button', d, { textContent: '+', title: 'Faster (.)', onclick: stay(() => this.faster()) }); f.setAttribute('aria-label', 'Faster'); el('button', d, { textContent: 'Whistle', title: 'Whistle (X)', onclick: stay(() => this.whistle()) });
    // the railway's own controls, in the list of the settings panel
    const list = (h, r) => { const s = el('section', document.getElementById('p-keys')); el('h2', s, { textContent: h }); const l = el('dl', s); for (const [k, d] of r) { el('dt', l, { textContent: k }); el('dd', l, { textContent: d }); } }; list('Railway', [['2 to 6', 'Passenger, front, chase, trackside, on foot'], ['Y, Shift Y', 'Next or previous view'], [', .', 'Slower or faster'], ['X, Shift X', 'Whistle, long or short'], ['Z', 'Sit or stand, aboard'], ['W A S D', 'Walk about the train'], ['Wheel', 'Distance of the chase view'], ['1', 'Return to the chase view']]);
    list('Railway, with a controller', [['Left bumper', 'Next view'], ['Right trigger', 'Faster, aboard'], ['Left trigger', 'Slower, aboard'], ['A', 'Whistle, aboard'], ['B', 'Sit or stand, aboard']]);
    addEventListener('mousemove', () => { if (!document.pointerLockElement) this.wake(); }); this.wake();
  }
  wake() { this.shown = performance.now() + 4000; }
  show() {
    const b = this.box, on = this.host.allowed(), t = performance.now(); if (b.hidden === on) b.hidden = !on; if (!on) return; const idle = !this.o.touch && t > this.shown && !b.matches(':hover,:focus-within'); if (idle !== this.idle) { this.idle = idle; b.classList.toggle('idle', idle); } if (idle) return; const set = (e, k, v) => { if (e['_' + k] !== v) { e['_' + k] = v; k === 'text' ? e.textContent = v : k === 'press' ? e.setAttribute('aria-pressed', v) : k === 'left' || k === 'width' ? e.style[k] = v : e[k] = v; } };
    for (const [k, e] of this.tabs) set(e, 'press', k === this.view); set(this.sitB, 'hidden', this.view !== 'seat'); if (this.view === 'seat') { set(this.sitB, 'text', this.sat !== null ? 'Stand' : 'Sit'); set(this.sitB, 'disabled', this.sat === null && this.beside() === null); } set(this.mph, 'text', Math.round(this.drive.v / MPH) + ' mph'); set(this.fill, 'width', (clamp(this.drive.v / MPH / TOP, 0, 1) * 62).toFixed(1) + 'px'); set(this.mark, 'left', (6 + this.drive.want / TOP * 62).toFixed(1) + 'px');
  }
}
