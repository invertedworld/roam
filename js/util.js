// Random numbers and noise shared by the page and the workers. Nothing here depends on three.js.
// whether the page was opened with the railway: ?railway in the address
export const RAILWAY = typeof document !== 'undefined' && /[?&]railway(&|$|=(?!0))/.test(location.search);
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

let SEED = 1;
export function setSeed(n) { SEED = n | 0; }
export function seedNumber(text) {           // FNV-1a over the seed's text
  let h = 0x811c9dc5;
  for (const c of String(text).trim().toUpperCase()) { h ^= c.codePointAt(0); h = Math.imul(h, 0x01000193); }
  return h | 0;
}
export function hashi(a, b, c) {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul(b | 0, 0x165667b1) ^ Math.imul(((c | 0) + SEED) | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}
export const hash = (a, b, c) => hashi(a, b, c) / 4294967296;
export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
// gradient noise, about -1 to 1
const GX = new Float64Array(16), GY = new Float64Array(16);
for (let i = 0; i < 16; i++) { GX[i] = Math.cos(i / 16 * Math.PI * 2) * 1.5; GY[i] = Math.sin(i / 16 * Math.PI * 2) * 1.5; }
export function gnoise(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const a = hashi(xi, yi, s) & 15, b = hashi(xi + 1, yi, s) & 15, c = hashi(xi, yi + 1, s) & 15, d = hashi(xi + 1, yi + 1, s) & 15;
  const n0 = GX[a] * fx + GY[a] * fy, n1 = GX[b] * (fx - 1) + GY[b] * fy;
  const n2 = GX[c] * fx + GY[c] * (fy - 1), n3 = GX[d] * (fx - 1) + GY[d] * (fy - 1);
  return (n0 + (n1 - n0) * u) * (1 - v) + (n2 + (n3 - n2) * u) * v;
}
export function fbm(x, y, s, o = 4) {
  let a = 0.5, f = 0; for (let i = 0; i < o; i++) { f += a * gnoise(x, y, s + i * 13); const t = x * 1.6 + y * 1.2; y = y * 1.6 - x * 1.2; x = t; a *= 0.5; } return f;
}
