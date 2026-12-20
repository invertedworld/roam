/* The flight recorder. J begins a flight. Each press of Enter keeps the view as a key frame, with the hour, the season
   and the weather; Escape (or J again) ends the flight, which is kept in the gallery with the picture of its first key
   frame. A flight needs two key frames.

   A flight is played back as a glide through its key frames: the eye follows a smooth curve through them, slowing only
   at the first and the last, and between two key frames the hour, the weather and the season change gradually from the
   one to the other over the way between them. Space ends the playback where the camera is, in the hour and weather of
   that moment; any other key, a click or a touch returns to the place, the view and the conditions that were left.

   A flight is also made into a film, an MP4 or a GIF: each frame is drawn at a fixed step of time, once the land about
   it is made, and the file is downloaded at the end.

   o: { me, ground, place(), arrive(place) (resolves once the land there is made), setHour(h) (the hour alone),
        mixSeason(a, b, t), setSeason(k), weather, capture() (the frame as a canvas), keep(canvas) (into the gallery),
        shutter(), note(text), calm() (no panel or dialog over the land), allowed() (the land is ready),
        render(dt), loaded(), canvas, fixRes(on), onChange(busy), away(flight, kind, picture, id) (to the land of a flight),
        camera, origin() ([ox, oz]), look(dx, dy) (turns the view), save(id, flight, picture) (an edited flight into the gallery) } */
import { clamp, lerp } from './util.js';
import { mp4Writer, gifWriter } from './video.js';

const wrap = (a, p) => ((a % p) + p * 1.5) % p - p / 2;   /* an angle or an hour as the nearest way round */
const GROUND = ['wet', 'soil', 'puddle', 'runoff', 'flood', 'silt', 'erode', 'snow', 'ice', 'frost', 'dew', 'low'];

/* the timing of a flight. The time at each key frame comes from the way and the turn between it and the one before, divided
   by the speed of that segment (kept with the key frame at its start) and by the speed of the whole flight. The flight
   gathers pace from rest over its first moments and comes to rest over its last: E seconds are taken at either end,
   over which the pace rises (or falls) smoothly, so that the whole of it lasts D + E seconds */
export function plan(keys, speed = 1) {
  const K = keys.map(k => ({ ...k, Y: k.y + (k.eye ?? 1.65), roll: k.roll || 0 }));
  for (let i = 1; i < K.length; i++) { K[i].yaw = K[i - 1].yaw + wrap(K[i].yaw - K[i - 1].yaw, Math.PI * 2); K[i].hour = K[i - 1].hour + wrap(K[i].hour - K[i - 1].hour, 24); }
  const T = [0];
  for (let i = 1; i < K.length; i++) {
    const a = K[i - 1], b = K[i], d = Math.hypot(b.x - a.x, b.Y - a.Y, b.z - a.z), turn = Math.abs(b.yaw - a.yaw) + Math.abs(b.pitch - a.pitch) + Math.abs(b.roll - a.roll);
    T.push(T[i - 1] + (2 + 1.1 * Math.sqrt(d) + 1.6 * turn + 0.35 * Math.abs(b.hour - a.hour) + (a.season !== b.season ? 3 : 0)) / ((a.speed || 1) * (speed || 1)));
  }
  const D = T[T.length - 1], E = Math.min(2.5, D / 3);
  return { K, T, D, E, dur: D + E };
}
/* the time along the curve at a moment of the playing: the pace follows a smoothstep up from rest over the first E
   seconds and down to rest over the last, and is even between */
