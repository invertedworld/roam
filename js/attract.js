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

/* o: { me, ground, pool, dec (the sun's declination in each season), allowed(), arrive(place) (resolves once the land there is made), place(), setHour(h), setWeather(k),
   paused(), setPaused(on), onChange(on), water(normal) (the usual level while the scenes run, then the player's own again, unless the usual one is to be kept) } */
export function createAttract(o) {
  const el = document.createElement('canvas'); el.id = 'attract'; document.body.append(el); const g = el.getContext('2d');
  const kinds = [], seas = [], skies = {}; let on = false, force = null, last = performance.now(), saved = null, wasPaused = false, shot = null, queue = Promise.resolve(), leaving = false, grab = null, prev = null, ahead = false, cutting = false, before = {};
  const H = (x, z) => o.ground.heightAt(x, z), wood = (x, z) => o.ground.coverAt(x, z)?.wood ?? 0;
  const later = f => (queue = queue.then(f).catch(e => console.warn('attract', e)));
  const frame = () => new Promise(r => { grab = r; });

  // the last picture is kept over the screen, drawn slowly closer, while the work is done; then it fades
  async function cut(work) {
    cutting = true; await frame(); el.style.transition = 'none'; el.style.opacity = 1; el.style.transform = 'scale(1)'; void el.offsetWidth;
    el.style.transition = 'transform 40s linear'; el.style.transform = 'scale(1.15)';
    await work(); await new Promise(r => setTimeout(r, 300));
    el.style.transition = `opacity ${FADE}s ease-in-out, transform 40s linear`; el.style.opacity = 0; cutting = false;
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
  // the plain ways of moving, in any season and weather: a high glide, a low skim over open ground, a slow turn about a point, and a rise from the ground
  function plain(kind) {
    const c = place(); prev = c; const dur = R(20, 28), a = R(0, 6.283), dx = Math.cos(a), dz = Math.sin(a);
    if (kind === 'orbit') { const r = R(170, 380), w = R(9, 13) / r * (Math.random() < 0.5 ? -1 : 1), a0 = R(0, 6.283), up = R(60, 150), hc = c.h;
      return { kind, dur, zoom: R(1, 1.3), at: t => { const b = a0 + w * t, x = c.x + Math.cos(b) * r, z = c.z + Math.sin(b) * r; return { x, z, y: hc + up, look: [c.x, hc + 15, c.z], dir: [-Math.sin(b) * Math.sign(w), Math.cos(b) * Math.sign(w)] }; } }; }
    if (kind === 'rise') { let x0 = c.x, z0 = c.z; for (let k = 0; k < 30 && wood(x0, z0) > 0.08; k++) { x0 = c.x + R(-400, 400); z0 = c.z + R(-400, 400); } const v = R(3, 6), p0 = R(0.02, 0.08), p1 = R(-0.3, -0.18);
      return { kind, dur, zoom: 1, at: t => { const u = smooth(0, 1, t / dur); return { x: x0 + dx * v * t, z: z0 + dz * v * t, clear: lerp(2.2, 150, u), yaw: yawOf(dx, dz) + 0.25 * u, pitch: lerp(p0, p1, u), dir: [dx, dz] }; } }; }
    const low = kind === 'skim', v = low ? R(8, 12) : R(13, 22), clear = low ? R(5, 8) : R(22, 50), x0 = c.x - dx * v * dur / 2, z0 = c.z - dz * v * dur / 2, turn = R(-0.35, 0.35), p = low ? R(-0.06, 0) : R(-0.22, -0.08);
    return { kind, dur, zoom: R(1, 1.25), at: t => { const u = t / dur; return { x: x0 + dx * v * t, z: z0 + dz * v * t, clear, yaw: yawOf(dx, dz) + turn * (u - 0.5), pitch: p + 0.05 * Math.sin(u * 3.14), dir: [dx, dz] }; } };
  }

  // the sun's height and bearing at an hour, for a season's declination (as Sky.sunAt)
  const LAT = 0.925, sunAt = (h, d) => { const a = (h - 13) / 24 * Math.PI * 2; return { y: Math.sin(LAT) * Math.sin(d) + Math.cos(LAT) * Math.cos(d) * Math.cos(a), x: -Math.cos(d) * Math.sin(a), z: -(Math.sin(d) * Math.cos(LAT) - Math.cos(d) * Math.sin(LAT) * Math.cos(a)) }; };
  function golden() {                                     // an evening with the sun a few degrees up
    const season = pick(['summer', 'summer', 'spring', 'autumn']), d = o.dec[season], want = R(0.05, 0.14); let hour = 18; for (let h = 22; h > 13; h -= 0.05) if (sunAt(h, d).y >= want) { hour = h; break; }
    const sun = sunAt(hour, d), l = Math.hypot(sun.x, sun.z); return { season, sky: [pick(['fine', 'fine', 'fair', 'high']), [hour]], sun: [sun.x / l, sun.z / l] };
  }
  const around = () => { const a = R(0, 6.283), r = R(400, 2800); return { x: saved.x + Math.cos(a) * r, z: saved.z + Math.sin(a) * r }; }, far = c => prev ? Math.hypot(c.x - prev.x, c.z - prev.z) > 600 : true;
  // a hilltop in the evening: a slow turn about it, or a pass over its crest
  function hill() {
    let best = null, top = -1e9;
    for (let i = 0; i < 24; i++) {
      let { x, z } = around(), h = H(x, z); if (h === null) continue;
      for (let k = 0; k < 60; k++) { let bx = x, bz = z, bh = h; for (let j = 0; j < 8; j++) { const b = j / 8 * 6.283, e = H(x + Math.cos(b) * 30, z + Math.sin(b) * 30); if (e !== null && e > bh) { bh = e; bx = x + Math.cos(b) * 30; bz = z + Math.sin(b) * 30; } } if (bh <= h) break; x = bx; z = bz; h = bh; }
      let lo = h; for (let j = 0; j < 12; j++) { const b = j / 12 * 6.283, e = H(x + Math.cos(b) * 450, z + Math.sin(b) * 450); if (e !== null) lo = Math.min(lo, e); }
      const sc = Math.min(h - lo, 200) + R(0, 30) - (far({ x, z }) ? 0 : 200); if (sc > top) { top = sc; best = { x, z, h }; }
    }
    if (!best || top < 25) return null; const c = best; prev = c; const g = golden(), dur = R(20, 26);
    if (Math.random() < 0.55) { const r = R(120, 240), w = R(5, 8) / r * (Math.random() < 0.5 ? -1 : 1), a0 = R(0, 6.283), up = R(12, 35);
      return { ...g, kind: 'hill', dur, zoom: R(1, 1.2), at: t => { const b = a0 + w * t, x = c.x + Math.cos(b) * r, z = c.z + Math.sin(b) * r; return { x, z, y: c.h + up, look: [c.x, c.h + 3, c.z], dir: [-Math.sin(b) * Math.sign(w), Math.cos(b) * Math.sign(w)] }; } }; }
    const a = Math.atan2(g.sun[1], g.sun[0]) + (Math.random() < 0.5 ? Math.PI : 0) + R(-0.5, 0.5), dx = Math.cos(a), dz = Math.sin(a), v = R(7, 11), clear = R(18, 32), x0 = c.x - dx * v * dur * 0.55, z0 = c.z - dz * v * dur * 0.55, p = R(-0.15, -0.06), turn = R(-0.25, 0.25);
    return { ...g, kind: 'hill', dur, zoom: R(1, 1.15), at: t => { const u = t / dur; return { x: x0 + dx * v * t, z: z0 + dz * v * t, clear, yaw: yawOf(dx, dz) + turn * (u - 0.5), pitch: p, dir: [dx, dz] }; } };
  }
  // a meadow in the evening, skimmed low towards the sun
  async function meadow() {
    const g = golden(), dur = R(20, 26), v = R(2.5, 4), L = v * (dur + 4), cs = [], pts = [];
    for (let i = 0; i < 30; i++) { const c = around(), a = Math.atan2(g.sun[1], g.sun[0]) + R(-0.6, 0.6); c.dx = Math.cos(a); c.dz = Math.sin(a); cs.push(c); for (let k = 0; k <= 8; k++) for (const side of [-20, 0, 20]) { const f = (k / 8 - 0.5) * L; pts.push(c.x + c.dx * f - c.dz * side, c.z + c.dz * f + c.dx * side); } }
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let i = 0; i < pts.length; i += 2) { x0 = Math.min(x0, pts[i]); x1 = Math.max(x1, pts[i]); z0 = Math.min(z0, pts[i + 1]); z1 = Math.max(z1, pts[i + 1]); }
    const r = await o.pool.run({ t: 'scout', p: new Float32Array(pts) }, [x0 - 950, z0 - 950, x1 + 950, z1 + 950], 0); let best = null, top = -1e9;
    cs.forEach((c, i) => { let bad = false, sl = 0; for (let k = 0; k < 27; k++) { const q = (i * 27 + k) * 5; if (r[q + 1] > 0.04 || r[q + 2] > 0.3 || r[q + 3] > 0.2 || r[q + 4] > 0.35) bad = true; sl += r[q + 4]; } const sc = (bad ? -10 : 0) - sl / 27 * 4 + R(0, 0.5) - (far(c) ? 0 : 5); if (sc > top) { top = sc; best = c; } });
    if (!best || top < -5) return null; const c = best; prev = c; const clear = R(1.9, 2.6), p = R(-0.05, 0.0), sx = c.x - c.dx * L / 2, sz = c.z - c.dz * L / 2, turn = R(-0.15, 0.15);
    return { ...g, kind: 'meadow', low: 1.6, dur, zoom: 1, at: t => ({ x: sx + c.dx * v * t, z: sz + c.dz * v * t, clear, yaw: yawOf(c.dx, c.dz) + turn * t / dur, pitch: p, dir: [c.dx, c.dz] }) };
  }
  // a stream through a summer wood, followed slowly downstream just above the water
  async function brook() {
    for (let k = 0; k < 3; k++) {
      const c = around(); if (!far(c)) continue; const b = await o.pool.run({ t: 'brook', x: c.x, z: c.z, r: 700 }, [c.x - 1800, c.z - 1800, c.x + 1800, c.z + 1800], 0); if (!b) continue;
      const P = []; for (let i = 0; i + 5 < b.length; i += 3) { const d = Math.hypot(b[i + 3] - b[i], b[i + 4] - b[i + 1]), m = Math.max(1, Math.ceil(d)); for (let j = 0; j < m; j++) { const u = j / m; P.push([lerp(b[i], b[i + 3], u), lerp(b[i + 1], b[i + 4], u), lerp(b[i + 2], b[i + 5], u)]); } }
      const S = P.map((_, i) => { let x = 0, z = 0, l = 0, n = 0; for (let j = -6; j <= 6; j++) { const q = P[clamp(i + j, 0, P.length - 1)]; x += q[0]; z += q[1]; if (Math.abs(j) <= 3) { l += q[2]; n++; } } return [x / 13, z / 13, l / n]; });
      const v = R(1.6, 2.3), dur = Math.min(R(20, 26), (S.length - 20) / v - 4); if (dur < 14) continue; prev = c; const clear = R(1.2, 1.8);
      const on = s => { const u = clamp(s, 0, S.length - 1.001), i = Math.floor(u), f = u - i; return [lerp(S[i][0], S[i + 1][0], f), lerp(S[i][1], S[i + 1][1], f), lerp(S[i][2], S[i + 1][2], f)]; };
      return { kind: 'brook', under: true, season: 'summer', sky: [pick(['fine', 'fine', 'fair', 'high']), [Math.random() < 0.5 ? R(8, 11) : R(15, 18)]], dur, zoom: 1,
        at: t => { const s = 4 + v * t, [x, z, l] = on(s), [lx, lz, ll] = on(s + 10), d = Math.hypot(lx - x, lz - z) || 1; return { x, z, y: l + clear, look: [lx, ll + clear * 0.4, lz], dir: [(lx - x) / d, (lz - z) / d] }; } };
    }
    return null;
  }
  // a scene is never of the same sort as the one before, nor among trees when that one was
  const SORT = { glide: 'fly', skim: 'fly', orbit: 'ring', hill: 'ring', rise: 'rise', brook: 'brook', meadow: 'meadow' };
  async function plan() {
    for (let n = 0; ; n++) {
      let kind = force; if (!kind) for (let k = 0; k < 12; k++) { kind = deal(kinds, ['glide', 'glide', 'skim', 'orbit', 'orbit', 'rise', 'brook', 'brook', 'hill', 'hill', 'meadow', 'meadow']); if (SORT[kind] !== before.sort) break; kinds.unshift(kind); }
      force = null; const s = (kind === 'brook' ? await brook() : kind === 'hill' ? hill() : kind === 'meadow' ? await meadow() : null) || plain(['brook', 'hill', 'meadow'].includes(kind) ? 'glide' : kind);
      const pts = new Float32Array(10); let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let i = 0; i < 5; i++) { const p = s.at(s.dur * i / 4); pts[i * 2] = p.x; pts[i * 2 + 1] = p.z; x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
      const g = await o.pool.run({ t: 'line', p: pts }, [x0 - 220, z0 - 220, x1 + 220, z1 + 220], 0).catch(() => null); let w = 0; if (g) for (let i = 0; i < 5; i++) w += g[i * 2 + 1] / 5; const wooded = w > 0.25;
      if (n < 5 && (SORT[s.kind] === before.sort || (wooded && before.wooded))) continue;
      before = { sort: SORT[s.kind], wooded }; return s;
    }
  }
  // where the camera may be: over the ground ahead, and over the trees of a wood, with room to spare
  function floor(x, z, d, clear) { let m = -1e9; for (let k = 0; k <= 8; k++) { const px = x + d[0] * k * 18, pz = z + d[1] * k * 18, h = H(px, pz); if (h !== null) m = Math.max(m, h + clear + 26 * smooth(0.05, 0.4, wood(px, pz)) * (k < 3 ? 1 : 0.8)); } return m; }
  /* The height of the camera through the whole of a scene, found beforehand from the land along its way: high enough over
     the ground and over any wood, rising early for what lies ahead, and with no sudden climb or fall. */
  const STEP = 0.25;
  async function heights(s) {
    const n = Math.ceil((s.dur + 4) / STEP) + 1, ps = [], pts = new Float32Array(n * 2); for (let i = 0; i < n; i++) { const p = s.at(i * STEP); ps.push(p); pts[i * 2] = p.x; pts[i * 2 + 1] = p.z; }
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const p of ps) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
    const g = await o.pool.run({ t: 'line', p: pts }, [x0 - 220, z0 - 220, x1 + 220, z1 + 220], 0);
    const need = ps.map((p, i) => { const h = g[i * 2], w = smooth(0.05, 0.4, g[i * 2 + 1]), low = s.under ? p.y - 0.4 : h + (s.low ?? 2) + 26 * w; return [Math.max(p.y ?? h + p.clear, low), low]; });
    const y = need.map(v => Math.max(v[0], v[1] + (s.low ? 0.3 : 1.5))), up = 4.5 * STEP, down = 2.5 * STEP, plan = i => Math.max(0, (ps[i + 1].clear ?? 0) - (ps[i].clear ?? 0));   // plan: the climb the scene itself makes
    for (let i = 1; i < n; i++) y[i] = Math.max(y[i], y[i - 1] - down);         // a fall no faster than it may go
    for (let i = n - 2; i >= 0; i--) y[i] = Math.max(y[i], y[i + 1] - up - plan(i));       // a climb begun soon enough
    const k = [1, 4, 9, 14, 16, 14, 9, 4, 1], sum = 72; s.prof = y.map((_, i) => { let a = 0; for (let j = -4; j <= 4; j++) a += k[j + 4] * y[clamp(i + j, 0, n - 1)]; return Math.max(a / sum, need[i][1]); });
  }
  function pose(s, t, dt) {
    if (s.prof) { const u = clamp(t / STEP, 0, s.prof.length - 1.001), i = Math.floor(u), f = u - i, p = s.at(t), g0 = H(p.x, p.z); s.y = lerp(s.prof[i], s.prof[i + 1], f); const want = g0 === null ? 0 : Math.max(0, g0 + (s.under ? 0.7 : 1.8) - s.y), was = s.lift || 0; s.lift = want > was ? (dt === 0 ? want : was + (want - was) * (1 - Math.exp(-dt * 4))) : was + (want - was) * (1 - Math.exp(-dt * 0.8)); return put(s, p, s.y + s.lift); }
    const p = s.at(t); let y = p.y ?? floor(p.x, p.z, p.dir, p.clear); const g0 = H(p.x, p.z); if (g0 !== null) y = Math.max(y, g0 + 2 + 24 * smooth(0.05, 0.4, wood(p.x, p.z)));
    s.y = s.y === undefined || dt === 0 ? y : s.y + (y - s.y) * (1 - Math.exp(-dt * (y > s.y ? 2.2 : 0.5))); if (g0 !== null) s.y = Math.max(s.y, g0 + 1.8); put(s, p, s.y);
  }
  function put(s, p, Y) {
    const me = o.me; me.x = p.x; me.z = p.z; me.y = Y - me.eye; me.vx = me.vy = me.vz = 0; me.fly = true; me.floor = false; me.zoom = s.zoom;
    if (p.look) { const lx = p.look[0] - p.x, ly = p.look[1] - Y, lz = p.look[2] - p.z; me.yaw = yawOf(lx, lz); me.pitch = Math.atan2(ly, Math.hypot(lx, lz)); } else { me.yaw = p.yaw; me.pitch = p.pitch; }
  }

  function next() {
    return later(() => !on || leaving ? null : cut(async () => {
      o.water(true); const s = await plan(), sea = s.season || deal(seas, Object.keys(SKIES)), sky = s.sky || deal(skies[sea] ||= [], SKIES[sea]); shot = null; await heights(s).catch(e => console.warn('attract heights', e)); pose(s, 0, 0); s.t = 0;
      await o.arrive({ ...o.place(), x: o.me.x, y: o.me.y, z: o.me.z, yaw: o.me.yaw, pitch: o.me.pitch, fly: true, hour: pick(sky[1]), season: sea });
      if (!on || leaving) return; o.setWeather(sky[0]); shot = s; ahead = false;
    }));
  }
  function start(first, asked) {                                 // first: the kind of the first scene, for tests
    if (on || !o.allowed(asked)) return; force = first || null; on = true; leaving = false; saved = o.place(); wasPaused = o.paused(); o.setPaused(false); prev = null; before = {}; document.body.classList.add('attract'); o.onChange?.(true); document.exitPointerLock?.(); next();
  }
  function stop() {
    if (!on || leaving) return; leaving = true;
    later(() => cut(async () => { shot = null; o.water(false); await o.arrive(saved); o.me.zoom = 1; o.setPaused(wasPaused); document.body.classList.remove('attract'); }).then(() => { on = false; leaving = false; last = performance.now(); o.onChange?.(false); }));
  }
  function step(dt) {
    /* the shot's own clock slows to a stop over its last moments, so that the camera comes to rest before the picture is held */
    if (!shot || leaving) return; const E = 1.6; if (shot.t > shot.dur - E / 2) shot.e = (shot.e || 0) + dt; const k = shot.e ? Math.max(0, 1 - shot.e / E) : 1;
    shot.t += dt * k * k * (3 - 2 * k); pose(shot, Math.min(shot.t, shot.dur + 3), dt);
    if (!ahead && shot.e >= E) { ahead = true; next(); }
  }

  // every key, click, touch and movement of the mouse is watched; while the mode runs, none of them reaches the game
  // Space instead leaves the camera where it is, flying, in the scene's own hour and weather
  function stay() {
    if (!on || leaving) return; if (!shot || cutting) return stop(); shot = null; const me = o.me; me.zoom = 1; me.fly = true; me.vx = me.vy = me.vz = 0; el.style.transition = 'none'; el.style.opacity = 0;
    o.water(false, true); o.setPaused(wasPaused); document.body.classList.remove('attract'); on = false; last = performance.now(); o.onChange?.(false); o.took?.();
  }
  const end = e => { if (!on) return false; if (!leaving) { if (e.code === 'Space') stay(); else stop(); } e.preventDefault?.(); e.stopImmediatePropagation(); return true; };
  addEventListener('keydown', e => { last = performance.now(); if (end(e)) return; if (e.code === 'Tab' && e.shiftKey && !e.metaKey && !e.altKey && !e.ctrlKey && o.allowed(true)) { e.preventDefault(); e.stopImmediatePropagation(); start(undefined, true); } }, true);
  for (const t of ['mousemove', 'wheel', 'pointerup', 'mouseup', 'click']) addEventListener(t, e => { last = performance.now(); if (on) { if (t === 'wheel') e.preventDefault(); e.stopImmediatePropagation(); } }, { capture: true, passive: false });   // these alone do not end it
  for (const t of ['pointerdown', 'touchstart']) addEventListener(t, e => { last = performance.now(); end(e); }, { capture: true, passive: false });
  addEventListener('keyup', e => { if (on) e.stopImmediatePropagation(); }, true);
  addEventListener('pointermove', () => { if (!on) last = performance.now(); }, true);   // a finger held on the stick counts as use
  setInterval(() => { if (!on && !document.hidden && performance.now() - last > IDLE && o.allowed()) start(); }, 1000);

  return { get on() { return on; }, step, after, start, stop, use() { last = performance.now(); if (on && !leaving) stop(); },   // use: a controller was touched
    get shot() { return shot && { kind: shot.kind, t: shot.t, dur: shot.dur }; } };
}
