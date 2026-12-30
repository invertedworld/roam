/* The train as a whole: which vehicles it is made of, where each stands on the line, and the turning of its wheels and rods.
   A place on the train is given in metres back from the middle driving axle of the engine. */
import * as THREE from 'three';
import { RAIL, TRACK, TUNNEL } from './route.js';
import { pose, daylight } from './line.js';
import { surface, glazing } from './stuff.js';
import * as Loco from './loco.js';
import * as Coach from './coach.js';
import { clamp } from '../util.js';

/* z: where the vehicle's own middle lies on the train; pivots: the two points, from that middle, at which it is held to the line; front and rear: its ends */
export const CONSIST = [
  { name: 'engine', z: 0, pivots: [Loco.BOGIE.z, 2.3], front: -7.5, rear: 4.75, top: 4.05 },
  { name: 'tender', z: Loco.TENDER.z, pivots: [-1.95, 1.95], front: -3.55, rear: 3.6, top: 3.2 },
];
/* behind the tender come four coaches, the second of them first class, and the van; their ends stand twice GAP apart, so that the bellows meet */
{ let z = Loco.TENDER.z + 3.58 + 0.515 + Coach.GAP; for (const cls of [3, 1, 3, 3, 0]) { const H = cls ? Coach.HALF : Coach.VAN.half, b = cls ? Coach.BOGIES : Coach.VAN.bogies; CONSIST.push({ name: cls ? 'coach' : 'van', cls, z: z + H, pivots: [-b, b], front: -H, rear: H, top: 3.9 }); z += 2 * (H + Coach.GAP); } }
export const LENGTH = CONSIST[CONSIST.length - 1].z + CONSIST[CONSIST.length - 1].rear;
export const MPH = 0.44704;
const lerpDay = (c, z) => { const t = clamp((z - c.front) / (c.rear - c.front), 0, 1); return c.day.x * (1 - t) + c.day.y * t; };
const V = () => new THREE.Vector3(), P = {}, UP = V(), RT = V(), FW = V(), A = { p: V(), u: V() }, B = { p: V(), u: V() }, T = new THREE.Matrix4(), Q = new THREE.Matrix4(), T1 = V();

/* a point of the line in the world: lat to the right of its middle and h above the formation, with the lean of the line in the curves. o.p is the point and o.u the way up there */
export function railPoint(k, i, s, lat, h, o, ox = 0, oz = 0) {
  if (!pose(k, i, s, P)) return null; const n = Math.hypot(1, P.grade), sy = Math.sin(P.yaw), cy = Math.cos(P.yaw), c = Math.cos(P.cant), q = Math.sin(P.cant); FW.set(-sy / n, P.grade / n, -cy / n); RT.set(cy, 0, -sy); UP.crossVectors(RT, FW);
  o.u.copy(UP).multiplyScalar(c).addScaledVector(RT, q); o.r = (o.r || V()).copy(RT).multiplyScalar(c).addScaledVector(UP, -q); o.p.set(P.x - ox, P.y, P.z - oz).addScaledVector(o.r, lat).addScaledVector(o.u, h); o.sec = P.sec; o.s = P.s; o.cant = P.cant; return o;
}
// the matrix of a thing held to the line at two points, a ahead of b, whose places in its own lengths are za and zb
function hold(M, a, b, za) { FW.subVectors(a.p, b.p).normalize(); UP.addVectors(a.u, b.u).normalize(); RT.crossVectors(FW, UP).normalize(); UP.crossVectors(RT, FW); return M.makeBasis(RT, UP, FW.clone().negate()).setPosition(a.p.x + FW.x * za, a.p.y + FW.y * za, a.p.z + FW.z * za); }

