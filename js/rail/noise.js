/* The sounds of the railway. The recordings are those of sounds/railway.json, made with ElevenLabs (tools/sounds.mjs) and read only
   when there is a railway. The beats of the exhaust and the clacks of the wheels on the joints of the rails are not loops: each is a sound of
   its own, set to be heard at the moment that the engine and the wheels call for it, so that they keep time with what is seen.

   Aboard, whatever comes from outside is dulled by the walls and the glass, and the rolling of the carriage is heard in its place. */
import { clamp, lerp, smooth } from '../util.js';
import { JOINT } from './line.js';
import * as Loco from './loco.js';
import * as Coach from './coach.js';

const R = Math.random, rr = (a, b) => a + (b - a) * R(), SOUND = 343, AHEAD = 0.14, RAILS = JOINT * 4;   // the speed of sound; how far ahead, in seconds, the beats are set; the length of a rail
export class Noise {
  constructor(sound) { this.sound = sound; this.bank = {}; this.loops = {}; this.beat = null; this.met = []; this.was = {}; }
  // the parts are made once the page's own sound has begun, which waits for a key or a touch
  begin() {
    const S = this.sound, c = S.c; if (!c || this.out) return !!this.out; const g = (v, to) => { const n = c.createGain(); n.gain.value = v; n.connect(to); return n; }, low = (f, to) => { const n = c.createBiquadFilter(); n.type = 'lowpass'; n.frequency.value = f; n.Q.value = 0.3; n.connect(to); return n; };
    this.c = c; this.out = g(1, S.master);
    // what comes from the engine: placed to one side or the other, dulled by its distance and by the walls, and thrown back by the hills or, more, by a tunnel
    this.pan = c.createStereoPanner(); this.far = low(16000, this.out); this.pan.connect(this.far); this.engine = g(0, this.pan); this.echo = g(0.1, S.wet); this.engine.connect(this.echo);
    this.train = c.createStereoPanner(); this.trainFar = low(16000, this.out); this.train.connect(this.trainFar); this.load(); return true;
  }
  async load() {
    const base = new URL('../../sounds/', import.meta.url), man = await fetch(new URL('railway.json', base)).then(r => r.json()).catch(e => { console.warn('railway sounds', e.message); return {}; });
    await Promise.all(Object.entries(man).flatMap(([n, e]) => e.files.map(async f => { try { const b = await this.c.decodeAudioData(await (await fetch(new URL(f.f + '.mp3', base))).arrayBuffer()); if (e.kind === 'loop') this.loop(n, b); else (this.bank[n] ||= []).push({ b, at: f.at }); } catch (x) { console.warn('sound', f.f, x.message); } })));
  }
  loop(n, b) {                                            // the end is blended into the beginning, so that the join is not heard
    const c = this.c, X = Math.round(c.sampleRate * 1.2), L = b.length - X, o = c.createBuffer(2, L, c.sampleRate); for (let k = 0; k < 2; k++) { const i = b.getChannelData(Math.min(k, b.numberOfChannels - 1)), d = o.getChannelData(k); d.set(i.subarray(0, L)); for (let q = 0; q < X; q++) { const t = q / X; d[q] = i[q] * Math.sin(t * 1.5708) + i[L + q] * Math.cos(t * 1.5708); } }
    const s = c.createBufferSource(), v = c.createGain(); s.buffer = o; s.loop = true; v.gain.value = 0; s.connect(v); v.connect(n === 'rail-inside' || n === 'rail-bore' ? this.out : n === 'rail-roll' ? this.train : this.engine); s.start(0, R() * L / c.sampleRate); this.loops[n] = { v: v.gain, rate: s.playbackRate };
  }
  // one sound from the bank, begun at the time t; a recording of several has them parted at the moments in its list
  hit(n, to, loud, { t = 0, rate = 1, long = 9, cut = 0 } = {}) {
    const a = this.bank[n]; if (!a?.length || !this.sound.on) return null; const c = this.c, one = a[R() * a.length | 0], s = c.createBufferSource(), v = c.createGain(); t = Math.max(t, c.currentTime + 0.005); s.buffer = one.b; s.playbackRate.value = rate; let from = 0, d = Math.min(long, one.b.duration / rate);
    if (one.at?.length) { let i = R() * one.at.length | 0; if (i === one.last && one.at.length > 1) i = (i + 1) % one.at.length; one.last = i; from = Math.max(0, one.at[i] - 0.02); d = Math.min(long, ((one.at[i + 1] || one.b.duration) - from - 0.03) / rate); }
    v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(loud, t + 0.006); v.gain.setValueAtTime(loud, t + d * 0.45); v.gain.linearRampToValueAtTime(0, t + d); s.connect(v); if (cut) { const l = c.createBiquadFilter(); l.type = 'lowpass'; l.frequency.value = cut; v.connect(l); l.connect(to); } else v.connect(to); s.start(t, from, d * rate + 0.05); return { s, v, end: t + d };
  }
  /* s: where the engine is from the ear, and the nearest of the train; how it is driven; whether the ear is aboard, and in which vehicle; how much of a tunnel is about the ear and about the engine */
  update(dt, s) {
    if (!this.begin()) return; const c = this.c, t = c.currentTime, q = (p, v, k = 0.12) => Number.isFinite(v) && p.setTargetAtTime(v, t, k), has = (n, v, rate) => { const l = this.loops[n]; if (l) { q(l.v, v); if (rate) q(l.rate, rate, 0.4); } }, { drive, train, aboard } = s, v = drive.v, pace = clamp(v / 30, 0, 1.2);
    // heard from the ear: loud beside the line, and still to be made out a mile away on a quiet day
    const d = Math.hypot(...s.engine), e = Math.hypot(...s.near), side = a => Math.sin(Math.atan2(a[0], -a[2]) + s.yaw), wall = aboard ? 0.34 : 1, sealed = s.deaf ? 0.12 : 1, loud = 1.25 * 24 / (24 + d) * wall * sealed, by = 1.1 * 9 / (9 + e) * sealed;
    q(this.pan.pan, side(s.engine) * clamp(d / 12, 0, 0.85)); q(this.train.pan, side(s.near) * clamp(e / 10, 0, 0.7)); q(this.engine.gain, loud); q(this.far.frequency, Math.min(aboard ? 1500 : 16000, clamp(17000 - d * 22, 900, 17000))); q(this.trainFar.frequency, clamp(15000 - e * 60, 700, 15000)); q(this.echo.gain, aboard ? 0.05 : 0.1 + 0.5 * s.bore + 0.12 * smooth(80, 700, d));
    has('rail-simmer', 0.5 * (1 - 0.6 * pace)); has('rail-blow', drive.blow ? 0.85 : 0); has('rail-cocks', drive.cocks > 0 ? 0.75 * Math.min(1, drive.cocks) * (0.55 + 0.45 * Math.sin(train.turn * 2)) : 0); has('rail-roll', aboard ? 0 : by * 1.2 * smooth(0.3, 14, v), lerp(0.62, 1.12, Math.min(1, pace))); has('rail-inside', aboard ? 0.95 * smooth(0.2, 16, v) * (1 - 0.3 * s.bore) : 0, lerp(0.6, 1.1, Math.min(1, pace))); has('rail-bore', aboard ? s.bore * 0.9 * smooth(0.5, 14, v) : s.bore * 0.35 * smooth(60, 5, e) * smooth(1, 14, v));
    // the beats of the exhaust, four to a turn of the wheels, each heard as late as its way to the ear takes. At speed they are short and run together
    const every = Math.PI / 2 * Loco.DRIVER, at = train.run / every, blast = drive.blast; if (this.beat === null || Math.abs(this.beat - at) > 12) this.beat = Math.floor(at); if (v > 0.05) { const gap = every / v; for (let k = 0; k < 14; k++) { const w = (this.beat + 1 - at) * gap; if (w > AHEAD) break; this.beat++; if (blast > 0.03 && w > -0.05) { const four = ((this.beat % 4) + 4) % 4; this.hit('rail-chuff', this.engine, lerp(0.35, 1.5, blast) * [1, 0.86, 0.95, 0.82][four] * lerp(1, 0.62, smooth(4, 22, v)) * (s.quiet ? 0 : 1), { t: t + w + d / SOUND, rate: lerp(0.82, 1.35, smooth(0, 26, v)) * rr(0.97, 1.03), long: clamp(gap * 1.9, 0.09, 0.75) }); } } }
    // the wheels on the joints: aboard, those of the carriage one is in; beside the line, those of the bogie nearest the ear
    if (v > 0.4) for (const [i, w] of s.wheels.entries()) { const place = Math.floor((s.way - w.z) / RAILS); if (this.met[i] === undefined || Math.abs(this.met[i] - place) > 2) this.met[i] = place; const next = (this.met[i] + 1) * RAILS - (s.way - w.z), wait = next / v; if (wait < AHEAD) { this.met[i]++; const far = aboard ? 1 : by * 1.1; this.hit('rail-clack', aboard ? this.out : this.train, far * w.loud * lerp(0.35, 0.8, smooth(1, 20, v)), { t: t + Math.max(0, wait), rate: lerp(0.85, 1.18, smooth(2, 28, v)) * rr(0.97, 1.03) * w.pitch, long: 0.3, cut: aboard ? 1100 : 0 }); } }
    // the brakes, as she comes to a stand
    const stops = drive.brake > 0.12 && v < 4.2 && v > 0.6 && drive.want < 0.5; if (stops && !this.was.stops) { const b = this.hit('rail-brake', aboard ? this.out : this.train, aboard ? 0.3 : by * 0.9, { cut: aboard ? 1800 : 0 }); if (b) this.was.brake = b; } if (!stops && v > 4.4) this.was.stops = false; else if (stops) this.was.stops = true;
  }
  whistle(long, s) { if (!this.begin()) return; const d = s.far || 0; this.hit(long ? 'rail-whistle' : 'rail-pip', this.engine, long ? 1.5 : 1.3, { t: this.c.currentTime + d / SOUND, rate: rr(0.985, 1.015) }); }
  door(loud = 0.35) { if (this.out) this.hit('rail-door', this.out, loud, { rate: rr(0.94, 1.06) }); }
  step(run) { if (this.out) this.hit('rail-step', this.out, (run ? 0.4 : 0.26) * rr(0.8, 1.1), { rate: rr(0.94, 1.06) * (run ? 1.08 : 1), long: 0.5 }); }
}
export const BOGIE_WHEELS = car => car.pivots.flatMap((p, i) => [-1.3, 1.3].map((e, j) => ({ z: car.z + p + e, loud: i ? 0.75 : 1, pitch: j ? 0.96 : 1 })));
