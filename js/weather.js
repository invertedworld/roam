/* The weather, and what it does to the land.

   Weather comes in the order in which it crosses England: high pressure gives way to the high cloud ahead of a warm
   front, then its rain, the drizzle of the warm sector, the squall of the cold front, and showers in the clear air behind.
   The ground keeps account of the rain: it soaks and dries, puddles fill, the gullies run, the rivers rise some hours
   later and turn brown, and bare earth is worn wider, to be taken back by the turf in dry weather. */
import { U } from './gfx.js';
import { hash, clamp, lerp, smooth, gnoise } from './util.js';
const S = (name, cover, heap, base, depth, cirrus, rain, wind, mist, haze, dark, temp, hours, o = {}) => ({ name, v: { cover, heap, base, depth, cirrus, rain, wind, mist, haze, dark, temp, thunder: 0, showers: 0, snow: 0, ...o }, hours });
export const KINDS = {
  clear: S('Clear sky', 0, 0, 1350, 480, 0, 0, 0.12, 0, 0.3, 0, 20, 9), fine: S('Fine', 0.17, 1, 1350, 480, 0.2, 0, 0.14, 0, 0.35, 0, 19, 9), fair: S('Fair', 0.34, 1, 1150, 900, 0.3, 0, 0.32, 0, 0.2, 0.1, 17, 8), high: S('High cloud', 0, 0, 1500, 400, 0.95, 0, 0.28, 0, 0.5, 0, 16, 4), overcast: S('Overcast', 0.93, 0.3, 850, 900, 0.3, 0, 0.36, 0.02, 0.6, 0.4, 13, 4),
  rain: S('Rain', 1, 0.15, 560, 1900, 0, 0.5, 0.5, 0.12, 0.9, 0.7, 11, 5), drizzle: S('Drizzle', 1, 0.05, 330, 700, 0, 0.16, 0.22, 0.4, 1, 0.45, 12, 4), squall: S('Heavy rain', 1, 0.5, 520, 2800, 0, 1, 0.95, 0.16, 0.9, 1, 10, 2), showers: S('Showers', 0.44, 1, 800, 2100, 0.15, 0, 0.55, 0, 0.1, 0.45, 12, 9, { showers: 1 }), thunder: S('Thunderstorm', 0.86, 0.85, 700, 3400, 0.2, 0.85, 0.55, 0.06, 0.6, 1, 16, 3, { thunder: 1 }), mist: S('Mist', 0.3, 0.7, 1200, 450, 0.2, 0, 0.03, 1, 0.8, 0, 9, 3),
  snow: S('Snow', 1, 0.1, 450, 1500, 0, 0.38, 0.28, 0.12, 0.85, 0.5, -4, 5, { snow: 1 })
};
// how much colder each season is than the early summer for which the weathers above are written
export const COLDER = { spring: 6, summer: 0, autumn: 5, winter: 17 };
const FRONT = ['high', 'overcast', 'rain', 'drizzle', 'squall', 'showers', 'fair', 'fine'];
export class Weather {
  constructor() { this.hours = 0; this.i = -1; this.end = 0; this.manual = null; this.now = { ...KINDS.fair.v }; this.kind = 'fair'; this.wet = 0.1; this.soil = 0.45; this.puddle = 0.12; this.runoff = 0; this.flood = 0.05; this.silt = 0.05; this.erode = 0.35; this.run = 0; this.dir = -0.8; this.flash = 0; this.next = 3; this.strikes = []; this.off = [0, 0]; this.bow = 0; this.plan = ['fair', 'fine']; this.season = 'summer'; this.snow = 0; this.ice = 0; this.frost = 0; this.temp = 15; this.dew = 0; this.low = 0; }
  pick() { if (!this.plan.length) { const r = hash(this.i, 3, 700); this.plan = r < 0.55 ? FRONT.filter((_, k) => hash(this.i, k, 701) < 0.86) : r < 0.75 ? ['fine', 'fine', 'thunder', 'fair'] : r < 0.9 ? ['fair', 'showers', 'fair'] : ['overcast', 'drizzle', 'fair']; } this.i++; this.kind = this.plan.shift(); if (this.season === 'winter' && this.kind === 'thunder') this.kind = 'snow'; if (this.season === 'winter' && this.kind === 'fine' && hash(this.i, 2, 706) < 0.3) this.kind = 'snow'; this.end = this.hours + KINDS[this.kind].hours * (0.7 + 0.7 * hash(this.i, 1, 702)); }
  set(kind) { this.manual = kind; if (!kind) this.end = 0; }
  // the chosen weather at once, with the ground as that weather leaves it after a few hours. The streams, which take far longer to
  // clear and to fall, start as they are in settled weather, so that none is left brown or in flood by the weather before
  jump(hour, sunY) {
    this.runoff = 0; this.flood = this.silt = 0.05;
    const { soil, erode } = this; this.update(0, hour, sunY, this.origin || [0, 0], true); if (this.now.showers) for (let i = 0; i < 400 && this.now.rain < 0.5; i++) { this.hours += 0.05; this.update(0, hour, sunY, this.origin || [0, 0], true); }
    const at = this.hours, end = this.end; this.end = 1e9; for (let i = 0; i < 40; i++) { this.hours = at; this.update(0.1, hour, sunY, this.origin || [0, 0], true); } this.hours = at; this.end = end; this.soil = soil; this.erode = erode; this.flash = 0; this.twice = 0; this.next = 3; this.strikes.length = 0;
  }
  label() { return this.now.rain > 0.02 && this.now.showers > 0.5 ? (this.now.snowNow > this.now.rainNow * 0.5 ? 'Snow shower' : 'Shower') : KINDS[this.manual || this.kind].name; }
  update(dt, hour, sunY, origin, quick) {                 // dt in hours of the world
    this.hours += dt; if (!this.manual && this.hours > this.end) this.pick(); const t = { ...KINDS[this.manual || this.kind].v }, n = this.now, H = this.hours;
    if (t.heap > 0.5 && !t.showers && !t.thunder) t.cover *= 0.62 + 0.5 * smooth(8, 14, hour) * (1 - 0.55 * smooth(17, 21, hour));   // heaps grow with the warmth of the day
    // the hours of sunshine since the sun rose; the morning mist lifts within the first of them, unless mist was chosen
    const h24 = ((hour % 24) + 24) % 24; this.lit = sunY < -0.02 ? 0 : quick || this.lit === undefined ? (h24 < 13 ? Math.asin(clamp(sunY, 0, 1)) / 0.15 : 9) : this.lit + dt * (1 - 0.6 * this.now.cover);   /* when the clock is set, the sun climbs some 0.15 of a radian an hour after it rises */ const burn = 1 - smooth(0.1, 0.8, this.lit);
    if (!this.manual || this.manual === 'mist') { const calm = 1 - smooth(0.1, 0.35, t.wind), dawn = smooth(1, 5, h24) * (h24 < 13 ? 1 : 0) * burn; if (!this.manual && this.kind === 'mist') t.mist *= 0.15 + 0.85 * burn; t.mist = Math.max(t.mist, calm * dawn * 0.8 * (1 - t.cover * 0.6)); }
    if (t.showers) { const s = smooth(0.02, 0.4, gnoise(H / 0.9, 5.5, 703) + 0.15); t.rain = 0.72 * s; t.cover = lerp(0.4, 0.82, s); t.wind *= 0.75 + 0.5 * s; t.dark = 0.75 * s; }
    const k = quick ? 1 : 1 - Math.exp(-dt / 0.45); for (const q in t) n[q] += (t[q] - n[q]) * (q === 'rain' ? Math.min(1, k * 1.8) : k); n.rainNow = n.rain * smooth(0.45, 0.8, n.cover) * (0.8 + 0.35 * gnoise(H * 5, 1, 704)); if (n.rainNow < 0.012) n.rainNow = 0;
    // the warmth of the air, which decides whether what falls is rain or snow, and whether snow lies, water freezes and frost forms
    const temp = this.temp = n.temp - COLDER[this.season || 'summer'] * (1 - n.snow) + (3 + 5 * (1 - n.cover)) * (smooth(6.5, 14.5, hour) * (1 - smooth(15, 23, hour)) * 2 - 1), cold = Math.max(n.snow, smooth(2, 0, temp));
    n.snowNow = n.rainNow * cold; const rain = n.rainNow * (1 - cold);
    // the ground's account
    const sun = Math.max(0, sunY) * (1 - 0.8 * n.cover), dry = 0.14 + 1.1 * sun + 0.4 * n.wind, to = (v, a, h) => v + (a - v) * (1 - Math.exp(-dt / h));
    this.wet = rain > 0 ? to(this.wet, Math.min(1, 0.45 + rain * 2), 0.12) : Math.max(n.mist * 0.35, to(this.wet, 0, 1.6 / dry)); this.soil = clamp(this.soil + dt * (rain * 0.22 - 0.018 * dry * this.soil), 0.15, 1); this.puddle = clamp(this.puddle + dt * (rain * 1.1 * (0.4 + this.soil) - 0.11 * dry), 0.02 + 0.1 * this.soil, 1);
    this.runoff = to(this.runoff, clamp(rain * (0.35 + 1.1 * this.soil), 0, 1), rain > this.runoff ? 0.25 : 0.7); this.flood = to(this.flood, this.runoff, this.runoff > this.flood ? 1.8 : 7); this.silt = to(this.silt, clamp(this.runoff * 1.25 + this.flood * 0.4, 0.03, 0.95), this.runoff > this.silt ? 0.8 : 5); this.erode = clamp(this.erode + dt * (this.runoff * this.runoff * 0.1 + rain * 0.008 - 0.0035), 0.05, 1);
    this.dir = to(this.dir, -0.8 + 0.75 * gnoise(H / 17, 2, 705) + (n.heap > 0.6 ? 0.45 : 0), 2); this.bow = to(this.bow, clamp(Math.max(rain, this.wet * 0.45 * n.showers) * 3, 0, 1) * (1 - smooth(0.7, 0.95, n.cover)) * (n.showers + n.thunder * 0.5), 0.1);
    { const sunny = Math.max(0, sunY) * (1 - 0.7 * n.cover), melt = Math.max(0, temp - 0.5) * 0.03 * (1 + 2 * sunny) + rain * 0.5;
      this.snow = clamp(this.snow + dt * (n.snowNow * 0.8 - melt), 0, 1); if (this.lie) this.snow = this.lie === 'snow' ? 1 : 0;   /* snow on the ground set apart from the sky */ this.ice = clamp(this.ice + dt * (temp < 0 ? 0.22 * (0.4 - temp) : -0.06 * temp), 0, 1); const fr = smooth(2, -1.5, temp) * (1 - 0.75 * n.cover) * (1 - smooth(0.05, 0.4, sunny)); this.frost = quick ? fr : to(this.frost, fr, fr > this.frost ? 0.5 : 1.5);   /* frost lingers a while after the sun is up */
      // on a clear, still, cool night the ground cools below the air: dew settles on the grass, and mist gathers in the hollows
      // and over the marshes and still water. The morning sun dries the dew and lifts the mist within an hour.
      const clear = 1 - 0.85 * n.cover, still = 1 - smooth(0.12, 0.42, n.wind), cool = smooth(15, 6, temp), dry_ = 1 - smooth(0.06, 0.4, sunny), fall = n.rainNow > 0.02 ? 0 : 1;
      const dw = cool * clear * dry_ * fall * (0.35 + 0.65 * still) * (1 - 0.8 * smooth(0, -2.5, temp)); this.dew = quick ? dw : to(this.dew, dw, dw > this.dew ? 1.2 : 0.7);
      const lm = Math.max(cool * clear * still * dry_, smooth(0.3, 0.8, n.mist) * 0.8 * (1 - smooth(0.25, 0.6, sunny))) * fall * (this.manual === 'mist' ? 1 : burn); this.low = quick ? lm : to(this.low, lm, lm > this.low ? 1.5 : burn < 1 ? 0.2 : 0.6); }
    n.bow = this.bow; this.origin = origin;
  }
  frame(real, uni) {                                      // what runs in the visitor's own seconds
    const n = this.now, dx = Math.cos(this.dir), dz = Math.sin(this.dir); this.run = (this.run + real * (1.5 + 9 * n.wind)) % 4096; U.uWind.value.set(dx, dz, 0.08 + n.wind, this.run); const s = real * (12 + 36 * n.wind) / 16384;   /* faster than in life, as the day is */
    this.off[0] -= dx * s; this.off[1] -= dz * s; U.uCloudOff.value.set(this.off[0] + this.origin[0] / 16384, this.off[1] + this.origin[1] / 16384);
    if (!real) this.flash = 0; this.flash *= Math.exp(-real * 7); if (n.thunder > 0.4) { this.next -= real; if (this.next < 0) { this.next = 5 + Math.random() * 18; this.flash = 1.6; this.strikes.push({ far: 600 + Math.random() * 5200, again: Math.random() < 0.6 ? 0.12 : 0 }); this.twice = 0.13; } } if (this.twice > 0) { this.twice -= real; if (this.twice <= 0) this.flash = 1.1; }
    U.uRain.value = n.rainNow - (n.snowNow || 0); U.uSnow.value.set(this.snow, this.ice, this.frost, n.snowNow || 0); U.uDamp.value.set(this.dew, this.low, 0, 0); U.uWet.value = this.wet; U.uPuddle.value = this.puddle; U.uRunoff.value = this.runoff; U.uFlood.value = this.flood * 1.15; U.uSilt.value = this.silt; U.uErode.value = this.erode; U.uFlash.value = this.flash; U.uHaze.value = 3.2e-5 + 6e-5 * n.haze + 5.5e-4 * n.rainNow; U.uMist.value.set(0.0065 * n.mist * n.mist, 26 + 60 * n.rain);
  }
  save() { const { hours, i, end, manual, now, kind, wet, soil, puddle, runoff, flood, silt, erode, dir, plan, off, snow, ice, frost, dew, low, lie } = this; return { hours, i, end, manual, now, kind, wet, soil, puddle, runoff, flood, silt, erode, dir, plan, off, snow, ice, frost, dew, low, lie }; }
  load(o) { if (o) { Object.assign(this, o); this.lie = o.lie !== undefined ? o.lie : o.snow > 0.99 ? 'snow' : null;   /* whether snow was set to lie, which older scenes tell only by its depth */
    this.now = { ...KINDS.fair.v, snowNow: 0, ...this.now }; for (const k of ['snow', 'ice', 'frost', 'dew', 'low']) this[k] = this[k] || 0; } }
}