export class Train {
  /* scene: where it is drawn; shade: the scene of the train's own shadow map; wet: the scene drawn after it, for the glass */
  constructor(scene, shade, wet, uDepth, uNF) {
    this.scene = scene; this.shade = shade; this.ox = this.oz = 0; this.run = 0; this.cut = 0.7; this.corners = []; this.cars = CONSIST.map(c => ({ ...c, M: new THREE.Matrix4(), day: new THREE.Vector4(1, 1, (c.rear - c.front) / 2, 0), parts: [] }));
    const [engine, tender] = this.cars; this.engine = engine; for (const c of this.cars) c.paint = surface({ uniforms: { uDay: { value: c.day } }, side: THREE.DoubleSide });
    this.wet = wet; this.solid(engine, Loco.engineBody()); this.solid(tender, Loco.tenderBody());
    this.drivers = this.many(engine, Loco.driverSet(), 3); this.bogie = this.many(engine, Loco.bogieFrame(), 1); this.bogieWheels = this.many(engine, Loco.plainSet(Loco.BOGIE.r, 10), 2); this.tenderWheels = this.many(tender, Loco.plainSet(Loco.TENDER.r, 12), 3); this.rods = Object.fromEntries(Object.entries(Loco.rods()).map(([k, g]) => [k, this.many(engine, g, 2)]));
    // the carriages. Those of a class share their models; the bogies and wheels of them all are drawn together
    const made = new Map(), model = (c, lead) => { const k = c + (lead ? 'lead' : ''); return made.get(k) || made.set(k, c ? Coach.coach(c, lead) : Coach.van()).get(k); }, room = Coach.roomDoor(), gang = Coach.gangDoor(); this.carriages = this.cars.filter(c => c.cls !== undefined); this.away = 1;
    for (const c of this.carriages) {
      const lead = c === this.carriages[0], g = model(c.cls, lead); c.ends = lead ? [1] : c.cls ? [-1, 1] : [-1];   /* the ends that have a gangway */ c.pane = new THREE.Vector4(1, 0, 0, 0); c.glass = glazing({ uDepth, uNF, uDay: { value: c.day }, uPane: { value: c.pane } }); this.solid(c, g.shell); c.rooms = this.solid(c, g.rooms); this.clear(c, new THREE.Mesh(g.glass, c.glass)); c.near = [c.rooms];
      const set = (d, n) => { const m = this.many(c, d.solid, n), p = this.clear(c, new THREE.InstancedMesh(d.glass, c.glass, n)); p.instanceMatrix = m.instanceMatrix; m.matrix = c.M; m.sh.matrix = c.M; c.near.push(m, p); return m; };
      if (c.cls) { c.doors = set(room, Coach.ROOMS); c.open = new Float32Array(Coach.ROOMS); } c.gates = set(gang, c.ends.length); c.gate = new Float32Array(2); c.want = { doors: new Set(), gates: new Set() }; c.half = c.rear; }
    const n = this.carriages.length, under = { paint: surface({ defines: { EACH: 1 } }), parts: [] }, day = new THREE.InstancedBufferAttribute(new Float32Array(n * 8), 2), day2 = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 2); this.under = { day, day2 }; { const g = Coach.coachBogie(), w = Loco.plainSet(Coach.WHEEL, 0); g.setAttribute('day', day2); w.setAttribute('day', day); this.trucks = this.many(under, g, n * 2); this.truckWheels = this.many(under, w, n * 4); }
  }
  clear(car, m) { m.matrixAutoUpdate = false; m.frustumCulled = false; m.matrix = car.M; m.renderOrder = 5; this.wet.add(m); car.parts.push(m); return m; }
  solid(car, g) { const m = new THREE.Mesh(g, car.paint.main), s = new THREE.Mesh(g, car.paint.shadow); for (const q of [m, s]) { q.matrixAutoUpdate = false; q.frustumCulled = false; q.matrix = car.M; } m.sh = s; this.scene.add(m); this.shade.add(s); car.parts.push(m); return m; }
  many(car, g, n) { const m = new THREE.InstancedMesh(g, car.paint.main, n), s = new THREE.InstancedMesh(g, car.paint.shadow, n); s.instanceMatrix = m.instanceMatrix; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); for (const q of [m, s]) { q.matrixAutoUpdate = false; q.frustumCulled = false; } this.scene.add(m); this.shade.add(s); car.parts.push(m); m.sh = s; m.M = Array.from({ length: n }, () => new THREE.Matrix4()); return m; }
  send(m) { m.M.forEach((q, i) => m.setMatrixAt(i, q)); m.instanceMatrix.needsUpdate = true; }
  /* sets the train down with the middle of the engine at s on section i of line k, on the left-hand track. False where the line has not been surveyed so far */
  place(k, i, s) {
    const { ox, oz } = this, at = (z, o) => railPoint(k, i, s - z, -TRACK, RAIL, o, ox, oz); this.corners.length = 0; if (!at(Loco.CHIMNEY[2], A)) return false; this.floor = pose(k, i, s - Loco.CHIMNEY[2], P).y; this.dim = P.kind === TUNNEL;
    for (const c of this.cars) { if (!at(c.z + c.pivots[0], A) || !at(c.z + c.pivots[1], B)) return false; hold(c.M, A, B, c.pivots[0]); for (const z of [c.front, c.rear]) { const q = at(c.z + z, A); if (!q) return false; c.day.setComponent(z === c.front ? 0 : 1, daylight(q.sec, q.s)); for (const x of [-1.5, 1.5]) for (const y of [0, c.top]) this.corners.push(V().set(x, y, z).applyMatrix4(c.M)); } }
    { const { z, axles, r } = Loco.BOGIE; if (!at(z + axles[0], A) || !at(z + axles[1], B)) return false; hold(this.bogie.M[0], A, B, axles[0]); this.send(this.bogie); axles.forEach((a, j) => this.wheel(this.bogieWheels.M[j], this.bogie.M[0], r, a)); this.send(this.bogieWheels); }
    Loco.AXLES.forEach((z, j) => this.wheel(this.drivers.M[j], this.engine.M, Loco.DRIVER, z)); this.send(this.drivers); Loco.TENDER.axles.forEach((z, j) => this.wheel(this.tenderWheels.M[j], this.cars[1].M, Loco.TENDER.r, z)); this.send(this.tenderWheels);
    let t = 0; for (const c of this.carriages) for (const p of c.pivots) { if (!at(c.z + p - 1.3, A) || !at(c.z + p + 1.3, B)) return false; hold(this.trucks.M[t], A, B, -1.3); const d = lerpDay(c, p); this.under.day2.setXY(t, d, d); for (const e of [0, 1]) { this.wheel(this.truckWheels.M[t * 2 + e], this.trucks.M[t], Coach.WHEEL, e ? 1.3 : -1.3); this.under.day.setXY(t * 2 + e, d, d); } t++; } this.send(this.trucks); this.send(this.truckWheels); this.under.day.needsUpdate = this.under.day2.needsUpdate = true;
    const m = {}; for (const k in this.rods) m[k] = this.rods[k].M; Loco.motion(this.turn, this.cut, m, this.engine.M); for (const k in this.rods) this.send(this.rods[k]); return true;
  }
  get turn() { return (this.run / Loco.DRIVER) % (Math.PI * 2); }   // how far the driving wheels have turned
  wheel(M, base, r, z) { M.copy(base).multiply(T.makeTranslation(0, r, z)).multiply(Q.makeRotationX(-(this.run / r) % (Math.PI * 2))); }
  /* what is drawn of the carriages as seen from the eye (a point in the scene), and the movement of their doors: a door that is wanted open slides back, and any other closes. aboard is the vehicle the eye is in; pace, how fast the train is going from 0 to 1 */
  dress(eye, dt, aboard, pace = 0) {
    for (const c of this.carriages) {
      const d = Math.max(0, eye.distanceTo(T1.setFromMatrixPosition(c.M)) - c.half), near = d < 75; for (const m of c.near) { m.visible = near; if (m.sh) m.sh.visible = near; } c.pane.set(near ? 1 : 0, c === aboard ? 1 : 0, pace, pace); if (!near) continue; const k = Math.min(1, dt * 5.5), go = (v, on) => { const w = v + ((on ? 1 : 0) - v) * k; return Math.abs(w - (on ? 1 : 0)) < 0.002 ? (on ? 1 : 0) : w; };
      if (c.doors) { let turn = !c.set; c.doors.M.forEach((M, i) => { const v = go(c.open[i], c.want.doors.has(i)); if (v !== c.open[i] || !c.set) { c.open[i] = v; M.makeTranslation(0, 0, Coach.roomZ(i) + v * 0.64); turn = true; } }); if (turn) this.send(c.doors); }
      let turn = !c.set; c.gates.M.forEach((M, i) => { const v = go(c.gate[i], c.want.gates.has(c.ends[i])); if (v !== c.gate[i] || !c.set) { c.gate[i] = v; M.makeTranslation(-v * 0.86, 0, c.ends[i] * (c.half - 0.095)); turn = true; } }); if (turn) this.send(c.gates); c.set = true;
    }
  }
}
