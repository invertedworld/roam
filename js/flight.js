/* The flight recorder. J begins a flight. Each press of Enter keeps the view as a key frame, with the hour, the season
   and the weather; Escape (or J again) ends the flight, which is kept in the gallery with the picture of its first key
   frame. A flight needs two key frames.

   A flight is played back as a glide through its key frames: the eye follows a smooth curve through them, slowing only
   at the first and the last, and between two key frames the hour, the weather and the season change gradually from the
   one to the other over the way between them. At its end the camera is left where it is, and Space ends the playback in
   the same way at any moment, in the hour and weather of that moment; any other key, a click or a touch returns to the place, the view and the conditions that were left.

   A flight is also made into a film, an MP4 or a GIF: each frame is drawn at a fixed step of time, once the land about
   it is made, with every graphics setting at its highest, and the file is downloaded at the end; the settings are then as
   they were.

   o: { me, ground, place(), arrive(place) (resolves once the land there is made), setHour(h) (the hour alone),
        mixSeason(a, b, t), setSeason(k), weather, capture() (the frame as a canvas), keep(canvas) (into the gallery),
        level() and setLevel(v) (how far the water is raised), water, shutter(), note(text), calm() (no panel or dialog over the land), allowed() (the land is ready),
        render(dt), loaded(), canvas, best(on) (every graphics setting at its highest, then as before), onChange(busy), away(flight, kind, picture, id) (to the land of a flight),
        camera, origin() ([ox, oz]), look(dx, dy) (turns the view), save(id, flight, picture) (an edited flight into the gallery) } */
import { clamp, lerp } from './util.js';
import { mp4Writer, gifWriter } from './video.js';

const wrap = (a, p) => ((a % p) + p * 1.5) % p - p / 2;   /* an angle or an hour as the nearest way round */
const GROUND = ['wet', 'soil', 'puddle', 'runoff', 'flood', 'silt', 'erode', 'snow', 'ice', 'frost', 'dew', 'low'];

/* the timing of a flight. The eye goes along the path at an even velocity, however the path bends and however the view turns:
   the pace of the flight in metres a second (kept with it as pace, so that an edited flight does not change its pace),
   times the speed of the whole flight and that of the segment, which is kept with the key frame at its start. Where two
   segments differ, the velocity passes smoothly from the one to the other about the key frame between them, and is even
   again beyond. A segment whose key frames are in one place, where only the view, the hour or the season changes, takes a
   time that follows from those changes, divided by the same speeds. The flight gathers pace from rest over its first
   moments and comes to rest over its last: E seconds are taken at either end, over which the pace rises (or falls)
   smoothly, so that the whole of it lasts D + E seconds */
const STILL = 1;   /* metres: a shorter segment is held in one place */
const change = (a, b) => 1.6 * (Math.abs(b.yaw - a.yaw) + Math.abs(b.pitch - a.pitch) + Math.abs(b.roll - a.roll)) + 0.35 * Math.abs(b.hour - a.hour) + (a.season !== b.season ? 3 : 0);
export function plan(f) {
  const speed = f.speed || 1, K = f.keys.map(k => ({ ...k, Y: k.y + (k.eye ?? 1.65), roll: k.roll || 0 }));
  for (let i = 1; i < K.length; i++) { K[i].yaw = K[i - 1].yaw + wrap(K[i].yaw - K[i - 1].yaw, Math.PI * 2); K[i].hour = K[i - 1].hour + wrap(K[i].hour - K[i - 1].hour, 24); }
  const way = shape(K), G = way.S, T = [0]; let pace = f.pace;
  /* a flight with no pace of its own is given one from its length, its changes and the number of its key frames */
  if (!pace) { let L = 0, t = 0; G.forEach((g, i) => { if (g.L >= STILL) { L += g.L; t += 2 + 1.1 * Math.sqrt(g.L) + change(K[i], K[i + 1]); } }); pace = t ? Math.round(L / t * 100) / 100 || 0.01 : 5; }
  G.forEach((g, i) => { g.still = g.L < STILL; g.v = g.still ? 0 : pace * speed * (K[i].speed || 1); });
  G.forEach((g, i) => {
    if (g.still) g.T = (2 + change(K[i], K[i + 1])) / (speed * (K[i].speed || 1));
    else {
      g.w0 = i ? (G[i - 1].v && (G[i - 1].v + g.v) / 2) : g.v; g.w1 = i < G.length - 1 ? (G[i + 1].v && (G[i + 1].v + g.v) / 2) : g.v;
      const a = g.w0 ? 1.5 : 2.5, b = g.w1 ? 1.5 : 2.5, k = Math.min(1, g.L / (a * (g.w0 + g.v) / 2 + b * (g.w1 + g.v) / 2)); g.r0 = a * k; g.r1 = b * k;
      g.T = g.r0 + g.r1 + Math.max(0, g.L - g.r0 * (g.w0 + g.v) / 2 - g.r1 * (g.w1 + g.v) / 2) / g.v;
    }
    T.push(T[i] + g.T);
  });
  const D = T[T.length - 1], E = Math.min(2.5, D / 3);
  return { K, T, D, E, dur: D + E, pace, ...way };
}
/* the way through the air, which the timing does not bend: a Bezier curve from each key frame to the next, whose handles
   lie along the tangent at each key frame, a third of the chord to the key frame before or after from it. The tangent is
   that of a curve through the key frames spaced by the chords between them (one-sided at either end), unless the key
   frame has a handle of its own (hand, the offset of its handle toward the next, in metres), when the handle on the other
   side lies opposite it, so that the way stays smooth. The length along
   each segment is measured at N points, by which the eye is put at any distance along it */
const N = 128;
const V = k => [k.x, k.Y, k.z];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b, f = 1) => [a[0] + b[0] * f, a[1] + b[1] * f, a[2] + b[2] * f], len = a => Math.hypot(a[0], a[1], a[2]);
function bez(B, t) { const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t; return [0, 1, 2].map(j => a * B[0][j] + b * B[1][j] + c * B[2][j] + d * B[3][j]); }
function shape(K) {
  const n = K.length, c = [], d = [];
  for (let i = 0; i < n - 1; i++) c.push(Math.max(0.01, len(sub(V(K[i + 1]), V(K[i])))));
  for (let j = 0; j < n; j++) { const k = K[j], ho = j < n - 1 ? c[j] : c[j - 1];
    d.push(k.hand ? k.hand.map(v => v * 3 / ho) : j === 0 ? sub(V(K[1]), V(K[0])).map(v => v / c[0]) : j === n - 1 ? sub(V(K[j]), V(K[j - 1])).map(v => v / c[j - 1]) : sub(V(K[j + 1]), V(K[j - 1])).map(v => v / (c[j - 1] + c[j]))); }
  const S = [];
  for (let i = 0; i < n - 1; i++) {
    const B = [V(K[i]), add(V(K[i]), d[i], c[i] / 3), add(V(K[i + 1]), d[i + 1], -c[i] / 3), V(K[i + 1])], tab = [0]; let q = B[0];
    for (let k = 1; k <= N; k++) { const r = bez(B, k / N); tab.push(tab[k - 1] + len(sub(r, q))); q = r; }
    S.push({ B, tab, L: tab[N] });
  }
  return { S, c, d };
}
// the point of segment i reached at the fraction s of its time
function at(P, i, s) {
  const G = P.S[i], u = s * G.T, q = G.T - u; if (G.still) return bez(G.B, s * s * (3 - 2 * s));
  const want = u < G.r0 ? G.w0 * u + (G.v - G.w0) * G.r0 * S(u / G.r0) : q < G.r1 ? G.L - G.w1 * q - (G.v - G.w1) * G.r1 * S(q / G.r1) : G.r0 * (G.w0 + G.v) / 2 + G.v * (u - G.r0), tab = G.tab;
  let a = 0, b = N; while (b - a > 1) { const m = (a + b) >> 1; if (tab[m] <= want) a = m; else b = m; }
  return bez(G.B, (a + clamp((want - tab[a]) / Math.max(1e-9, tab[b] - tab[a]), 0, 1)) / N);
}
/* the handles of key frame j, before and after it, in the world */
function handles(P, j) { const n = P.K.length, k = V(P.K[j]); return [j > 0 ? add(k, P.d[j], -P.c[j - 1] / 3) : null, j < n - 1 ? add(k, P.d[j], P.c[j] / 3) : null]; }
/* the time along the curve at a moment of the playing: the pace follows a smoothstep up from rest over the first E
   seconds and down to rest over the last, and is even between */
