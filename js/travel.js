/* Going to the place of a picture. The picture stands in a white mount on a dark ground while the land round the place
   is made; it then grows to fill the screen and dissolves into the live view. From Coast (~/code/village). */
import { clamp, lerp, smooth } from './util.js';
const KEY = 'albion.goThere', FOOT = 96, EDGE = 6; let now = null;
function frame(W, H, a) { const M = Math.round(Math.min(W, H) * 0.07), h = H - FOOT, iw = Math.min(W - 2 * M - 2 * EDGE, (h - 2 * M - 2 * EDGE) * a), ih = iw / a; return { left: (W - iw) / 2 - EDGE, top: (h - ih) / 2 - EDGE, width: iw + 2 * EDGE, height: ih + 2 * EDGE }; }   // as goFrame in photo/gallery.js
export function show(src, fov, aspect) {
  const el = document.createElement('div'), im = new Image(), bar = document.createElement('i'), rail = document.createElement('b'); el.className = 'gothere'; im.alt = ''; im.decoding = 'sync'; im.src = src; rail.append(bar); el.append(im, rail); document.body.append(el);
  const G = now = { el, im, rail, bar, fov: +fov || 0, aspect: +aspect || 1 }; G.put = () => { const f = frame(innerWidth, innerHeight, G.aspect); for (const k in f) im.style[k] = f[k] + 'px'; rail.style.top = f.top + f.height + 26 + 'px'; }; G.put(); addEventListener('resize', G.put); return G;
}
export const progress = v => { if (now) now.bar.style.width = v * 100 + '%'; };
export const going = () => !!now;
export let came = false;   /* this page was made for the place of a picture */
// for a place in another world, whose page loads afresh: the picture is left behind for it
export function leave(canvas, fov, aspect) { try { sessionStorage.setItem(KEY, JSON.stringify({ t: Date.now(), src: canvas.toDataURL('image/jpeg', 0.9), fov, aspect })); } catch (e) { console.warn('picture', e.message); } }
export function arrive() { try { const g = JSON.parse(sessionStorage.getItem(KEY) || 'null'); sessionStorage.removeItem(KEY); if (g && typeof g.src === 'string' && Date.now() - g.t < 60000) { show(g.src, g.fov, g.aspect); came = true; } } catch { /* storage unavailable */ } if (!now) document.documentElement.classList.remove('going'); }
export function reveal(viewFov) {
  const G = now; if (!G) return; now = null; removeEventListener('resize', G.put); G.rail.remove(); const { el, im, aspect: a } = G, W = innerWidth, H = innerHeight, f = frame(W, H, a), h0 = Math.max(H, W / a), h1 = G.fov > 0 ? H * Math.tan(G.fov * Math.PI / 360) / Math.tan(viewFov * Math.PI / 360) : h0, io = x => x < 0.5 ? 4 * x * x * x : 1 - (2 - 2 * x) ** 3 / 2;
  const box = (l, t, w, h) => Object.assign(im.style, { left: l + 'px', top: t + 'px', width: w + 'px', height: h + 'px' }); im.style.maskComposite = 'intersect'; const t0 = performance.now() + 250, t1 = t0 + 1350;
  const step = n => {
    if (n < t1) { const k = io(clamp((n - t0) / 1200, 0, 1)); box(lerp(f.left, (W - h0 * a) / 2, k), lerp(f.top, (H - h0) / 2, k), lerp(f.width, h0 * a, k), lerp(f.height, h0, k)); im.style.borderWidth = EDGE * (1 - k) + 'px'; return requestAnimationFrame(step); }
    im.style.border = '0'; im.style.boxShadow = 'none'; el.style.background = 'transparent'; el.style.pointerEvents = 'none'; const t = clamp((n - t1) / 3000, 0, 1), e = (io(clamp(t / 0.7, 0, 1)) * 32).toFixed(2), h = lerp(h0, h1, io(clamp(t / 0.55, 0, 1))), g = d => `linear-gradient(${d},transparent 0%,#000 ${e}%,#000 ${100 - e}%,transparent 100%)`;
    box((W - h * a) / 2, (H - h) / 2, h * a, h); im.style.maskImage = `${g('to right')},${g('to bottom')}`; el.style.opacity = 1 - smooth(0, 1, (t - 0.35) / 0.65); if (t < 1) requestAnimationFrame(step); else el.remove();
  }; requestAnimationFrame(step);
}
