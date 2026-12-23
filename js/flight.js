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
        level() and setLevel(v) (how far the water is raised), water, sight and depth() (what can be seen of the path), shutter(), note(text), calm() (no panel or dialog over the land), allowed() (the land is ready),
        render(dt), loaded() (all that is seen has been made), firstFrame(stopped) (draws until the first frame of a film is whole), canvas, best(on) (every graphics setting at its highest, then as before), onChange(busy), away(flight, kind, picture, id) (to the land of a flight),
        camera, origin() ([ox, oz]), look(dx, dy) (turns the view), save(id, flight, picture) (an edited flight into the gallery) } */
import { clamp, lerp } from './util.js';
import { MOST } from './sight.js'; import { mp4Writer, gifWriter } from './video.js';

const wrap = (a, p) => ((a % p) + p * 1.5) % p - p / 2;   /* an angle or an hour as the nearest way round */
const GROUND = ['wet', 'soil', 'puddle', 'runoff', 'flood', 'silt', 'erode', 'snow', 'ice', 'frost', 'dew', 'low'];

/* The timing of a flight. The eye goes along the path at the velocity given by the speed lane, however the path bends and
   the view turns: a list of nodes, speeds, each [place, metres a second], through which the speed goes in a smooth curve
   on the lane's logarithmic scale, never beyond them, and before the first and after the last of which it is level. A lane with no nodes is
   level at 3 m/s. A place is the number of a key frame and the part of the way from it to the next, so that the nodes keep
   to the path when it is changed.

   All that happens in a flight goes by the way that has been covered: T is the way to each key frame in metres, and the
   view, the hour and the weather at a point of the way are the same whatever the speed there. A segment whose key frames
   are in one place, where only the view, the hour or the season changes, counts as a way of its own, which at 3 m/s takes a
   time that suits those changes; the eye comes to rest where such a segment begins and ends. The flight gathers pace from
   rest over its first moments and comes to rest over its last: E seconds are taken at either end, over which the pace rises
   (or falls) smoothly, so that the whole of it lasts D + E seconds */
const STILL = 1;   /* metres: a shorter segment is held in one place */
export const SLOW = 0.1, FAST = 50, EVEN = 3;
const change = (a, b) => 1.6 * (Math.abs(b.yaw - a.yaw) + Math.abs(b.pitch - a.pitch) + Math.abs(b.roll - a.roll)) + 0.35 * Math.abs(b.hour - a.hour) + (a.season !== b.season ? 3 : 0);
const speedOf = v => +clamp(v, SLOW, FAST).toPrecision(4), placeOf = p => +p.toFixed(5);
/* the lane of a flight made before there was one, from the speeds it had for the whole and for each segment */
function former(f, K, G) {
  let pace = f.pace, L = 0, t = 0; if (!pace) { G.forEach((g, i) => { if (!g.still) { L += g.L; t += 2 + 1.1 * Math.sqrt(g.L) + change(K[i], K[i + 1]); } }); pace = t ? L / t : EVEN; }
  const v = G.map((g, i) => speedOf((g.still ? EVEN : pace) * (f.speed || 1) * (K[i].speed || 1))), n = G.length;
  return v.every(w => Math.abs(w / v[0] - 1) < 0.01) ? [[0, v[0]], [n, v[0]]] : v.flatMap((w, i) => [[i ? i + 0.08 : 0, w], [i < n - 1 ? i + 0.92 : n, w]]);
}
export function plan(f) {
  const K = f.keys.map(k => ({ ...k, Y: k.y + (k.eye ?? 1.65), roll: k.roll || 0 })), n = K.length - 1;
  for (let i = 1; i <= n; i++) { K[i].yaw = K[i - 1].yaw + wrap(K[i].yaw - K[i - 1].yaw, Math.PI * 2); K[i].hour = K[i - 1].hour + wrap(K[i].hour - K[i - 1].hour, 24); }
  const way = shape(K), G = way.S, T = [0]; G.forEach((g, i) => { g.still = g.L < STILL; T.push(T[i] + (g.still ? EVEN * (2 + change(K[i], K[i + 1])) : g.L)); });
  const speeds = f.speeds || former(f, K, G), P = { K, T, speeds, ...way }; P.nodes = speeds.length ? speeds.map(([p, v]) => [wayTo(P, p), v]) : [[0, EVEN]];
  { const N = P.nodes, S = N.map(([u, v]) => [u, Math.log(v)]); P.fine = [N[0]]; for (let j = 1; j < N.length; j++) { const [a, v] = N[j - 1], [b, w] = N[j]; if (v !== w && b - a > 1e-6) for (let m = 1; m < 24; m++) { const u = a + (b - a) * m / 24; P.fine.push([u, Math.exp(eased(S, u))]); } P.fine.push(N[j]); } }   /* the curve as short pieces, along each of which the logarithm of the speed goes evenly, so that the time taken is known exactly */
  P.turns = {}; for (const k of TURNS) P.turns[k] = (f.turns?.[k] || []).map(([p, v]) => [wayTo(P, p), v]);
  /* the pieces of the way, on each of which the speed goes evenly, as a list of [way, time, length, speed at its start, bend, stop]: bend, how fast the logarithm of the speed
     changes along it. About a stop the speed falls as the root of the distance from it, and there the pieces are short ones of one speed each */
  const C = []; let time = 0; const add = (a, b) => { if (b - a < 1e-9) return; const v = speedAt(P, a), w = speedAt(P, b), k = Math.log(w / v) / (b - a), flat = Math.abs(k * (b - a)) < 1e-5; C.push([a, time, b - a, v, flat ? 0 : k]); time += flat ? (b - a) / v : (1 / v - 1 / w) / k; };
  for (let i = 0; i < n; i++) {
    const a = T[i], b = T[i + 1], rest = j => j > 0 && j < n && G[j - 1].still !== G[j].still, r0 = rest(i) ? Math.min((b - a) / 2, speedAt(P, a)) : 0, r1 = rest(i + 1) ? Math.min((b - a) / 2, speedAt(P, b)) : 0, M = 16;
    const slow = (r, x, sg) => { for (let m = 0; m < M; m++) { const q0 = (sg > 0 ? m : M - m) / M, q1 = (sg > 0 ? m + 1 : M - m - 1) / M, u0 = x + sg * r * q0 * q0, u1 = x + sg * r * q1 * q1, v = speedAt(P, (u0 + u1) / 2), c = v / (2 * r); C.push([u0, time, Math.abs(u1 - u0), v, 0, [x, sg, r, q0, sg * c]]); time += Math.abs(q1 - q0) / c; } };
    if (r0) slow(r0, a, 1); let at_ = a + r0; for (const [x] of P.fine) if (x > at_ && x < b - r1) { add(at_, x); at_ = x; } add(at_, b - r1); if (r1) slow(r1, b, -1);
  }
  const D = time, E = Math.min(2.5, D / 3); return Object.assign(P, { C, D, E, dur: D + E });
}
const wayTo = ({ T }, p) => { const n = T.length - 1, i = clamp(Math.floor(p), 0, n - 1); return lerp(T[i], T[i + 1], clamp(p - i, 0, 1)); }, placeAt = (P, u) => { const [i, s] = segment(P, u); return i + s; };
// the speed the lane gives at a point of the way
function speedAt({ fine: N }, u) { let j = 0, e = N.length; while (j < e) { const m = (j + e) >> 1; if (N[m][0] <= u) j = m + 1; else e = m; } if (!j) return N[0][1]; if (j === N.length) return N[j - 1][1]; const [a, v] = N[j - 1], [b, w] = N[j]; return v * Math.pow(w / v, (u - a) / Math.max(1e-9, b - a)); }
/* The pitch, roll and yaw lanes: each gives an angle in degrees that is added to the view of the key frames, up or to the right
   where it is above nought, by a smooth curve through its nodes that never goes beyond them, level before the first and after the last */
