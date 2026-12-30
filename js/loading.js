/* The page's side of the loading screen: it begins the growing tree before the rest of the program is read, and passes on
   how much of the world has been built. */
import { Sapling, Estimate } from './sapling.js';
import * as travel from './travel.js';
const KEY = 'albion.loadTime', el = document.getElementById('load'), text = document.getElementById('loadText'), dims = () => ({ w: innerWidth, h: innerHeight, dpr: Math.min(2, devicePixelRatio || 1) });
let seconds = 0; try { seconds = +localStorage.getItem(KEY) || 0; } catch { /* storage unavailable */ }
let drawn = null, send = () => {}, opened, stop = () => {}, begun = () => {}; const open = new Promise(r => opened = r), show = v => { el.setAttribute('aria-valuenow', Math.floor(v * 100)); travel.progress(v); };
if (document.documentElement.classList.contains('going')) {   // the picture of the place is shown, and only its bar moves
  const e = new Estimate(seconds); let last = performance.now(); const t = setInterval(() => { const n = performance.now(); show(e.step((n - last) / 1000)); last = n; }, 50);
  send = m => { if (m.done) { clearInterval(t); show(1); opened(); } else if (!m.w) e.real = m.real; };
} else {
  const canvas = () => { const c = document.createElement('canvas'); el.prepend(c); return c; };
  const here = () => { const s = new Sapling(canvas(), { seconds, ...dims() }); s.face = 'Marcellus,'; let on = true; const go = n => { if (!on) return; const o = s.frame(n); show(s.est.shown); if (o) opened(); else requestAnimationFrame(go); }; requestAnimationFrame(go); stop = () => on = false; send = m => { if (m.w) s.size(m.w, m.h, m.dpr); else if (m.done) s.est.finish(); else s.est.real = m.real; }; };
  if (typeof Worker === 'function' && HTMLCanvasElement.prototype.transferControlToOffscreen && window.OffscreenCanvasRenderingContext2D) {
    drawn = new Promise(r => { begun = r; setTimeout(r, 1500); });
    const c = canvas(), w = new Worker(new URL('./sapling.js', import.meta.url), { type: 'module' }), off = c.transferControlToOffscreen(); w.postMessage({ canvas: off, seconds, hoards: /^Apple/.test(navigator.vendor), ...dims() }, [off]);
    w.onmessage = e => { begun(); w.postMessage({ taken: e.data.drawn }); show(e.data.v); if (e.data.open) opened(); }; w.onerror = () => { begun(); w.terminate(); c.remove(); here(); }; send = m => w.postMessage(m); stop = () => w.terminate();
  } else here();
}
await drawn;   // a worker cannot begin while the page is busy, so the rest of the program waits for its first frame
const fit = () => send(dims()); addEventListener('resize', fit);
export const progress = real => send({ real });
/* the world is built: resolves once the tree is full grown and in leaf */
export function finish() { const s = performance.now() / 1000; if (!document.hidden) try { localStorage.setItem(KEY, (seconds ? (seconds + s) / 2 : s).toFixed(1)); } catch { /* storage unavailable */ } send({ done: 1 }); return Promise.race([open, new Promise(r => setTimeout(r, 5000))]); }
export function clear() { removeEventListener('resize', fit); stop(); el.remove(); }
export function fail(why) { stop(); el.querySelector('canvas')?.remove(); el.removeAttribute('role'); text.textContent = why; text.hidden = false; }
