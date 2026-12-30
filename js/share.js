/* Sharing a scene: a link that carries the seed, the place, the view, the hour and the weather, shown as a QR code as
   well. The link holds one JSON object, compressed with deflate and written in base64url. From Coast (~/code/village). */

import { RAILWAY } from './util.js';
/* ================= QR code =================
   A QR code encoder (ISO/IEC 18004), written for the links of shared scenes after Project Nayuki's account of the
   method: byte mode, error correction level M (or L, should M need more than version 40 holds), versions 1 to 40, and
   of the eight masks the one the standard's penalty rules score lowest. qrEncode(text) -> {size, ver, at(x,y)}, with
   at true for a dark module; x runs to the right and y down. */
const QR_ECL={
  M:{bits:0,ecc:[-1,10,16,26,18,24,16,18,22,22,26,30,22,22,24,24,28,28,26,26,26,26,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28],
    blocks:[-1,1,1,1,2,2,4,4,4,5,5,5,8,9,9,10,10,11,13,14,16,17,17,18,20,21,23,25,26,28,29,31,33,35,37,38,40,43,45,47,49]},
  L:{bits:1,ecc:[-1,7,10,15,20,26,18,20,24,30,18,20,24,26,30,22,24,28,30,28,28,28,28,30,30,26,28,30,30,30,30,30,30,30,30,30,30,30,30,30,30],
    blocks:[-1,1,1,1,1,1,2,2,2,2,4,4,4,4,4,6,6,6,6,7,8,8,9,9,10,12,12,12,13,14,15,16,17,18,19,19,20,21,22,24,25]}};
// the modules of a symbol left for data and error correction, once the fixed patterns are placed
function qrRaw(v){ let r=(16*v+128)*v+64; if (v>=2){ const a=Math.floor(v/7)+2; r-=(25*a-10)*a-55; if (v>=7) r-=36; } return r; }
const qrDataCw=(v,E)=>Math.floor(qrRaw(v)/8)-E.ecc[v]*E.blocks[v];
// the centres of the alignment patterns along each axis
function qrAlign(v){ if (v===1) return []; const a=Math.floor(v/7)+2, n=v*4+17, step=v===32?26:Math.ceil((v*4+4)/(a*2-2))*2, r=[6];
  for (let p=n-7; r.length<a; p-=step) r.splice(1,0,p); return r; }
// Reed-Solomon over GF(2^8) with the polynomial 0x11D
function qrMul(x,y){ let z=0; for (let i=7;i>=0;i--){ z=(z<<1)^((z>>>7)*0x11D); z^=((y>>>i)&1)*x; } return z; }
function qrDivisor(d){ const r=new Array(d).fill(0); r[d-1]=1; let root=1;
  for (let i=0;i<d;i++){ for (let j=0;j<d;j++){ r[j]=qrMul(r[j],root); if (j+1<d) r[j]^=r[j+1]; } root=qrMul(root,2); } return r; }
function qrRem(data,div){ const r=new Array(div.length).fill(0);
  for (const b of data){ const f=b^r.shift(); r.push(0); for (let i=0;i<div.length;i++) r[i]^=qrMul(div[i],f); } return r; }
const QR_MASKS=[(x,y)=>(x+y)%2===0,(x,y)=>y%2===0,(x,y)=>x%3===0,(x,y)=>(x+y)%3===0,(x,y)=>(Math.floor(x/3)+Math.floor(y/2))%2===0,
  (x,y)=>x*y%2+x*y%3===0,(x,y)=>(x*y%2+x*y%3)%2===0,(x,y)=>((x+y)%2+x*y%3)%2===0];
// the standard's penalty: runs of five or more alike, 2x2 blocks alike, patterns that resemble a finder, and the
// imbalance of dark and light
function qrPenalty(M,n){ let p=0, dark=0;
  const line=get=>{ let run=0, prev=-1, s=''; for (let i=0;i<n;i++){ const c=get(i); s+=c; if (c===prev){ run++; if (run===5) p+=3; else if (run>5) p++; } else { prev=c; run=1; } }
    s='0000'+s+'0000'; for (const pat of ['10111010000','00001011101']) for (let k=s.indexOf(pat); k>=0; k=s.indexOf(pat,k+1)) p+=40; };
  for (let y=0;y<n;y++) line(x=>M[y][x]); for (let x=0;x<n;x++) line(y=>M[y][x]);
  for (let y=0;y<n-1;y++) for (let x=0;x<n-1;x++){ const c=M[y][x]; if (c===M[y][x+1] && c===M[y+1][x] && c===M[y+1][x+1]) p+=3; }
  for (let y=0;y<n;y++) for (let x=0;x<n;x++) dark+=M[y][x];
  return p+Math.floor(Math.abs(dark*100/(n*n)-50)/5)*10; }
