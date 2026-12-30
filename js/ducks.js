/* The ducks of rivers, ponds and lakes: mallard and tufted duck, each with its drake, its female and its ducklings. They
   glide about on the water and do nothing else. The proportions were measured from photographs of swimming birds. Each
   bird is one smooth solid made of rounded forms that melt into one another; the plumage is painted over it in the shader. */
import * as THREE from 'three';
import { U, LIGHT, material } from './gfx.js';
import { clamp } from './util.js';
const R = Math.random, rr = (a, b) => a + (b - a) * R(), MAX = 40, WAKES = 10;
// distances in metres; the bird looks along +z and the water lies at y = 0. p: centre y, z, half sizes x, y, z, tilt, x
// These are called some millions of times as the program starts, so nothing here makes an array or any other object, which would take three times as long
const ell = (x, y, z, e) => { const a = e[2], b = e[3], c = e[4], t = e.length > 5 ? e[5] : 0; y -= e[0]; z -= e[1]; if (e.length > 6) x -= e[6]; if (t) { const k = Math.cos(t), s = Math.sin(t), q = y * k + z * s; z = z * k - y * s; y = q; } const k0 = Math.hypot(x / a, y / b, z / c), k1 = Math.hypot(x / a / a, y / b / b, z / c / c); return k1 < 1e-9 ? -Math.min(a, b, c) : k0 * (k0 - 1) / k1; };
const cone = (x, y, z, e) => { const ay = e[0], az = e[1], r0 = e[4], r1 = e[5], ey = e[2] - ay, ez = e[3] - az, t = clamp(((y - ay) * ey + (z - az) * ez) / (ey * ey + ez * ez), 0, 1); return Math.hypot(x, y - ay - ey * t, z - az - ez * t) - r0 - (r1 - r0) * t; };
const melt = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
// tilt is positive where the form falls towards the front
const FORM = {
  mallard: { box: [[-0.1, -0.035, -0.255], [0.1, 0.215, 0.265]], cell: 0.0056, k: 1,
    body: [[0.034, -0.005, 0.081, 0.082, 0.175, 0.04], [0.045, 0.128, 0.064, 0.07, 0.082], [0.054, -0.13, 0.05, 0.042, 0.09, -0.04]], tail: [[0.06, -0.195, 0.037, 0.0085, 0.05, 0.2], [0.044, -0.165, 0.03, 0.02, 0.05, 0.22]],
    wing: [[0.078, -0.02, 0.034, 0.039, 0.142, -0.16, 0.048], [0.088, -0.155, 0.017, 0.012, 0.075, -0.06, 0.017]], neck: [[0.075, 0.1, 0.122, 0.126, 0.047, 0.036]], head: [[0.153, 0.13, 0.0335, 0.044, 0.05, 0.1], [0.14, 0.155, 0.026, 0.028, 0.034, 0.3]],
    bill: [[0.14, 0.184, 0.0125, 0.0135, 0.028, 0.62], [0.122, 0.215, 0.0132, 0.0055, 0.031, 0.45]], eye: [0.164, 0.153, 0.0048] },
  tufted: { box: [[-0.095, -0.035, -0.22], [0.095, 0.18, 0.185]], cell: 0.0052, k: 0.9,
    body: [[0.016, -0.025, 0.079, 0.064, 0.145, 0.02], [0.022, 0.068, 0.061, 0.056, 0.064], [0.026, -0.13, 0.046, 0.034, 0.07]], tail: [[0.044, -0.175, 0.03, 0.0075, 0.042, 0.42], [0.03, -0.15, 0.026, 0.018, 0.036, 0.3]],
    wing: [[0.05, -0.045, 0.034, 0.028, 0.112, -0.04, 0.043], [0.056, -0.135, 0.015, 0.009, 0.052, 0.02, 0.015]], neck: [[0.045, 0.05, 0.095, 0.068, 0.043, 0.0295]], head: [[0.125, 0.068, 0.031, 0.039, 0.043, 0.06], [0.113, 0.088, 0.024, 0.025, 0.029, 0.25]],
    bill: [[0.112, 0.112, 0.0115, 0.0115, 0.024, 0.45], [0.0985, 0.139, 0.0145, 0.005, 0.026, 0.3]], eye: [0.133, 0.088, 0.0046] },
  duckling: { box: [[-0.04, -0.018, -0.08], [0.04, 0.07, 0.085]], cell: 0.0023, k: 0.4,
    body: [[0.004, -0.008, 0.0275, 0.0215, 0.046], [0.008, 0.022, 0.0215, 0.019, 0.022], [0.007, -0.042, 0.014, 0.012, 0.022]], tail: [[0.012, -0.056, 0.008, 0.0045, 0.013, 0.25]],
    wing: [[0.0125, -0.006, 0.007, 0.0085, 0.02, 0, 0.0225]], neck: [[0.016, 0.022, 0.033, 0.028, 0.0155, 0.0135]], head: [[0.041, 0.03, 0.0165, 0.0178, 0.0205], [0.0365, 0.039, 0.0115, 0.0115, 0.0135, 0.2]],
    bill: [[0.0355, 0.0505, 0.0052, 0.0052, 0.0105, 0.5], [0.0305, 0.061, 0.0056, 0.0024, 0.0115, 0.35]], eye: [0.0445, 0.0395, 0.0036] },
};
let beak = 0, fold = 0;   // of the point last asked of solid: its nearness to the bill and to the wing
function solid(f, x, y, z) {
  const k = f.k, { body, tail, wing, neck, head, bill } = f; x = Math.abs(x); let d = 1; for (let i = 0; i < body.length; i++) d = melt(d, ell(x, y, z, body[i]), 0.05 * k); for (let i = 0; i < tail.length; i++) d = melt(d, ell(x, y, z, tail[i]), 0.026 * k); let w = 1; for (let i = 0; i < wing.length; i++) w = melt(w, ell(x, y, z, wing[i]), 0.014 * k); const b = d; d = melt(d, w, 0.011 * k);
  for (let i = 0; i < neck.length; i++) d = melt(d, cone(x, y, z, neck[i]), 0.027 * k); let h = 1; for (let i = 0; i < head.length; i++) h = melt(h, ell(x, y, z, head[i]), 0.02 * k); d = melt(d, h, 0.026 * k); let m = 1; for (let i = 0; i < bill.length; i++) m = melt(m, ell(x, y, z, bill[i]), 0.012 * k); beak = (d - m) / k; fold = (b - w) / k; return melt(d, m, 0.006 * k);
}
// the surface of a solid, as a net of points drawn on to it
function net(f, lo, hi, s) {
  const [A, B, C] = lo.map((l, i) => Math.ceil((hi[i] - l) / s) + 1), g = new Float32Array(A * B * C), at = (i, j, k) => (k * B + j) * A + i; for (let k = 0; k < C; k++) for (let j = 0; j < B; j++) for (let i = 0; i < A; i++) g[at(i, j, k)] = f(lo[0] + i * s, lo[1] + j * s, lo[2] + k * s);
  const id = new Int32Array(A * B * C).fill(-1), p = [], q = [], ix = [], e = s * 0.2; let m = 0;
  for (let k = 0; k < C - 1; k++) for (let j = 0; j < B - 1; j++) for (let i = 0; i < A - 1; i++) {
    let x = 0, y = 0, z = 0, c = 0; for (let a = 0; a < 8; a++) for (let b = 1; b < 8; b <<= 1) { if (a & b) continue; const a2 = a | b, u = g[at(i + (a & 1), j + (a >> 1 & 1), k + (a >> 2))], v = g[at(i + (a2 & 1), j + (a2 >> 1 & 1), k + (a2 >> 2))]; if (u < 0 === v < 0) continue; const t = u / (u - v); x += (a & 1) + (b === 1 ? t : 0); y += (a >> 1 & 1) + (b === 2 ? t : 0); z += (a >> 2) + (b === 4 ? t : 0); c++; } if (!c) continue;
    x = lo[0] + (i + x / c) * s; y = lo[1] + (j + y / c) * s; z = lo[2] + (k + z / c) * s; let nx, ny, nz; for (let w = 0; w < 2; w++) { nx = f(x + e, y, z) - f(x - e, y, z); ny = f(x, y + e, z) - f(x, y - e, z); nz = f(x, y, z + e) - f(x, y, z - e); const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; if (w) break; const d = clamp(f(x, y, z), -s * 0.5, s * 0.5); x -= nx * d; y -= ny * d; z -= nz * d; }
    p.push(x, y, z); q.push(nx, ny, nz); id[at(i, j, k)] = m++;
  }
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; flip ? ix.push(a, c, b, a, d, c) : ix.push(a, b, c, a, c, d); };
  for (let k = 1; k < C - 1; k++) for (let j = 1; j < B - 1; j++) for (let i = 1; i < A - 1; i++) { const u = g[at(i, j, k)] < 0; if (u !== g[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], !u); if (u !== g[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], !u); if (u !== g[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], !u); }
  return { p, q, ix };
}
function shape(name, coarse) {
  const f = FORM[name], F = (x, y, z) => solid(f, x, y, z), m = net(F, ...f.box, f.cell * (coarse ? 2.1 : 1)), t = []; let n = m.p.length / 3; for (let i = 0; i < n; i++) { solid(f, m.p[i * 3], m.p[i * 3 + 1], m.p[i * 3 + 2]); t.push(0, beak, fold, 0); }   // t: part, nearness to the bill, to the wing, along a strand
  const v = (p, q, T) => { m.p.push(...p); m.q.push(...q); t.push(...T); return n++; }, K = coarse ? 4 : 9, [ey, ez, er] = f.eye; let ex = 0.06; while (ex > 0 && F(ex, ey, ez) > 0) ex -= 0.0002;
  for (const s of [-1, 1]) { const b = n; for (let j = 0; j <= K; j++) for (let i = 0; i <= K * 2; i++) { const a = j / K * Math.PI, c = i / K * Math.PI, d = [Math.cos(a) * s, Math.sin(a) * Math.cos(c), Math.sin(a) * Math.sin(c)]; v([s * (ex - er * 0.42) + d[0] * er, ey + d[1] * er, ez + d[2] * er], d, [1, Math.hypot(d[1], d[2]) * Math.sign(d[0] * s), 0, 0]); } for (let j = 0; j < K; j++) for (let i = 0; i < K * 2; i++) { const q = b + j * (K * 2 + 1) + i; m.ix.push(q, q + 1, q + K * 2 + 1, q + 1, q + K * 2 + 2, q + K * 2 + 1); } }
  // a strand: a tapered feather through points x, y, z
  const strand = (P, r, flat, part) => { const N = P.length - 1, S = 5, b = n; P.forEach((c, i) => { const a = P[Math.max(0, i - 1)], d = P[Math.min(N, i + 1)], ty = d[1] - a[1], tz = d[2] - a[2], l = Math.hypot(ty, tz) || 1, h = r * Math.sqrt(Math.sin(Math.PI * (0.3 + 0.68 * i / N))); for (let j = 0; j < S; j++) { const e = j / S * 6.2832, ox = Math.cos(e), o = Math.sin(e), ny = tz / l * o, nz = -ty / l * o; v([c[0] + ox * h * flat, c[1] + ny * h, c[2] + nz * h], [ox, ny, nz], [part, -1, -1, i / N]); } }); for (let i = 0; i < N; i++) for (let j = 0; j < S; j++) { const e = (j + 1) % S, q = b + i * S; m.ix.push(q + j, q + S + j, q + e, q + e, q + S + j, q + S + e); } };
  if (name === 'mallard') for (const [x, w] of [[-0.006, 1], [0.007, 0.8]]) strand(Array.from({ length: 10 }, (_, i) => { const a = i / 9 * 4, r = 0.012 * w * (1 - 0.3 * i / 9); return [x, 0.084 + r - Math.cos(a) * r, -0.178 - Math.sin(a) * r]; }), 0.0038, 1.6, 2);
  if (name === 'tufted') for (let k = 0; k < (coarse ? 7 : 22); k++) { const h = (x => x - Math.floor(x))(Math.sin(k * 12.9 + 1) * 4375.5), h2 = (x => x - Math.floor(x))(Math.sin(k * 7.7 + 2) * 9151.3), x = ((k * 0.618) % 1 - 0.5) * 0.026, len = 0.6 + 0.4 * h, z0 = 0.05 + 0.014 * h2; let y0 = 0.175; while (y0 > 0.1 && F(x, y0, z0) > 0) y0 -= 0.0005; strand([0, 0.2, 0.42, 0.64, 0.84, 1].map(u => [x * (1 + 0.25 * u), y0 - 0.002 + u * 0.005 - u * u * 0.043 * len, z0 - 0.052 * len * u + 0.008 * u * u - 0.004]), coarse ? 0.004 : 0.0026, 1.2, 3); }
  if (name === 'duckling' && !coarse) { let N = 0; while (t[N * 4] === 0) N++; const T = m.ix.length, SH = 7; for (let l = 1; l <= SH; l++) { const b = n; for (let i = 0; i < N; i++, n++) { m.p.push(m.p[i * 3], m.p[i * 3 + 1], m.p[i * 3 + 2]); m.q.push(m.q[i * 3], m.q[i * 3 + 1], m.q[i * 3 + 2]); t.push(4, t[i * 4 + 1], t[i * 4 + 2], l / SH); } for (let i = 0; i < T; i += 3) if (m.ix[i] < N) m.ix.push(b + m.ix[i], b + m.ix[i + 1], b + m.ix[i + 2]); } }   // layers in which the tips of the down are drawn
  const g = new THREE.InstancedBufferGeometry(), put = (k, a, c) => g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(a), c)); put('position', m.p, 3); put('normal', m.q, 3); put('part', t, 4); g.setIndex(m.ix); return g;
}
const VS = /* glsl */`
attribute vec4 part,iP,iD,iH; varying vec3 vW,vN,vQ,vF; varying vec4 vP; varying vec2 vK; uniform vec3 uTurn; // iP place, size; iD heading, roll, pitch; iH turn of the head, sex, its own number; uTurn: where the neck turns: y, y, z
void main(){ vec3 q=position, n=normal; vQ=q; if(part.x>3.5) q+=(n*.0042+vec3(0.,-.0004,-.0016)*part.w)*part.w*smoothstep(.001,-.006,part.y); else if(iH.y>.5&&part.x>1.5) q=part.x<2.5?vec3(0.,.03,-.1):q+vec3(0.,-.002,.012)*part.w+vec3(0.,.02,.022)*part.w*part.w;   /* a female mallard has no curled feathers, and the crest of a female tufted duck is short */
  float t=smoothstep(uTurn.x,uTurn.y,q.y)*smoothstep(uTurn.z-.35*uTurn.y,uTurn.z-.1*uTurn.y,q.z+step(2.5,part.x)), a=iH.x*t, c=cos(a), s=sin(a); vec2 o=vec2(0.,uTurn.z); q.xz=mat2(c,-s,s,c)*(q.xz-o)+o; n.xz=mat2(c,-s,s,c)*n.xz;
  c=cos(iD.z); s=sin(iD.z); q.xy=mat2(c,s,-s,c)*q.xy; n.xy=mat2(c,s,-s,c)*n.xy; c=cos(iD.w); s=sin(iD.w); q.yz=mat2(c,s,-s,c)*q.yz; n.yz=mat2(c,s,-s,c)*n.yz;
  vec3 f=vec3(iD.x,0.,iD.y), r=vec3(iD.y,0.,-iD.x); vW=iP.xyz+(r*q.x+vec3(0,q.y,0)+f*q.z)*iP.w; vN=r*n.x+vec3(0,n.y,0)+f*n.z; vF=f; vP=part; vK=iH.yz; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`;
