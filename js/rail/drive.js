/* How the train goes: what the driver has asked for, and what the engine, the gradient and the weight of the train make of it. */
import { clamp, lerp } from '../util.js';
import { MPH } from './train.js';

export const TOP = 80, STEP = 10;                         // the greatest speed, and how much is asked for at a time, in miles an hour
export class Drive {
  constructor(mph = 30) { this.want = mph; this.v = mph * MPH; this.reg = 0; this.brake = 0; this.cut = 0.5; this.pressure = 0.8; this.cocks = 0; this.whistle = 0; this.fired = 0; this.next = 12; this.blow = 0; this.stood = 0; }
  faster() { this.want = clamp(Math.floor(this.want / STEP + 1) * STEP, 0, TOP); } slower() { this.want = clamp(Math.ceil(this.want / STEP - 1) * STEP, 0, TOP); }
  sound(long) { this.whistle = Math.max(this.whistle, long ? 1.5 : 0.45); }
  /* grade: the rise in a metre forward. The pull is as much as the wheels will hold at first, and then what the boiler can give; the steam is cut off earlier in the stroke as she gains speed */
  update(dt, grade = 0) {
    if (!dt) return; const to = this.want * MPH, v = this.v, drag = v > 0.01 || to ? 0.016 + 0.0009 * v + 0.000055 * v * v : 0, most = Math.min(0.42, 5.4 / Math.max(v, 1)), ask = clamp((to - v) * 0.45, -0.6, 0.5) + drag + 9.81 * grade, ease = (a, b, r) => a + clamp(b - a, -dt * r, dt * r);
    this.reg = ease(this.reg, to < 0.1 ? 0 : clamp(ask / most, 0, 1), 0.4); this.brake = ease(this.brake, to < 0.1 && v < 1.2 ? 0.5 : ask < -0.015 ? clamp(-ask / 0.75, 0, 1) : 0, 0.6); const was = this.v; this.v = Math.max(0, v + (most * this.reg - drag - 9.81 * grade - 0.75 * this.brake) * dt); if (to < 0.1 && this.v < 0.05 && this.brake > 0.05) this.v = 0;
    this.cut = lerp(this.cut, clamp(lerp(0.75, 0.17, clamp(v / 24, 0, 1)) + 0.22 * this.reg * clamp(v / 24, 0, 1), 0.15, 0.75), Math.min(1, dt * 0.7));
    if (was === 0 && this.v > 0) this.cocks = 7; this.cocks = this.v > 5 ? Math.max(0, this.cocks - dt * 3) : Math.max(0, this.cocks - (this.v ? dt : 0)); this.whistle = Math.max(0, this.whistle - dt); this.stood = this.v < 0.3 ? this.stood + dt : 0;
    // the fire is made up now and then, and smokes for a while after; the boiler gains pressure when little steam is used, and the valves lift
    this.next -= dt * (0.4 + this.reg); if (this.next < 0) { this.fired = 1; this.next = 26 + Math.random() * 26; } this.fired = Math.max(0, this.fired - dt / 9); this.pressure = clamp(this.pressure + dt * (0.016 - 0.03 * this.reg * Math.min(1, v / 8)), 0.5, 1); if (this.pressure >= 1) this.blow = 1; if (this.blow) { this.pressure -= dt * 0.022; if (this.pressure < 0.9) this.blow = 0; }
  }
  // how hard the blast is, from nought with the regulator shut to one with it wide open
  get blast() { return this.reg * lerp(0.45, 1, this.cut / 0.75); }
}