export function qrEncode(text){
  const data=[...new TextEncoder().encode(text)]; let ver=0, E=null;
  for (const k of ['M','L']){ E=QR_ECL[k]; for (let v=1;v<=40 && !ver;v++) if (4+(v<10?8:16)+data.length*8<=qrDataCw(v,E)*8) ver=v; if (ver) break; }
  if (!ver) throw new Error('The text is too long for a QR code.');
  const n=ver*4+17, M=[], F=[]; for (let i=0;i<n;i++){ M.push(new Uint8Array(n)); F.push(new Uint8Array(n)); }
  const set=(x,y,d)=>{ M[y][x]=d?1:0; F[y][x]=1; };
  // the fixed patterns: timing, the three finders with their separators, the alignment patterns, the format bits
  // (written again for each mask tried), the version bits from version 7, and the one dark module
  for (let i=0;i<n;i++){ set(6,i,i%2===0); set(i,6,i%2===0); }
  for (const [cx,cy] of [[3,3],[n-4,3],[3,n-4]]) for (let dy=-4;dy<=4;dy++) for (let dx=-4;dx<=4;dx++){ const x=cx+dx, y=cy+dy;
    if (x>=0 && y>=0 && x<n && y<n){ const d=Math.max(Math.abs(dx),Math.abs(dy)); set(x,y,d!==2&&d!==4); } }
  const al=qrAlign(ver), na=al.length;
  for (let i=0;i<na;i++) for (let j=0;j<na;j++){ if ((i===0&&j===0) || (i===0&&j===na-1) || (i===na-1&&j===0)) continue;
    for (let dy=-2;dy<=2;dy++) for (let dx=-2;dx<=2;dx++) set(al[i]+dx,al[j]+dy,Math.max(Math.abs(dx),Math.abs(dy))!==1); }
  const format=mask=>{ const d=E.bits<<3|mask; let r=d; for (let i=0;i<10;i++) r=(r<<1)^((r>>>9)*0x537);
    const b=((d<<10)|r)^0x5412, bit=i=>(b>>>i)&1;
    for (let i=0;i<=5;i++) set(8,i,bit(i)); set(8,7,bit(6)); set(8,8,bit(7)); set(7,8,bit(8)); for (let i=9;i<15;i++) set(14-i,8,bit(i));
    for (let i=0;i<8;i++) set(n-1-i,8,bit(i)); for (let i=8;i<15;i++) set(8,n-15+i,bit(i)); set(8,n-8,1); };
  format(0);
  if (ver>=7){ let r=ver; for (let i=0;i<12;i++) r=(r<<1)^((r>>>11)*0x1F25); const b=ver<<12|r;
    for (let i=0;i<18;i++){ const d=(b>>>i)&1, a=n-11+i%3, c=Math.floor(i/3); set(a,c,d); set(c,a,d); } }
  // the bit stream: the byte mode, the count, the bytes, the terminator and the padding
  const bits=[], put=(v,k)=>{ for (let i=k-1;i>=0;i--) bits.push((v>>>i)&1); }, cap=qrDataCw(ver,E)*8;
  put(4,4); put(data.length,ver<10?8:16); for (const b of data) put(b,8);
  put(0,Math.min(4,cap-bits.length)); put(0,(8-bits.length%8)%8); for (let p=0xEC; bits.length<cap; p^=0xEC^0x11) put(p,8);
  const cw=[]; for (let i=0;i<bits.length;i+=8){ let v=0; for (let j=0;j<8;j++) v=v<<1|bits[i+j]; cw.push(v); }
  // split into blocks, each with its error correction, and interleaved
  const nb=E.blocks[ver], ec=E.ecc[ver], raw=Math.floor(qrRaw(ver)/8), nShort=nb-raw%nb, sLen=Math.floor(raw/nb), div=qrDivisor(ec), B=[];
  for (let i=0,k=0;i<nb;i++){ const d=cw.slice(k,k+sLen-ec+(i<nShort?0:1)); k+=d.length; const e=qrRem(d,div); if (i<nShort) d.push(0); B.push(d.concat(e)); }
  const all=[]; for (let i=0;i<B[0].length;i++) for (let j=0;j<nb;j++) if (i!==sLen-ec || j>=nShort) all.push(B[j][i]);
  // laid in pairs of columns from the right, up and down in turn, skipping the fixed patterns
  let k=0; for (let right=n-1; right>=1; right-=2){ if (right===6) right=5;
    for (let v=0;v<n;v++) for (let j=0;j<2;j++){ const x=right-j, y=((right+1)&2)===0?n-1-v:v;
      if (!F[y][x] && k<all.length*8){ M[y][x]=(all[k>>>3]>>>(7-(k&7)))&1; k++; } } }
  const flip=m=>{ for (let y=0;y<n;y++) for (let x=0;x<n;x++) if (!F[y][x] && QR_MASKS[m](x,y)) M[y][x]^=1; };
  let best=0, bp=Infinity; for (let m=0;m<8;m++){ flip(m); format(m); const p=qrPenalty(M,n); if (p<bp){ bp=p; best=m; } flip(m); }
  flip(best); format(best);
  return {size:n,ver,at:(x,y)=>M[y][x]===1}; }
