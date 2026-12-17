/* The attract mode. After a minute in which no one touches the controls, the camera glides through the land by itself,
   from one scene to the next, each in its own weather and light. A scene ends in a dissolve: its last picture is held
   and drawn slowly closer while the next is made, and then fades into it. A key, a click or a touch dissolves
   back to the place, the view, the hour and the weather that were left. Shift+Tab starts it at once. */
import { clamp, lerp, smooth } from './util.js';
const IDLE = 60000, FADE = 2.6;
// weathers for the scenes, each with the hours that suit it
const SKIES = {
  spring: [['fine', [6.8, 10, 14, 18.6]], ['showers', [11, 15.5, 17.8]], ['fair', [9.5, 13, 17]], ['high', [8, 18.2]], ['mist', [6.2, 7]], ['drizzle', [12]]],
  summer: [['fine', [6.3, 8.2, 11, 15.5, 19.4, 20.4]], ['fair', [9, 13, 16.5, 19]], ['showers', [10.5, 14, 17.5, 18.8]], ['high', [7.2, 18.6, 20.1]], ['overcast', [12, 16]], ['rain', [11, 15]], ['squall', [13.5]], ['thunder', [16, 18.2]], ['mist', [5.7, 6.6]], ['drizzle', [10]]],
  autumn: [['fine', [9, 12, 15.5, 17.6]], ['fair', [10.5, 14, 17]], ['mist', [8.3, 9.2]], ['overcast', [12.5]], ['rain', [13]], ['showers', [11, 16]], ['squall', [14]]],
  winter: [['snow', [10, 12, 14.5]], ['fine', [9.4, 11, 13, 15, 16]], ['fair', [11.5, 14]], ['mist', [9.3, 10.2]], ['overcast', [12]], ['high', [10.5, 15.4]]],
};   // the weathers for the scenes in each season, each with the hours that suit it
const pick = a => a[Math.floor(Math.random() * a.length)], deal = (bag, all) => { if (!bag.length) bag.push(...all.slice().sort(() => Math.random() - 0.5)); return bag.pop(); },   /* each in turn, in a shuffled order */
  R = (a, b) => a + (b - a) * Math.random();
const yawOf = (x, z) => Math.atan2(-x, -z);                // the bearing whose forward direction is (x, z)

/* o: { me, ground, allowed(), arrive(place) (resolves once the land there is made), place(), setHour(h), setWeather(k),
   paused(), setPaused(on), onChange(on) } */