const TURNS = ['pitch', 'roll', 'yaw'], turnAt = (P, k, u) => eased(P.turns[k], u);
function eased(N, u) {
  const n = N.length - 1; if (n < 0) return 0; if (u <= N[0][0]) return N[0][1]; if (u >= N[n][0]) return N[n][1]; let i = 0; while (i < n - 1 && u > N[i + 1][0]) i++;
  const w = j => Math.max(1e-6, N[j + 1][0] - N[j][0]), g = j => (N[j + 1][1] - N[j][1]) / w(j), m = j => { if (j === 0 || j === n) return 0; const p = g(j - 1), q = g(j), a = w(j - 1), b = w(j); return p * q <= 0 ? 0 : Math.sign(p) * Math.min(Math.abs(p * b + q * a) / (a + b), 3 * Math.abs(p), 3 * Math.abs(q)); };
  const h = w(i), s = clamp((u - N[i][0]) / h, 0, 1), s2 = s * s, s3 = s2 * s; return (2 * s3 - 3 * s2 + 1) * N[i][1] + (s3 - 2 * s2 + s) * h * m(i) + (3 * s2 - 2 * s3) * N[i + 1][1] + (s3 - s2) * h * m(i + 1);
}
// a view with the angles of the lanes at a point of the way added to it, or (by = -1) taken from it again
const turned = (P, u, v, by = 1) => { const r = by * Math.PI / 180, pitch = v.pitch + turnAt(P, 'pitch', u) * r; return { pitch: by > 0 ? clamp(pitch, -1.55, 1.55) : pitch, roll: (v.roll || 0) - turnAt(P, 'roll', u) * r, yaw: v.yaw - turnAt(P, 'yaw', u) * r }; };
const viewAt = (P, u) => turned(P, u, { yaw: curve(P, k => k.yaw, u), pitch: curve(P, k => k.pitch, u), roll: curve(P, k => k.roll, u) });
// the way covered by a time, were there no gathering of pace at the start and the end
function covered({ C, T }, t) {
  let a = 0, b = C.length; while (b - a > 1) { const m = (a + b) >> 1; if (C[m][1] <= t) a = m; else b = m; } const [u, t0, L, v, k, stop] = C[a], q = t - t0;
  if (stop) { const [x, sg, r, q0, c] = stop, e = Math.max(0, q0 + c * q); return x + sg * r * e * e; }
  return Math.min(T[T.length - 1], u + clamp(k ? -Math.log(Math.max(1e-12, 1 - k * v * q)) / k : v * q, 0, L));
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
// the point of segment i at the fraction s of its length
function at(P, i, s) {
  const G = P.S[i], tab = G.tab; if (G.still) return bez(G.B, s * s * (3 - 2 * s)); const want = s * G.L;
  let a = 0, b = N; while (b - a > 1) { const m = (a + b) >> 1; if (tab[m] <= want) a = m; else b = m; }
  return bez(G.B, (a + clamp((want - tab[a]) / Math.max(1e-9, tab[b] - tab[a]), 0, 1)) / N);
}
/* the handles of key frame j, before and after it, in the world */
function handles(P, j) { const n = P.K.length, k = V(P.K[j]); return [j > 0 ? add(k, P.d[j], -P.c[j - 1] / 3) : null, j < n - 1 ? add(k, P.d[j], P.c[j] / 3) : null]; }
/* the way covered at a moment of the playing: the pace follows a smoothstep up from rest over the first E
   seconds and down to rest over the last, and is that of the lane between */
const S = x => x * x * x * (1 - x / 2);
function along(P, t) {
  const { D, E, dur } = P; t = clamp(t, 0, dur);
  return covered(P, t < E ? E * S(t / E) : t > dur - E ? D - E * S((dur - t) / E) : E / 2 + t - E);
}
/* a value along the curve through the key frames, for the turning of the view, with the ways between them uneven. The
   slope at each key frame is kept within three times that on either side, and is level where the value turns back, so
   that the view never swings past a key frame, however short the way on one side of it */
function curve(P, f, t) {
  const { K, T } = P, n = K.length; let i = 0; while (i < n - 2 && t > T[i + 1]) i++;
  const h = T[i + 1] - T[i], s = clamp((t - T[i]) / h, 0, 1), g = j => (f(K[j + 1]) - f(K[j])) / (T[j + 1] - T[j]), m = j => { if (j === 0) return g(0); if (j === n - 1) return g(n - 2); const p = g(j - 1), q = g(j), a = T[j] - T[j - 1], b = T[j + 1] - T[j]; return p * q <= 0 ? 0 : Math.sign(p) * Math.min(Math.abs(p * b + q * a) / (a + b), 3 * Math.abs(p), 3 * Math.abs(q)); };
  const s2 = s * s, s3 = s2 * s; return (2 * s3 - 3 * s2 + 1) * f(K[i]) + (s3 - 2 * s2 + s) * h * m(i) + (3 * s2 - 2 * s3) * f(K[i + 1]) + (s3 - s2) * h * m(i + 1);
}
// the moment of the playing at which the way u has been covered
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
#flight .sep{width:1px;align-self:stretch;background:var(--line);margin:0 2px}
#flight button[aria-pressed=true]{background:rgba(232,201,90,.24);border-color:rgba(232,201,90,.5)}
#flight.edit{z-index:6}#flight.edit b{margin:0;font-variant-numeric:tabular-nums}
#flightDock{--mapw:clamp(150px,24vmin,250px);--big:clamp(76px,13vh,170px);--small:clamp(20px,3.4vh,36px);--tlh:calc(92px + var(--big) + 3*var(--small))}#flightDock[hidden]{display:none}#flightDock .tl,#flightDock .map{position:fixed;z-index:5;bottom:16px;background:var(--panel);border:1px solid var(--line);border-radius:4px;backdrop-filter:blur(8px);box-sizing:border-box}
#flightDock .tl{left:16px;right:calc(var(--mapw) + 28px);height:var(--tlh);display:grid;grid-template-columns:8em minmax(0,1fr) 2.6em;align-items:center;gap:4px 8px;padding:4px 12px 8px;cursor:grab;touch-action:none;user-select:none;-webkit-user-select:none;font-size:.85rem;font-variant-numeric:tabular-nums;color:var(--dim)}#flightDock .tl .a{color:var(--fg,#eee)}#flightDock .tl[hidden]{display:none}#flightDock .tl.held{cursor:grabbing}#flightDock .tl .grip{grid-column:1/-1;height:100%;display:flex;align-items:center;justify-content:center}#flightDock .tl .grip::before{content:"";width:44px;height:4px;border-radius:2px;background:rgba(255,255,255,.28)}#flightDock .tl .grip:hover::before,#flightDock .tl.held .grip::before{background:rgba(255,255,255,.6)}
#flightDock .tl i{position:absolute;touch-action:none}#flightDock .tl [data-e=n],#flightDock .tl [data-e=s]{left:10px;right:10px;height:9px;cursor:ns-resize}#flightDock .tl [data-e=w],#flightDock .tl [data-e=e]{top:10px;bottom:10px;width:9px;cursor:ew-resize}#flightDock .tl [data-e*=n]{top:-6px}#flightDock .tl [data-e*=s]{bottom:-6px}#flightDock .tl [data-e*=w]{left:-6px}#flightDock .tl i[data-e$=e]{right:-6px}
#flightDock .tl [data-e=nw],#flightDock .tl [data-e=se]{width:18px;height:18px;cursor:nwse-resize}#flightDock .tl [data-e=ne],#flightDock .tl [data-e=sw]{width:18px;height:18px;cursor:nesw-resize}#flightDock .tl [data-e=se]::after{content:"";position:absolute;right:9px;bottom:9px;width:7px;height:7px;border:solid rgba(255,255,255,.4);border-width:0 2px 2px 0}
#flightDock .tl canvas{width:100%;min-width:0;min-height:0;height:100%;cursor:ew-resize;touch-action:none}#flightDock .tl .b{text-align:right}#flightDock .tl .v{grid-column:1;display:flex;justify-content:space-between;align-items:center;gap:6px;height:100%;min-width:0;padding:0 6px;font:inherit;color:inherit;white-space:nowrap;background:none;border:0;border-left:2px solid transparent;cursor:pointer}#flightDock .tl .v[aria-pressed=true]{border-left-color:#e8c95a;color:var(--fg,#eee)}#flightDock .tl .v output{color:var(--fg,#eee)}#flightDock .tl canvas.lane{cursor:pointer}#flightDock .tl canvas.lane.open{cursor:default}
#flightDock .map{z-index:4;right:16px;width:var(--mapw);height:var(--mapw);overflow:hidden}#flightDock .map canvas{display:block;width:100%;height:100%;cursor:crosshair;touch-action:none}@media(max-width:640px){#flightDock .tl{right:16px}#flightDock:not(.free) .map{bottom:calc(var(--tlh) + 28px)}}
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
    r.speeds = []; const P = plan(r); c.photo = { ...c.photo, flight: { v: 1, keys: r.keys, speeds: [], dur: P.dur } }; o.keep(c); o.note('Flight kept in the gallery');
  }

  /* ---------- the eye and the conditions at a moment of a flight ---------- */
  /* where the eye is at a point u of the way. Between two key frames made on foot it keeps to the ground, or to the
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
    o.halt(); Object.assign(me, { x, z, y: Y - 1.65, eye: 1.65, swim: false, crouch: false, ...viewAt(P, u), vx: 0, vy: 0, vz: 0, fly: true, floor: false, zoom: 1 });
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
        pose(P, f / fps); if (f) o.render(1 / fps); else await o.firstFrame(() => film.cancel);
        for (let n = 0; f && !o.loaded() && n < 250 && !film.cancel; n++) { await new Promise(r => setTimeout(r, 40)); o.render(0); }   /* the land about each frame is made before it is kept */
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
     here in its place, I puts a new one from here after it, or before it if it is the first (Shift+I before any, or at the playhead when that lies between
     two), Delete takes it out, the handles of the chosen one bend the path through it (with Shift, up or down; a double-click
     gives them up), and Page Up and Page Down go to the next and the one before. Space plays the flight from
     the playhead and pauses it. Each change is kept in the gallery at once. The speed along the way, and angles added to the
     pitch, roll and yaw of the view, are set on lanes beneath the timeline, with nodes as in the automation of a sequencer.

     Below lie a timeline, coloured with the sky of each moment of the flight, whose playhead may be dragged through it,
     and a map of the whole journey seen from above, drawn from the heights of the land with its contours, on which a key
     frame may be chosen, or the path followed with the pointer */
  const view = document.createElement('canvas'); view.id = 'flightPaths'; view.hidden = true; document.body.append(view); const g2 = view.getContext('2d');
  const dock = document.createElement('div'); dock.id = 'flightDock'; dock.hidden = true; document.body.append(dock);
  dock.innerHTML = `<div class="tl"><div class="grip"></div>${['n', 's', 'w', 'e', 'nw', 'ne', 'sw', 'se'].map(e => `<i data-e="${e}"></i>`).join('')}<span class="a"></span><canvas aria-label="Timeline"></canvas><span class="b"></span></div><div class="map"><canvas aria-label="Map of the flight"></canvas></div>`;
  const tlc = dock.querySelector('.tl canvas'), mapc = dock.querySelector('.map canvas'), tlA = dock.querySelector('.tl .a'), tlB = dock.querySelector('.tl .b');
  const rate = v => (v < 10 ? v.toFixed(v < 1 ? 2 : 1) : v.toFixed(0)) + ' m/s';
  async function edit(f, pic, id) {
    if (rec || play || film || !f?.keys?.length) return; if (ed) quit(); if (foreign(f, 'edit', pic, id)) return;
    const { speed: _s, pace: _p, ...rest } = f; ed = { f: { ...rest, keys: f.keys.map(({ speed, ...k }) => k), speeds: plan(f).speeds.map(q => [...q]), turns: Object.fromEntries(TURNS.map(k => [k, (f.turns?.[k] || []).map(q => [...q])])) }, id, sel: 0, picked: new Set(), range: null, onLane: false, win: [0, 1], was: -1, pinch: false, t: null, P: null, path: null, marks: [], stale: false, age: 0, map: null, born: new WeakMap(), undo: [], redo: [], last: '' };
    replan(); ed.last = JSON.stringify(ed.f); showEdit(); changed(); document.exitPointerLock?.(); await goTo(0);
  }
  function replan() { ed.P = plan(ed.f); ed.f.dur = ed.P.dur; ed.path = null; ed.t = null; ed.map = null; }
  /* Undo and redo: the flight as it was before each edit, a hundred of them at most, from the beginning of the editing. An
     edit is recorded when it is finished, so that a drag is one step; until then there is nothing to undo */
  function record() { if (!ed) return; const now = JSON.stringify(ed.f); if (now === ed.last) return; ed.undo.push(ed.last); if (ed.undo.length > 100) ed.undo.shift(); ed.redo.length = 0; ed.last = now; sync(); }
  function back(from, to) {
    if (!ed || film || play || !from.length || JSON.stringify(ed.f) !== ed.last) return; const was = ed.f, f = JSON.parse(from[from.length - 1]), same = (a, b) => JSON.stringify(a) === JSON.stringify(b); to.push(ed.last); ed.last = from.pop(); ed.picked.clear(); ed.over = null;
    if (!same(was.keys[0], f.keys[0])) ed.stale = true; const n = f.keys.length;
    if (n !== was.keys.length) { let i = 0; while (i < n - 1 && same(was.keys[i], f.keys[i])) i++; ed.f = f; ed.sel = i; ed.onLane = false; replan(); } else { ed.f = f; f.keys.forEach((k, i) => { if (!same(k, was.keys[i])) { ed.sel = i; ed.t = null; ed.onLane = false; } }); reshape(); ed.map = null; }
    if (!same(was.turns, f.turns)) { scrub(along(ed.P, head()), 1e-6); settle(); } sync(); save();
  }
  function save(poster) { record(); if (ed && ed.id != null) o.save?.(ed.id, JSON.parse(JSON.stringify(ed.f)), poster); }
  function showEdit() {
    show(`<button data-f="prev" title="Previous key frame (Page Down)" aria-label="Previous key frame">‹</button><span class="n"></span><button data-f="next" title="Next key frame (Page Up)" aria-label="Next key frame">›</button><i class="sep"></i>`
      + `<button data-f="go" title="Go to the key frame">Go to</button><button data-f="swap" title="Replace the key frame with the view from here (Enter)">Replace</button><button data-f="ins" title="Insert a key frame from the view here: before the first when the playhead is on it, otherwise after the one at or before the playhead (I); before the chosen one (Shift+I)">Insert</button><button data-f="del" title="Delete the key frame (Delete)">Delete</button><i class="sep"></i><button data-f="undo" title="Undo (⌘Z or Ctrl Z)">Undo</button><button data-f="redo" title="Redo (⇧⌘Z or Ctrl Y)">Redo</button><i class="sep"></i>`
      + `<b title="The length of the flight"></b><i class="sep"></i>`
      + `<button data-f="panel" title="Show or hide the timeline">Timeline</button><button data-f="try" title="Play or pause the flight (Space)">Play</button><button data-f="done" title="Finish editing (Escape)">Done</button>`);
    hud.className = 'edit'; sync(); seated();
  }
  // the playhead: the moment of the playing, the chosen key frame's when it is at one
  const head = () => play?.back ? play.t : ed.t ?? moment(ed.P, ed.P.T[Math.min(ed.sel, ed.P.T.length - 1)]);
  function sync() {
    if (!ed || film || hud.className !== 'edit') return; const n = ed.f.keys.length, q = s => hud.querySelector(s);
    if (play) { if (!play.back) return; const [i] = segment(play.P, along(play.P, play.t)); q('.n').textContent = `Between ${i + 1} and ${i + 2}`; q('[data-f=try]').textContent = 'Pause'; return; }
    const i = ed.sel, mid = ed.t != null;
    q('.n').textContent = mid ? `Between ${i + 1} and ${i + 2}` : `Key frame ${i + 1} of ${n}`; q('[data-f=prev]').disabled = i === 0 && !mid; q('[data-f=next]').disabled = i === n - 1;
    q('[data-f=del]').disabled = n <= 2 || mid; q('[data-f=swap]').disabled = mid; q('[data-f=try]').textContent = 'Play'; q('[data-f=undo]').disabled = !ed.undo.length; q('[data-f=redo]').disabled = !ed.redo.length;
    q('b').textContent = mmss(ed.P.dur);
  }
  async function goTo(i) {
    if (!ed || i < 0 || i >= ed.f.keys.length) return; ed.sel = i; ed.t = null; ed.onLane = false; ed.picked.clear(); sync(); const k = ed.f.keys[i];
    await o.arrive({ ...k, ...turned(ed.P, ed.P.T[i], k) });
    if (ed && ed.stale && ed.f.keys[0] === k) { ed.stale = false; const c = await o.capture().catch(() => null); if (c) save(c); }   /* the first key frame was deleted: the picture of the flight is taken again here */
  }
  const prev = () => ed.t != null ? goTo(ed.sel) : goTo(ed.sel - 1), next = () => goTo(ed.sel + 1);
  function replace() {
    if (!ed || ed.t != null) return; const i = ed.sel, k = ed.f.keys[i] = here();
    ed.born.set(k, performance.now()); unturn(i); sync(); o.shutter?.(); o.note(`Key frame ${i + 1} replaced`);
    record(); if (i === 0) { ed.stale = false; o.capture().then(c => save(c), () => save()); } else save();
  }
  // a new key frame from the view here: at the playhead when it lies between two, otherwise after the chosen one (or before it)
  function insert(before) {
    if (!ed) return; if (ed.t == null && ed.sel === 0) before = true;   /* at the very first key frame the new one goes before it */ const at = ed.t != null ? segment(ed.P, along(ed.P, ed.t))[0] + 1 : before ? ed.sel : ed.sel + 1, part = ed.t != null ? segment(ed.P, along(ed.P, ed.t))[1] : 0.5;
    const k = here(), i = at - 1;   /* the nodes of a divided segment go to its two halves */
    move(p => p <= i || at === ed.f.keys.length ? p : p >= at ? p + 1 : p - i < part ? i + (p - i) / part : at + (p - i - part) / (1 - part)); ed.f.keys.splice(at, 0, k); ed.born.set(k, performance.now()); ed.sel = at; unturn(at); sync(); o.shutter?.(); o.note(`Key frame ${at + 1} inserted`);
    record(); if (at === 0) { ed.stale = false; o.capture().then(c => save(c), () => save()); } else save();
  }
  function remove() {
    if (!ed || ed.t != null) return; const n = ed.f.keys.length; if (n <= 2) return o.note('A flight needs two key frames');
    const i = ed.sel, T = ed.P.T, a = i && i < n - 1 ? (T[i] - T[i - 1]) / (T[i + 1] - T[i - 1]) : 0;
    move(p => i === n - 1 ? Math.min(p, n - 2) : p <= i - 1 ? p : p >= i + 1 ? p - 1 : !i ? 0 : p < i ? i - 1 + (p - i + 1) * a : i - 1 + a + (p - i) * (1 - a)); ed.f.keys.splice(i, 1); if (i === 0) ed.stale = true; ed.sel = Math.min(i, n - 2); replan(); sync(); save(); o.note(`Key frame ${i + 1} deleted`);
  }
  /* the view kept as key frame i was seen with the angles of the lanes in it: they are taken from it, so that it is seen the same again */
  function unturn(i) { ed.onLane = false; replan(); Object.assign(ed.f.keys[i], turned(ed.P, ed.P.T[i], ed.f.keys[i], -1)); replan(); }
  /* the nodes of the lanes put elsewhere as key frames come and go; of those that fall together at the start the last is kept, and at the end the first */
  function move(to) { ed.picked.clear(); for (const l of LANES) { const out = []; for (const [p, v] of l.get()) { const q = placeOf(to(p)), last = out[out.length - 1]; if (last && q - last[0] < 1e-4) { if (q < 1e-4) last[1] = v; continue; } out.push([q, v]); } l.set(out); } }
  /* a handle of the chosen key frame put at the point q, the other turning with it; reset, its own handles are given up */
  function bend(j, which, q) {
    const P = ed.P, n = P.K.length, k = V(P.K[j]), off = sub(q, k), d = which ? off.map(v => v * 3 / P.c[j]) : off.map(v => -v * 3 / P.c[j - 1]), ho = j < n - 1 ? P.c[j] : P.c[j - 1];
    ed.f.keys[j].hand = d.map(v => Math.round(v * ho / 3 * 100) / 100); reshape();
  }
  function unbend(j) { if (!ed.f.keys[j]?.hand) return; delete ed.f.keys[j].hand; reshape(); save(); o.note(`The path through key frame ${j + 1} follows itself again`); }
  function reshape() { const p = ed.t == null ? null : placeAt(ed.P, along(ed.P, ed.t)); ed.P = plan(ed.f); ed.f.dur = ed.P.dur; ed.path = null; ed.t = p === null ? null : moment(ed.P, wayTo(ed.P, p)); }   /* the playhead stays at its place on the path */
  const bendable = () => ed && !play && !film && ed.t == null;
  function quit() { if (!ed) return; ed = null; hide(); view.hidden = true; dock.hidden = true; o.canvas.style.cursor = ''; changed(); }
  function preview() { if (!ed || play) return; if (head() >= ed.P.dur - 0.05) { ed.sel = 0; ed.t = null; } playFlight(ed.f, null, true); }   /* from its end the flight is played again from the beginning */

  /* scrubbing: the eye is put at a moment of the flight, in its conditions; near a key frame's moment it holds to that key frame */
  function scrub(u, snap) {
    if (!ed) return; const P = ed.P, end = P.T[P.T.length - 1]; u = clamp(u, 0, end); let k = null;
    for (let i = 0; i < P.K.length; i++) if (Math.abs(P.T[i] - u) <= snap) { u = P.T[i]; k = i; break; }
    const t = moment(P, u); if (k !== null) { ed.sel = k; ed.t = null; } else { ed.sel = segment(P, u)[0]; ed.t = t; }
    pose(P, t); ed.scrubbed = true; sync();
  }
  function settle() {   /* as at a pause: the weather goes on from that of the moment, and the season is the nearest */
    if (!ed?.scrubbed) return; ed.scrubbed = false; const P = ed.P, [i, s] = segment(P, along(P, head())), k = s < 0.5 ? P.K[i] : P.K[i + 1];
    o.setSeason(k.season); const w = o.weather; w.end = w.hours + 2; me.fly = true;
  }

  const fit = c => { const r = devicePixelRatio || 1, b = c.getBoundingClientRect(), w = Math.max(1, Math.round(b.width * r)), h = Math.max(1, Math.round(b.height * r)); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } const g = c.getContext('2d'); g.setTransform(r, 0, 0, r, 0, 0); return [g, b.width, b.height]; };
  function trace() {   /* the path through the air, with the way to each point; made again now and then, as the ground beneath it is made */
    if (ed.path && ++ed.age <= 30) return; const P = ed.P, n = P.K.length, line = [], ticks = []; ed.age = 0;
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < 40; j++) { const u = P.T[i] + (P.T[i + 1] - P.T[i]) * j / 40, p = spot(P, u); line.push([p.x, p.Y, p.z, i, u]); }
    const e = spot(P, P.T[n - 1]); line.push([e.x, e.Y, e.z, n - 2, P.T[n - 1]]);
    for (let t = 1; t < P.dur - 0.5; t++) { const p = spot(P, along(P, t)); ticks.push([p.x, p.Y, p.z, (p.i + p.s) * 40]); }
    ed.path = { line, ticks };
  }
  // the motes: one every two seconds of the playing, each where the eye would be that long after the last, or with most given only every so many of them, so that a long flight has no more than that
  const motes = (most = Infinity) => { const P = ed.P, c = performance.now() / 1000, out = []; const n = Math.ceil(P.dur / 2), by = Math.max(1, Math.ceil(n / most)); for (let k = 0; k < n; k += by) { const t = (c + k * 2) % P.dur, u = along(P, t); const [i, s] = segment(P, u); out.push([...at(P, i, s), Math.min(1, t / 0.8, (P.dur - t) / 0.8), (i + s) * 40]); } return out; };
  /* a glow is one small picture, made once: Safari takes long over a gradient made afresh for each */
  const spark = document.createElement('canvas'); spark.width = spark.height = 64; { const g = spark.getContext('2d'), G = g.createRadialGradient(32, 32, 0, 32, 32, 32); G.addColorStop(0, 'rgba(255,244,200,1)'); G.addColorStop(0.3, 'rgba(240,200,90,.55)'); G.addColorStop(1, 'rgba(240,200,90,0)'); g.fillStyle = G; g.fillRect(0, 0, 64, 64); }
  const glow = (g, x, y, r, a) => { const was = g.globalAlpha; g.globalAlpha = was * clamp(a, 0, 1); g.drawImage(spark, x - r * 3, y - r * 3, r * 6, r * 6); g.globalAlpha = was; };
  const knob = (g, p, q, own) => { g.setLineDash([5, 4]); g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.4)'; g.beginPath(); g.moveTo(p[0], p[1]); g.lineTo(q[0], q[1]); g.stroke(); g.lineWidth = 1.4; g.strokeStyle = '#fff3c4'; g.stroke(); g.setLineDash([]);
    g.beginPath(); g.moveTo(q[0], q[1] - 6); g.lineTo(q[0] + 6, q[1]); g.lineTo(q[0], q[1] + 6); g.lineTo(q[0] - 6, q[1]); g.closePath(); g.fillStyle = own ? '#e8c95a' : '#fff'; g.fill(); g.lineWidth = 1.2; g.strokeStyle = 'rgba(0,0,0,.55)'; g.stroke(); };
  const pulse = (g, k, x, y) => { const b = ed.born.get(k); if (!b) return; const a = (performance.now() - b) / 900; if (a >= 1) return; g.strokeStyle = `rgba(232,201,90,${1 - a})`; g.lineWidth = 2.5 * (1 - a) + 0.5; g.beginPath(); g.arc(x, y, 9 + a * 34, 0, Math.PI * 2); g.stroke(); };

  // the colour of the sky at a point of the way: night, the glow of the sun about the horizon, day, and grey under cloud
  function skyAt(u) {
    const P = ed.P, [i, s] = segment(P, u), a = P.K[i], b = P.K[i + 1], h = lerp(a.hour, b.hour, s), cov = lerp(a.weather?.now?.cover ?? 0.3, b.weather?.now?.cover ?? 0.3, s);
    const e = Math.cos((h - 13) / 24 * Math.PI * 2), day = clamp((e + 0.12) / 0.4, 0, 1), dusk = Math.exp(-(((e + 0.02) / 0.13) ** 2)), mix = (p, q, f) => p.map((v, j) => v + (q[j] - v) * f);
    let c = mix([22, 32, 62], [118, 168, 222], day); c = mix(c, [236, 150, 84], dusk * 0.8); c = mix(c, mix([52, 56, 66], [168, 174, 180], day), clamp(cov - 0.35, 0, 0.6) * 1.2);
    return `rgb(${c.map(Math.round).join(',')})`;
  }
  /* the part of the way that the timeline and the lanes show, as fractions of the whole: [where it begins, how much of it]. A
     pinch on them brings the two fingers' places under the fingers again, or zooms about the pointer on a trackpad; a sideways
     scroll moves along; and the playhead is kept in sight as it moves */
  const pad = 10, wayX = (u, W) => pad + (u / ed.P.T[ed.P.T.length - 1] - ed.win[0]) / ed.win[1] * (W - 2 * pad), wayU = (x, W) => clamp(ed.win[0] + clamp((x - pad) / (W - 2 * pad), 0, 1) * ed.win[1], 0, 1) * ed.P.T[ed.P.T.length - 1];
  const frame = (a, w) => { w = clamp(w, Math.min(1, 4 / ed.P.T[ed.P.T.length - 1]), 1); ed.win = [clamp(a, 0, 1 - w), w]; }, inside = (g, W, H, m = 0) => { g.beginPath(); g.rect(pad - m, 0, W - 2 * pad + 2 * m, H); g.clip(); };
  const zoomAt = (x, W, k) => { const q = clamp((x - pad) / (W - 2 * pad), 0, 1), [a, w] = ed.win, n = clamp(w / k, Math.min(1, 4 / ed.P.T[ed.P.T.length - 1]), 1); frame(a + q * (w - n), n); };
  function follow(f) { if (ed.was === f) return; const first = ed.was < 0; ed.was = f; const [a, w] = ed.win; if (first || w === 1 || ed.drag != null || (f >= a && f <= a + w)) return; frame(play ? f - w * 0.05 : f - w / 2, w); }
  function timeline() {
    const [g, W, H] = fit(tlc), P = ed.P, end = P.T[P.T.length - 1], X = u => wayX(u, W), y = H / 2 + 5, t = head(), u = along(P, t); follow(u / end); g.clearRect(0, 0, W, H); g.save(); inside(g, W, H, 7);
    const G = g.createLinearGradient(pad, 0, W - pad, 0); for (let j = 0; j <= 40; j++) G.addColorStop(j / 40, skyAt(end * Math.min(1, ed.win[0] + ed.win[1] * j / 40)));
    g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.roundRect(pad - 1, y - 5, W - 2 * pad + 2, 10, 5); g.fill(); g.fillStyle = G; g.beginPath(); g.roundRect(pad, y - 4, W - 2 * pad, 8, 4); g.fill();
    g.fillStyle = 'rgba(255,255,255,.35)'; { let last = -9; for (let s = 5; s < P.dur; s += 5) { const x = Math.round(X(along(P, s))); if (x > W) break; if (x < 0 || (x - last < 3 && s % 30)) continue; last = x; g.fillRect(x, y + 7, 1, s % 30 ? 3 : 5); } }   /* a mark at every fifth second, the closer together the slower the flight */
    if (!play && ed.sel < P.K.length - 1) { g.fillStyle = '#e8c95a'; g.fillRect(X(P.T[ed.sel]), y + 6, X(P.T[ed.sel + 1]) - X(P.T[ed.sel]), 2); }
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '600 10px system-ui, sans-serif'; let last = -1e9; ed.ticks = [];
    for (let i = 0; i < P.K.length; i++) {
      const x = X(P.T[i]), sel = !play && ed.t == null && i === ed.sel; ed.ticks.push([i, x]); g.beginPath(); g.moveTo(x, y - 6); g.lineTo(x + 5, y); g.lineTo(x, y + 6); g.lineTo(x - 5, y); g.closePath();
      g.fillStyle = sel ? '#e8c95a' : 'rgba(24,24,24,.75)'; g.fill(); g.lineWidth = 1.2; g.strokeStyle = sel ? '#fff8e0' : '#fff'; g.stroke();
      if (x - last >= 15 || sel) { g.fillStyle = sel ? '#e8c95a' : 'rgba(255,255,255,.85)'; g.fillText(String(i + 1), x, y - 14); last = x; }
    }
    const x = X(u); g.strokeStyle = 'rgba(0,0,0,.45)'; g.lineWidth = 4; g.beginPath(); g.moveTo(x, 3); g.lineTo(x, H - 3); g.stroke(); g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke();
    glow(g, x, y, 3, play ? 0.9 : 0.6); g.restore(); if (ed.win[1] < 1) { const w = W - 2 * pad; g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(pad, H - 2, w, 2); g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(pad + ed.win[0] * w, H - 2, Math.max(4, ed.win[1] * w), 2); }   /* the part shown, when it is not the whole */
    tlA.textContent = mmss(t); tlB.textContent = mmss(P.dur);
  }

  /* The lanes, beneath the timeline and to the same scale: the way along the path from left to right, and upward the speed,
     from 0.1 to 50 m/s on a logarithmic scale, or an angle added to the pitch, the roll or the yaw of the view. One lane at
     a time is open, and is edited; a press on another opens that. A node is dragged up and down and from side to side,
     between those on either side of it, with Shift from side to side only and with Control up and down only, and holds to the
     lane's middle value unless Option is down; the line
     between two nodes is dragged up and down with the node at each end of it, the rest staying as it is, and an empty lane is
     dragged as a whole, a node being made at its start and its end; a double click makes a node,
     or takes away the one beneath it. A click on a node picks it, and a drag over the lane away from the line picks all
     within its range (with Shift, besides those picked already); the nodes picked are dragged together, and Backspace takes
     them away. While an angle is changed the view is that at the node, or at the playhead */
  const deg = (a, b) => v => { const d = Math.round(Math.abs(v)); return d ? `${d}° ${v > 0 ? a : b}` : '0°'; }, turnLane = (key, name, max, a, b) => ({ key, name, mid: 0, marks: [max, max / 2, 0, -max / 2, -max], tags: [[max, 1], [0, 1], [-max, -1]], text: deg(a, b), up: v => (v / max + 1) / 2, down: n => Math.round((n * 2 - 1) * max * 10) / 10, get: () => ed.f.turns[key], set: q => { ed.f.turns[key] = q; }, at: (P, u) => turnAt(P, key, u) });
  const LANES = [{ key: 'speed', name: 'Speed', mid: EVEN, marks: [50, 10, 3, 1, 0.1], tags: [[50, 1], [10, 1], [1, -1], [0.1, -1]], text: rate, tag: String, up: v => Math.log(v / SLOW) / Math.log(FAST / SLOW), down: n => speedOf(SLOW * Math.pow(FAST / SLOW, n)), get: () => ed.f.speeds, set: q => { ed.f.speeds = q; }, at: speedAt },
    turnLane('pitch', 'Pitch', 90, 'up', 'down'), turnLane('roll', 'Roll', 180, 'right', 'left'), turnLane('yaw', 'Yaw', 180, 'right', 'left')];
  const tl = dock.querySelector('.tl'); let open = LANES[0], tap = null;
  const show1 = l => { open = l; tl.style.gridTemplateRows = '12px 46px ' + LANES.map(q => q === l ? 'minmax(60px,3.8fr)' : 'minmax(16px,1fr)').join(' '); for (const q of LANES) { q.label.setAttribute('aria-pressed', q === l); q.cv.classList.toggle('open', q === l); q.cv.style.cursor = ''; } if (ed) { ed.over = ed.drag = ed.range = null; ed.picked.clear(); } };
  const geom = l => { const b = l.cv.getBoundingClientRect(), top = l === open ? 9 : 5, H = b.height - 2 * top; return { b, H, X: u => wayX(u, b.width), U: x => wayU(x, b.width), Y: v => top + (1 - l.up(v)) * H, N: y => clamp(1 - (y - top) / H, 0, 1) }; };
  const nodeAt = (x, y, near = 10) => { const { X, Y } = geom(open), Q = open.get(); let b = -1; for (let i = 0; i < Q.length; i++) { const d = Math.hypot(X(wayTo(ed.P, Q[i][0])) - x, Y(Q[i][1]) - y); if (d <= near) { near = d; b = i; } } return b; };
  const onLine = (x, y, near = 8) => { const { U, Y } = geom(open); return Math.abs(Y(open.at(ed.P, U(x))) - y) <= near; };
  // the part of the line at u along the way: the numbers of the nodes before and after it, of which there is but one beyond the first or the last
  const part = u => { const Q = open.get(); if (!Q.length) return [0, 1]; let b = Q.findIndex(q => wayTo(ed.P, q[0]) > u); if (b < 0) b = Q.length; return [b - 1, b].filter(j => j >= 0 && j < Q.length); };
  // the nodes picked are taken away; without any, once a lane has been worked on, nothing else is deleted until a key frame is chosen
  function unpick() { if (!ed.picked.size) return ed.onLane; const l = open; l.set(l.get().filter((q, i) => !ed.picked.has(i))); ed.picked.clear(); ed.over = null; reshape(); if (l.key !== 'speed') { scrub(along(ed.P, head()), 1e-6); settle(); } sync(); save(); return true; }
  function paintLane(l) {
    const [g, W, H] = fit(l.cv), { X, Y } = geom(l), P = ed.P, big = l === open, Q = l.get(), end = P.T[P.T.length - 1], hot = big ? ed.drag ?? ed.over ?? null : null, now = along(P, head()); g.clearRect(0, 0, W, H); g.fillStyle = big ? 'rgba(0,0,0,.28)' : 'rgba(0,0,0,.18)'; g.beginPath(); g.roundRect(pad - 1, 1, W - 2 * pad + 2, H - 2, 3); g.fill(); g.save(); inside(g, W, H, 6);
    for (const v of big ? l.marks : [l.mid]) { g.fillStyle = v === l.mid ? 'rgba(255,255,255,.2)' : 'rgba(255,255,255,.08)'; g.fillRect(pad, Math.round(Y(v)), W - 2 * pad, 1); } g.fillStyle = 'rgba(255,255,255,.14)'; for (const u of P.T) g.fillRect(Math.round(X(u)), 2, 1, H - 4);
    if (big) { g.font = '10px system-ui, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(255,255,255,.42)'; const T = l.tags.map(([v, d]) => [v, Y(v) + (d > 0 ? 7 : -6)]), z = T[T.length - 1][1]; let was = -99; T.forEach(([v, y], j) => { if (j < T.length - 1 && (y - was < 11 || (j && z - y < 11))) return; was = y; g.fillText((l.tag || l.text)(v), pad + 4, y); }); }
    if (big && ed.range) { const [a, b] = ed.range, x = clamp(Math.min(a, b), pad, W - pad), w = clamp(Math.max(a, b), pad, W - pad) - x; g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(x, 2, w, H - 4); g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(x, 2, 1, H - 4); g.fillRect(x + w - 1, 2, 1, H - 4); }
    const pts = []; if (Q.length < 2) { const N = Q.length ? Q.map(([p, v]) => [wayTo(P, p), v]) : [[0, l.mid]]; pts.push([0, N[0][1]], ...N, [end, N[N.length - 1][1]]); } else { const us = Q.map(q => wayTo(P, q[0])), n = Math.ceil(W / 4); for (let i = 0; i <= n; i++) us.push(end * Math.min(1, ed.win[0] + ed.win[1] * i / n)); us.sort((a, b) => a - b); for (const u of us) pts.push([u, l.at(P, u)]); }
    const line = () => { g.beginPath(); pts.forEach(([u, v], i) => i ? g.lineTo(X(u), Y(v)) : g.moveTo(X(u), Y(v))); }, base = l.key === 'speed' ? H - 2 : Y(0); line(); g.lineTo(X(end), base); g.lineTo(X(0), base); g.closePath(); g.fillStyle = 'rgba(232,201,90,.16)'; g.fill();
    line(); g.lineJoin = 'round'; g.lineWidth = big ? 1.8 : 1.3; g.strokeStyle = big ? '#e8c95a' : 'rgba(232,201,90,.75)'; g.stroke();
    if (Array.isArray(hot)) { const a = hot[0], b = hot[hot.length - 1], one = a === b, x0 = Q[a] && !(one && a === 0) ? X(wayTo(P, Q[a][0])) : -9, x1 = Q[b] && !(one && a > 0) ? X(wayTo(P, Q[b][0])) : W + 9; g.save(); g.beginPath(); g.rect(x0, 0, Math.max(0, x1 - x0), H); g.clip(); line(); g.lineWidth = 3; g.strokeStyle = '#fff1b8'; g.stroke(); g.restore(); }   /* the part of the line under the pointer */
    Q.forEach(([p, v], i) => { const x = X(wayTo(P, p)), y = Y(v), on = big && ed.picked.has(i); g.beginPath(); g.arc(x, y, !big ? 2 : i === hot || on ? 5.5 : 4, 0, Math.PI * 2); g.fillStyle = on ? '#fff' : i === hot ? '#fff8e0' : '#e8c95a'; g.fill(); if (big) { g.lineWidth = on ? 2.2 : 1.2; g.strokeStyle = on ? '#d8473a' : 'rgba(0,0,0,.6)'; g.stroke(); } });
    g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(X(now) - 0.75, 2, 1.5, H - 4); g.restore();
    if (typeof hot === 'number' && Q[hot]) { const [p, v] = Q[hot], t = l.text(v), y = Y(v) > 26 ? Y(v) - 14 : Y(v) + 14; g.font = '600 11px system-ui, sans-serif'; const w = g.measureText(t).width + 10, cx = clamp(X(wayTo(P, p)), pad + w / 2, W - pad - w / 2); g.fillStyle = 'rgba(16,18,16,.88)'; g.beginPath(); g.roundRect(cx - w / 2, y - 8, w, 16, 3); g.fill(); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.fillText(t, cx, y + 0.5); }
    l.out.textContent = l.text(l.at(P, now));
  }
  function press(l, e) {
    if (!ed || film || (e.button && !(e.button === 2 && e.ctrlKey)) || ed.drag != null) return; e.preventDefault(); e.stopPropagation(); if (play?.back) pause(); if (play) return; ed.onLane = true; if (l !== open) { tap = null; return show1(l); } try { l.cv.setPointerCapture(e.pointerId); } catch {}
    const { b, X, U, N, H } = geom(l), x0 = e.clientX - b.left, y0 = e.clientY - b.top, near = e.pointerType === 'touch' ? 20 : 10, i = nodeAt(x0, y0, near), was = l.get().map(q => [...q]), now = performance.now(), twice = tap && now - tap.t < 400 && Math.hypot(x0 - tap.x, y0 - tap.y) < near; let moved = false; tap = twice ? null : { t: now, x: x0, y: y0 };
    const mid = l.up(l.mid), hold = (n, ev) => !ev.altKey && Math.abs(n - mid) * H < 7 ? l.mid : l.down(n), ends = () => [[0, l.mid], [ed.P.T.length - 1, l.mid]], shown = p => { if (l.key !== 'speed') scrub(p === null ? along(ed.P, head()) : wayTo(ed.P, p), 1e-6); };
    const picked = ed.picked, whole = i < 0 && onLine(x0, y0, e.pointerType === 'touch' ? 14 : 8), had = i >= 0 && picked.has(i), before = new Set(picked);
    if (i >= 0) { if (e.shiftKey) picked.add(i); else if (!had) { picked.clear(); picked.add(i); } } else if (!e.shiftKey) picked.clear();
    ed.pinch = false; const seg = whole ? part(U(x0)) : null; ed.drag = i >= 0 ? i : seg || 'range'; const mine = ed, way = was.map(q => wayTo(ed.P, q[0]));
    const mv = ev => {
      const x = ev.clientX - b.left, y = ev.clientY - b.top; if (ed !== mine || (!moved && Math.hypot(x - x0, y - y0) < 3)) return; if (!moved) { moved = true; tap = null; if (i >= 0 && e.shiftKey && !had) { picked.clear(); picked.add(i); } }   /* Shift adds to those picked with a click; in a drag it holds the level, and what was picked before stays where it is */
      if (i < 0 && !whole) { ed.range = [x0, x]; picked.clear(); if (ev.shiftKey) for (const j of before) picked.add(j); l.get().forEach(([p], j) => { const q = X(wayTo(ed.P, p)); if (q >= Math.min(x0, x) - 4 && q <= Math.max(x0, x) + 4) picked.add(j); }); return; }
      if (i < 0) { if (!was.length) was.push(...ends()); const n = seg.map(j => l.up(was[j][1])), d = clamp((y0 - y) / H, -Math.min(...n), 1 - Math.max(...n)), level = n.every(v => v === n[0]); l.set(was.map(([p, v], j) => { const k = seg.indexOf(j); return [p, k < 0 ? v : level ? hold(n[k] + d, ev) : l.down(n[k] + d)]; })); reshape(); shown(null); }
      else {   /* the nodes picked go together, each between those on either side that stay, and the one held sets where they stop */
        const end = ed.P.T[ed.P.T.length - 1], gap = end * 0.0005 * ed.win[1], n = was.map(q => l.up(q[1])); let lo = -1e9, hi = 1e9, dn = -1e9, up = 1e9;
        for (const j of picked) { lo = Math.max(lo, (j ? (picked.has(j - 1) ? -1e9 : way[j - 1] + gap) : 0) - way[j]); if (j && picked.has(j - 1)) lo = Math.max(lo, -way[j]); hi = Math.min(hi, (j < was.length - 1 ? (picked.has(j + 1) ? end : way[j + 1] - gap) : end) - way[j]); dn = Math.max(dn, -n[j]); up = Math.min(up, 1 - n[j]); }
        const along = ev.shiftKey, upright = ev.ctrlKey && !along, go = upright ? 0 : Math.abs(x - x0) < 3 && l.get()[i][0] === was[i][0] ? 0 : clamp(U(x) - U(x0), lo, Math.max(lo, hi)); let d = along ? 0 : clamp((y0 - y) / H, dn, up); const held = !along && !ev.altKey && Math.abs(n[i] + d - mid) * H < 7; if (held) d = clamp(mid - n[i], dn, up);
        l.set(was.map(([p, v], j) => !picked.has(j) ? [p, v] : [go ? placeOf(placeAt(ed.P, way[j] + go)) : p, along ? v : held && j === i ? l.mid : l.down(n[j] + d)])); reshape(); shown(l.get()[i][0]);
      }
      sync();
    };
    const up = ev => {
      l.cv.removeEventListener('pointermove', mv); l.cv.removeEventListener('pointerup', up); l.cv.removeEventListener('pointercancel', up); if (ed !== mine) return; ed.drag = ed.range = null; if (ed.pinch) { tap = null; if (moved && i >= 0) { settle(); save(); } return; } if (i < 0 && !whole && moved) return; if (!moved && !twice && had) { if (ev.shiftKey) picked.delete(i); else { picked.clear(); picked.add(i); } }
      if (!moved && twice && ev.type === 'pointerup') { picked.clear(); if (i >= 0) { l.get().splice(i, 1); reshape(); shown(null); } else { if (!l.get().length) l.set(ends()); const p = placeOf(placeAt(ed.P, U(x0))), Q = l.get(), j = Q.findIndex(q => q[0] > p); Q.splice(j < 0 ? Q.length : j, 0, [p, hold(N(y0), ev)]); picked.add(j < 0 ? Q.length - 1 : j); reshape(); shown(p); } sync(); moved = true; }
      const n = ev.pointerType === 'touch' ? -1 : nodeAt(ev.clientX - b.left, ev.clientY - b.top); ed.over = n < 0 ? null : n; if (moved) { settle(); save(); }
    };
    l.cv.addEventListener('pointermove', mv); l.cv.addEventListener('pointerup', up); l.cv.addEventListener('pointercancel', up);
  }
  for (const l of LANES) {
    l.label = document.createElement('button'); l.label.className = 'v'; l.label.innerHTML = `<span>${l.name}</span><output></output>`; l.out = l.label.querySelector('output'); l.cv = document.createElement('canvas'); l.cv.className = 'lane'; l.cv.setAttribute('aria-label', l.name + ' along the flight'); tl.append(l.label, l.cv);
    l.label.onclick = () => { l.label.blur(); show1(l); }; l.cv.addEventListener('pointerdown', e => press(l, e));
    l.cv.addEventListener('pointermove', e => { if (!ed || l !== open || ed.drag != null || e.pointerType === 'touch') return; const b = l.cv.getBoundingClientRect(), i = nodeAt(e.clientX - b.left, e.clientY - b.top); const line = i < 0 && onLine(e.clientX - b.left, e.clientY - b.top); ed.over = i >= 0 ? i : line ? part(wayU(e.clientX - b.left, b.width)) : null; l.cv.style.cursor = i >= 0 ? 'move' : line ? 'ns-resize' : ''; });
    l.cv.addEventListener('pointerleave', () => { if (ed && l === open) ed.over = null; });
  }
  show1(LANES[0]); tl.addEventListener('contextmenu', e => e.preventDefault());   /* on a Mac a drag with Control down would otherwise open the menu */
  tl.addEventListener('wheel', e => { if (!ed || film) return; e.preventDefault(); e.stopPropagation(); if (ed.drag != null) return; ed.over = null; const b = tlc.getBoundingClientRect(); if (e.ctrlKey || e.metaKey) zoomAt(e.clientX - b.left, b.width, Math.exp(-clamp(e.deltaY, -50, 50) * 0.012)); else { const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.shiftKey ? e.deltaY : 0; if (d) frame(ed.win[0] + d / (b.width - 2 * pad) * ed.win[1], ed.win[1]); } }, { passive: false });
  /* The panel of the timeline is moved by its upper edge, or wherever there is nothing else in it, and sized by its edges and
     corners. It keeps within the window, below the buttons. What is kept, in the browser too, is its size and its place as a
     share of the room left on either side, so that a panel at the foot of one window is at the foot of another. A double click
     on it brings back its usual place and size */
  let seat = o.store.get('flightPanel', null), off = o.store.get('flightPanelOff', false); const LEAST = [300, 214], room = () => { const m = 6, y = ed && !hud.hidden ? hud.getBoundingClientRect().bottom + m : m, x1 = innerWidth - m, y1 = innerHeight - m; return [m, Math.max(m, Math.min(y, y1 - LEAST[1])), x1, y1]; };
  function seated() {
    tl.hidden = off; dock.classList.toggle('free', off || !!seat); hud.querySelector('[data-f=panel]')?.setAttribute('aria-pressed', !off); const S = tl.style; if (!seat) { S.left = S.top = S.right = S.bottom = S.width = S.height = ''; return; }
    const [x0, y0, x1, y1] = room(), w = Math.min(Math.max(seat.w, LEAST[0]), x1 - x0), h = Math.min(Math.max(seat.h, LEAST[1]), y1 - y0); S.right = S.bottom = 'auto'; S.width = w + 'px'; S.height = h + 'px'; S.left = x0 + seat.x * (x1 - x0 - w) + 'px'; S.top = y0 + seat.y * (y1 - y0 - h) + 'px';
  }
  function hidePanel() { off = !off; o.store.set('flightPanelOff', off); if (ed) { ed.picked.clear(); ed.onLane = false; ed.over = null; } seated(); }
  addEventListener('resize', () => { if (ed) seated(); });
  const bare = e => e.target === tl || e.target === tlA || e.target === tlB || e.target.classList.contains('grip');
  tl.addEventListener('pointerdown', e => {
    const side = e.target.dataset.e; if (!ed || e.button || !e.isPrimary || !(side || bare(e))) return; e.preventDefault(); e.stopPropagation(); const el = e.target, b = tl.getBoundingClientRect(); let moved = false; try { el.setPointerCapture(e.pointerId); } catch {} if (!side) tl.classList.add('held');
    const mv = ev => {
      const dx = ev.clientX - e.clientX, dy = ev.clientY - e.clientY, [x0, y0, x1, y1] = room(); if (!moved && Math.hypot(dx, dy) < 3) return; moved = true; let l = b.left, t = b.top, r = b.right, d = b.bottom;
      if (!side) { l = clamp(l + dx, x0, Math.max(x0, x1 - b.width)); t = clamp(t + dy, y0, Math.max(y0, y1 - b.height)); r = l + b.width; d = t + b.height; }
      else { if (side.includes('w')) l = clamp(l + dx, x0, Math.max(x0, r - LEAST[0])); if (side.includes('e')) r = clamp(r + dx, Math.min(x1, l + LEAST[0]), x1); if (side.includes('n')) t = clamp(t + dy, y0, Math.max(y0, d - LEAST[1])); if (side.includes('s')) d = clamp(d + dy, Math.min(y1, t + LEAST[1]), y1); }
      const part = (a, free) => free < 0.5 ? 0 : clamp(a / free, 0, 1); seat = { x: part(l - x0, x1 - x0 - r + l), y: part(t - y0, y1 - y0 - d + t), w: r - l, h: d - t }; seated();
    };
    const up = () => { tl.classList.remove('held'); el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); if (moved) o.store.set('flightPanel', seat); };
    el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  });
  tl.addEventListener('dblclick', e => { if (!bare(e)) return; seat = null; o.store.set('flightPanel', null); seated(); });
  let scale = 1; for (const t of ['gesturestart', 'gesturechange', 'gestureend']) tl.addEventListener(t, e => { e.preventDefault(); e.stopPropagation(); if (!ed || film || fingers.size) return; if (t === 'gesturechange') { const b = tlc.getBoundingClientRect(); zoomAt(e.clientX - b.left, b.width, e.scale / scale); } scale = e.scale; }, { passive: false });   /* Safari's own pinch on a trackpad */
  const fingers = new Map(); let grip = null; const hush = e => { e.preventDefault(); e.stopPropagation(); };
  tl.addEventListener('pointerdown', e => { if (e.pointerType !== 'touch' || !ed || film) return; if (e.isPrimary) { fingers.clear(); grip = null; } fingers.set(e.pointerId, e.clientX); if (fingers.size < 2) return; hush(e); if (fingers.size > 2) return; ed.pinch = true; ed.range = null; try { tl.setPointerCapture(e.pointerId); } catch {} const b = tlc.getBoundingClientRect(), W = b.width - 2 * pad; grip = [...fingers].map(([id, x]) => [id, ed.win[0] + (x - b.left - pad) / W * ed.win[1]]); }, true);
  tl.addEventListener('pointermove', e => {
    if (!fingers.has(e.pointerId)) return; fingers.set(e.pointerId, e.clientX); if (!ed?.pinch) return; hush(e); if (!grip || fingers.size !== 2) return;
    const b = tlc.getBoundingClientRect(), W = b.width - 2 * pad, [[p, fp], [q, fq]] = grip, xp = fingers.get(p) - b.left - pad, xq = fingers.get(q) - b.left - pad; if (Math.abs(xq - xp) < 16 || (xq - xp) * (fq - fp) <= 0) return; const w = clamp((fq - fp) * W / (xq - xp), Math.min(1, 4 / ed.P.T[ed.P.T.length - 1]), 1); frame((fp + fq) / 2 - (xp + xq) / 2 / W * w, w);
  }, true);
  for (const t of ['pointerup', 'pointercancel']) addEventListener(t, e => { fingers.delete(e.pointerId); if (fingers.size < 2) grip = null; }, true);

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
    for (const q of motes(60)) { const [x, y] = M(q[0], q[2]); glow(g, x, y, 1.6, 0.9 * q[3]); }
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

  /* What of the path can be seen. Each piece of the line is divided into cells of a few points of the screen, and it is found
     for each whether the ground, a tree or a stone stands before it. ed.seen: the number of cells in each piece, where they
     begin in the list, and the list itself, 1 for a cell in view; it is a frame or two old, which does not show */
  const CELLS = new Float32Array(MOST * 4);
  function look(line, pts, at, W, H) {
    const a = o.sight.answer(); if (a && a.tag.ed === ed) { const v = a.seen, s = new Uint8Array(v.length); for (let i = 0; i < v.length; i++) { let n = 0, m = 0; for (let k = Math.max(0, i - 2); k <= Math.min(v.length - 1, i + 2); k++) { n++; m += v[k]; } s[i] = m * 2 > n ? 1 : 0; } ed.seen = { count: a.tag.count, from: a.tag.from, vis: s }; }   /* a cell takes after those about it, so that a twig does not break the line */
    if (!o.sight.free) return; const long = pts.map((q, j) => { const p = j ? pts[j - 1][0] : null, r = q[0]; if (!p || !r || (p[0] < 0 && r[0] < 0) || (p[0] > W && r[0] > W) || (p[1] < 0 && r[1] < 0) || (p[1] > H && r[1] > H)) return 0; return Math.min(400, Math.hypot(p[0] - r[0], p[1] - r[1])); });
    const step = Math.max(5, long.reduce((s, v) => s + v, 0) / (MOST * 0.6)), count = [], from = []; let n = 0;
    for (let j = 1; j < line.length; j++) { const c = Math.max(1, Math.ceil(long[j] / step)), p = line[j - 1], q = line[j]; if (n + c > MOST) return; count.push(c); from.push(n); for (let m = 0; m < c; m++, n++) { const f = (m + 0.5) / c, e = at(lerp(p[0], q[0], f), lerp(p[1], q[1], f), lerp(p[2], q[2], f)), on = e && e[0] > 0 && e[0] < W && e[1] > 0 && e[1] < H; CELLS.set(on ? [e[0] / W, 1 - e[1] / H, e[2], 1] : [0, 0, 0, 0], n * 4); } }
    o.sight.ask(CELLS, n, { ed, count, from }, o.depth());
  }
  // whether a place along the line, counted in its pieces, is in view
  const inView = p => { const s = ed.seen; if (!s) return true; const j = clamp(Math.floor(p), 0, s.count.length - 1), c = s.count[j]; return !!s.vis[s.from[j] + clamp(Math.floor((p - j) * c), 0, c - 1)]; };

  // the key frames and the path, drawn over the land each frame from the camera as it was drawn
  function paint() {
    const on = !!ed && !film && (!play || play.back); dock.hidden = !on; if (!on) { view.hidden = true; return; }
    trace(); if (!off) { timeline(); LANES.forEach(paintLane); } map(); if (play) { view.hidden = true; sync(); return; }
    view.hidden = false; const r = devicePixelRatio || 1, W = innerWidth, H = innerHeight, cw = Math.round(W * r), ch = Math.round(H * r);
    if (view.width !== cw || view.height !== ch) { view.width = cw; view.height = ch; }
    g2.setTransform(r, 0, 0, r, 0, 0); g2.clearRect(0, 0, W, H);
    const M = o.camera.projectionMatrix.clone().multiply(o.camera.matrixWorldInverse).elements, [ox, oz] = o.origin();
    const at = (x, y, z) => { x -= ox; z -= oz; const w = M[3] * x + M[7] * y + M[11] * z + M[15]; return w < 0.05 ? null : [((M[0] * x + M[4] * y + M[8] * z + M[12]) / w + 1) / 2 * W, (1 - (M[1] * x + M[5] * y + M[9] * z + M[13]) / w) / 2 * H, w]; };
    /* the path and all that is drawn on it is whole as far as 25 m from the eye, and fades from there to nothing at 50 m; the map shows the rest */
    const eye = o.camera.position, near = (x, y, z) => clamp((50 - Math.hypot(x - ox - eye.x, y - eye.y, z - oz - eye.z)) / 25, 0, 1);
    const pts = ed.path.line.map(q => [at(q[0], q[1], q[2]), q[3]]);
    look(ed.path.line, pts, at, W, H);
    /* the line in runs, each wholly in view or wholly hidden, of one colour and one strength; a hidden run is drawn as a row of dots */
    const runs = [], seen = ed.seen?.count.length === pts.length - 1 ? ed.seen : null; let run = null;
    for (let j = 1; j < pts.length; j++) {
      const a = pts[j - 1][0], b = pts[j][0]; if (!a || !b) { run = null; continue; } const gold = pts[j - 1][1] === ed.sel && ed.t == null, c = seen ? seen.count[j - 1] : 1, p = ed.path.line[j - 1], q = ed.path.line[j]; let was = a;
      for (let m = 0; m < c; m++) { const on = !seen || !!seen.vis[seen.from[j - 1] + m], f = (m + 1) / c, e = m === c - 1 ? b : at(lerp(p[0], q[0], f), lerp(p[1], q[1], f), lerp(p[2], q[2], f)); const mid = (m + 0.5) / c, a = Math.ceil(near(lerp(p[0], q[0], mid), lerp(p[1], q[1], mid), lerp(p[2], q[2], mid)) * 12) / 12; if (!e || !a) { run = null; if (e) was = e; continue; } if (!run || run.on !== on || run.gold !== gold || run.a !== a) runs.push(run = { on, gold, a, pts: [was], len: 0, from: run && !run.on && !on ? run.from + run.len : 0 }); run.pts.push(e); run.len += Math.hypot(e[0] - was[0], e[1] - was[1]); was = e; }
    }
    const stroke = (wd, col, which, dots) => { g2.lineWidth = wd; g2.strokeStyle = col; g2.setLineDash(dots ? [0, 9] : []); g2.lineCap = dots ? 'round' : 'butt'; for (const r of runs) if (which(r)) { g2.globalAlpha = r.a; g2.lineDashOffset = dots ? r.from : 0; g2.beginPath(); r.pts.forEach((p, i) => i ? g2.lineTo(p[0], p[1]) : g2.moveTo(p[0], p[1])); g2.stroke(); } g2.setLineDash([]); g2.globalAlpha = 1; g2.lineCap = 'round'; };
    g2.lineJoin = g2.lineCap = 'round';
    stroke(5.4, 'rgba(0,0,0,.4)', r => !r.on, true); stroke(3.2, 'rgba(255,255,255,.85)', r => !r.on && !r.gold, true); stroke(3.8, 'rgba(240,210,100,.95)', r => !r.on && r.gold, true);
    stroke(4.5, 'rgba(0,0,0,.32)', r => r.on); stroke(1.8, 'rgba(255,255,255,.8)', r => r.on && !r.gold); stroke(2.8, '#e8c95a', r => r.on && r.gold);
    g2.fillStyle = 'rgba(255,255,255,.9)'; g2.strokeStyle = 'rgba(0,0,0,.4)'; g2.lineWidth = 1;
    for (const q of ed.path.ticks) { const p = at(q[0], q[1], q[2]); const a = near(q[0], q[1], q[2]); if (!p || !a || !inView(q[3])) continue; g2.globalAlpha = a; g2.beginPath(); g2.arc(p[0], p[1], 2, 0, Math.PI * 2); g2.fill(); g2.stroke(); }
    g2.globalAlpha = 1; for (const q of motes()) { const p = at(q[0], q[1], q[2]); q[3] *= near(q[0], q[1], q[2]); if (p && p[2] > 1.5 && q[3] > 0) glow(g2, p[0], p[1], clamp(90 / p[2], 2.2, 5), q[3] * (inView(q[4]) ? 1 : 0.35)); }   /* the motes, nearer ones larger */
    ed.marks = []; g2.textAlign = 'center'; g2.textBaseline = 'middle'; g2.font = '600 10px system-ui, sans-serif';
    ed.f.keys.forEach((k0, i) => {
      const k = { ...k0, ...turned(ed.P, ed.P.T[i], k0) }, Y = k.y + (k.eye ?? 1.65), p = at(k.x, Y, k.z), a = near(k.x, Y, k.z); if (!p || a < 0.04) return; g2.globalAlpha = a; const cp = Math.cos(k.pitch), q = at(k.x - Math.sin(k.yaw) * cp * 4, Y + Math.sin(k.pitch) * 4, k.z - Math.cos(k.yaw) * cp * 4), sel = i === ed.sel && ed.t == null, R = sel ? 10 : 8;
      pulse(g2, k0, p[0], p[1]);
      if (q) { const dx = q[0] - p[0], dy = q[1] - p[1], L = Math.hypot(dx, dy); if (L > 1) { const s = Math.min(L, 30) / L, ex = p[0] + dx * s, ey = p[1] + dy * s, ux = dx / L, uy = dy / L;
        g2.strokeStyle = 'rgba(0,0,0,.35)'; g2.lineWidth = 4; g2.beginPath(); g2.moveTo(p[0], p[1]); g2.lineTo(ex, ey); g2.stroke();
        g2.strokeStyle = sel ? '#e8c95a' : '#fff'; g2.lineWidth = 2; g2.beginPath(); g2.moveTo(p[0], p[1]); g2.lineTo(ex, ey); g2.moveTo(ex - ux * 6 - uy * 4, ey - uy * 6 + ux * 4); g2.lineTo(ex, ey); g2.lineTo(ex - ux * 6 + uy * 4, ey - uy * 6 - ux * 4); g2.stroke(); } }
      g2.beginPath(); g2.arc(p[0], p[1], R, 0, Math.PI * 2); g2.fillStyle = sel ? '#e8c95a' : 'rgba(24,24,24,.6)'; g2.fill(); g2.lineWidth = 1.6; g2.strokeStyle = sel ? '#fff8e0' : '#fff'; g2.stroke();
      g2.fillStyle = sel ? '#1d1a10' : '#fff'; g2.fillText(String(i + 1), p[0], p[1] + 0.5); ed.marks.push([i, p[0], p[1]]);
    });
    g2.globalAlpha = 1; ed.hmarks = []; if (bendable()) { const j = ed.sel, k = ed.P.K[j], p = at(k.x, k.Y, k.z); handles(ed.P, j).forEach((h, which) => { const q = h && at(h[0], h[1], h[2]), a = h && near(h[0], h[1], h[2]); if (!q || a < 0.04) return; g2.globalAlpha = a; knob(g2, p || q, q, !!ed.f.keys[j].hand);   /* standing at the key frame, its handle ahead is still shown */ ed.hmarks.push([which, q[0], q[1]]); }); g2.globalAlpha = 1; }
  }

  /* the timeline and the map under the pointer: a key frame is chosen with a click, and a drag moves the playhead (on the map, along the path) */
  const stopPlay = () => { if (play?.back) pause(); };
  function drag(el, pick, move) {
    el.addEventListener('pointerdown', e => {
      if (!ed || film || e.button) return; e.preventDefault(); e.stopPropagation(); stopPlay(); try { el.setPointerCapture(e.pointerId); } catch {} const b = el.getBoundingClientRect(), x0 = e.clientX - b.left, y0 = e.clientY - b.top, k = pick(x0, y0); let moved = false;
      ed.onLane = false; ed.pinch = false; ed.picked.clear(); if (k === null) move(x0, y0, k);
      const mv = ev => { const x = ev.clientX - b.left, y = ev.clientY - b.top; if (!moved && Math.hypot(x - x0, y - y0) < 4) return; moved = true; move(x, y, k); };
      const up = () => { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); if (k?.h !== undefined) { if (moved) save(); } else if (!moved && k !== null && !ed?.pinch) { settle(); goTo(k); } else settle(); };
      el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    });
  }
  drag(tlc, x => { let b = null, bd = 7; for (const [i, X] of ed.ticks || []) if (Math.abs(X - x) <= bd) { bd = Math.abs(X - x); b = i; } return b; },
    x => { const W = tlc.getBoundingClientRect().width; scrub(wayU(x, W), 1e-6); });   /* the playhead goes past the key frames without holding to them; a click on one goes to it */
  drag(mapc, (x, y) => { for (const [w, X, Y] of ed.mh || []) if (Math.hypot(X - x, Y - y) <= 9) return { h: w }; let b = null, bd = 11; for (const [i, X, Y] of ed.pins || []) { const d = Math.hypot(X - x, Y - y); if (d <= bd) { bd = d; b = i; } } return b; },
    (x, y, k) => { if (k?.h !== undefined) { const m = ed.map, S = mapc.getBoundingClientRect().width, h = handles(ed.P, ed.sel)[k.h]; if (h) bend(ed.sel, k.h, [(x / S - 0.5) * m.span + m.cx, h[1], (y / S - 0.5) * m.span + m.cz]); return; }
      if (!ed.path || !ed.mapM) return; let best = null, bd = 1e9; for (const q of ed.path.line) { const [X, Y] = ed.mapM(q[0], q[2]), d = Math.hypot(X - x, Y - y); if (d < bd) { bd = d; best = q; } } if (best) scrub(best[4], 1e-6); });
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
    const i = nearest(e.clientX, e.clientY); if (i !== null) { ed.sel = i; ed.t = null; ed.onLane = false; ed.picked.clear(); sync(); }
  }, true);

  /* a pinch on the land, on a trackpad, moves the camera forwards and back; the page itself is not magnified while a flight is edited */
  const pinched = (e, by) => { e.preventDefault(); if (ed && !play && !film && e.target === o.canvas && o.calm()) o.dolly(by); };
  addEventListener('wheel', e => { if (ed && e.ctrlKey && !e.defaultPrevented) pinched(e, Math.exp(-clamp(e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY, -50, 50) * 0.01)); }, { passive: false });
  let wide = 1; for (const t of ['gesturestart', 'gesturechange', 'gestureend']) addEventListener(t, e => { if (!ed) return; pinched(e, t === 'gesturechange' ? e.scale / wide : 1); wide = e.scale || 1; }, { passive: false });   /* Safari's own */

  /* ---------- keys, buttons and the pointer ---------- */
  const halt = e => { e.preventDefault(); e.stopImmediatePropagation(); };
  const typing = () => { const el = document.activeElement; return el && /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(el.tagName); };
  addEventListener('keydown', e => {
    if (film) { if (e.code === 'Escape') film.cancel = true; return halt(e); }
    if (ed && (e.metaKey || e.ctrlKey) && !e.altKey && /^[zy]$/i.test(e.key) && !document.activeElement?.matches?.('input[type=text],textarea') && o.calm()) { halt(e); stopPlay(); return /y/i.test(e.key) || e.shiftKey ? back(ed.redo, ed.undo) : back(ed.undo, ed.redo); }
    if (play) { if (/^(Shift|Control|Alt|Meta)/.test(e.code)) return; halt(e); if (e.repeat) return; if (play.back) { if (e.code === 'Space') pause(); else if (e.code === 'Escape') stop(); } else if (e.code === 'Space') stay(); else stop(); return; }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (ed) {
      const el = document.activeElement; if (el?.matches?.('input[type=text],textarea,select') || !o.calm()) return; const c = e.code;
      if (c === 'Space') { halt(e); if (!e.repeat) preview(); }
      else if (c === 'Enter' || c === 'NumpadEnter') { halt(e); if (!e.repeat) replace(); }
      else if (c === 'Delete' || c === 'Backspace') { halt(e); if (!e.repeat && !unpick()) remove(); }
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
  hud.addEventListener('click', e => { const b = e.target.closest('[data-f]'), f = b?.dataset.f; if (!f) return; e.stopPropagation(); if (ed) b.blur(); if (f === 'panel') return hidePanel();
    if (ed && play?.back) { pause(); if (f === 'try' || f === 'pause') return; if (f === 'done') return quit(); }
    if (f === 'key') key(); else if (f === 'end') finish(); else if (f === 'drop') finish(true); else if (f === 'stay') stay(); else if (f === 'pause') pause(); else if (f === 'stop') stop(); else if (f === 'cancel' && film) film.cancel = true;
    else if (f === 'prev') prev(); else if (f === 'next') next(); else if (f === 'go') goTo(ed.sel); else if (f === 'swap') replace(); else if (f === 'ins') insert(false); else if (f === 'del') remove(); else if (f === 'undo') back(ed.undo, ed.redo); else if (f === 'redo') back(ed.redo, ed.undo); else if (f === 'try') preview(); else if (f === 'done') quit(); });
  // while a flight plays, the pointer neither turns the view nor takes the mouse; a movement shows the buttons for a moment
  let shown = 0;
  for (const t of ['mousemove', 'pointermove', 'wheel', 'mousedown', 'pointerdown', 'mouseup', 'pointerup', 'click', 'touchstart', 'touchmove']) addEventListener(t, e => {
    if (!(play || film) || hud.contains(e.target) || (play?.back && dock.contains(e.target))) return; e.stopImmediatePropagation(); if (t === 'wheel' || t === 'touchmove') e.preventDefault();
    if (play) { hud.classList.add('show'); clearTimeout(shown); shown = setTimeout(() => hud.classList.remove('show'), 2500); }
  }, { capture: true, passive: false });

  return { start, finish, step, stay, stop, plan, moment, speedAt: (P, t) => speedAt(P, along(P, t)), edit, paint, where: (P, t) => { const u = along(P, t); return { ...spot(P, u), ...viewAt(P, u) }; },
    play: (f, pic) => { quit(); return playFlight(f, pic); }, film: (f, kind, pic) => { quit(); return filmOf(f, kind, pic); },
    get recording() { return !!rec; }, get playing() { return !!play; }, get exporting() { return !!film; }, get editing() { return !!ed; }, get editor() { return ed; }, get busy() { return busy(); }, get sky() { return !!(play?.sky || film); } };
}
