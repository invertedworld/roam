/* The writing of a flight as a film. Each writer is given the frames one at a time, as canvases of one size, and gives
   back the whole file as a Blob at the end.

   mp4Writer(W, H, fps): H.264 from the browser's own encoder (WebCodecs), in an MP4 file whose boxes are written here:
   one track, one chunk, every frame a sample of the same length, a key frame every two seconds.
   gifWriter(W, H, fps): an animated GIF that repeats, each frame with its own palette of 256 colours, found by median
   cut, and an ordered dither. */

/* ---------- MP4 ---------- */
const enc8 = s => Uint8Array.from(s, c => c.charCodeAt(0));
const u32 = v => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, v >>> 0); return b; };
const u16 = v => Uint8Array.of((v >> 8) & 255, v & 255);
const zeros = n => new Uint8Array(n);
const join = parts => { let n = 0; for (const p of parts) n += p.length; const o = new Uint8Array(n); let k = 0; for (const p of parts) { o.set(p, k); k += p.length; } return o; };
const box = (type, ...parts) => { const body = join(parts); return join([u32(body.length + 8), enc8(type), body]); };
const full = (type, version, flags, ...parts) => box(type, Uint8Array.of(version, (flags >> 16) & 255, (flags >> 8) & 255, flags & 255), ...parts);
const MATRIX = join([0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].map(u32));

function mux({ W, H, fps, samples, avcC }) {
  const TS = fps * 1000, delta = 1000, n = samples.length, ms = Math.round(n * 1000 / fps);
  const ftyp = box('ftyp', enc8('isom'), u32(512), enc8('isomiso2avc1mp41'));
  const data = join(samples.map(s => s.b)), mdatHead = u32(data.length + 8), at = ftyp.length + 8;   /* the samples begin straight after the mdat box's own header */
  const keys = []; samples.forEach((s, i) => { if (s.key) keys.push(i + 1); });
  const avc1 = box('avc1', zeros(6), u16(1), u16(0), u16(0), zeros(12), u16(W), u16(H), u32(0x480000), u32(0x480000), u32(0), u16(1), zeros(32), u16(0x18), u16(0xffff), box('avcC', avcC));
  const stbl = box('stbl',
    full('stsd', 0, 0, u32(1), avc1),
    full('stts', 0, 0, u32(1), u32(n), u32(delta)),
    full('stss', 0, 0, u32(keys.length), ...keys.map(u32)),
    full('stsc', 0, 0, u32(1), u32(1), u32(n), u32(1)),
    full('stsz', 0, 0, u32(0), u32(n), ...samples.map(s => u32(s.b.length))),
    full('stco', 0, 0, u32(1), u32(at)));
  const minf = box('minf', full('vmhd', 0, 1, zeros(8)), box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))), stbl);
  const mdia = box('mdia', full('mdhd', 0, 0, u32(0), u32(0), u32(TS), u32(n * delta), u16(0x55c4), u16(0)),
    full('hdlr', 0, 0, u32(0), enc8('vide'), zeros(12), enc8('Roam\0')), minf);
  const tkhd = full('tkhd', 0, 3, u32(0), u32(0), u32(1), u32(0), u32(ms), zeros(8), u16(0), u16(0), u16(0), u16(0), MATRIX, u32(W << 16), u32(H << 16));
  const mvhd = full('mvhd', 0, 0, u32(0), u32(0), u32(1000), u32(ms), u32(0x10000), u16(0x100), zeros(10), MATRIX, zeros(24), u32(2));
  const moov = box('moov', mvhd, box('trak', tkhd, mdia));
  return new Blob([ftyp, mdatHead, enc8('mdat'), data, moov], { type: 'video/mp4' });
}

// the H.264 profiles tried, the highest first: High at level 5.1, then 4.0, Main and Baseline
const CODECS = ['avc1.640033', 'avc1.640028', 'avc1.4d0028', 'avc1.42e028', 'avc1.42e01f'];
export const canMP4 = () => typeof VideoEncoder === 'function' && typeof VideoFrame === 'function';
export async function mp4Writer(W, H, fps) {
  if (!canMP4()) throw new Error('This browser cannot make an MP4 film.');
  let config = null;
  for (const codec of CODECS) { const c = { codec, width: W, height: H, bitrate: Math.round(W * H * fps * 0.16), framerate: fps, avc: { format: 'avc' } };
    try { if ((await VideoEncoder.isConfigSupported(c)).supported) { config = c; break; } } catch (e) { /* the next */ } }
  if (!config) throw new Error('This browser cannot make an H.264 film of this size.');
  const samples = []; let avcC = null, fault = null;
  const enc = new VideoEncoder({ output: (chunk, m) => { const d = m?.decoderConfig?.description; if (d && !avcC) avcC = new Uint8Array(d.buffer ? d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength) : d.slice(0)); const b = new Uint8Array(chunk.byteLength); chunk.copyTo(b); samples.push({ b, key: chunk.type === 'key' }); }, error: e => { fault = e; } });
  enc.configure(config);
  return {
    async add(canvas, f) {
      if (fault) throw fault; const fr = new VideoFrame(canvas, { timestamp: Math.round(f * 1e6 / fps), duration: Math.round(1e6 / fps) });
      enc.encode(fr, { keyFrame: f % (fps * 2) === 0 }); fr.close(); while (enc.encodeQueueSize > 3) await new Promise(r => setTimeout(r, 4));
    },
    async end() { await enc.flush(); enc.close(); if (fault) throw fault; if (!avcC) throw new Error('The encoder gave no description of its stream.'); return mux({ W, H, fps, samples, avcC }); },
    cancel() { try { enc.close(); } catch (e) { /* closed already */ } },
  };
}