const S = x => x * x * x * (1 - x / 2);
function along(P, t) {
  const { D, E, dur } = P; t = clamp(t, 0, dur); if (E <= 0) return Math.min(t, D);
  return t < E ? E * S(t / E) : t > dur - E ? D - E * S((dur - t) / E) : E / 2 + t - E;
}
/* a value along the curve through the key frames, for the turning of the view, with the times between them uneven. The
   slope at each key frame is kept within three times that on either side, and is level where the value turns back, so
   that the view never swings past a key frame, however short the time on one side of it */
function curve(P, f, t) {
  const { K, T } = P, n = K.length; let i = 0; while (i < n - 2 && t > T[i + 1]) i++;
  const h = T[i + 1] - T[i], s = clamp((t - T[i]) / h, 0, 1), g = j => (f(K[j + 1]) - f(K[j])) / (T[j + 1] - T[j]), m = j => { if (j === 0) return g(0); if (j === n - 1) return g(n - 2); const p = g(j - 1), q = g(j), a = T[j] - T[j - 1], b = T[j + 1] - T[j]; return p * q <= 0 ? 0 : Math.sign(p) * Math.min(Math.abs(p * b + q * a) / (a + b), 3 * Math.abs(p), 3 * Math.abs(q)); };
  const s2 = s * s, s3 = s2 * s; return (2 * s3 - 3 * s2 + 1) * f(K[i]) + (s3 - 2 * s2 + s) * h * m(i) + (3 * s2 - 2 * s3) * f(K[i + 1]) + (s3 - s2) * h * m(i + 1);
}
// the moment of the playing at which the curve reaches the time u
function moment(P, u) { let a = 0, b = P.dur; for (let n = 0; n < 40; n++) { const m = (a + b) / 2; if (along(P, m) < u) a = m; else b = m; } return (a + b) / 2; }
const segment = (P, t) => { const { T } = P; let i = 0; while (i < T.length - 2 && t > T[i + 1]) i++; return [i, clamp((t - T[i]) / (T[i + 1] - T[i]), 0, 1)]; };

