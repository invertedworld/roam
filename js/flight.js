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
        render(dt), loaded(), canvas, fixRes(on), onChange(busy) } */
import { clamp, lerp } from './util.js';
import { mp4Writer, gifWriter } from './video.js';

const wrap = (a, p) => ((a % p) + p * 1.5) % p - p / 2;   /* an angle or an hour as the nearest way round */
const GROUND = ['wet', 'soil', 'puddle', 'runoff', 'flood', 'silt', 'erode', 'snow', 'ice', 'frost', 'dew', 'low'];

// the timing of a flight: the time at each key frame, from the way and the turn between it and the one before
export function plan(keys) {
  const K = keys.map(k => ({ ...k, Y: k.y + (k.eye ?? 1.65), roll: k.roll || 0 }));
  for (let i = 1; i < K.length; i++) { K[i].yaw = K[i - 1].yaw + wrap(K[i].yaw - K[i - 1].yaw, Math.PI * 2); K[i].hour = K[i - 1].hour + wrap(K[i].hour - K[i - 1].hour, 24); }
  const T = [0];
  for (let i = 1; i < K.length; i++) {
    const a = K[i - 1], b = K[i], d = Math.hypot(b.x - a.x, b.Y - a.Y, b.z - a.z), turn = Math.abs(b.yaw - a.yaw) + Math.abs(b.pitch - a.pitch) + Math.abs(b.roll - a.roll);
    T.push(T[i - 1] + 2 + 1.1 * Math.sqrt(d) + 1.6 * turn + 0.35 * Math.abs(b.hour - a.hour) + (a.season !== b.season ? 3 : 0));
  }
  return { K, T, dur: T[T.length - 1] };
}
// a value along the curve through the key frames (Catmull-Rom, with the times between them uneven, still at either end)
function curve(P, f, t) {
  const { K, T } = P, n = K.length; let i = 0; while (i < n - 2 && t > T[i + 1]) i++;
  const h = T[i + 1] - T[i], s = clamp((t - T[i]) / h, 0, 1), m = j => j === 0 || j === n - 1 ? 0 : (f(K[j + 1]) - f(K[j - 1])) / (T[j + 1] - T[j - 1]);
  const s2 = s * s, s3 = s2 * s; return (2 * s3 - 3 * s2 + 1) * f(K[i]) + (s3 - 2 * s2 + s) * h * m(i) + (3 * s2 - 2 * s3) * f(K[i + 1]) + (s3 - s2) * h * m(i + 1);
}
const segment = (P, t) => { const { T } = P; let i = 0; while (i < T.length - 2 && t > T[i + 1]) i++; return [i, clamp((t - T[i]) / (T[i + 1] - T[i]), 0, 1)]; };