/* ---------- GIF ---------- */
// a palette of up to 256 colours for one picture: its pixels, a sample of them, cut at the median of the widest channel
function palette(px) {
  const step = Math.max(1, Math.floor(px.length / 4 / 24000)), S = [];
  for (let i = 0; i < px.length; i += 4 * step) S.push((px[i] << 16) | (px[i + 1] << 8) | px[i + 2]);
  const ch = (v, c) => (v >> (16 - 8 * c)) & 255;
  let boxes = [{ a: 0, b: S.length }];
  const range = bx => { let lo = [255, 255, 255], hi = [0, 0, 0]; for (let i = bx.a; i < bx.b; i++) for (let c = 0; c < 3; c++) { const v = ch(S[i], c); if (v < lo[c]) lo[c] = v; if (v > hi[c]) hi[c] = v; } const r = hi.map((h, c) => h - lo[c]); bx.c = r.indexOf(Math.max(...r)); bx.r = r[bx.c]; return bx; };
  boxes.forEach(range);
  while (boxes.length < 256) {
    let best = null; for (const bx of boxes) if (bx.b - bx.a > 1 && bx.r > 0 && (!best || bx.r * Math.sqrt(bx.b - bx.a) > best.r * Math.sqrt(best.b - best.a))) best = bx; if (!best) break;
    const part = S.slice(best.a, best.b).sort((x, y) => ch(x, best.c) - ch(y, best.c)); for (let i = 0; i < part.length; i++) S[best.a + i] = part[i];
    const m = (best.a + best.b) >> 1; boxes.splice(boxes.indexOf(best), 1, range({ a: best.a, b: m }), range({ a: m, b: best.b }));
  }
  const pal = new Uint8Array(768);
  boxes.forEach((bx, k) => { let r = 0, g = 0, b = 0; for (let i = bx.a; i < bx.b; i++) { r += ch(S[i], 0); g += ch(S[i], 1); b += ch(S[i], 2); } const n = Math.max(1, bx.b - bx.a); pal[k * 3] = Math.round(r / n); pal[k * 3 + 1] = Math.round(g / n); pal[k * 3 + 2] = Math.round(b / n); });
  return { pal, n: boxes.length };
}
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + 0.5) / 16 - 0.5);
// each pixel's colour in the palette, the nearest to it once the dither is added; the nearest is found once for each colour of 15 bits
function indices(px, W, H, { pal, n }) {
  const out = new Uint8Array(W * H), memo = new Int16Array(32768).fill(-1), A = 9;
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
    const d = BAYER[(y & 3) * 4 + (x & 3)] * A, r = Math.min(255, Math.max(0, px[i * 4] + d)), g = Math.min(255, Math.max(0, px[i * 4 + 1] + d)), b = Math.min(255, Math.max(0, px[i * 4 + 2] + d));
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3); let k = memo[key];
    if (k < 0) { const R = (r & 248) | 4, G = (g & 248) | 4, B = (b & 248) | 4; let best = 1e9; for (let j = 0; j < n; j++) { const dr = pal[j * 3] - R, dg = pal[j * 3 + 1] - G, db = pal[j * 3 + 2] - B, e = dr * dr * 2 + dg * dg * 4 + db * db * 3; if (e < best) { best = e; k = j; } } memo[key] = k; }
    out[i] = k;
  }
  return out;
}
// LZW, as GIF has it: codes of 9 to 12 bits, written from the lowest bit, in blocks of at most 255 bytes
function lzw(ix) {
  const CLEAR = 256, END = 257, bytes = []; let size = 9, next = 258, acc = 0, bits = 0, dict = new Map();
  const put = c => { acc |= c << bits; bits += size; while (bits >= 8) { bytes.push(acc & 255); acc >>>= 8; bits -= 8; } };
  put(CLEAR); let w = ix[0];
  for (let i = 1; i < ix.length; i++) {
    const c = ix[i], k = (w << 8) | c, v = dict.get(k);
    if (v !== undefined) { w = v; continue; }
    put(w); if (next < 4096) { dict.set(k, next++); if (next > (1 << size) && size < 12) size++; } else { put(CLEAR); dict = new Map(); next = 258; size = 9; }
    w = c;
  }
  put(w); put(END); if (bits > 0) bytes.push(acc & 255);
  const out = [8]; for (let i = 0; i < bytes.length; i += 255) { const n = Math.min(255, bytes.length - i); out.push(n); for (let j = 0; j < n; j++) out.push(bytes[i + j]); } out.push(0);
  return Uint8Array.from(out);
}
export function gifWriter(W, H, fps) {
  const parts = [enc8('GIF89a'), Uint8Array.of(W & 255, W >> 8, H & 255, H >> 8, 0, 0, 0),
    Uint8Array.of(0x21, 0xff, 11), enc8('NETSCAPE2.0'), Uint8Array.of(3, 1, 0, 0, 0)];   /* no palette of its own, and a loop without end */
  const delay = Math.round(100 / fps);
  return {
    async add(canvas) {
      const px = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data, p = palette(px), ix = indices(px, W, H, p);
      parts.push(Uint8Array.of(0x21, 0xf9, 4, 4, delay & 255, delay >> 8, 0, 0), Uint8Array.of(0x2c, 0, 0, 0, 0, W & 255, W >> 8, H & 255, H >> 8, 0x87), p.pal, lzw(ix));
    },
    async end() { parts.push(Uint8Array.of(0x3b)); return new Blob(parts, { type: 'image/gif' }); },
    cancel() {},
  };
}
