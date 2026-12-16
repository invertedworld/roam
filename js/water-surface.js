/* The texture of moving water: two slopes of its waves, a field of patches, and the distance to the nearest bubble's edge.
   From Sierra Water by Rehan (https://patch.gg/rehan/sierra-water, src/water.js), MIT licence: licenses/sierra-water-MIT.txt.
   Changed in being exported on its own and in its source of random numbers. The water's loss of light with depth in water.js also follows that project's
   src/optics.js. */
import * as THREE from 'three';
import { rng } from './util.js';
export function surfaceAtlas() {
  const n = 256, m = n - 1, size = n * n;
  // the original's congruential generator nearly repeats itself from row to row, which combs the waves into lines
  const random_ = rng(0x719cada);
  const randomTable = () => Float32Array.from({length: size}, random_);
  const random = randomTable();
  function tile(x, y, cells, offset) {
    x *= cells;
    y *= cells;
    const i = Math.floor(x), j = Math.floor(y), wrap = cells - 1;
    const a = (i & wrap) + offset, b = ((i + 1) & wrap) + offset;
    const c = (j & wrap) * n, d = ((j + 1) & wrap) * n;
    x -= i;
    y -= j;
    x *= x * (3 - 2 * x);
    y *= y * (3 - 2 * y);
    return (random[c + a] * (1 - x) + random[c + b] * x) * (1 - y)
         + (random[d + a] * (1 - x) + random[d + b] * x) * y;
  }
  const foamX = randomTable(), foamY = randomTable();
  function edge(x, y) {
    x *= 16;
    y *= 16;
    const ix = Math.floor(x), iy = Math.floor(y);
    let d1 = 10, d2 = 10;
    for (let j = iy - 1; j <= iy + 1; j++) {
      for (let i = ix - 1; i <= ix + 1; i++) {
        const p = (i & 15) + (j & 15) * 16;
        const dx = i + foamX[p] - x, dy = j + foamY[p] - y;
        const d = dx * dx + dy * dy;
        d2 = Math.min(d2, Math.max(d1, d));
        d1 = Math.min(d1, d);
      }
    }
    return Math.sqrt(d2) - Math.sqrt(d1);
  }
  const data = new Uint8Array(size * 4);
  const height = new Float32Array(size);
  const packed = x => Math.min(255, Math.max(0, Math.round(255 * x)));
  for (let i = 0; i < size; i++) {
    const u = (i & m) / n, v = (i >> 8) / n;
    const x = u + 0.066 * tile(u, v, 8, 0) + 0.012 * tile(u, v, 16, 16);
    const y = v + 0.065 * tile(u, v, 8, 32) + 0.012 * tile(u, v, 16, 48);
    const a = tile(x, y, 4, 60);
    const b = tile(x, y, 8, 64);
    const c = tile(x, y, 16, 72);
    const d = tile(x, y, 32, 88);
    const e = tile(x, y, 64, 120);
    height[i] = 0.43 * b + 0.33 * c + 0.17 * d + 0.07 * e;
    data[4 * i + 2] = packed(a * 0.41 + b * 0.29 + c * 0.19 + d * 0.18 + e * 0.13 - 0.1);
    data[4 * i + 3] = packed(edge(x, y) * 1.64);
  }
  for (let i = 0; i < size; i++) {
    const row = i & ~m;
    const dx = height[row + ((i + 1) & m)] - height[row + ((i - 1) & m)];
    const dz = height[(i + n) & (size - 1)] - height[(i - n) & (size - 1)];
    data[4 * i] = packed(0.5 - dx * 3.6);
    data[4 * i + 1] = packed(0.5 - dz * 3.6);
  }
  const tex = new THREE.DataTexture(data, n, n);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}