export function createAttract(o) {
  const el = document.createElement('canvas'); el.id = 'attract'; document.body.append(el); const g = el.getContext('2d');
  const kinds = [], seas = [], skies = {}; let on = false, last = performance.now(), saved = null, wasPaused = false, shot = null, queue = Promise.resolve(), leaving = false, grab = null, prev = null, ahead = false;
  const H = (x, z) => o.ground.heightAt(x, z), wood = (x, z) => o.ground.coverAt(x, z)?.wood ?? 0;
  const later = f => (queue = queue.then(f).catch(e => console.warn('attract', e)));
  const frame = () => new Promise(r => { grab = r; });

  // the last picture is kept over the screen, drawn slowly closer, while the work is done; then it fades
  async function cut(work) {
    await frame(); el.style.transition = 'none'; el.style.opacity = 1; el.style.transform = 'scale(1)'; void el.offsetWidth;
    el.style.transition = 'transform 40s linear'; el.style.transform = 'scale(1.15)';
    await work(); await new Promise(r => setTimeout(r, 800));
    el.style.transition = `opacity ${FADE}s ease-in-out, transform 40s linear`; el.style.opacity = 0;
  }
  function after(canvas) {                                // called straight after each frame is drawn, while its picture is whole
    if (!grab) return; el.width = canvas.width; el.height = canvas.height; g.drawImage(canvas, 0, 0); const r = grab; grab = null; r();
  }

  // a place with some fall of the land about it, away from the last
  function place() {
    let best = null, top = -1e9; const c = saved;
    for (let i = 0; i < 40; i++) {
      const a = R(0, 6.283), r = R(400, 3000), x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r, h = H(x, z); if (h === null) continue;
      let lo = h, hi = h; for (let k = 0; k < 12; k++) { const b = k / 12 * 6.283; for (const d of [150, 450]) { const e = H(x + Math.cos(b) * d, z + Math.sin(b) * d); if (e !== null) { lo = Math.min(lo, e); hi = Math.max(hi, e); } } }
      const s = Math.min(hi - lo, 260) + R(0, 90) - (prev ? Math.max(0, 700 - Math.hypot(x - prev.x, z - prev.z)) * 0.3 : 0); if (s > top) { top = s; best = { x, z, h, lo, hi }; }
    }
    return best || { x: c.x + R(-300, 300), z: c.z + R(-300, 300), h: H(c.x, c.z) ?? c.y, lo: 0, hi: 0 };
  }
  // the four ways of moving: a high glide, a low skim over open ground, a slow turn about a point, and a rise from the ground
  function plan() {
    const c = place(); prev = c; const kind = deal(kinds, ['glide', 'glide', 'skim', 'orbit', 'orbit', 'rise']), dur = R(20, 28), a = R(0, 6.283), dx = Math.cos(a), dz = Math.sin(a);
    if (kind === 'orbit') { const r = R(170, 380), w = R(9, 13) / r * (Math.random() < 0.5 ? -1 : 1), a0 = R(0, 6.283), up = R(60, 150), hc = c.h;
      return { kind, dur, zoom: R(1, 1.3), at: t => { const b = a0 + w * t, x = c.x + Math.cos(b) * r, z = c.z + Math.sin(b) * r; return { x, z, y: hc + up, look: [c.x, hc + 15, c.z], dir: [-Math.sin(b) * Math.sign(w), Math.cos(b) * Math.sign(w)] }; } }; }
    if (kind === 'rise') { let x0 = c.x, z0 = c.z; for (let k = 0; k < 30 && wood(x0, z0) > 0.08; k++) { x0 = c.x + R(-400, 400); z0 = c.z + R(-400, 400); } const v = R(3, 6), p0 = R(0.02, 0.08), p1 = R(-0.3, -0.18);
      return { kind, dur, zoom: 1, at: t => { const u = smooth(0, 1, t / dur); return { x: x0 + dx * v * t, z: z0 + dz * v * t, clear: lerp(2.2, 150, u), yaw: yawOf(dx, dz) + 0.25 * u, pitch: lerp(p0, p1, u), dir: [dx, dz] }; } }; }
    const low = kind === 'skim', v = low ? R(8, 12) : R(13, 22), clear = low ? R(5, 8) : R(22, 50), x0 = c.x - dx * v * dur / 2, z0 = c.z - dz * v * dur / 2, turn = R(-0.35, 0.35), p = low ? R(-0.06, 0) : R(-0.22, -0.08);
    return { kind, dur, zoom: R(1, 1.25), at: t => { const u = t / dur; return { x: x0 + dx * v * t, z: z0 + dz * v * t, clear, yaw: yawOf(dx, dz) + turn * (u - 0.5), pitch: p + 0.05 * Math.sin(u * 3.14), dir: [dx, dz] }; } };
  }

  // where the camera may be: over the ground ahead, and over the trees of a wood, with room to spare
  function floor(x, z, d, clear) { let m = -1e9; for (let k = 0; k <= 8; k++) { const px = x + d[0] * k * 18, pz = z + d[1] * k * 18, h = H(px, pz); if (h !== null) m = Math.max(m, h + clear + 26 * smooth(0.05, 0.4, wood(px, pz)) * (k < 3 ? 1 : 0.8)); } return m; }
  function pose(s, t, dt) {
    const p = s.at(t); let y = p.y ?? floor(p.x, p.z, p.dir, p.clear); const g0 = H(p.x, p.z); if (g0 !== null) y = Math.max(y, g0 + 2 + 24 * smooth(0.05, 0.4, wood(p.x, p.z)));
    s.y = s.y === undefined || dt === 0 ? y : s.y + (y - s.y) * (1 - Math.exp(-dt * (y > s.y ? 2.2 : 0.5))); if (g0 !== null) s.y = Math.max(s.y, g0 + 1.8);
    const me = o.me; me.x = p.x; me.z = p.z; me.y = s.y - me.eye; me.vx = me.vy = me.vz = 0; me.fly = true; me.floor = false; me.zoom = s.zoom;
    if (p.look) { const lx = p.look[0] - p.x, ly = p.look[1] - s.y, lz = p.look[2] - p.z; me.yaw = yawOf(lx, lz); me.pitch = Math.atan2(ly, Math.hypot(lx, lz)); } else { me.yaw = p.yaw; me.pitch = p.pitch; }
  }

  function next() {
    return later(() => !on || leaving ? null : cut(async () => {
      const s = plan(), sea = deal(seas, Object.keys(SKIES)), sky = deal(skies[sea] ||= [], SKIES[sea]); shot = null; pose(s, 0, 0); s.t = 0;
      await o.arrive({ ...o.place(), x: o.me.x, y: o.me.y, z: o.me.z, yaw: o.me.yaw, pitch: o.me.pitch, fly: true, hour: pick(sky[1]), season: sea });
      if (!on || leaving) return; o.setWeather(sky[0]); shot = s; ahead = false;
    }));
  }
  function start() {
    if (on || !o.allowed()) return; on = true; leaving = false; saved = o.place(); wasPaused = o.paused(); o.setPaused(false); prev = null; document.body.classList.add('attract'); o.onChange?.(true); document.exitPointerLock?.(); next();
  }
  function stop() {
    if (!on || leaving) return; leaving = true;
    later(() => cut(async () => { shot = null; await o.arrive(saved); o.me.zoom = 1; o.setPaused(wasPaused); document.body.classList.remove('attract'); }).then(() => { on = false; leaving = false; last = performance.now(); o.onChange?.(false); }));
  }
  function step(dt) {
    if (!shot || leaving) return; shot.t += dt; pose(shot, Math.min(shot.t, shot.dur + 3), dt);
    if (!ahead && shot.t > shot.dur - 0.5) { ahead = true; next(); }
  }

  // every key, click, touch and movement of the mouse is watched; while the mode runs, none of them reaches the game
  const end = e => { if (!on) return false; if (!leaving) stop(); e.preventDefault?.(); e.stopImmediatePropagation(); return true; };
  addEventListener('keydown', e => { last = performance.now(); if (end(e)) return; if (e.code === 'Tab' && e.shiftKey && !e.metaKey && !e.altKey && !e.ctrlKey && o.allowed()) { e.preventDefault(); e.stopImmediatePropagation(); start(); } }, true);
  for (const t of ['mousemove', 'wheel', 'pointerup', 'mouseup', 'click']) addEventListener(t, e => { last = performance.now(); if (on) { if (t === 'wheel') e.preventDefault(); e.stopImmediatePropagation(); } }, { capture: true, passive: false });   // these alone do not end it
  for (const t of ['pointerdown', 'touchstart']) addEventListener(t, e => { last = performance.now(); end(e); }, { capture: true, passive: false });
  addEventListener('keyup', e => { if (on) e.stopImmediatePropagation(); }, true);
  addEventListener('pointermove', () => { if (!on) last = performance.now(); }, true);   // a finger held on the stick counts as use
  setInterval(() => { if (!on && !document.hidden && performance.now() - last > IDLE && o.allowed()) start(); }, 1000);

  return { get on() { return on; }, step, after, start, stop, get shot() { return shot && { kind: shot.kind, t: shot.t, dur: shot.dur }; } };
}