export function createFlight(o) {
  const me = o.me; let rec = null, play = null, film = null, ed = null, saved = null;
  const css = document.createElement('style'); css.textContent = `
#flight{position:fixed;z-index:5;left:50%;top:14px;transform:translateX(-50%);display:flex;align-items:center;gap:8px;padding:6px 8px 6px 14px;background:var(--panel);border:1px solid var(--line);border-radius:4px;backdrop-filter:blur(8px);font-size:.92rem;white-space:nowrap}
#flight[hidden]{display:none}#flight .dot{width:9px;height:9px;border-radius:50%;background:#d8473a;box-shadow:0 0 0 3px rgba(216,71,58,.25);animation:flrec 1.6s ease-in-out infinite}
@keyframes flrec{50%{opacity:.35}}#flight b{font-weight:400;color:var(--dim);margin-right:4px}#flight .bar{width:160px;height:4px;background:rgba(255,255,255,.12);border-radius:2px;overflow:hidden}#flight .bar i{display:block;height:100%;width:0;background:var(--on,#c9b25a)}
#flight.play{top:auto;bottom:22px;opacity:0;transition:opacity .4s;pointer-events:none}#flight.play.show,#flight.play.keep{opacity:1;pointer-events:auto}
#flight button{font:inherit;color:inherit;background:rgba(255,255,255,.07);border:1px solid var(--line);border-radius:3px;padding:4px 10px;min-height:30px;cursor:pointer}#flight button:disabled{opacity:.4;cursor:default}
#flight.edit{left:0;right:0;margin:0 auto;width:max-content;transform:none;flex-wrap:wrap;justify-content:center;max-width:calc(100vw - 24px);box-sizing:border-box;padding:6px 8px;row-gap:6px}#flight.edit .n{min-width:8.4em;text-align:center;font-variant-numeric:tabular-nums}
#flight .sep{width:1px;align-self:stretch;background:var(--line);margin:0 2px}#flight label{display:flex;align-items:center;gap:6px;color:var(--dim)}#flight input[type=range]{width:110px}
#flight output{min-width:4.3em;color:var(--fg,#eee);font-variant-numeric:tabular-nums}#flight.edit b{margin:0;font-variant-numeric:tabular-nums}
#flightDock{--mapw:clamp(150px,24vmin,250px)}#flightDock[hidden]{display:none}#flightDock .tl,#flightDock .map{position:fixed;z-index:5;bottom:16px;background:var(--panel);border:1px solid var(--line);border-radius:4px;backdrop-filter:blur(8px);box-sizing:border-box}
#flightDock .tl{left:16px;right:calc(var(--mapw) + 28px);height:54px;display:flex;align-items:center;gap:8px;padding:0 12px;font-size:.85rem;font-variant-numeric:tabular-nums;color:var(--dim)}#flightDock .tl .a{color:var(--fg,#eee)}#flightDock .tl canvas{flex:1;min-width:0;height:46px;cursor:ew-resize;touch-action:none}
#flightDock .map{right:16px;width:var(--mapw);height:var(--mapw);overflow:hidden}#flightDock .map canvas{display:block;width:100%;height:100%;cursor:crosshair;touch-action:none}@media(max-width:640px){#flightDock .tl{right:16px}#flightDock .map{bottom:82px}}
#flightPaths{position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;z-index:2}#flightPaths[hidden]{display:none}`;
  document.head.append(css);
  const hud = document.createElement('div'); hud.id = 'flight'; hud.hidden = true; hud.setAttribute('role', 'status'); document.body.append(hud);
  const show = html => { hud.innerHTML = html; hud.hidden = false; }, hide = () => { hud.hidden = true; hud.className = ''; hud.textContent = ''; };
  const count = () => { const n = rec.keys.length; hud.querySelector('b').textContent = n === 1 ? '1 key frame' : `${n} key frames`; };
  const busy = () => !!(rec || play || film || ed), changed = () => { o.onChange?.(busy()); if (!busy()) o.prepare?.(null); }, ready = f => o.prepare?.([...new Set(f.keys.map(k => k.season))]);   /* the leaves of every season in a flight, made before it begins */
  const mmss = t => { const d = Math.round(t); return `${Math.floor(d / 60)}:${String(d % 60).padStart(2, '0')}`; };

  /* the view from here, as a key frame or as the place to come back to: under the water the eye is on its own, neither on foot nor in flight, and the level the water is set to is kept as well */
  const here = () => ({ ...o.place(), roll: me.roll || 0, eye: me.eye, swim: !!me.swim, level: o.level() });

  /* ---------- recording ---------- */
  function start() {
    if (busy() || !o.allowed()) return; rec = { keys: [], poster: null };
    show('<i class="dot"></i><span>Recording</span><b></b><button data-f="key">Key frame</button><button data-f="end">Finish</button><button data-f="drop">Discard</button>'); count(); changed();
  }
  function key() {
    if (!rec) return; rec.keys.push(here()); count(); o.shutter?.(); o.note(`Key frame ${rec.keys.length}`);
    if (rec.keys.length === 1) rec.poster = o.capture().catch(() => null);
  }
  async function finish(drop) {
    if (!rec) return; const r = rec; rec = null; hide(); changed();
    if (drop) return o.note('Flight discarded'); if (r.keys.length < 2) return o.note(r.keys.length ? 'A flight needs a second key frame' : 'Flight discarded');
    const c = await r.poster; if (!c) return o.note('The flight could not be kept');
    const P = plan(r); c.photo = { ...c.photo, flight: { v: 1, keys: r.keys, speed: 1, pace: P.pace, dur: P.dur } }; o.keep(c); o.note('Flight kept in the gallery');
  }

  /* ---------- the eye and the conditions at a moment of a flight ---------- */
  /* where the eye is at a time u along the curve. Between two key frames made on foot it keeps to the ground, or to the
     height at which one floats in deep water. Otherwise it is free, over the water and under it, and keeps only clear of the
     ground: by 0.9 m, or by less where its key frames are nearer the ground than that, as on the bed of a lake */
  const onFoot = k => !k.fly && !(k.swim ?? (k.eye < 0.31)), footing = (x, z, g) => Math.max(g, (o.water.levelAt(x, z)?.y ?? -1e9) - 1.25);
  const clearOf = k => { const g = o.ground.heightAt(k.x, k.z); return g === null ? 0.9 : clamp(k.Y - g, 0.25, 0.9); };
  function spot(P, u) {
    const [i, s] = segment(P, u), a = P.K[i], b = P.K[i + 1], [x, Y0, z] = at(P, i, s), g = o.ground.heightAt(x, z);
    let Y = Y0; if (g !== null) Y = onFoot(a) && onFoot(b) ? footing(x, z, g) + lerp(a.Y - a.y, b.Y - b.y, s) : Y > g + 0.9 ? Y : Math.max(Y, g + lerp(clearOf(a), clearOf(b), s));
    return { i, s, a, b, x, Y, z };
  }
  function pose(P, t) {
    const u = along(P, t), { i, s, a, b, x, Y, z } = spot(P, u);
    Object.assign(me, { x, z, y: Y - 1.65, eye: 1.65, swim: false, crouch: false, yaw: curve(P, k => k.yaw, u), pitch: curve(P, k => k.pitch, u), roll: curve(P, k => k.roll, u), vx: 0, vy: 0, vz: 0, fly: true, floor: false, zoom: 1 });
    o.setHour(((lerp(a.hour, b.hour, s) % 24) + 24) % 24); if (a.level !== undefined && b.level !== undefined) o.setLevel(lerp(a.level, b.level, s));
    const w = o.weather, A = a.weather, B = b.weather; for (const k of new Set([...Object.keys(A.now), ...Object.keys(B.now)])) { const u = A.now[k] ?? B.now[k], v = B.now[k] ?? A.now[k]; if (typeof u === 'number' && typeof v === 'number') w.now[k] = lerp(u, v, s); }
    for (const k of GROUND) w[k] = lerp(A[k] ?? 0, B[k] ?? 0, s); w.lie = null;   /* the snow of the flight itself, whatever is set in the menu; the setting comes back with the place one came from */
    w.dir = A.dir + wrap(B.dir - A.dir, Math.PI * 2) * s; const near = s < 0.5 ? A : B; w.manual = near.manual; w.kind = near.kind; w.end = 1e9;
    o.mixSeason(a.season, b.season, a.season === b.season ? 0 : s);
    return { i, s, moving: a.hour !== b.hour || a.season !== b.season || JSON.stringify(A.now) !== JSON.stringify(B.now) };
  }
  // where the flight began, as a place to arrive at
  const first = P => { const k = P.K[0]; return { ...k, y: k.Y - 1.65, eye: 1.65, swim: false, hour: ((k.hour % 24) + 24) % 24, fly: true }; };

  /* ---------- playing ---------- */
  /* a flight recorded in another land is played (or filmed, or edited) there: the page is made again with that land's seed, and the flight begins once it is built */
  const foreign = (f, kind, pic, id) => f.keys[0].seed !== undefined && f.keys[0].seed !== o.place().seed && (o.away(f, kind, pic, id), true);
  /* back: the flight is being edited, and plays from where it was paused, or else from the chosen key frame; it is
     paused again with Space, or at its end, and the editing goes on from there */
  async function playFlight(f, pic, back) {
    if (rec || play || film || !f?.keys?.length || foreign(f, null, pic)) return; const P = plan(f); saved = here(); play = { P, t: 0, ready: false, sky: false, back }; changed();
    view.hidden = true; if (back) sync(); else { show('<button data-f="stay">Stay here</button><button data-f="stop">Stop</button>'); hud.className = 'play'; }
    await ready(f); if (!play) return;
    if (back && ed.t != null) play.t = ed.t;
    else if (back && ed.sel > 0) { const k = ed.f.keys[ed.sel]; await o.arrive({ ...k, roll: k.roll || 0 }); play.t = moment(P, P.T[Math.min(ed.sel, P.T.length - 1)]); }
    else await o.arrive(first(P));
    if (!play) return; pose(P, play.t); play.ready = true;
  }
  function step(dt) {
    if (!play?.ready) return; play.t = Math.min(play.t + dt, play.P.dur); const r = pose(play.P, play.t); play.sky = r.moving;
    if (play.t >= play.P.dur) { if (play.back) return pause(); play.end = (play.end || 0) + dt; if (play.end > 0.4) stay(); }   /* one is left where the flight ends */
  }
  // Space: the flight ends where it is, flying, in the conditions of the moment, and with the season nearest
  function stay() {
    if (!play) return; const P = play.P, back = play.back, [i, s] = segment(P, along(P, play.t)), k = s < 0.5 ? P.K[i] : P.K[i + 1]; play = null; saved = null; hide(); o.setSeason(k.season); const w = o.weather; w.end = w.hours + 2; w.lie = w.snow > 0.99 ? 'snow' : null; me.fly = true; changed(); o.took?.();
    if (back && ed) showEdit();
  }
  async function stop() { if (!play) return; const back = play.back; play = null; hide(); changed(); if (saved) await o.arrive(saved); saved = null; if (back && ed) { ed.t = null; showEdit(); } }
  // Space while an edited flight plays: it stops where it is, in the conditions of the moment, with the key frame at the start of its segment chosen, and goes on from there at the next Space
  function pause() {
    if (!play?.back || !ed) return; const P = play.P, t = play.t, end = t >= P.dur, [i, s] = segment(P, along(P, play.t)), k = s < 0.5 ? P.K[i] : P.K[i + 1];
    play = null; saved = null; hide(); o.setSeason(k.season); const w = o.weather; w.end = w.hours + 2; w.lie = w.snow > 0.99 ? 'snow' : null; me.fly = true; changed();
    ed.sel = end ? P.K.length - 1 : i; ed.t = end ? null : t; showEdit();
  }

  /* ---------- the film ---------- */
  async function filmOf(f, kind, pic) {
    if (busy() || !f?.keys?.length || foreign(f, kind, pic)) return; const P = plan(f), fps = kind === 'gif' ? 10 : 30, N = Math.ceil(P.dur * fps) + 1; saved = here(); film = { cancel: false }; changed();
    show(`<span>${kind === 'gif' ? 'Making the GIF' : 'Making the film'}</span><div class="bar"><i></i></div><b>0 %</b><button data-f="cancel">Cancel</button>`); const bar = hud.querySelector('.bar i'), pc = hud.querySelector('b');
    let w = null, blob = null;
    try {
      o.best(true); await ready(f); await o.arrive(first(P));
      const src = o.canvas, big = kind === 'gif' ? 480 : 1920, k = Math.min(1, big / Math.max(src.width, src.height)), W = Math.max(2, Math.round(src.width * k / 2) * 2), H = Math.max(2, Math.round(src.height * k / 2) * 2);
      const out = document.createElement('canvas'); out.width = W; out.height = H; const g = out.getContext('2d', { willReadFrequently: kind === 'gif' }); g.imageSmoothingQuality = 'high';
      w = kind === 'gif' ? gifWriter(W, H, fps) : await mp4Writer(W, H, fps);
      for (let f = 0; f < N && !film.cancel; f++) {
        pose(P, f / fps); o.render(f ? 1 / fps : 0);
        for (let n = 0; (!o.loaded() || (f === 0 && n < 8)) && n < 250 && !film.cancel; n++) { await new Promise(r => setTimeout(r, 40)); o.render(0); }   /* the land about each frame is made before it is kept */
        g.drawImage(src, 0, 0, W, H); await w.add(out, f);
        bar.style.width = (100 * (f + 1) / N).toFixed(1) + '%'; pc.textContent = Math.floor(100 * (f + 1) / N) + ' %'; if (f % 3 === 2) await new Promise(r => setTimeout(r, 0));
      }
      if (!film.cancel) blob = await w.end(); else w.cancel();
    } catch (e) { console.warn('The film could not be made:', e); o.note(e.message || 'The film could not be made'); w?.cancel(); }
    film = null; hide(); o.best(false); await o.arrive(saved); saved = null; changed();
    if (blob) { const d = new Date(), p = n => String(n).padStart(2, '0'), a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `roam-flight-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.${kind === 'gif' ? 'gif' : 'mp4'}`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); o.note(kind === 'gif' ? 'GIF saved to Downloads' : 'Film saved to Downloads'); }
  }

  /* ---------- editing ----------
     A flight is edited where it was recorded, with its key frames drawn in the air as numbered rings, each with a stroke
     toward its view, and the path between them as a line with a dot at every second of the playing. Motes of light run
     along the path at the pace the flight would take. A ring is chosen with a click (or a tap); Enter puts the view from
     here in its place, I puts a new one from here after it (Shift+I before it, or at the playhead when that lies between
     two), Delete takes it out, the handles of the chosen one bend the path through it (with Shift, up or down; a double-click
     gives them up), and Page Up and Page Down go to the next and the one before. Space plays the flight from
     the playhead and pauses it. Each change is kept in the gallery at once. The speed of the segment from the chosen key
     frame to the next, and of the whole flight, are set on two sliders, each from a quarter to four times.

     Below lie a timeline, coloured with the sky of each moment of the flight, whose playhead may be dragged through it,
     and a map of the whole journey seen from above, drawn from the heights of the land with its contours, on which a key
     frame may be chosen, or the path followed with the pointer */
  const view = document.createElement('canvas'); view.id = 'flightPaths'; view.hidden = true; document.body.append(view); const g2 = view.getContext('2d');
  const dock = document.createElement('div'); dock.id = 'flightDock'; dock.hidden = true; document.body.append(dock);
  dock.innerHTML = '<div class="tl"><span class="a"></span><canvas aria-label="Timeline"></canvas><span class="b"></span></div><div class="map"><canvas aria-label="Map of the flight"></canvas></div>';
  const tlc = dock.querySelector('.tl canvas'), mapc = dock.querySelector('.map canvas'), tlA = dock.querySelector('.tl .a'), tlB = dock.querySelector('.tl .b');
  const times = v => (v < 1 ? v.toFixed(2) : v.toFixed(1)).replace(/\.?0+$/, '') + '×', pace = v => (v < 10 ? v.toFixed(1) : v.toFixed(0)) + ' m/s';
  async function edit(f, pic, id) {
    if (rec || play || film || !f?.keys?.length) return; if (ed) quit(); if (foreign(f, 'edit', pic, id)) return;
    ed = { f: { ...f, keys: f.keys.map(k => ({ ...k })), speed: f.speed || 1, pace: plan(f).pace }, id, sel: 0, t: null, P: null, path: null, marks: [], stale: false, age: 0, map: null, born: new WeakMap() };
    replan(); showEdit(); changed(); document.exitPointerLock?.(); await goTo(0);
  }
  function replan() { ed.P = plan(ed.f); ed.f.dur = ed.P.dur; ed.path = null; ed.t = null; ed.map = null; }
  function save(poster) { if (ed && ed.id != null) o.save?.(ed.id, JSON.parse(JSON.stringify(ed.f)), poster); }
  function showEdit() {
    show(`<button data-f="prev" title="Previous key frame (Page Down)" aria-label="Previous key frame">‹</button><span class="n"></span><button data-f="next" title="Next key frame (Page Up)" aria-label="Next key frame">›</button><i class="sep"></i>`
      + `<button data-f="go" title="Go to the key frame">Go to</button><button data-f="swap" title="Replace the key frame with the view from here (Enter)">Replace</button><button data-f="ins" title="Insert a key frame from the view here, after the chosen one or at the playhead (I); before the chosen one (Shift+I)">Insert</button><button data-f="del" title="Delete the key frame (Delete)">Delete</button><i class="sep"></i>`
      + `<label title="The velocity from this key frame to the next">Segment<input type="range" data-s="seg" min="-2" max="2" step="0.05"><output></output></label>`
      + `<label title="The velocity of the whole flight">Flight<input type="range" data-s="all" min="-2" max="2" step="0.05"><output></output></label><b title="The length of the flight"></b><i class="sep"></i>`
      + `<button data-f="try" title="Play or pause the flight (Space)">Play</button><button data-f="done" title="Finish editing (Escape)">Done</button>`);
    hud.className = 'edit'; sync();
  }
  // the playhead: the moment of the playing, the chosen key frame's when it is at one
  const head = () => play?.back ? play.t : ed.t ?? moment(ed.P, ed.P.T[Math.min(ed.sel, ed.P.T.length - 1)]);
  function sync() {
    if (!ed || film || hud.className !== 'edit') return; const n = ed.f.keys.length, q = s => hud.querySelector(s);
    if (play) { if (!play.back) return; const [i] = segment(play.P, along(play.P, play.t)); q('.n').textContent = `Between ${i + 1} and ${i + 2}`; q('[data-f=try]').textContent = 'Pause'; return; }
    const i = ed.sel, mid = ed.t != null, sv = ed.f.keys[i].speed || 1, seg = q('[data-s=seg]'), all = q('[data-s=all]');
    q('.n').textContent = mid ? `Between ${i + 1} and ${i + 2}` : `Key frame ${i + 1} of ${n}`; q('[data-f=prev]').disabled = i === 0 && !mid; q('[data-f=next]').disabled = i === n - 1;
    q('[data-f=del]').disabled = n <= 2 || mid; q('[data-f=swap]').disabled = mid; q('[data-f=try]').textContent = 'Play';
    seg.disabled = i === n - 1; seg.value = Math.log2(sv); all.value = Math.log2(ed.f.speed); seg.nextElementSibling.textContent = i === n - 1 ? '–' : ed.P.S[i].still ? times(sv) : pace(ed.P.S[i].v); all.nextElementSibling.textContent = pace(ed.P.pace * ed.f.speed); q('b').textContent = mmss(ed.P.dur);
  }
  async function goTo(i) {
    if (!ed || i < 0 || i >= ed.f.keys.length) return; ed.sel = i; ed.t = null; sync(); const k = ed.f.keys[i];
    await o.arrive({ ...k, roll: k.roll || 0 });
    if (ed && ed.stale && ed.f.keys[0] === k) { ed.stale = false; const c = await o.capture().catch(() => null); if (c) save(c); }   /* the first key frame was deleted: the picture of the flight is taken again here */
  }
  const prev = () => ed.t != null ? goTo(ed.sel) : goTo(ed.sel - 1), next = () => goTo(ed.sel + 1);
  function replace() {
    if (!ed || ed.t != null) return; const i = ed.sel, old = ed.f.keys[i]; const k = ed.f.keys[i] = { ...here(), ...(old.speed ? { speed: old.speed } : {}) };
    ed.born.set(k, performance.now()); replan(); sync(); o.shutter?.(); o.note(`Key frame ${i + 1} replaced`);
    if (i === 0) { ed.stale = false; o.capture().then(c => save(c), () => save()); } else save();
  }
  // a new key frame from the view here: at the playhead when it lies between two, otherwise after the chosen one (or before it)
  function insert(before) {
    if (!ed) return; const at = ed.t != null ? segment(ed.P, along(ed.P, ed.t))[0] + 1 : before ? ed.sel : ed.sel + 1, from = ed.f.keys[Math.max(0, at - 1)];
    const k = { ...here(), ...(from.speed ? { speed: from.speed } : {}) };   /* both halves of a divided segment keep its speed */
    ed.f.keys.splice(at, 0, k); ed.born.set(k, performance.now()); ed.sel = at; replan(); sync(); o.shutter?.(); o.note(`Key frame ${at + 1} inserted`);
    if (at === 0) { ed.stale = false; o.capture().then(c => save(c), () => save()); } else save();
  }
  function remove() {
    if (!ed || ed.t != null) return; const n = ed.f.keys.length; if (n <= 2) return o.note('A flight needs two key frames');
    const i = ed.sel; ed.f.keys.splice(i, 1); if (i === 0) ed.stale = true; ed.sel = Math.min(i, n - 2); replan(); sync(); save(); o.note(`Key frame ${i + 1} deleted`);
  }
  /* a handle of the chosen key frame put at the point q, the other turning with it; reset, its own handles are given up */
  function bend(j, which, q) {
    const P = ed.P, n = P.K.length, k = V(P.K[j]), off = sub(q, k), d = which ? off.map(v => v * 3 / P.c[j]) : off.map(v => -v * 3 / P.c[j - 1]), ho = j < n - 1 ? P.c[j] : P.c[j - 1];
    ed.f.keys[j].hand = d.map(v => Math.round(v * ho / 3 * 100) / 100); reshape();
  }
  function unbend(j) { if (!ed.f.keys[j]?.hand) return; delete ed.f.keys[j].hand; reshape(); save(); o.note(`The path through key frame ${j + 1} follows itself again`); }
  function reshape() { const t = ed.t; ed.P = plan(ed.f); ed.f.dur = ed.P.dur; ed.path = null; ed.t = t == null ? null : Math.min(t, ed.P.dur); }
  const bendable = () => ed && !play && !film && ed.t == null;
  function quit() { if (!ed) return; ed = null; hide(); view.hidden = true; dock.hidden = true; o.canvas.style.cursor = ''; changed(); }
  function preview() { if (!ed || play) return; if (head() >= ed.P.dur - 0.05) { ed.sel = 0; ed.t = null; } playFlight(ed.f, null, true); }   /* from its end the flight is played again from the beginning */

  /* scrubbing: the eye is put at a moment of the flight, in its conditions; near a key frame's moment it holds to that key frame */
  const keyAt = i => moment(ed.P, ed.P.T[i]);
  function scrub(t, snap) {
    if (!ed) return; const P = ed.P; t = clamp(t, 0, P.dur); let k = null;
    if (snap) for (let i = 0; i < P.K.length; i++) { const m = keyAt(i); if (Math.abs(m - t) <= snap) { t = m; k = i; break; } }
    if (k !== null) { ed.sel = k; ed.t = null; } else { ed.sel = segment(P, along(P, t))[0]; ed.t = t; }
    pose(P, t); ed.scrubbed = true; sync();
  }
  function settle() {   /* as at a pause: the weather goes on from that of the moment, and the season is the nearest */
    if (!ed?.scrubbed) return; ed.scrubbed = false; const P = ed.P, [i, s] = segment(P, along(P, head())), k = s < 0.5 ? P.K[i] : P.K[i + 1];
    o.setSeason(k.season); const w = o.weather; w.end = w.hours + 2; me.fly = true;
  }

  const fit = c => { const r = devicePixelRatio || 1, b = c.getBoundingClientRect(), w = Math.max(1, Math.round(b.width * r)), h = Math.max(1, Math.round(b.height * r)); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } const g = c.getContext('2d'); g.setTransform(r, 0, 0, r, 0, 0); return [g, b.width, b.height]; };
  function trace() {   /* the path through the air, with the time along the curve at each point; made again now and then, as the ground beneath it is made */
    if (ed.path && ++ed.age <= 30) return; const P = ed.P, n = P.K.length, line = [], ticks = []; ed.age = 0;
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < 40; j++) { const u = P.T[i] + (P.T[i + 1] - P.T[i]) * j / 40, p = spot(P, u); line.push([p.x, p.Y, p.z, i, u]); }
    const e = spot(P, P.D); line.push([e.x, e.Y, e.z, n - 2, P.D]);
    for (let t = 1; t < P.dur - 0.5; t++) { const p = spot(P, along(P, t)); ticks.push([p.x, p.Y, p.z]); }
    ed.path = { line, ticks };
  }
  // the motes: one every two seconds of the playing, each where the eye would be that long after the last
  const motes = () => { const P = ed.P, c = performance.now() / 1000, out = []; for (let k = 0; k < Math.ceil(P.dur / 2); k++) { const t = (c + k * 2) % P.dur, u = along(P, t); const [i, s] = segment(P, u); out.push([...at(P, i, s), Math.min(1, t / 0.8, (P.dur - t) / 0.8)]); } return out; };
  const glow = (g, x, y, r, a) => { const G = g.createRadialGradient(x, y, 0, x, y, r * 3); G.addColorStop(0, `rgba(255,244,200,${a})`); G.addColorStop(0.3, `rgba(240,200,90,${a * 0.55})`); G.addColorStop(1, 'rgba(240,200,90,0)'); g.fillStyle = G; g.beginPath(); g.arc(x, y, r * 3, 0, Math.PI * 2); g.fill(); };
  const knob = (g, p, q, own) => { g.setLineDash([5, 4]); g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.4)'; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke(); g.lineWidth = 1.4; g.strokeStyle = '#fff3c4'; g.stroke(); g.setLineDash([]);
    g.beginPath(); g.moveTo(q[0], q[1] - 6); g.lineTo(q[0] + 6, q[1]); g.lineTo(q[0], q[1] + 6); g.lineTo(q[0] - 6, q[1]); g.closePath(); g.fillStyle = own ? '#e8c95a' : '#fff'; g.fill(); g.lineWidth = 1.2; g.strokeStyle = 'rgba(0,0,0,.55)'; g.stroke(); };
  const pulse = (g, k, x, y) => { const b = ed.born.get(k); if (!b) return; const a = (performance.now() - b) / 900; if (a >= 1) return; g.strokeStyle = `rgba(232,201,90,${1 - a})`; g.lineWidth = 2.5 * (1 - a) + 0.5; g.beginPath(); g.arc(x, y, 9 + a * 34, 0, Math.PI * 2); g.stroke(); };

  // the colour of the sky at a moment of the flight: night, the glow of the sun about the horizon, day, and grey under cloud
  function skyAt(t) {
    const P = ed.P, [i, s] = segment(P, along(P, t)), a = P.K[i], b = P.K[i + 1], h = lerp(a.hour, b.hour, s), cov = lerp(a.weather?.now?.cover ?? 0.3, b.weather?.now?.cover ?? 0.3, s);
    const e = Math.cos((h - 13) / 24 * Math.PI * 2), day = clamp((e + 0.12) / 0.4, 0, 1), dusk = Math.exp(-(((e + 0.02) / 0.13) ** 2)), mix = (p, q, f) => p.map((v, j) => v + (q[j] - v) * f);
    let c = mix([22, 32, 62], [118, 168, 222], day); c = mix(c, [236, 150, 84], dusk * 0.8); c = mix(c, mix([52, 56, 66], [168, 174, 180], day), clamp(cov - 0.35, 0, 0.6) * 1.2);
    return `rgb(${c.map(Math.round).join(',')})`;
  }
  function timeline() {
    const [g, W, H] = fit(tlc), P = ed.P, pad = 10, X = t => pad + t / P.dur * (W - 2 * pad), y = H / 2 + 5, t = head(); g.clearRect(0, 0, W, H);
    const G = g.createLinearGradient(pad, 0, W - pad, 0); for (let j = 0; j <= 40; j++) G.addColorStop(j / 40, skyAt(P.dur * j / 40));
    g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.roundRect(pad - 1, y - 5, W - 2 * pad + 2, 10, 5); g.fill(); g.fillStyle = G; g.beginPath(); g.roundRect(pad, y - 4, W - 2 * pad, 8, 4); g.fill();
    g.fillStyle = 'rgba(255,255,255,.35)'; for (let s = 5; s < P.dur; s += 5) g.fillRect(Math.round(X(s)), y + 7, 1, s % 30 ? 3 : 5);
    if (!play && ed.sel < P.K.length - 1) { g.fillStyle = '#e8c95a'; g.fillRect(X(keyAt(ed.sel)), y + 6, X(keyAt(ed.sel + 1)) - X(keyAt(ed.sel)), 2); }
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '600 10px system-ui, sans-serif'; let last = -1e9; ed.ticks = [];
    for (let i = 0; i < P.K.length; i++) {
      const x = X(keyAt(i)), sel = !play && ed.t == null && i === ed.sel; ed.ticks.push([i, x]); g.beginPath(); g.moveTo(x, y - 6); g.lineTo(x + 5, y); g.lineTo(x, y + 6); g.lineTo(x - 5, y); g.closePath();
      g.fillStyle = sel ? '#e8c95a' : 'rgba(24,24,24,.75)'; g.fill(); g.lineWidth = 1.2; g.strokeStyle = sel ? '#fff8e0' : '#fff'; g.stroke();
      if (x - last >= 15 || sel) { g.fillStyle = sel ? '#e8c95a' : 'rgba(255,255,255,.85)'; g.fillText(String(i + 1), x, y - 14); last = x; }
    }
    const x = X(t); g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 4; g.beginPath(); g.moveTo(x, 3); g.lineTo(x, H - 3); g.stroke(); g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke();
    glow(g, x, y, 3, play ? 0.9 : 0.6); tlA.textContent = mmss(t); tlB.textContent = mmss(P.dur); ed.tlX = X;
  }

  /* the map: the land beneath the journey from its heights, shaded as if lit from the north-west, with its contours */
  function chart() {
    const L = ed.path.line, keys = ed.f.keys; let x0 = 1e18, x1 = -1e18, z0 = 1e18, z1 = -1e18;
    for (const q of [...L, ...keys.map(k => [k.x, 0, k.z])]) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); z0 = Math.min(z0, q[2]); z1 = Math.max(z1, q[2]); }
    const N = 72; ed.map = { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, span: Math.max(x1 - x0, z1 - z0, 160) * 1.3 + 40, N, h: new Float32Array(N * N).fill(NaN), age: 1e9, bg: document.createElement('canvas') };
  }
  function relief() {
    const m = ed.map, { N, h, span } = m; if (++m.age < 50) return; m.age = 0; let got = 0;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const l = j * N + i; if (!isNaN(h[l])) continue; const v = o.ground.heightAt(m.cx + (i / (N - 1) - 0.5) * span, m.cz + (j / (N - 1) - 0.5) * span); if (v !== null) { h[l] = v; got++; } }
    if (!got && m.drawn) return; m.drawn = true; let lo = 1e9, hi = -1e9; for (const v of h) if (!isNaN(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); } if (lo > hi) { lo = 0; hi = 1; }
    const small = document.createElement('canvas'); small.width = small.height = N; const sg = small.getContext('2d'), img = sg.createImageData(N, N), cs = span / (N - 1), H = (i, j) => { const v = h[clamp(j, 0, N - 1) * N + clamp(i, 0, N - 1)]; return isNaN(v) ? null : v; };
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const v = H(i, j), o4 = (j * N + i) * 4; if (v === null) { img.data.set([30, 34, 31, 255], o4); continue; }
      const dx = ((H(i + 1, j) ?? v) - (H(i - 1, j) ?? v)) / (2 * cs), dz = ((H(i, j + 1) ?? v) - (H(i, j - 1) ?? v)) / (2 * cs), n = Math.hypot(dx, 1, dz), sh = clamp((dx * 0.62 + 1 * 0.48 + dz * 0.62) / n, 0, 1);
      const e = (v - lo) / Math.max(1, hi - lo), base = e < 0.6 ? [84 + 70 * e, 116 + 30 * e, 66 + 40 * e] : [126 + 140 * (e - 0.6), 134 + 120 * (e - 0.6), 90 + 160 * (e - 0.6)], k = 0.5 + 0.75 * sh;
      img.data.set([...base.map(c => clamp(c * k, 0, 255)), 255], o4);
    }
    sg.putImageData(img, 0, 0); const B = 480, bg = m.bg; bg.width = bg.height = B; const g = bg.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(small, 0, 0, B, B);
    const step = [2, 5, 10, 20, 25, 50, 100, 200].find(s => s >= (hi - lo) / 12) || 400, at = i => i / (N - 1) * B;
    for (const major of [false, true]) { g.strokeStyle = major ? 'rgba(40,30,16,.62)' : 'rgba(40,30,16,.34)'; g.lineWidth = major ? 1.4 : 0.9; g.beginPath();
      for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) {
        const a = H(i, j), b = H(i + 1, j), c = H(i + 1, j + 1), d = H(i, j + 1); if (a === null || b === null || c === null || d === null) continue;
        for (let lv = Math.ceil(Math.min(a, b, c, d) / step) * step; lv <= Math.max(a, b, c, d); lv += step) {
          if ((Math.round(lv / step) % 5 === 0) !== major) continue; const p = [], cut = (u, v, x0, y0, x1, y1) => { if ((u < lv) !== (v < lv)) { const f = (lv - u) / (v - u); p.push([at(x0 + (x1 - x0) * f), at(y0 + (y1 - y0) * f)]); } };
          cut(a, b, i, j, i + 1, j); cut(b, c, i + 1, j, i + 1, j + 1); cut(c, d, i + 1, j + 1, i, j + 1); cut(d, a, i, j + 1, i, j);
          for (let k = 0; k + 1 < p.length; k += 2) { g.moveTo(p[k][0], p[k][1]); g.lineTo(p[k + 1][0], p[k + 1][1]); }
        } }
      g.stroke(); }
  }
  function map() {
    if (!ed.map) chart(); relief(); const [g, S] = fit(mapc), m = ed.map, P = ed.P, M = (x, z) => [((x - m.cx) / m.span + 0.5) * S, ((z - m.cz) / m.span + 0.5) * S];
    g.clearRect(0, 0, S, S); g.drawImage(m.bg, 0, 0, S, S); g.lineJoin = g.lineCap = 'round';
    const L = ed.path.line.map(q => [...M(q[0], q[2]), q[3]]), sel = play ? -1 : ed.sel, line = (wd, col, which) => { g.lineWidth = wd; g.strokeStyle = col; g.beginPath(); for (let j = 1; j < L.length; j++) if (which(L[j - 1][2])) { g.moveTo(L[j - 1][0], L[j - 1][1]); g.lineTo(L[j][0], L[j][1]); } g.stroke(); };
    line(4, 'rgba(0,0,0,.35)', () => true); line(1.8, 'rgba(255,255,255,.9)', i => i !== sel); line(2.6, '#e8c95a', i => i === sel);
    for (const q of motes()) { const [x, y] = M(q[0], q[2]); glow(g, x, y, 1.6, 0.9 * q[3]); }
    // the eye, with the breadth of its view
    let [ex, ey] = M(me.x, me.z); ex = clamp(ex, 6, S - 6); ey = clamp(ey, 6, S - 6); const a = Math.atan2(-Math.cos(me.yaw), -Math.sin(me.yaw)), w = Math.atan(Math.tan((o.camera.fov * Math.PI / 180) / 2) * o.camera.aspect);
    const F = g.createRadialGradient(ex, ey, 0, ex, ey, 30); F.addColorStop(0, 'rgba(255,240,190,.55)'); F.addColorStop(1, 'rgba(255,240,190,0)'); g.fillStyle = F; g.beginPath(); g.moveTo(ex, ey); g.arc(ex, ey, 30, a - w, a + w); g.closePath(); g.fill();
    g.beginPath(); g.arc(ex, ey, 3.6, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 1.5; g.strokeStyle = '#c0392b'; g.stroke();
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '600 9px system-ui, sans-serif'; ed.pins = [];
    ed.mh = []; if (bendable()) { const j = ed.sel, k = ed.P.K[j], p = M(k.x, k.z); handles(ed.P, j).forEach((h, which) => { if (!h) return; const q = M(h[0], h[2]); knob(g, p, q, !!ed.f.keys[j].hand); ed.mh.push([which, q[0], q[1]]); }); }
    ed.f.keys.forEach((k, i) => { const [x, y] = M(k.x, k.z), s = i === sel && ed.t == null; pulse(g, k, x, y); g.beginPath(); g.arc(x, y, 7, 0, Math.PI * 2); g.fillStyle = s ? '#e8c95a' : 'rgba(24,24,24,.72)'; g.fill(); g.lineWidth = 1.3; g.strokeStyle = s ? '#fff8e0' : '#fff'; g.stroke(); g.fillStyle = s ? '#1d1a10' : '#fff'; g.fillText(String(i + 1), x, y + 0.5); ed.pins.push([i, x, y]); });
    // north, and the scale
    g.font = '600 10px system-ui, sans-serif'; g.fillStyle = 'rgba(255,255,255,.85)'; g.fillText('N', 12, 18); g.beginPath(); g.moveTo(12, 4); g.lineTo(15.5, 10); g.lineTo(8.5, 10); g.closePath(); g.fill();
    const want = m.span / 4, len = [10, 20, 50, 100, 200, 250, 500, 1000, 2000, 5000].reduce((b, v) => Math.abs(v - want) < Math.abs(b - want) ? v : b), px = len / m.span * S;
    g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(9, S - 13, px + 2, 5); g.fillStyle = '#fff'; g.fillRect(10, S - 12, px, 3); g.textAlign = 'left'; g.fillText(len >= 1000 ? `${len / 1000} km` : `${len} m`, 10, S - 21);
    ed.mapM = M;
  }

  // the key frames and the path, drawn over the land each frame from the camera as it was drawn
  function paint() {
    const on = !!ed && !film && (!play || play.back); dock.hidden = !on; if (!on) { view.hidden = true; return; }
    trace(); timeline(); map(); if (play) { view.hidden = true; sync(); return; }
    view.hidden = false; const r = devicePixelRatio || 1, W = innerWidth, H = innerHeight, cw = Math.round(W * r), ch = Math.round(H * r);
    if (view.width !== cw || view.height !== ch) { view.width = cw; view.height = ch; }
    g2.setTransform(r, 0, 0, r, 0, 0); g2.clearRect(0, 0, W, H);
    const M = o.camera.projectionMatrix.clone().multiply(o.camera.matrixWorldInverse).elements, [ox, oz] = o.origin();
    const at = (x, y, z) => { x -= ox; z -= oz; const w = M[3] * x + M[7] * y + M[11] * z + M[15]; return w < 0.05 ? null : [((M[0] * x + M[4] * y + M[8] * z + M[12]) / w + 1) / 2 * W, (1 - (M[1] * x + M[5] * y + M[9] * z + M[13]) / w) / 2 * H, w]; };
    const pts = ed.path.line.map(q => [at(q[0], q[1], q[2]), q[3]]);
    const stroke = (wd, col, which) => { g2.lineWidth = wd; g2.strokeStyle = col; g2.beginPath();
      for (let j = 1; j < pts.length; j++) { const a = pts[j - 1][0], b = pts[j][0]; if (a && b && which(pts[j - 1][1])) { g2.moveTo(a[0], a[1]); g2.lineTo(b[0], b[1]); } } g2.stroke(); };
    g2.lineJoin = g2.lineCap = 'round';
    stroke(4.5, 'rgba(0,0,0,.32)', () => true); stroke(1.8, 'rgba(255,255,255,.8)', i => i !== ed.sel || ed.t != null); stroke(2.8, '#e8c95a', i => i === ed.sel && ed.t == null);
    g2.fillStyle = 'rgba(255,255,255,.9)'; g2.strokeStyle = 'rgba(0,0,0,.4)'; g2.lineWidth = 1;
    for (const q of ed.path.ticks) { const p = at(q[0], q[1], q[2]); if (!p) continue; g2.beginPath(); g2.arc(p[0], p[1], 2, 0, Math.PI * 2); g2.fill(); g2.stroke(); }
    for (const q of motes()) { const p = at(q[0], q[1], q[2]); if (p && p[2] > 1.5) glow(g2, p[0], p[1], clamp(90 / p[2], 2.2, 5), q[3]); }   /* the motes, nearer ones larger */
    ed.marks = []; g2.textAlign = 'center'; g2.textBaseline = 'middle'; g2.font = '600 10px system-ui, sans-serif';
    ed.f.keys.forEach((k, i) => {
      const Y = k.y + (k.eye ?? 1.65), p = at(k.x, Y, k.z); if (!p) return; const cp = Math.cos(k.pitch), q = at(k.x - Math.sin(k.yaw) * cp * 4, Y + Math.sin(k.pitch) * 4, k.z - Math.cos(k.yaw) * cp * 4), sel = i === ed.sel && ed.t == null, R = sel ? 10 : 8;
      pulse(g2, k, p[0], p[1]);
      if (q) { const dx = q[0] - p[0], dy = q[1] - p[1], L = Math.hypot(dx, dy); if (L > 1) { const s = Math.min(L, 30) / L, ex = p[0] + dx * s, ey = p[1] + dy * s, ux = dx / L, uy = dy / L;
        g2.strokeStyle = 'rgba(0,0,0,.35)'; g2.lineWidth = 4; g2.beginPath(); g2.moveTo(p[0], p[1]); g2.lineTo(ex, ey); g2.stroke();
        g2.strokeStyle = sel ? '#e8c95a' : '#fff'; g2.lineWidth = 2; g2.beginPath(); g2.moveTo(p[0], p[1]); g2.lineTo(ex, ey); g2.moveTo(ex - ux * 6 - uy * 4, ey - uy * 6 + ux * 4); g2.lineTo(ex, ey); g2.lineTo(ex - ux * 6 + uy * 4, ey - uy * 6 - ux * 4); g2.stroke(); } }
      g2.beginPath(); g2.arc(p[0], p[1], R, 0, Math.PI * 2); g2.fillStyle = sel ? '#e8c95a' : 'rgba(24,24,24,.6)'; g2.fill(); g2.lineWidth = 1.6; g2.strokeStyle = sel ? '#fff8e0' : '#fff'; g2.stroke();
      g2.fillStyle = sel ? '#1d1a10' : '#fff'; g2.fillText(String(i + 1), p[0], p[1] + 0.5); ed.marks.push([i, p[0], p[1]]);
    });
    ed.hmarks = []; if (bendable()) { const j = ed.sel, k = ed.P.K[j], p = at(k.x, k.Y, k.z); handles(ed.P, j).forEach((h, which) => { const q = h && at(h[0], h[1], h[2]); if (!q) return; knob(g2, p || q, q, !!ed.f.keys[j].hand);   /* standing at the key frame, its handle ahead is still shown */ ed.hmarks.push([which, q[0], q[1]]); }); }
  }

  /* the timeline and the map under the pointer: a key frame is chosen with a click, and a drag moves the playhead (on the map, along the path) */
  const stopPlay = () => { if (play?.back) pause(); };
  function drag(el, pick, move) {
    el.addEventListener('pointerdown', e => {
      if (!ed || film || e.button) return; e.preventDefault(); e.stopPropagation(); stopPlay(); try { el.setPointerCapture(e.pointerId); } catch {} const b = el.getBoundingClientRect(), x0 = e.clientX - b.left, y0 = e.clientY - b.top, k = pick(x0, y0); let moved = false;
      if (k === null) move(x0, y0, k);
      const mv = ev => { const x = ev.clientX - b.left, y = ev.clientY - b.top; if (!moved && Math.hypot(x - x0, y - y0) < 4) return; moved = true; move(x, y, k); };
      const up = () => { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); if (k?.h !== undefined) { if (moved) save(); } else if (!moved && k !== null) { settle(); goTo(k); } else settle(); };
      el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    });
  }
  drag(tlc, x => { let b = null, bd = 7; for (const [i, X] of ed.ticks || []) if (Math.abs(X - x) <= bd) { bd = Math.abs(X - x); b = i; } return b; },
    x => { const W = tlc.getBoundingClientRect().width, pad = 10; scrub((x - pad) / (W - 2 * pad) * ed.P.dur, 6 / (W - 2 * pad) * ed.P.dur); });
  drag(mapc, (x, y) => { for (const [w, X, Y] of ed.mh || []) if (Math.hypot(X - x, Y - y) <= 9) return { h: w }; let b = null, bd = 11; for (const [i, X, Y] of ed.pins || []) { const d = Math.hypot(X - x, Y - y); if (d <= bd) { bd = d; b = i; } } return b; },
    (x, y, k) => { if (k?.h !== undefined) { const m = ed.map, S = mapc.getBoundingClientRect().width, h = handles(ed.P, ed.sel)[k.h]; if (h) bend(ed.sel, k.h, [(x / S - 0.5) * m.span + m.cx, h[1], (y / S - 0.5) * m.span + m.cz]); return; }
      if (!ed.path || !ed.mapM) return; let best = null, bd = 1e9; for (const q of ed.path.line) { const [X, Y] = ed.mapM(q[0], q[2]), d = Math.hypot(X - x, Y - y); if (d < bd) { bd = d; best = q; } } if (best) scrub(moment(ed.P, best[4]), 0.25); });
  mapc.addEventListener('dblclick', e => { if (!bendable()) return; const b = mapc.getBoundingClientRect(); if ((ed.mh || []).some(([, X, Y]) => Math.hypot(X - (e.clientX - b.left), Y - (e.clientY - b.top)) <= 9)) unbend(ed.sel); });
  /* a handle dragged in the air keeps to the level it is at, and with Shift is raised or lowered */
  function hold(e, which) {
    const h = handles(ed.P, ed.sel)[which]; if (!h) return; const cam = o.camera, [ox, oz] = o.origin(), O = cam.position, v = cam.position.clone().set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2, 0.5).unproject(cam).sub(O).normalize(), H = [h[0] - ox, h[1], h[2] - oz];
    if (e.shiftKey) { const f = [-Math.sin(me.yaw), 0, -Math.cos(me.yaw)], dn = v.x * f[0] + v.z * f[2]; if (Math.abs(dn) < 1e-4) return; const t = ((H[0] - O.x) * f[0] + (H[2] - O.z) * f[2]) / dn; bend(ed.sel, which, [h[0], O.y + v.y * t, h[2]]); }
    else { if (Math.abs(v.y) < 1e-4) return; const t = (H[1] - O.y) / v.y; if (t <= 0 || t > 5000) return; bend(ed.sel, which, [O.x + v.x * t + ox, h[1], O.z + v.z * t + oz]); }
  }
  const nearHandle = (x, y) => { for (const [w, X, Y] of ed.hmarks || []) if (Math.hypot(X - x, Y - y) <= 9) return w; return null; };
  const nearest = (x, y) => { let b = null, bd = 22; for (const [i, X, Y] of ed.marks) { const d = Math.hypot(X - x, Y - y); if (d <= bd) { bd = d; b = i; } } return b; };
  // while a flight is edited the mouse is free: a drag on the land turns the view, and a click chooses the key frame under it
  let down = null;
  addEventListener('mousedown', e => { if (ed && !play && !film && e.button === 0 && e.target === o.canvas) down = { x: e.clientX, y: e.clientY, moved: false, h: bendable() ? nearHandle(e.clientX, e.clientY) : null }; }, true);
  addEventListener('mouseup', () => { if (down?.h != null && down.moved && ed) save(); }, true);
  addEventListener('dblclick', e => { if (bendable() && e.target === o.canvas && nearHandle(e.clientX, e.clientY) !== null) { e.stopImmediatePropagation(); unbend(ed.sel); } }, true);
  addEventListener('mousemove', e => {
    if (!ed || play || film) return;
    if (down && e.buttons & 1) { if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) down.moved = true; if (down.moved) { if (down.h != null) hold(e, down.h); else o.look?.(e.movementX, e.movementY); } }
    else if (e.target === o.canvas) o.canvas.style.cursor = bendable() && nearHandle(e.clientX, e.clientY) !== null ? 'move' : nearest(e.clientX, e.clientY) !== null ? 'pointer' : '';
  }, true);
  addEventListener('click', e => {
    if (!ed || play || film || e.target !== o.canvas) return; e.stopImmediatePropagation(); const d = down; down = null; if (d?.moved) return;
    const i = nearest(e.clientX, e.clientY); if (i !== null) { ed.sel = i; ed.t = null; sync(); }
  }, true);
  hud.addEventListener('input', e => { const s = e.target.dataset?.s; if (!s || !ed) return; let v = +e.target.value; if (Math.abs(v) < 0.04) v = 0; v = +(2 ** v).toFixed(3);
    if (s === 'seg') ed.f.keys[ed.sel].speed = v; else ed.f.speed = v; replan(); sync(); });
  hud.addEventListener('change', e => { if (e.target.dataset?.s && ed) { save(); e.target.blur(); } });

  /* ---------- keys, buttons and the pointer ---------- */
  const halt = e => { e.preventDefault(); e.stopImmediatePropagation(); };
  const typing = () => { const el = document.activeElement; return el && /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(el.tagName); };
  addEventListener('keydown', e => {
    if (film) { if (e.code === 'Escape') film.cancel = true; return halt(e); }
    if (play) { if (/^(Shift|Control|Alt|Meta)/.test(e.code)) return; halt(e); if (e.repeat) return; if (play.back) { if (e.code === 'Space') pause(); else if (e.code === 'Escape') stop(); } else if (e.code === 'Space') stay(); else stop(); return; }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (ed) {
      const el = document.activeElement; if (el?.matches?.('input[type=text],textarea,select') || !o.calm()) return; const c = e.code;
      if (c === 'Space') { halt(e); if (!e.repeat) preview(); }
      else if (c === 'Enter' || c === 'NumpadEnter') { halt(e); if (!e.repeat) replace(); }
      else if (c === 'Delete' || c === 'Backspace') { halt(e); if (!e.repeat) remove(); }
      else if (c === 'KeyI' || c === 'Insert') { halt(e); if (!e.repeat) insert(e.shiftKey); }
      else if (c === 'PageUp') { halt(e); next(); }
      else if (c === 'PageDown') { halt(e); prev(); }
      else if (c === 'Escape') { halt(e); quit(); }
      else if (c === 'KeyJ') halt(e);
      return;
    }
    if (typing()) return;
    if (e.code === 'KeyJ' && !e.repeat && o.calm()) { halt(e); return rec ? finish() : start(); }
    if (!rec || !o.calm()) return;
    if (e.code === 'Enter' || e.code === 'NumpadEnter') { halt(e); if (!e.repeat) key(); }
    else if (e.code === 'Escape') { halt(e); finish(); }
  }, true);
  hud.addEventListener('click', e => { const b = e.target.closest('[data-f]'), f = b?.dataset.f; if (!f) return; e.stopPropagation(); if (ed) b.blur();
    if (ed && play?.back) { pause(); if (f === 'try' || f === 'pause') return; if (f === 'done') return quit(); }
    if (f === 'key') key(); else if (f === 'end') finish(); else if (f === 'drop') finish(true); else if (f === 'stay') stay(); else if (f === 'pause') pause(); else if (f === 'stop') stop(); else if (f === 'cancel' && film) film.cancel = true;
    else if (f === 'prev') prev(); else if (f === 'next') next(); else if (f === 'go') goTo(ed.sel); else if (f === 'swap') replace(); else if (f === 'ins') insert(false); else if (f === 'del') remove(); else if (f === 'try') preview(); else if (f === 'done') quit(); });
  // while a flight plays, the pointer neither turns the view nor takes the mouse; a movement shows the buttons for a moment
  let shown = 0;
  for (const t of ['mousemove', 'pointermove', 'wheel', 'mousedown', 'pointerdown', 'mouseup', 'pointerup', 'click', 'touchstart', 'touchmove']) addEventListener(t, e => {
    if (!(play || film) || hud.contains(e.target) || (play?.back && dock.contains(e.target))) return; e.stopImmediatePropagation(); if (t === 'wheel' || t === 'touchmove') e.preventDefault();
    if (play) { hud.classList.add('show'); clearTimeout(shown); shown = setTimeout(() => hud.classList.remove('show'), 2500); }
  }, { capture: true, passive: false });

  return { start, finish, step, stay, stop, plan, moment, edit, paint, where: (P, t) => { const u = along(P, t); return { ...spot(P, u), yaw: curve(P, k => k.yaw, u) }; },
    play: (f, pic) => { quit(); return playFlight(f, pic); }, film: (f, kind, pic) => { quit(); return filmOf(f, kind, pic); },
    get recording() { return !!rec; }, get playing() { return !!play; }, get exporting() { return !!film; }, get editing() { return !!ed; }, get editor() { return ed; }, get busy() { return busy(); }, get sky() { return !!(play?.sky || film); } };
}