// the code drawn into a canvas, dark on white, with the quiet zone of four modules round it, at s pixels a module
export function qrDraw(cv,Q,s){ const n=Q.size+8; cv.width=cv.height=n*s; const g=cv.getContext('2d');
  g.fillStyle='#fff'; g.fillRect(0,0,n*s,n*s); g.fillStyle='#000';
  for (let y=0;y<Q.size;y++) for (let x=0;x<Q.size;x++) if (Q.at(x,y)) g.fillRect((x+4)*s,(y+4)*s,s,s);
  return cv; }


export async function encodeScene(o) {
  const s = new Blob([JSON.stringify({ v: 1, ...o })]).stream().pipeThrough(new CompressionStream('deflate-raw')), u = new Uint8Array(await new Response(s).arrayBuffer()); let b = ''; for (const c of u) b += String.fromCharCode(c); return btoa(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export async function decodeScene(t) {
  const b = atob(t.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((t.length + 3) % 4)), u = Uint8Array.from(b, c => c.charCodeAt(0)), o = JSON.parse(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text());
  return o && o.v === 1 && typeof o.seed === 'string' && ['x', 'y', 'z', 'yaw', 'pitch', 'hour'].every(k => Number.isFinite(o[k])) ? o : null;
}
// the panel; sceneOf gives the scene as it is, allowed whether the panel may open, opened is told when it does
export function createShare({ sceneOf, allowed, opened }) {
  const el = document.getElementById('share'), $ = k => el.querySelector(`[data-s=${k}]`); let link = '', n = 0;
  const done = (b, ok) => { const t = b.dataset.t ||= b.textContent; b.textContent = ok ? 'Copied' : 'Not copied'; clearTimeout(b._t); b._t = setTimeout(() => b.textContent = t, 1500); };
  const round = (k, v) => typeof v === 'number' ? +v.toFixed(k === 'yaw' || k === 'pitch' || k === 'hour' ? 4 : 3) : v;
  async function open() { if (!allowed()) return; const m = ++n; document.exitPointerLock?.(); const l = location.origin + location.pathname + (RAILWAY ? '?railway&s=' : '?s=') + await encodeScene(JSON.parse(JSON.stringify(sceneOf(), round))); if (m !== n) return; link = l; $('url').textContent = l; qrDraw($('qr'), qrEncode(l), 4); el.hidden = false; opened?.(); }
  const close = () => { n++; el.hidden = true; document.getElementById('scene').focus(); };
  $('close').onclick = close; $('copy').onclick = e => { const b = e.currentTarget; if (navigator.clipboard) navigator.clipboard.writeText(link).then(() => done(b, true), () => done(b, false)); else { getSelection().selectAllChildren($('url')); done(b, document.execCommand('copy')); getSelection().removeAllRanges(); } };
  $('copyqr').onclick = e => { const b = e.currentTarget, c = document.createElement('canvas'); qrDraw(c, qrEncode(link), 10); try { navigator.clipboard.write([new ClipboardItem({ 'image/png': new Promise(r => c.toBlob(r, 'image/png')) })]).then(() => done(b, true), () => done(b, false)); } catch { done(b, false); } };
  addEventListener('keydown', e => { if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || e.ctrlKey || e.metaKey || e.altKey) return; if (e.code === 'KeyL' && (!el.hidden || allowed())) { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) el.hidden ? open() : close(); } else if (e.code === 'Escape' && !el.hidden) { e.preventDefault(); e.stopImmediatePropagation(); close(); } }, true);
  return { open, close, get shown() { return !el.hidden; }, get link() { return link; } };
}