const S = x => x * x * x * (1 - x / 2);
function along(P, t) {
  const { D, E, dur } = P; t = clamp(t, 0, dur); if (E <= 0) return Math.min(t, D);
  return t < E ? E * S(t / E) : t > dur - E ? D - E * S((dur - t) / E) : E / 2 + t - E;
}
// a value along the curve through the key frames (Catmull-Rom, with the times between them uneven)
function curve(P, f, t) {
  const { K, T } = P, n = K.length; let i = 0; while (i < n - 2 && t > T[i + 1]) i++;
  const h = T[i + 1] - T[i], s = clamp((t - T[i]) / h, 0, 1), m = j => { const a = Math.max(0, j - 1), b = Math.min(n - 1, j + 1); return (f(K[b]) - f(K[a])) / (T[b] - T[a]); };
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
#flight output{min-width:3.1em;color:var(--fg,#eee);font-variant-numeric:tabular-nums}#flight.edit b{margin:0;font-variant-numeric:tabular-nums}
#flightPaths{position:fixed;left:0;top:0;width:100vw;height:100vh;pointer-events:none;z-index:2}#flightPaths[hidden]{display:none}`;
  document.head.append(css);
  const hud = document.createElement('div'); hud.id = 'flight'; hud.hidden = true; hud.setAttribute('role', 'status'); document.body.append(hud);
  const show = html => { hud.innerHTML = html; hud.hidden = false; }, hide = () => { hud.hidden = true; hud.className = ''; hud.textContent = ''; };
  const count = () => { const n = rec.keys.length; hud.querySelector('b').textContent = n === 1 ? '1 key frame' : `${n} key frames`; };
  const busy = () => !!(rec || play || film || ed), changed = () => o.onChange?.(busy());
  const mmss = t => { const d = Math.round(t); return `${Math.floor(d / 60)}:${String(d % 60).padStart(2, '0')}`; };

  /* ---------- recording ---------- */
  function start() {
    if (busy() || !o.allowed()) return; rec = { keys: [], poster: null };
    show('<i class="dot"></i><span>Recording</span><b></b><button data-f="key">Key frame</button><button data-f="end">Finish</button><button data-f="drop">Discard</button>'); count(); changed();
  }
  function key() {
    if (!rec) return; const p = o.place(); rec.keys.push({ ...p, roll: me.roll || 0, eye: me.eye }); count(); o.shutter?.(); o.note(`Key frame ${rec.keys.length}`);
    if (rec.keys.length === 1) rec.poster = o.capture().catch(() => null);
  }
  async function finish(drop) {
    if (!rec) return; const r = rec; rec = null; hide(); changed();
    if (drop) return o.note('Flight discarded'); if (r.keys.length < 2) return o.note(r.keys.length ? 'A flight needs a second key frame' : 'Flight discarded');
    const c = await r.poster; if (!c) return o.note('The flight could not be kept');
    c.photo = { ...c.photo, flight: { v: 1, keys: r.keys, speed: 1, dur: plan(r.keys).dur } }; o.keep(c); o.note('Flight kept in the gallery');
  }

  /* ---------- the eye and the conditions at a moment of a flight ---------- */
  // where the eye is at a time u along the curve: between two key frames made on foot it keeps to the ground, and in flight it keeps above it
  function spot(P, u) {
    const [i, s] = segment(P, u), a = P.K[i], b = P.K[i + 1], x = curve(P, k => k.x, u), z = curve(P, k => k.z, u), g = o.ground.heightAt(x, z);
    let Y = curve(P, k => k.Y, u); if (g !== null) Y = !a.fly && !b.fly ? g + lerp(a.Y - a.y, b.Y - b.y, s) : Math.max(Y, g + 0.9);
    return { i, s, a, b, x, Y, z };
  }
  function pose(P, t) {
    const u = along(P, t), { i, s, a, b, x, Y, z } = spot(P, u);
    Object.assign(me, { x, z, y: Y - me.eye, yaw: curve(P, k => k.yaw, u), pitch: curve(P, k => k.pitch, u), roll: curve(P, k => k.roll, u), vx: 0, vy: 0, vz: 0, fly: true, floor: false, zoom: 1 });
    o.setHour(((lerp(a.hour, b.hour, s) % 24) + 24) % 24);
    const w = o.weather, A = a.weather, B = b.weather; for (const k of new Set([...Object.keys(A.now), ...Object.keys(B.now)])) { const u = A.now[k] ?? B.now[k], v = B.now[k] ?? A.now[k]; if (typeof u === 'number' && typeof v === 'number') w.now[k] = lerp(u, v, s); }
    for (const k of GROUND) w[k] = lerp(A[k] ?? 0, B[k] ?? 0, s); w.dir = A.dir + wrap(B.dir - A.dir, Math.PI * 2) * s; const near = s < 0.5 ? A : B; w.manual = near.manual; w.kind = near.kind; w.end = 1e9;
    o.mixSeason(a.season, b.season, a.season === b.season ? 0 : s);
    return { i, s, moving: a.hour !== b.hour || a.season !== b.season || JSON.stringify(A.now) !== JSON.stringify(B.now) };
  }
  // where the flight began, as a place to arrive at
  const first = P => { const k = P.K[0]; return { ...k, y: k.Y - me.eye, hour: ((k.hour % 24) + 24) % 24, fly: true }; };

  /* ---------- playing ---------- */
  /* a flight recorded in another land is played (or filmed, or edited) there: the page is made again with that land's seed, and the flight begins once it is built */
  const foreign = (f, kind, pic, id) => f.keys[0].seed !== undefined && f.keys[0].seed !== o.place().seed && (o.away(f, kind, pic, id), true);
  /* back: the flight is being edited, and plays from where it was paused, or else from the chosen key frame; it is
     paused again with Space, or at its end, and the editing goes on from there */
  async function playFlight(f, pic, back) {
    if (rec || play || film || !f?.keys?.length || foreign(f, null, pic)) return; const P = plan(f.keys, f.speed); saved = o.place(); play = { P, t: 0, ready: false, sky: false, back }; changed();
    view.hidden = true; show(back ? '<button data-f="pause" title="Pause (Space)">Pause</button><button data-f="stop" title="Stop (Escape)">Stop</button>' : '<button data-f="stay">Stay here</button><button data-f="stop">Stop</button>'); hud.className = back ? 'play keep' : 'play';
    if (back && ed.t != null) play.t = ed.t;
    else if (back && ed.sel > 0) { const k = ed.f.keys[ed.sel]; await o.arrive({ ...k, roll: k.roll || 0 }); play.t = moment(P, P.T[Math.min(ed.sel, P.T.length - 1)]); }
    else await o.arrive(first(P));
    if (!play) return; pose(P, play.t); play.ready = true;
  }
  function step(dt) {
    if (!play?.ready) return; play.t = Math.min(play.t + dt, play.P.dur); const r = pose(play.P, play.t); play.sky = r.moving;
    if (play.t >= play.P.dur) { if (play.back) return pause(); play.end = (play.end || 0) + dt; if (play.end > 1.2) stop(); }
  }
  // Space: the flight ends where it is, flying, in the conditions of the moment, and with the season nearest
  function stay() {
    if (!play) return; const P = play.P, back = play.back, [i, s] = segment(P, along(P, play.t)), k = s < 0.5 ? P.K[i] : P.K[i + 1]; play = null; hide(); o.setSeason(k.season); const w = o.weather; w.end = w.hours + 2; me.fly = true; changed(); o.took?.();
    if (back && ed) showEdit();
  }
  async function stop() { if (!play) return; const back = play.back; play = null; hide(); changed(); if (saved) await o.arrive(saved); saved = null; if (back && ed) { ed.t = null; showEdit(); } }
  // Space while an edited flight plays: it stops where it is, in the conditions of the moment, with the key frame at the start of its segment chosen, and goes on from there at the next Space
  function pause() {
    if (!play?.back || !ed) return; const P = play.P, t = play.t, end = t >= P.dur, [i, s] = segment(P, along(P, play.t)), k = s < 0.5 ? P.K[i] : P.K[i + 1];
    play = null; saved = null; hide(); o.setSeason(k.season); const w = o.weather; w.end = w.hours + 2; me.fly = true; changed();
    ed.sel = end ? P.K.length - 1 : i; ed.t = end ? null : t; showEdit();
  }

  /* ---------- the film ---------- */
  async function filmOf(f, kind, pic) {
    if (busy() || !f?.keys?.length || foreign(f, kind, pic)) return; const P = plan(f.keys, f.speed), fps = kind === 'gif' ? 10 : 30, N = Math.ceil(P.dur * fps) + 1; saved = o.place(); film = { cancel: false }; changed();
    show(`<span>${kind === 'gif' ? 'Making the GIF' : 'Making the film'}</span><div class="bar"><i></i></div><b>0 %</b><button data-f="cancel">Cancel</button>`); const bar = hud.querySelector('.bar i'), pc = hud.querySelector('b');
    let w = null, blob = null;
    try {
      o.fixRes(true); await o.arrive(first(P));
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
    film = null; hide(); o.fixRes(false); await o.arrive(saved); saved = null; changed();
    if (blob) { const d = new Date(), p = n => String(n).padStart(2, '0'), a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `roam-flight-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.${kind === 'gif' ? 'gif' : 'mp4'}`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); o.note(kind === 'gif' ? 'GIF saved to Downloads' : 'Film saved to Downloads'); }
  }

  /* ---------- editing ----------
     A flight is edited where it was recorded, with its key frames drawn in the air as numbered rings, each with a stroke
     toward its view, and the path between them as a line with a dot at every second of the playing. A ring is chosen
     with a click (or a tap); Enter puts the view from here in its place, Delete takes it out, and Page Up and Page
     Down go to the next and the one before. Space plays the flight from the chosen key frame and pauses it. Each change is kept in the gallery at once. The speed of
     the segment from the chosen key frame to the next, and of the whole flight, are set on two sliders, each from a
     quarter to four times */
  const view = document.createElement('canvas'); view.id = 'flightPaths'; view.hidden = true; document.body.append(view); const g2 = view.getContext('2d');
  const times = v => (v < 1 ? v.toFixed(2) : v.toFixed(1)).replace(/\.?0+$/, '') + '×';
  async function edit(f, pic, id) {
    if (rec || play || film || !f?.keys?.length) return; if (ed) quit(); if (foreign(f, 'edit', pic, id)) return;
    ed = { f: { ...f, keys: f.keys.map(k => ({ ...k })), speed: f.speed || 1 }, id, sel: 0, t: null, P: null, path: null, marks: [], stale: false, age: 0 };
    replan(); showEdit(); changed(); document.exitPointerLock?.(); await goTo(0);
  }
  function replan() { ed.P = plan(ed.f.keys, ed.f.speed); ed.f.dur = ed.P.dur; ed.path = null; ed.t = null; }
  function save(poster) { if (ed && ed.id != null) o.save?.(ed.id, JSON.parse(JSON.stringify(ed.f)), poster); }
  function showEdit() {
    show(`<button data-f="prev" title="Previous key frame (Page Down)" aria-label="Previous key frame">‹</button><span class="n"></span><button data-f="next" title="Next key frame (Page Up)" aria-label="Next key frame">›</button><i class="sep"></i>`
      + `<button data-f="go" title="Go to the key frame">Go to</button><button data-f="swap" title="Replace the key frame with the view from here (Enter)">Replace</button><button data-f="del" title="Delete the key frame (Delete)">Delete</button><i class="sep"></i>`
      + `<label title="The speed from this key frame to the next">Segment<input type="range" data-s="seg" min="-2" max="2" step="0.05"><output></output></label>`
      + `<label title="The speed of the whole flight">Flight<input type="range" data-s="all" min="-2" max="2" step="0.05"><output></output></label><b title="The length of the flight"></b><i class="sep"></i>`
      + `<button data-f="try" title="Play the flight (Space)">Play</button><button data-f="done" title="Finish editing (Escape)">Done</button>`);
    hud.className = 'edit'; sync();
  }
  function sync() {
    if (!ed || play || hud.className !== 'edit') return; const n = ed.f.keys.length, i = ed.sel, q = s => hud.querySelector(s), sv = ed.f.keys[i].speed || 1, seg = q('[data-s=seg]'), all = q('[data-s=all]');
    q('.n').textContent = `Key frame ${i + 1} of ${n}`; q('[data-f=prev]').disabled = i === 0; q('[data-f=next]').disabled = i === n - 1; q('[data-f=del]').disabled = n <= 2;
    seg.disabled = i === n - 1; seg.value = Math.log2(sv); all.value = Math.log2(ed.f.speed); seg.nextElementSibling.textContent = i === n - 1 ? '–' : times(sv); all.nextElementSibling.textContent = times(ed.f.speed); q('b').textContent = mmss(ed.P.dur);
  }
  async function goTo(i) {
    if (!ed || i < 0 || i >= ed.f.keys.length) return; ed.sel = i; ed.t = null; sync(); const k = ed.f.keys[i];
    await o.arrive({ ...k, roll: k.roll || 0 });
    if (ed && ed.stale && ed.f.keys[0] === k) { ed.stale = false; const c = await o.capture().catch(() => null); if (c) save(c); }   /* the first key frame was deleted: the picture of the flight is taken again here */
  }
  function replace() {
    if (!ed) return; const i = ed.sel, old = ed.f.keys[i]; ed.f.keys[i] = { ...o.place(), roll: me.roll || 0, eye: me.eye, ...(old.speed ? { speed: old.speed } : {}) };
    replan(); sync(); o.shutter?.(); o.note(`Key frame ${i + 1} replaced`);
    if (i === 0) { ed.stale = false; o.capture().then(c => save(c), () => save()); } else save();
  }
  function remove() {
    if (!ed) return; const n = ed.f.keys.length; if (n <= 2) return o.note('A flight needs two key frames');
    const i = ed.sel; ed.f.keys.splice(i, 1); if (i === 0) ed.stale = true; ed.sel = Math.min(i, n - 2); replan(); sync(); save(); o.note(`Key frame ${i + 1} deleted`);
  }
  function quit() { if (!ed) return; ed = null; hide(); view.hidden = true; o.canvas.style.cursor = ''; changed(); }
  function preview() { if (!ed) return; playFlight(ed.f, null, true); }

  // the key frames and the path, drawn over the land each frame from the camera as it was drawn
  function paint() {
    if (!ed || play || film) { view.hidden = true; return; }
    view.hidden = false; const r = devicePixelRatio || 1, W = innerWidth, H = innerHeight, cw = Math.round(W * r), ch = Math.round(H * r);
    if (view.width !== cw || view.height !== ch) { view.width = cw; view.height = ch; }
    g2.setTransform(r, 0, 0, r, 0, 0); g2.clearRect(0, 0, W, H);
    const M = o.camera.projectionMatrix.clone().multiply(o.camera.matrixWorldInverse).elements, [ox, oz] = o.origin();
    const at = (x, y, z) => { x -= ox; z -= oz; const w = M[3] * x + M[7] * y + M[11] * z + M[15]; return w < 0.05 ? null : [((M[0] * x + M[4] * y + M[8] * z + M[12]) / w + 1) / 2 * W, (1 - (M[1] * x + M[5] * y + M[9] * z + M[13]) / w) / 2 * H]; };
    const P = ed.P, n = P.K.length;
    if (!ed.path || ++ed.age > 30) {   /* made again now and then, as the ground beneath it is made */
      const line = [], ticks = []; ed.age = 0;
      for (let i = 0; i < n - 1; i++) for (let j = 0; j < 40; j++) { const p = spot(P, P.T[i] + (P.T[i + 1] - P.T[i]) * j / 40); line.push([p.x, p.Y, p.z, i]); }
      const e = spot(P, P.D); line.push([e.x, e.Y, e.z, n - 2]);
      for (let t = 1; t < P.dur - 0.5; t++) { const p = spot(P, along(P, t)); ticks.push([p.x, p.Y, p.z]); }
      ed.path = { line, ticks };
    }
    const pts = ed.path.line.map(q => [at(q[0], q[1], q[2]), q[3]]);
    const stroke = (wd, col, which) => { g2.lineWidth = wd; g2.strokeStyle = col; g2.beginPath();
      for (let j = 1; j < pts.length; j++) { const a = pts[j - 1][0], b = pts[j][0]; if (a && b && which(pts[j - 1][1])) { g2.moveTo(a[0], a[1]); g2.lineTo(b[0], b[1]); } } g2.stroke(); };
    g2.lineJoin = g2.lineCap = 'round';
    stroke(4.5, 'rgba(0,0,0,.32)', () => true); stroke(1.8, 'rgba(255,255,255,.8)', i => i !== ed.sel); stroke(2.8, '#e8c95a', i => i === ed.sel);
    g2.fillStyle = 'rgba(255,255,255,.9)'; g2.strokeStyle = 'rgba(0,0,0,.4)'; g2.lineWidth = 1;
    for (const q of ed.path.ticks) { const p = at(q[0], q[1], q[2]); if (!p) continue; g2.beginPath(); g2.arc(p[0], p[1], 2, 0, Math.PI * 2); g2.fill(); g2.stroke(); }
    ed.marks = []; g2.textAlign = 'center'; g2.textBaseline = 'middle'; g2.font = '600 10px system-ui, sans-serif';
    ed.f.keys.forEach((k, i) => {
      const Y = k.y + (k.eye ?? 1.65), p = at(k.x, Y, k.z); if (!p) return; const cp = Math.cos(k.pitch), q = at(k.x - Math.sin(k.yaw) * cp * 4, Y + Math.sin(k.pitch) * 4, k.z - Math.cos(k.yaw) * cp * 4), sel = i === ed.sel, R = sel ? 10 : 8;
      if (q) { const dx = q[0] - p[0], dy = q[1] - p[1], L = Math.hypot(dx, dy); if (L > 1) { const s = Math.min(L, 30) / L, ex = p[0] + dx * s, ey = p[1] + dy * s, ux = dx / L, uy = dy / L;
        g2.strokeStyle = 'rgba(0,0,0,.35)'; g2.lineWidth = 4; g2.beginPath(); g2.moveTo(p[0], p[1]); g2.lineTo(ex, ey); g2.stroke();
        g2.strokeStyle = sel ? '#e8c95a' : '#fff'; g2.lineWidth = 2; g2.beginPath(); g2.moveTo(p[0], p[1]); g2.lineTo(ex, ey); g2.moveTo(ex - ux * 6 - uy * 4, ey - uy * 6 + ux * 4); g2.lineTo(ex, ey); g2.lineTo(ex - ux * 6 + uy * 4, ey - uy * 6 - ux * 4); g2.stroke(); } }
      g2.beginPath(); g2.arc(p[0], p[1], R, 0, Math.PI * 2); g2.fillStyle = sel ? '#e8c95a' : 'rgba(24,24,24,.6)'; g2.fill(); g2.lineWidth = 1.6; g2.strokeStyle = sel ? '#fff8e0' : '#fff'; g2.stroke();
      g2.fillStyle = sel ? '#1d1a10' : '#fff'; g2.fillText(String(i + 1), p[0], p[1] + 0.5); ed.marks.push([i, p[0], p[1]]);
    });
  }
  const nearest = (x, y) => { let b = null, bd = 22; for (const [i, X, Y] of ed.marks) { const d = Math.hypot(X - x, Y - y); if (d <= bd) { bd = d; b = i; } } return b; };
  // while a flight is edited the mouse is free: a drag on the land turns the view, and a click chooses the key frame under it
  let down = null;
  addEventListener('mousedown', e => { if (ed && !play && !film && e.button === 0 && e.target === o.canvas) down = { x: e.clientX, y: e.clientY, moved: false }; }, true);
  addEventListener('mousemove', e => {
    if (!ed || play || film) return;
    if (down && e.buttons & 1) { if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) down.moved = true; if (down.moved) o.look?.(e.movementX, e.movementY); }
    else if (e.target === o.canvas) o.canvas.style.cursor = nearest(e.clientX, e.clientY) !== null ? 'pointer' : '';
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
      else if (c === 'PageUp') { halt(e); goTo(ed.sel + 1); }
      else if (c === 'PageDown') { halt(e); goTo(ed.sel - 1); }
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
    if (f === 'key') key(); else if (f === 'end') finish(); else if (f === 'drop') finish(true); else if (f === 'stay') stay(); else if (f === 'pause') pause(); else if (f === 'stop') stop(); else if (f === 'cancel' && film) film.cancel = true;
    else if (f === 'prev') goTo(ed.sel - 1); else if (f === 'next') goTo(ed.sel + 1); else if (f === 'go') goTo(ed.sel); else if (f === 'swap') replace(); else if (f === 'del') remove(); else if (f === 'try') preview(); else if (f === 'done') quit(); });
  // while a flight plays, the pointer neither turns the view nor takes the mouse; a movement shows the buttons for a moment
  let shown = 0;
  for (const t of ['mousemove', 'pointermove', 'wheel', 'mousedown', 'pointerdown', 'mouseup', 'pointerup', 'click', 'touchstart', 'touchmove']) addEventListener(t, e => {
    if (!(play || film) || hud.contains(e.target)) return; e.stopImmediatePropagation(); if (t === 'wheel' || t === 'touchmove') e.preventDefault();
    if (play) { hud.classList.add('show'); clearTimeout(shown); shown = setTimeout(() => hud.classList.remove('show'), 2500); }
  }, { capture: true, passive: false });

  return { start, finish, step, stay, stop, plan, edit, paint,
    play: (f, pic) => { quit(); return playFlight(f, pic); }, film: (f, kind, pic) => { quit(); return filmOf(f, kind, pic); },
    get recording() { return !!rec; }, get playing() { return !!play; }, get exporting() { return !!film; }, get editing() { return !!ed; }, get editor() { return ed; }, get busy() { return busy(); }, get sky() { return !!(play?.sky || film); } };
}