export function createFlight(o) {
  const me = o.me; let rec = null, play = null, film = null, saved = null;
  const css = document.createElement('style'); css.textContent = `
#flight{position:fixed;z-index:5;left:50%;top:14px;transform:translateX(-50%);display:flex;align-items:center;gap:8px;padding:6px 8px 6px 14px;background:var(--panel);border:1px solid var(--line);border-radius:4px;backdrop-filter:blur(8px);font-size:.92rem;white-space:nowrap}
#flight[hidden]{display:none}#flight .dot{width:9px;height:9px;border-radius:50%;background:#d8473a;box-shadow:0 0 0 3px rgba(216,71,58,.25);animation:flrec 1.6s ease-in-out infinite}
@keyframes flrec{50%{opacity:.35}}#flight b{font-weight:400;color:var(--dim);margin-right:4px}#flight .bar{width:160px;height:4px;background:rgba(255,255,255,.12);border-radius:2px;overflow:hidden}#flight .bar i{display:block;height:100%;width:0;background:var(--on,#c9b25a)}
#flight.play{top:auto;bottom:22px;opacity:0;transition:opacity .4s;pointer-events:none}#flight.play.show{opacity:1;pointer-events:auto}
#flight button{font:inherit;color:inherit;background:rgba(255,255,255,.07);border:1px solid var(--line);border-radius:3px;padding:4px 10px;min-height:30px;cursor:pointer}`;
  document.head.append(css);
  const hud = document.createElement('div'); hud.id = 'flight'; hud.hidden = true; hud.setAttribute('role', 'status'); document.body.append(hud);
  const show = html => { hud.innerHTML = html; hud.hidden = false; }, hide = () => { hud.hidden = true; hud.className = ''; hud.textContent = ''; };
  const count = () => { const n = rec.keys.length; hud.querySelector('b').textContent = n === 1 ? '1 key frame' : `${n} key frames`; };
  const busy = () => !!(rec || play || film), changed = () => o.onChange?.(busy());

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
    c.photo = { ...c.photo, flight: { v: 1, keys: r.keys, dur: plan(r.keys).dur } }; o.keep(c); o.note('Flight kept in the gallery');
  }

  /* ---------- the eye and the conditions at a moment of a flight ---------- */
  function pose(P, t) {
    const [i, s] = segment(P, t), a = P.K[i], b = P.K[i + 1], x = curve(P, k => k.x, t), z = curve(P, k => k.z, t), g = o.ground.heightAt(x, z);
    let Y = curve(P, k => k.Y, t); if (g !== null) Y = !a.fly && !b.fly ? g + lerp(a.Y - a.y, b.Y - b.y, s) : Math.max(Y, g + 0.9);   /* between two key frames on foot the eye keeps to the ground */
    Object.assign(me, { x, z, y: Y - me.eye, yaw: curve(P, k => k.yaw, t), pitch: curve(P, k => k.pitch, t), roll: curve(P, k => k.roll, t), vx: 0, vy: 0, vz: 0, fly: true, floor: false, zoom: 1 });
    o.setHour(((lerp(a.hour, b.hour, s) % 24) + 24) % 24);
    const w = o.weather, A = a.weather, B = b.weather; for (const k of new Set([...Object.keys(A.now), ...Object.keys(B.now)])) { const u = A.now[k] ?? B.now[k], v = B.now[k] ?? A.now[k]; if (typeof u === 'number' && typeof v === 'number') w.now[k] = lerp(u, v, s); }
    for (const k of GROUND) w[k] = lerp(A[k] ?? 0, B[k] ?? 0, s); w.dir = A.dir + wrap(B.dir - A.dir, Math.PI * 2) * s; const near = s < 0.5 ? A : B; w.manual = near.manual; w.kind = near.kind; w.end = 1e9;
    o.mixSeason(a.season, b.season, a.season === b.season ? 0 : s);
    return { i, s, moving: a.hour !== b.hour || a.season !== b.season || JSON.stringify(A.now) !== JSON.stringify(B.now) };
  }
  // where the flight began, as a place to arrive at
  const first = P => { const k = P.K[0]; return { ...k, y: k.Y - me.eye, hour: ((k.hour % 24) + 24) % 24, fly: true }; };

  /* ---------- playing ---------- */
  /* a flight recorded in another land is played (or filmed) there: the page is made again with that land's seed, and the flight begins once it is built */
  const foreign = (f, kind, pic) => f.keys[0].seed !== undefined && f.keys[0].seed !== o.place().seed && (o.away(f, kind, pic), true);
  async function playFlight(f, pic) {
    if (busy() || !f?.keys?.length || foreign(f, null, pic)) return; const P = plan(f.keys); saved = o.place(); play = { P, t: 0, ready: false, sky: false }; changed();
    show('<button data-f="stay">Stay here</button><button data-f="stop">Stop</button>'); hud.className = 'play';
    await o.arrive(first(P)); if (!play) return; pose(P, 0); play.ready = true;
  }
  function step(dt) {
    if (!play?.ready) return; play.t = Math.min(play.t + dt, play.P.dur); const r = pose(play.P, play.t); play.sky = r.moving;
    if (play.t >= play.P.dur) { play.end = (play.end || 0) + dt; if (play.end > 1.2) stop(); }
  }
  // Space: the flight ends where it is, flying, in the conditions of the moment, and with the season nearest
  function stay() {
    if (!play) return; const P = play.P, [i, s] = segment(P, play.t), k = s < 0.5 ? P.K[i] : P.K[i + 1]; play = null; hide(); o.setSeason(k.season); const w = o.weather; w.end = w.hours + 2; me.fly = true; changed(); o.took?.();
  }
  async function stop() { if (!play) return; play = null; hide(); changed(); if (saved) await o.arrive(saved); saved = null; }

  /* ---------- the film ---------- */
  async function filmOf(f, kind, pic) {
    if (busy() || !f?.keys?.length || foreign(f, kind, pic)) return; const P = plan(f.keys), fps = kind === 'gif' ? 10 : 30, N = Math.ceil(P.dur * fps) + 1; saved = o.place(); film = { cancel: false }; changed();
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

  /* ---------- keys, buttons and the pointer ---------- */
  const halt = e => { e.preventDefault(); e.stopImmediatePropagation(); };
  const typing = () => { const el = document.activeElement; return el && /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(el.tagName); };
  addEventListener('keydown', e => {
    if (film) { if (e.code === 'Escape') film.cancel = true; return halt(e); }
    if (play) { if (/^(Shift|Control|Alt|Meta)/.test(e.code)) return; halt(e); if (e.repeat) return; if (e.code === 'Space') stay(); else stop(); return; }
    if (e.metaKey || e.ctrlKey || e.altKey || typing()) return;
    if (e.code === 'KeyJ' && !e.repeat && o.calm()) { halt(e); return rec ? finish() : start(); }
    if (!rec || !o.calm()) return;
    if (e.code === 'Enter' || e.code === 'NumpadEnter') { halt(e); if (!e.repeat) key(); }
    else if (e.code === 'Escape') { halt(e); finish(); }
  }, true);
  hud.addEventListener('click', e => { const f = e.target.closest('[data-f]')?.dataset.f; if (!f) return; e.stopPropagation(); e.currentTarget.blur?.();
    if (f === 'key') key(); else if (f === 'end') finish(); else if (f === 'drop') finish(true); else if (f === 'stay') stay(); else if (f === 'stop') stop(); else if (f === 'cancel' && film) film.cancel = true; });
  // while a flight plays, the pointer neither turns the view nor takes the mouse; a movement shows the buttons for a moment
  let shown = 0;
  for (const t of ['mousemove', 'pointermove', 'wheel', 'mousedown', 'pointerdown', 'mouseup', 'pointerup', 'click', 'touchstart', 'touchmove']) addEventListener(t, e => {
    if (!(play || film) || hud.contains(e.target)) return; e.stopImmediatePropagation(); if (t === 'wheel' || t === 'touchmove') e.preventDefault();
    if (play) { hud.classList.add('show'); clearTimeout(shown); shown = setTimeout(() => hud.classList.remove('show'), 2500); }
  }, { capture: true, passive: false });

  return { start, finish, play: playFlight, film: filmOf, step, stay, stop, plan,
    get recording() { return !!rec; }, get playing() { return !!play; }, get exporting() { return !!film; }, get busy() { return busy(); }, get sky() { return !!(play?.sky || film); } };
}
