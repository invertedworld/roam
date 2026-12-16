// Draws shaded maps of tiles for checking the landform: node tests/map.mjs <seed> <tx> <tz> <out.bmp>
import { writeFileSync } from 'node:fs'; import { setSeed, seedNumber } from '../js/util.js'; import * as L from '../js/landform.js';
const [seed, tx, tz, out] = [process.argv[2] || 'ALBION', +process.argv[3] || 0, +process.argv[4] || 0, process.argv[5] || 'map.bmp'];
setSeed(seedNumber(seed)); console.time('tile'); const a = L.makeTile(tx, tz); console.timeEnd('tile'); console.time('tile'); const b = L.makeTile(tx + 1, tz); console.timeEnd('tile');
let mx = 0, sum = 0, n = 0, big = 0; const M = L.MARGIN, G = L.GN, S = L.TILE / L.CELL;   // agreement over the shared strip
for (let j = 0; j < G; j++) for (let i = 0; i < 2 * M + 1; i++) { const d = Math.abs(a.h[j * G + S + i] - b.h[j * G + i]); mx = Math.max(mx, d); sum += d; n++; if (d > 0.5) big++; }
let lo = 1e9, hi = -1e9; for (const v of a.h) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
console.log('seam max', mx.toFixed(3), 'mean', (sum / n).toFixed(4), 'over 0.5 m', big, 'of', n, '| relief', lo.toFixed(0), hi.toFixed(0), '| segs', a.segs.length / L.SEG, 'paths', a.paths.length / L.PSEG);
const K = 1024, buf = Buffer.alloc(54 + K * K * 4); buf.write('BM'); buf.writeUInt32LE(buf.length, 2); buf.writeUInt32LE(54, 10); buf.writeUInt32LE(40, 14); buf.writeInt32LE(K, 18); buf.writeInt32LE(-K, 22); buf.writeUInt16LE(1, 26); buf.writeUInt16LE(32, 28);
const px = (x, y, r, g, b) => { if (x < 0 || y < 0 || x >= K || y >= K) return; const o = 54 + (y * K + x) * 4; buf[o] = b; buf[o + 1] = g; buf[o + 2] = r; };
const d = [0, 0]; for (let y = 0; y < K; y++) for (let x = 0; x < K; x++) { const h = L.spline(a.h, G, M + x / 4, M + y / 4, d), gx = d[0] / 16, gz = d[1] / 16, l = Math.max(0, (0.6 - gx * 1.2 - gz * 0.9) / Math.hypot(1, gx * 1.5, gz * 1.5)), e = (h - lo) / 320; px(x, y, Math.min(255, 255 * l * (0.6 + e * 0.5)), Math.min(255, 255 * l * 0.85), Math.min(255, 255 * l * (0.5 + e * 0.3))); }
const line = (q, A, B, C, D, c) => { for (let t = 0; t <= 1; t += 0.1) px(Math.round((A + (C - A) * t - tx * 4096) / 4), Math.round((B + (D - B) * t - tz * 4096) / 4), ...c); };
for (let i = 0; i < a.segs.length; i += L.SEG) { const s = a.segs; line(0, s[i], s[i + 1], s[i + 4], s[i + 5], s[i + 9] > 5e7 ? [0, 40, 200] : s[i + 9] > L.STREAM_A ? [30, 90, 220] : [150, 120, 90]); }
for (let i = 0; i < a.paths.length; i += L.PSEG) { const s = a.paths; line(0, s[i], s[i + 1], s[i + 2], s[i + 3], [250, 235, 170]); }
writeFileSync(out, buf);