const FS = /* glsl */`
#ifdef DEPTH
varying vec4 vP; void main(){ if(vP.x>3.5) discard; gl_FragColor=vec4(1.); }
#else
varying vec3 vW,vN,vQ,vF; varying vec4 vP; varying vec2 vK;
` + LIGHT + /* glsl */`
float h1(vec2 p){ return fract(sin(dot(p,vec2(12.71,7.33)))*431.53); }
// feathers that overlie one another like tiles, their tips towards the tail. x: 0 at the covered end, 1 at the tip; y: the feather's own number; z: distance from the quill
vec3 plume(vec2 q){ vec3 o=vec3(0); for(int k=1;k>=0;k--){ float r=floor(q.x)-float(k), u=q.y+.5*mod(r,2.), i=floor(u), s=u-i-.5, t=(q.x-r)/(1.75-1.9*s*s); if(t<1.){ o=vec3(t,h1(vec2(r,i)),abs(s)); if(k==1) return o; } } return o; }
float S(float a,float b,float x){ return smoothstep(a,b,x); }
void main(){
  vec3 q=vQ, N=normalize(vN), V=normalize(uCam-vW); if(dot(N,V)<0.) N=normalize(N-1.02*dot(N,V)*V); float D=distance(vW,uCam), a=abs(q.x), hen=vK.x; vec2 off=vec2(vK.y*3.1,vK.y*1.7); float px=length(fwidth(vQ))*.7, gloss=.06, power=18., down=0., bump=1.; vec3 c, tone=vec3(1.);
  float bill=S(-.0004,.0006,vP.y), wing=S(-.002,.002,vP.z);
#if KIND==2
  if(vP.x>3.5){ if(vP.y>-.0015||length(q.yz-vec2(.0445,.0395))<.0042) discard; float e=.00075*exp2(ceil(log2(max(px*1.2/.00075,1.)))); vec3 k=mod(floor(q/e),61.); if(fract(sin(dot(k,vec3(12.98,78.23,37.72)))*4375.85)<vP.w*.92+.06) discard; }
  vec2 nq=vec2(q.z,q.y+a*.7);
  float n1=texture2D(uNoise,nq*7.+off).r-.5, n2=texture2D(uNoise,nq*vec2(22.,30.)+off).g-.5, n3=texture2D(uNoise,nq*vec2(45.,120.)+off).b-.5, fine=1.-S(.0005,.003,px), w=n2*.005+n1*.004+n3*.004*fine; down=1.; bump=.5; vec3 fe=vec3(.5); float tuft=vK.x, quill=0.;
  vec3 pale=tuft>.5?vec3(.2,.13,.075):vec3(.4,.285,.115), dark=tuft>.5?vec3(.04,.025,.016):vec3(.055,.037,.02); pale*=.85+.5*n3*fine+.3*n1; dark*=1.+.9*n3*fine+.4*n1;
  float back=S(.013,.018,q.y+w-a*.1)*S(.022,.008,q.z+w); if(tuft<.5) back*=1.-.85*S(.0045,.003,length(vec2(q.z+.03,(q.y-.0165)*1.4))+w*.6)*step(.008,a); else back=max(back,S(.0,.006,q.y+w)*.85); c=mix(pale,dark,back);
  if(q.z>.008&&q.y>.02){ float cap=S(.0495,.0515,q.y+w*.6-(q.z-.03)*.12), nape=S(.0185,.0145,q.z+w)*S(.022,.028,q.y), line=S(.0019,.0011,abs(q.y-.0445+(q.z-.039)*.22+w*.12))*step(.004,a); if(tuft>.5){ cap=S(.04,.045,q.y+w-(q.z-.03)*.1); line*=.5; } c=mix(c,dark*.9,max(max(cap,nape),line)); }
  if(bill>0.){ vec3 b=tuft>.5?vec3(.1,.13,.18):mix(vec3(.11,.095,.085),vec3(.2,.11,.06),S(.0045,.0015,q.y-.0315+(q.z-.06)*.4)); b=mix(b,vec3(.2,.12,.07),S(.0708,.0718,q.z)); b*=1.-.8*S(.0011,.0006,length((q.zy-vec2(.0555,.0372))*vec2(.6,1.)))*step(.0012,a); c=mix(c,b,bill); gloss=mix(gloss,.35,bill); power=35.; down=1.-bill; }
  float iris=0.;
#else
  // coordinates over the body along which feathers lie: backwards, and round it
  float ring=atan(a,q.y-.015)*.08; vec2 nq=vec2(q.z,ring); float n1=texture2D(uNoise,nq*2.7+off).r-.5, n2=texture2D(uNoise,nq*9.+off).g-.5, fine=1.-S(.002,.007,px), hair=1.-S(.0006,.003,px), n3=texture2D(uNoise,nq*vec2(11.,62.)+off).b-.5, w=n2*.009+n1*.005; float front=S(.04,.1,q.z); vec2 wp=vec2(n1*.018+n2*.007,n2*.009-n1*.014); vec3 fe=plume(vec2(-q.z*64.,ring*62.+.5)+wp*55.); if(front>.5) fe=plume(vec2(-q.z*105.-q.y*30.,ring*92.+.5)+wp*80.); if(wing>.5) fe=plume(vec2(-q.z*44.-(q.y-.07)*10.,(q.y-.3*a-q.z*.22)*44.)+wp*42.); float tip=S(.72,.98,fe.x), quill=S(.05,.0,fe.z)*S(.1,.4,fe.x), iris=0.;
#if KIND==0
  if(hen<.5){                                             // the mallard drake
    float verm=sin((q.z*1.1+ring*.35)*1500.+n2*14.)*.5*(1.-S(.0003,.0012,px)); vec3 flank=vec3(.43,.405,.36)*(.92+.14*verm+.22*n2+.25*n3*hair); c=flank; vec3 brown=vec3(.12,.072,.043);
    float y=q.y+q.z*-.18; vec3 scap=mix(vec3(.4,.365,.315)*(.92+.12*verm+.3*n3*hair),brown*(.8+.5*fe.y),S(.08,.058,y+w)*S(.125,.07,abs(q.z+.015))); scap=mix(scap,brown*1.25,S(-.05,-.12,q.z+w)*.75); vec3 mantle=mix(vec3(.09,.06,.042),vec3(.2,.15,.11),tip*.7)*(.8+.4*fe.y); scap=mix(scap,mantle,S(.104,.112,q.y+w*.8-q.z*.05-a*.1)); c=mix(c,scap,wing); c=mix(c,mantle,S(.1,.108,q.y+w)*(1.-wing));
    float tert=S(.093,.1,q.y+w*.5+.12*min(q.z+.05,0.)*-1.)*S(-.035,-.06,q.z+w); c=mix(c,vec3(.012,.02,.018)*(1.+tip),tert*.9); gloss=mix(gloss,.35,tert);
    float br=S(.164,.172,q.z+w*1.2+max(q.y-.03,0.)*.72); vec3 chest=vec3(.036,.017,.012)*(1.+.55*tip+.7*n2); c=mix(c,vec3(.24,.16,.115),S(.14,.166,q.z+w+max(q.y-.03,0.)*.72)*(1.-wing)*.8); c=mix(c,chest,br); gloss=mix(gloss,.16,br);
    float rear=S(-.128,-.14,q.z+w*.9-q.y*.25)*S(.062,.052,q.y+w*.4+(q.z+.14)*.15)*(1.-wing); rear=max(rear,S(-.15,-.17,q.z)*S(.066,.074,q.y)*(1.-wing)); c=mix(c,vec3(.008,.009,.01),rear); gloss=mix(gloss,.2,rear); float tail=S(-.158,-.168,q.z+w*.5)*S(.046,.051,q.y+(q.z+.19)*.2)*S(.01,.016,a+w*.3); c=mix(c,vec3(.62,.6,.56)*(.85+.4*n3),tail);
    float ny=q.y-.108-(q.z-.12)*.28+w*.22; if(q.z>.05&&bill<1.){ float up=S(-.003,.004,q.z-.09+(q.y-.108)*.9+w), col=S(.0,.0016,ny)*up, head=S(.0052,.0068,ny)*up; c=mix(c,vec3(.66,.64,.6),col*S(.088,.1,q.z+w)); vec3 X=normalize(V+uSun); float vw=1.-max(dot(N,V),0.); vec3 green=mix(vec3(.002,.022,.009),vec3(.003,.01,.02),S(.35,.95,vw+n2*.3)); green*=.75+.9*tip*fine+1.1*n3*hair; c=mix(c,green,head); gloss=mix(gloss,.85,head); power=mix(power,7.,head); tone=mix(tone,mix(vec3(.05,.62,.22),vec3(.07,.25,.6),S(.5,1.,vw)),head); }
    if(bill>0.){ vec3 b=mix(vec3(.46,.31,.015),vec3(.4,.32,.035),n2+.5); b=mix(b,vec3(.35,.33,.05),S(.0035,.0,a)*.4); b=mix(b,vec3(.012,.011,.01),S(.2405,.2425,q.z-a*a*18.)*S(.0075,.005,a)); c=mix(c,b,bill); }
    if(vP.x>1.5){ c=vec3(.007,.008,.009); gloss=.3; }
  } else {                                                // and the female: each feather dark, with a buff edge and a buff mark within
    vec3 dark=vec3(.04,.025,.016)*(.7+.7*fe.y), buff=vec3(.27,.18,.1)*(.85+.4*fe.y+.4*n1); float e0=fe.x+n2*.05, edge=S(.84,.92,e0), v0=fe.x+fe.z*.75, mark=S(.6,.64,v0)*S(.76,.7,v0)*S(.05,.1,fe.z)*S(.42,.34,fe.z)*(wing>.5?.25:.6); c=mix(mix(dark,buff,.36+n2*.45),mix(dark,buff,max(edge,mark)),fine); c=mix(c,c*vec3(.74,.7,.68),wing*.6+S(.09,.11,q.y)*.4); c=mix(c,vec3(.22,.155,.095)*(1.+n3),.3*S(.03,.0,q.y)); float tail=S(-.165,-.18,q.z+w); c=mix(c,vec3(.42,.34,.25)*(.6+1.4*S(-.1,.1,n3)),tail*.7);
    float z=(q.z+.1)*.94+(q.y-.06)*.5, bar=S(.0,.0015,q.y-.052+q.z*-.0)*S(.0135,.011,abs(q.y-.0625-(q.z+.1)*.1))*wing; c=mix(c,vec3(.62),bar*S(.029,.0275,abs(z))); bar*=S(.0225,.021,abs(z)); c=mix(c,vec3(.012,.024,.13)*(.7+.6*S(.2,.8,fract(z*70.))),bar); gloss=mix(gloss,.45,bar); tone=mix(tone,vec3(.25,.35,1.),bar);
    float ny=q.y-.106-(q.z-.12)*.28+w*.7, head=S(-.004,.014,ny)*S(-.008,.008,q.z-.09+(q.y-.106)*.9+w); if(head>0.&&bill<1.){ float st=texture2D(uNoise,vec2(q.z*17.+q.y*5.,q.y*70.-q.z*20.)+off).r-.5, st2=texture2D(uNoise,vec2(q.z*40.,q.y*150.-q.z*45.)+off).g-.5; float k=mix(.4,clamp(.4+st*1.7+st2*1.5,0.,1.),hair*.85+.15); vec3 hc=mix(vec3(.27,.19,.11),vec3(.06,.037,.022),k); float cap=S(.178,.1845,q.y+w*.4-(q.z-.13)*-.12), line=S(.0052,.0028,abs(q.y-.164-(q.z-.153)*-.16+w*.1))*S(.09,.11,q.z); hc=mix(hc,vec3(.045,.027,.016)*(1.+1.2*st2),max(cap*.85,line*.85)); hc=mix(hc,vec3(.3,.22,.135),S(.133,.122,q.y)*S(.13,.15,q.z)*.6); c=mix(c,hc,head); bump=mix(bump,.5,head); }
    if(bill>0.){ float sad=S(.0155,.012,a+n2*.006+max(q.z-.21,0.)*.05)*S(.183,.19,q.z+n2*.01)*S(.236,.226,q.z)*S(-.0035,.0005,q.y-.1225+(q.z-.215)*.5); vec3 b=mix(vec3(.33,.135,.035),vec3(.07,.065,.055),sad*.92); b=mix(b,vec3(.05,.035,.02),S(.2405,.2425,q.z)*S(.006,.004,a)); c=mix(c,b,bill); }
  }
  if(bill>0.){ float nos=length((q.zy-vec2(.199,.1425))*mat2(.8,-.5,.5,.8)*vec2(.55,1.)); c*=1.-.9*bill*S(.002,.0012,nos)*step(.003,a); c*=1.-.6*bill*S(.0009,.0002,abs(q.y-.1185+(q.z-.215)*.47))*step(.006,a)*fine; gloss=mix(gloss,.35,bill); power=mix(power,34.,bill); tone=mix(tone,vec3(1.),bill); }
#else
  float ny=q.y-.07-(q.z-.06)*.3; float edge=S(.8,.95,fe.x);
  if(hen<.5){                                             // the tufted drake
    c=vec3(.0085,.0082,.0095)*(1.+1.4*edge*fine+.8*n3); float y0=.04+.012*S(-.02,.03,q.z)-.004*S(-.09,-.12,q.z); float side=S(.0,.0025,y0-q.y+w*.5)*S(.036,.031,q.z+w*1.1+(q.y-.02)*.25)*S(-.133,-.128,q.z-w*.35-(q.y-.01)*.45)*(1.-.9*wing*S(.0,.012,vP.z)*S(.03,.05,q.y)); c=mix(c,vec3(.62,.615,.59)*(.9+.3*n3*hair+.12*n2),side); c=mix(c,vec3(.03,.027,.024)*(1.+n3),wing*(1.-side)*.5); gloss=.1; if(ny>0.&&q.z>.015){ float h=S(.0,.012,ny); gloss=mix(gloss,.22,h); power=mix(power,9.,h); tone=mix(tone,vec3(.6,.45,.8),h); }
  } else {                                                // and the female
    vec3 brown=vec3(.06,.034,.02)*(.85+.4*fe.y+.8*n3*hair+.4*n2); c=mix(brown,vec3(.125,.076,.045),edge*fine*.7); float side=S(.044,.036,q.y+w*.5)*S(.045,.015,q.z+w)*S(-.14,-.115,q.z)*(1.-wing); c=mix(c,vec3(.13,.078,.044)*(.75+.6*fe.x*fine+.5*n3),side*.8); c=mix(c,vec3(.036,.022,.015)*(1.+n3),max(S(.0,.015,ny),wing*.55)); c=mix(c,vec3(.085,.048,.028)*(1.+n3),S(.05,.09,q.z)*S(.0,-.02,ny)*.7); c=mix(c,vec3(.3,.22,.15),S(.004,.0,-vP.y*.5)*S(.094,.1,q.z)*(1.-bill)*.35*step(.4,vK.y)); gloss=.12; }
  if(bill>0.){ vec3 b=(hen<.5?vec3(.27,.36,.47):vec3(.17,.215,.27))*(.9+.3*n2); float nail=S(.1545,.1565,q.z-a*a*14.); b=mix(b,vec3(.6,.64,.68),S(.1495,.152,q.z)*(1.-nail)*(hen<.5?.6:.25)); b=mix(b,vec3(.01),nail); float nos=length((q.zy-vec2(.125,.1125))*vec2(.55,1.)); b*=1.-.85*S(.002,.0012,nos)*step(.003,a); b*=1.-.5*S(.0009,.0002,abs(q.y-.0955+(q.z-.14)*.3))*step(.006,a)*fine; c=mix(c,b,bill); gloss=mix(gloss,.35,bill); power=mix(power,34.,bill); tone=mix(tone,vec3(1.),bill); }
  iris=hen<.5?1.:.75;
#endif
#endif
  if(down>0.&&vP.x<1.) c*=.8; if(vP.x>3.5) c*=.85+.35*vP.w;
  bool eye=vP.x>.5&&vP.x<1.5; if(eye){ float r=vP.y<0.?1.:vP.y; c=iris>0.?mix(vec3(.004),vec3(.8,.5,.015)*iris,S(.4,.47,r)*S(.9,.8,r)):mix(vec3(.003),vec3(.035,.016,.008),S(.5,.6,r)); gloss=2.5; power=240.; tone=vec3(1.); }
  else if((vP.x<1.5||vP.x>3.5)&&bill<.5){ N=normalize(N+(vec3(n2,n3,n1)*(down>0.?.7:.3)-vF*(fe.x-.55)*.2*bump*(1.-step(.5,down)))*fine*(1.-wing*.3)); if(down<.5) c*=mix(1.,(.72+.28*S(.0,.35,fe.x))*(1.+.18*quill),fine*bump); }
  float wl=S(.014,.001,q.y+n2*.008); c*=1.-.42*wl; gloss+=wl*.25;                                       // wet along the water
  float sh=shadowAt(vW,N)*cloudShade(vW), d=dot(N,uSun), low=.6+.4*S(-.01,.06,q.y), soft=down>0.?.35:.12; vec3 H=normalize(V+uSun); float rim=pow(1.-max(dot(N,V),0.),3.);
  vec3 o=c*(uSunCol*sh*max((d+soft)/(1.+soft),0.)+ambient(N)*skyLight(vW)*low); o+=down*c*rim*(uSunCol*sh*.35+ambient(N)*.35);                                                                  // down glows at its edge against the light
  o+=tone*(uSunCol*sh*pow(max(dot(N,H),0.),power)*gloss*.14*step(0.,d)+skyAt(reflect(-V,N),eye?2.:5.)*gloss*(.035+(eye?.04:.3)*rim)*low*skyLight(vW)); gl_FragColor=vec4(air(o,vW),1.); }
#endif`;
export const wakes = { uWake: { value: Array.from({ length: WAKES }, () => new THREE.Vector4(1e6, 1e6, 0, 0)) }, uWakes: { value: 0 } };
const NAMES = ['mallard', 'tufted', 'duckling'], TURN = [[0.1, 0.13, 0.115], [0.07, 0.1, 0.06], [0.022, 0.034, 0.026]];
export class Ducks {
  constructor(scene, shadowScene, world) {
    this.w = world; this.list = []; this.wait = 0; this.calls = []; this.sets = NAMES.map((name, k) => { const uniforms = { uTurn: { value: new THREE.Vector3(...TURN[k]) } }, m = material({ vs: VS, fs: FS, uniforms, defines: { KIND: k }, side: THREE.DoubleSide }); return [false, true].map(coarse => { const g = shape(name, coarse), at = {}; for (const a of ['iP', 'iD', 'iH']) g.setAttribute(a, at[a] = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage)); g.instanceCount = 0; const a = new THREE.Mesh(g, m.main), b = new THREE.Mesh(g, m.shadow); a.frustumCulled = b.frustumCulled = false; b.userData.cascade = c => c === 0 && g.instanceCount > 0; scene.add(a); shadowScene.add(b); return { g, at, a, n: 0 }; }); });
  }
  // the water at a point where it is deep enough for a duck, and at the same level as where the duck is
  float(x, z, y) { const l = this.w.water(x, z), h = l && this.w.height(x, z); return l && h !== null && !(l.lake && U.uSnow.value.y > 0.3) && l.y - h > 0.13 && (l.lake || l.d < l.hw - 0.2) && (y === undefined || Math.abs(l.y - y) < 0.06) ? l : null; }
  add(flock, kind, sex, x, z, y, h, o = {}) { const d = { flock, kind, sex, x, z, y, h, v: 0.1, id: R(), size: kind === 2 ? rr(0.95, 1.15) : sex ? rr(0.9, 0.96) : rr(0.98, 1.04), r: kind === 2 ? 0.1 : 0.42, t: R() * 100, look: 0, turn: 0, best: h, room: 4, think: R() * 0.4, ...o }; this.list.push(d); return d; }
  settle(eye, first) {
    if (new Set(this.list.map(d => d.flock)).size >= 5 || this.list.length > MAX - 11) return; for (let k = 0; k < 30; k++) {
      const a = R() * 6.2832, e = rr(first ? 9 : 45, 140), x = eye.x + Math.cos(a) * e, z = eye.z + Math.sin(a) * e, l = this.float(x, z); if (!l || (!l.lake && l.hw < 1.2) || this.list.some(o => Math.hypot(o.x - x, o.z - z) < 15) || ![0, 1, 2, 3, 4, 5].every(i => this.float(x + Math.cos(i) * 0.6, z + Math.sin(i) * 0.6, l.y))) continue;
      const flock = {}, u = R(), kind = l.lake && u < 0.42 ? 1 : 0, family = this.young !== false && R() < 0.4, h = R() * 6.28; if (family) { const m = this.add(flock, kind, 1, x, z, l.y, h), n = 4 + R() * 6 | 0; let p = m; for (let i = 0; i < n; i++) { const X = x - Math.cos(h) * (0.35 + i * 0.16) + rr(-0.08, 0.08), Z = z - Math.sin(h) * (0.35 + i * 0.16) + rr(-0.08, 0.08), ok = this.float(X, Z, l.y); p = this.add(flock, 2, kind, ok ? X : x + rr(-0.4, 0.4), ok ? Z : z + rr(-0.4, 0.4), l.y, h, { lead: p, mother: m }); } return; }
      const n = l.lake ? 2 + R() * 5 | 0 : 2 + (R() < 0.35); for (let i = 0; i < n; i++) for (let t = 0; t < 12; t++) { const X = x + rr(-1, 1) * (0.5 + n * 0.45), Z = z + rr(-1, 1) * (0.5 + n * 0.45); if (!this.float(X, Z, l.y) || this.list.some(o => Math.hypot(o.x - X, o.z - Z) < 0.75)) continue; this.add(flock, kind, i % 2, X, Z, l.y, h + rr(-0.5, 0.5)); break; } return;
    }
  }
  steer(d, eye, far) {                                    // each wanders, keeps company with the rest but not too near them, and goes round the shore
    let wx, wz; const L = d.lead; if (L) { const bx = L.x - Math.cos(L.h) * (L.kind === 2 ? 0.17 : 0.36), bz = L.z - Math.sin(L.h) * (L.kind === 2 ? 0.17 : 0.36) + 0.06 * Math.sin(d.t * 0.5 + d.id * 9), ex = bx - d.x, ez = bz - d.z, e = Math.hypot(ex, ez); d.gap = e; const k = clamp(e * 6, 0, 1); wx = ex / (e + 1e-4) * k + Math.cos(L.h) * (1.1 - k); wz = ez / (e + 1e-4) * k + Math.sin(L.h) * (1.1 - k); }
    else { const w = d.course = (d.course ?? d.h) + 0.22 * Math.sin(d.t * 0.11 + d.id * 40) * 0.4; wx = Math.cos(w); wz = Math.sin(w); let cx = 0, cz = 0, n = 0; for (const o of this.list) if (o !== d && o.flock === d.flock && o.kind !== 2) { cx += o.x - d.x; cz += o.z - d.z; n++; } if (n) { const e = Math.hypot(cx, cz) / n, k = clamp((e - 1.7) * 0.4, 0, 1.8); wx += cx / n / (e + 0.1) * k; wz += cz / n / (e + 0.1) * k; } }
    for (const o of this.list) { if (o === d || o === L) continue; const ex = d.x - o.x, ez = d.z - o.z, e = Math.hypot(ex, ez) + 1e-4, r = (d.r + o.r) * 1.1; if (e < r && !(d.kind !== 2 && o.kind === 2)) { const k = (r - e) / r * 3; wx += ex / e * k; wz += ez / e * k; } } if (far < 5) { const k = (5 - far) * 0.5; wx += (d.x - eye.x) / far * k; wz += (d.z - eye.z) / far * k; }
    const want = Math.atan2(wz, wx), s0 = d.kind === 2 ? 0.45 : 1; let bs = -1e9; for (let i = 0; i < 13; i++) { const a = want + (i & 1 ? 1 : -1) * Math.ceil(i / 2) * 0.5; let room = 0; for (const r of [0.45, 1, 1.9, 3]) { if (!this.float(d.x + Math.cos(a) * r * s0, d.z + Math.sin(a) * r * s0, d.y)) break; room++; } const s = room * 1.3 - Math.ceil(i / 2) * 0.42 - Math.abs(Math.atan2(Math.sin(a - d.h), Math.cos(a - d.h))) * 0.25; if (s > bs) { bs = s; d.best = a; d.room = room; } if (!i && room === 4) break; } if (!L && Math.abs(Math.atan2(Math.sin(d.best - want), Math.cos(d.best - want))) > 0.4) d.course = d.best;
  }
  update(dt, eye, ox, oz) {
    if ((this.wait -= dt) < 0) { this.tries = (this.tries || 0) + 1; this.settle(eye, this.tries < 14); this.wait = this.tries < 14 ? 0.3 : 1.5; } for (const s of this.sets) for (const l of s) l.n = 0; const near = [];
    for (const d of this.list) {
      const far = Math.hypot(d.x - eye.x, d.z - eye.z) + 1e-3, big = d.kind !== 2; if (far > 200 || (U.uSnow.value.y > 0.3 && this.w.water(d.x, d.z)?.lake)) { d.gone = true; continue; }   /* none stay on a frozen lake */
      if (dt > 0) {
        d.t += dt; if ((d.think -= dt) < 0) { d.think = rr(0.3, 0.5); this.steer(d, eye, far); } if (d.lead?.gone) d.lead = d.mother.gone ? null : d.mother;
        const off = Math.atan2(Math.sin(d.best - d.h), Math.cos(d.best - d.h)), q = big ? 1 : 2.4; d.turn += (clamp(off * 0.8, -0.7, 0.7) * q - d.turn) * Math.min(1, dt * 1.6 * q); d.h += d.turn * dt; let pace = (0.17 + 0.09 * Math.sin(d.t * 0.17 + d.id * 20) + (far < 5 ? 0.15 : 0)) * (d.flock.slow = d.mother || !big ? 1 : 0.95); if (d.lead) pace = clamp(0.12 + (d.gap - 0.05) * 1.1, 0.03, 0.5); pace *= (d.room < 2 ? 0.4 : 1) * (1 - 0.6 * Math.min(1, Math.abs(off) * 0.8)); d.v += (pace - d.v) * Math.min(1, dt * (big ? 0.9 : 2.2));
        const X = d.x + Math.cos(d.h) * d.v * dt, Z = d.z + Math.sin(d.h) * d.v * dt, l = this.float(X, Z); if (l && Math.abs(l.y - d.y) < 0.5) { d.x = X; d.z = Z; d.y += (l.y - d.y) * Math.min(1, dt * 5); d.stuck = 0; } else { d.v *= 0.8; d.think = Math.min(d.think, 0.1); d.stuck = (d.stuck || 0) + dt; if (d.stuck > 12 && far > 30) d.gone = true; } d.look += (clamp(d.turn * 0.6 + 0.3 * Math.sin(d.t * 0.23 + d.id * 50) * Math.sin(d.t * 0.071 + d.id * 8), -0.55, 0.55) - d.look) * Math.min(1, dt * 1.2); if (big && d.sex && d.kind === 0 && far > 25 && far < 120 && R() < dt * 0.006) this.calls.push({ what: 'ducks', x: d.x, y: d.y, z: d.z });
      }
      const L = this.sets[d.kind][far < (big ? 13 : 6) ? 0 : 1]; if (far > (big ? 170 : 70) || L.n >= MAX) continue; const k = L.n++ * 4, wind = this.w.wind.z, b = big ? 1 : 2; L.at.iP.array.set([d.x - ox, d.y + 0.0025 * Math.sin(d.t * 1.7 + d.id * 9) * (1 + 2 * wind), d.z - oz, d.size], k); L.at.iD.array.set([Math.cos(d.h), Math.sin(d.h), b * 0.014 * Math.sin(d.t * 1.3 + d.id * 30) * (1 + wind), b * 0.01 * Math.sin(d.t * 1.1 + d.id * 12) * (1 + wind)], k); L.at.iH.array.set([d.look, d.sex, d.id, 0], k); if (far < 40) near.push([far * (big ? 1 : 2.5), d]);
    }
    this.list = this.list.filter(d => !d.gone); for (const s of this.sets) for (const l of s) { l.g.instanceCount = l.n; l.a.visible = l.n > 0; if (l.n) for (const a in l.at) l.at[a].needsUpdate = true; } near.sort((a, b) => a[0] - b[0]); wakes.uWakes.value = Math.min(WAKES, near.length); for (let i = 0; i < wakes.uWakes.value; i++) { const d = near[i][1]; wakes.uWake.value[i].set(d.x - ox, d.z - oz, d.h, (d.kind === 2 ? -1 : 1) * Math.max(0.01, d.v)); }
  }
}
