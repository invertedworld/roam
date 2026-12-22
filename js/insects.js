/* Insects, drawn within some forty metres: butterflies and bees that go from flower to flower by day, dragonflies that
   patrol the water, and midges that dance over damp ground and water on still evenings. */
import * as THREE from 'three';
import { LIGHT, material } from './gfx.js';
import { clamp, smooth } from './util.js';
const R = Math.random, rr = (a, b) => a + (b - a) * R(), MAX = 460;
function shape() {                                        // part: 0 body, 1 fore wing, 2 hind wing; along; across; side. Body length 1, wing length 1
  const p = [], t = [], ix = []; let k = 0; const v = (P, T) => { p.push(...P); t.push(...T); return k++; };
  let prev = null; for (const [z, r] of [[-0.5, 0.01], [-0.42, 0.06], [-0.2, 0.085], [-0.02, 0.07], [0.04, 0.11], [0.2, 0.12], [0.28, 0.07], [0.34, 0.1], [0.44, 0.08], [0.5, 0.01]]) { const row = []; for (let i = 0; i < 6; i++) { const a = i / 6 * 6.2832; row.push(v([Math.sin(a) * r, Math.cos(a) * r, z], [0, z, Math.cos(a), 0])); } if (prev) for (let i = 0; i < 6; i++) { const e = (i + 1) % 6; ix.push(prev[i], row[i], prev[e], prev[e], row[i], row[e]); } prev = row; }
  const fore = [[0, 0.06], [0.45, 0.34], [0.85, 0.52], [1, 0.44], [0.98, 0.26], [0.86, 0.02], [0.55, -0.1], [0, -0.03]], hind = [[0, 0.02], [0.5, -0.02], [0.78, -0.14], [0.82, -0.36], [0.66, -0.6], [0.4, -0.68], [0.14, -0.5], [0, -0.1]];
  for (const s of [-1, 1]) [fore, hind].forEach((o, w) => { const m = v([s * 0.42, 0, w ? -0.28 : 0.16], [w + 1, 0.42, 0, s]), q = o.map(([x, z], i) => v([s * x, 0, z], [w + 1, x, i === 0 || i === 7 ? 0.6 : 1, s])); for (let i = 0; i < 8; i++) ix.push(m, q[i], q[(i + 1) % 8]); });
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3)); g.setAttribute('part', new THREE.BufferAttribute(new Float32Array(t), 4)); g.setIndex(ix); return g;
}
const VS = /* glsl */`
attribute vec4 part,iP,iD,iS,iA,iB; varying vec3 vW,vN; varying vec4 vT,vA,vB; varying float vK; varying vec2 vP; // iP place and size; iD heading and wing angle; iS body length, body breadth, wing length, wing breadth; iA wings and pattern; iB body
void main(){ vec3 q=position, n; float s=part.w; if(part.x<.5){ n=vec3(q.xy,0.)*8.; q*=vec3(iS.y,iS.y,iS.x); } else { float a=iD.w*(part.x>1.5?.92:1.), x=abs(q.x)*iS.z; q=vec3(s*cos(a)*x,sin(a)*x+.01,q.z*iS.z*iS.w+.1*iS.x); n=vec3(-s*sin(a),cos(a),0.); }
  vec3 f=normalize(iD.xyz), r=normalize(cross(vec3(0,1,0),f)), u=cross(f,r); vW=iP.xyz+(r*q.x+u*q.y+f*q.z)*iP.w; vN=r*n.x+u*n.y+f*n.z; vT=part; vP=vec2(abs(position.x),position.z); vA=iA; vB=iB; vK=part.y; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`;
const FS = /* glsl */`
#ifdef DEPTH
varying vec4 vT,vA; void main(){ if(vA.w<0.&&vT.x>.5) discard; gl_FragColor=vec4(1.); }
#else
varying vec3 vW,vN; varying vec4 vT,vA,vB; varying float vK; varying vec2 vP;
` + LIGHT + /* glsl */`
float dot_(vec2 p,vec2 c,float r){ return smoothstep(r,r*.6,distance(p,c)); }   /* a round spot on the wing: x out along it, y forward */
const vec3 INK=vec3(.022,.018,.016);
vec3 marks(vec3 c,float m,bool fore,vec2 p,float rim){ float tip=smoothstep(.68,.76,p.x);
  if(m<6.5){ /* red admiral: a scarlet band across the fore wing and round the hind, white spots at the tip */ if(fore){ float b=p.x*.8-p.y*.55; c=mix(c,vec3(.8,.09,.012),smoothstep(.27,.3,b)*smoothstep(.42,.39,b)); c=mix(c,vec3(.85),max(dot_(p,vec2(.78,.38),.075),max(dot_(p,vec2(.88,.28),.045),dot_(p,vec2(.9,.4),.04)))); } else c=mix(c,vec3(.78,.1,.012),smoothstep(.76,.82,rim)*(1.-dot_(p,vec2(.62,-.52),.04))*(1.-dot_(p,vec2(.44,-.6),.04))); return c; }
  if(m<7.5){ /* painted lady */ if(fore){ c=mix(c,INK,tip); c=mix(c,INK,max(dot_(p,vec2(.38,.16),.08),max(dot_(p,vec2(.56,.1),.09),dot_(p,vec2(.6,.3),.08)))); c=mix(c,vec3(.85),max(dot_(p,vec2(.8,.36),.06),max(dot_(p,vec2(.88,.24),.045),dot_(p,vec2(.9,.4),.035)))); } else c=mix(c,INK,max(max(dot_(p,vec2(.7,-.3),.05),dot_(p,vec2(.6,-.45),.05)),max(dot_(p,vec2(.42,-.53),.05),smoothstep(.93,.97,rim)))); return c; }
  if(m<8.5){ /* comma and fritillaries: orange, chequered with black */ vec2 q=p*vec2(8.,8.5)+vec2(.2*sin(p.y*20.),0.), f=fract(q)-.5; c=mix(c,INK,smoothstep(.3,.2,length(f))*step(.28,p.x)*.9); return mix(c,INK,smoothstep(.9,.95,rim)*.85); }
  if(m<9.5||(m>9.5&&m<10.5)){ /* meadow brown and gatekeeper: an orange patch, with an eye of black and white in it */ bool g=m>9.5; if(fore||g){ float a=fore?dot_(p,vec2(g?.5:.7,g?.16:.24),g?.42:.22):dot_(p,vec2(.45,-.32),.27); c=mix(c,vec3(.68,.27,.045),a); if(g) c=mix(c,vec3(.13,.07,.03),smoothstep(.84,.9,rim)); if(fore){ c=mix(c,INK,dot_(p,vec2(.76,.29),.075)); c=mix(c,vec3(.9),dot_(p,vec2(.77,.3),.028)); } } return c; }
  if(m<11.5){ /* speckled wood: cream dapples, and a row of eyes on the hind wing */ vec2 f=fract(p*vec2(5.2,5.6)+vec2(floor(p.y*5.6)*.5,0.))-.5; c=mix(c,vec3(.66,.56,.31),smoothstep(.3,.2,length(f))*step(.3,p.x)*.9); float e=fore?dot_(p,vec2(.84,.36),.06):max(dot_(p,vec2(.68,-.32),.06),max(dot_(p,vec2(.58,-.46),.06),dot_(p,vec2(.43,-.54),.055))); c=mix(c,INK,e); return c; }
  if(m<12.5){ /* marbled white */ vec2 q=p*vec2(5.4,6.)+vec2(.3*sin(p.y*17.),.25*sin(p.x*13.)); float k=step(.5,fract(q.x*.5+floor(q.y)*.5)); return mix(c,INK,max(k*step(.2,p.x)*smoothstep(.0,.06,min(fract(q.x),fract(q.y))),smoothstep(.88,.93,rim))); }
  if(m<13.5){ /* ringlet: small ringed eyes on velvet brown, a pale fringe */ float a=1e3; if(fore) a=min(distance(p,vec2(.76,.32)),distance(p,vec2(.74,.14))); else a=min(distance(p,vec2(.66,-.33)),min(distance(p,vec2(.56,-.47)),distance(p,vec2(.4,-.53)))); c=mix(c,vec3(.5,.36,.12),smoothstep(.066,.055,a)); c=mix(c,INK*.6,smoothstep(.046,.038,a)); c=mix(c,vec3(.85),smoothstep(.016,.01,a)); return mix(c,vec3(.55,.5,.42),smoothstep(.95,.98,rim)); }
  if(m<14.5){ /* small copper */ if(fore){ c=mix(c,INK,max(max(dot_(p,vec2(.34,.16),.06),dot_(p,vec2(.52,.2),.065)),max(dot_(p,vec2(.66,.34),.055),max(dot_(p,vec2(.72,.2),.055),dot_(p,vec2(.64,.06),.055))))); return mix(c,INK,smoothstep(.86,.91,rim)); } return mix(INK*1.6,c,smoothstep(.72,.77,rim)*smoothstep(.95,.9,rim)); }
  /* skippers: tawny, dusky at the edge */ return mix(c,vec3(.12,.065,.025),max(smoothstep(.76,.92,rim)*.9,fore?smoothstep(.03,.015,abs(p.y-.1-.2*(p.x-.4)))*step(.25,p.x)*step(p.x,.6):0.)); }
void main(){ vec3 V=normalize(uCam-vW), N=normalize(vN), c; bool wing=vT.x>.5; if(wing&&dot(N,V)<0.) N=-N; float m=vA.w, a=1.;
  if(!wing){ c=vB.rgb; if(vB.w>.5) c=mix(c,vB.w>1.5?vec3(.03,.2,.32):vec3(.42,.24,.02),step(.5,fract(vT.y*(vB.w>1.5?9.:3.4)+.2))); }
  else if(m<0.){ c=vec3(.5,.55,.58); float vein=step(.82,fract(vT.y*9.))*.3; a=.22+vein; if(dot(reflect(-V,N),uSun)>.8) a=.75; if(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)>a) discard; }
  else { c=vA.rgb; float tip=smoothstep(.7,.76,vT.y)*step(vT.x,1.5), rim=smoothstep(.8,.9,vT.z);
    if(m>5.5) c=marks(c,m,vT.x<1.5,vP,vT.z);
    else if(m>.5&&m<1.5){ c=mix(c,vec3(.03,.025,.02),rim*.9); vec2 e=vec2(vT.y-.74,vT.z-.62); float d=length(e*vec2(1.6,1.)); c=mix(c,vec3(.12,.2,.5),smoothstep(.2,.14,d)); c=mix(c,vec3(.6,.5,.2),smoothstep(.09,.05,d)); }   // an eye on each wing
    else if(m>1.5&&m<2.5) c=mix(c,vec3(.8,.28,.015),tip); else if(m>2.5&&m<3.5) c=mix(c,vec3(.75),rim*.8); else if(m>4.5) c=mix(c,vec3(.8,.3,.02),dot_(vP,vT.x<1.5?vec2(.56,.2):vec2(.44,-.3),.05)); else if(m>3.5) c=mix(c,vec3(.03),max(tip,rim*.75)*.85); else c=mix(c,vec3(.04),tip*.8); }
  float sh=shadowAt(vW,vec3(0,1,0))*cloudShade(vW), d=dot(N,uSun); gl_FragColor=vec4(air(c*(uSunCol*sh*(max(d,0.)+(wing?max(-d,0.)*.5:0.))+ambient(N)),vW),1.); }
#endif`;
/* Butterflies: a the wings' colour and pattern (see FS), b the body, s the body's length and breadth and the wing's length and
   breadth, w how often each is met in spring, summer and autumn, and wood how much oftener (or seldomer) among trees. */
export const KINDS = {
  white: { a: [0.8, 0.8, 0.74, 0], b: [0.12, 0.12, 0.11, 0], s: [0.02, 0.02, 0.029, 1], w: [2, 3, 1] }, orangetip: { a: [0.8, 0.8, 0.76, 2], b: [0.12, 0.12, 0.12, 0], s: [0.018, 0.018, 0.025, 1], w: [3, 0, 0] }, brimstone: { a: [0.72, 0.72, 0.09, 5], b: [0.2, 0.2, 0.1, 0], s: [0.022, 0.02, 0.031, 1], w: [3, 0.7, 0.7], wood: 1.5 },
  peacock: { a: [0.36, 0.055, 0.02, 1], b: [0.03, 0.025, 0.02, 0], s: [0.024, 0.022, 0.032, 1], w: [1.5, 1.7, 1.5] }, tortoiseshell: { a: [0.66, 0.17, 0.015, 4], b: [0.04, 0.03, 0.02, 0], s: [0.021, 0.02, 0.027, 1], w: [1.5, 2, 2] }, blue: { a: [0.14, 0.24, 0.72, 3], b: [0.1, 0.11, 0.16, 0], s: [0.014, 0.015, 0.017, 1], w: [0.6, 2.4, 0.5], wood: 0.2 },
  hollyblue: { a: [0.34, 0.42, 0.78, 3], b: [0.2, 0.22, 0.3, 0], s: [0.013, 0.014, 0.016, 1], w: [1.4, 0.8, 0], wood: 2.5 }, admiral: { a: [0.022, 0.018, 0.016, 6], b: [0.025, 0.02, 0.018, 0], s: [0.024, 0.022, 0.033, 1], w: [0.2, 1.2, 3] }, lady: { a: [0.68, 0.29, 0.11, 7], b: [0.12, 0.08, 0.05, 0], s: [0.023, 0.021, 0.032, 1], w: [0.2, 1.2, 1] },
  comma: { a: [0.62, 0.2, 0.025, 8], b: [0.08, 0.05, 0.025, 0], s: [0.02, 0.02, 0.026, 0.95], w: [0.9, 0.9, 1.8], wood: 2 }, brown: { a: [0.13, 0.075, 0.035, 9], b: [0.05, 0.035, 0.02, 0], s: [0.018, 0.017, 0.025, 1], w: [0, 3.2, 0.4], wood: 0.4 }, gatekeeper: { a: [0.16, 0.085, 0.035, 10], b: [0.06, 0.04, 0.02, 0], s: [0.016, 0.016, 0.02, 1], w: [0, 2, 0], wood: 1.2 },
  speckled: { a: [0.1, 0.062, 0.032, 11], b: [0.05, 0.035, 0.02, 0], s: [0.018, 0.017, 0.024, 1], w: [0.8, 0.8, 0.9], wood: 8 }, marbled: { a: [0.8, 0.79, 0.7, 12], b: [0.08, 0.08, 0.07, 0], s: [0.02, 0.019, 0.027, 1], w: [0, 1.7, 0], wood: 0.2 }, ringlet: { a: [0.045, 0.032, 0.024, 13], b: [0.03, 0.022, 0.018, 0], s: [0.018, 0.017, 0.024, 1], w: [0, 1.4, 0], wood: 2 },
  copper: { a: [0.85, 0.22, 0.015, 14], b: [0.1, 0.07, 0.04, 0], s: [0.013, 0.014, 0.0165, 1], w: [0.6, 1.1, 0.9], wood: 0.2 }, fritillary: { a: [0.68, 0.27, 0.04, 8], b: [0.13, 0.09, 0.04, 0], s: [0.024, 0.022, 0.033, 1], w: [0.3, 1, 0], wood: 1.5 }, skipper: { a: [0.62, 0.3, 0.05, 15], b: [0.25, 0.16, 0.06, 0], s: [0.016, 0.022, 0.0145, 0.8], w: [0, 1.6, 0], wood: 0.3 },
  bee: { a: [1, 1, 1, -1], b: [0.02, 0.016, 0.012, 1], s: [0.021, 0.05, 0.016, 0.7] }, dragon: { a: [1, 1, 1, -1], b: [0.02, 0.12, 0.2, 2], s: [0.068, 0.02, 0.044, 0.42] }, damsel: { a: [1, 1, 1, -1], b: [0.01, 0.16, 0.42, 0], s: [0.036, 0.009, 0.021, 0.4] }, midge: { a: [1, 1, 1, -1], b: [0.02, 0.02, 0.018, 0], s: [0.006, 0.012, 0.006, 0.8] },
};
const YEAR = { spring: 0, summer: 1, autumn: 2 }, FLIES = Object.keys(KINDS).filter(k => KINDS[k].w), about = (k, y, wood) => (KINDS[k].w[y] || 0) * (wood > 0.4 ? KINDS[k].wood ?? 0.5 : 1);
const pick = (y, wood) => { let t = R() * FLIES.reduce((s, k) => s + about(k, y, wood), 0); for (const k of FLIES) if ((t -= about(k, y, wood)) < 0) return k; return FLIES[0]; };
export class Insects {
  constructor(scene, world) {
    this.w = world; this.list = []; this.wait = 0; const g = this.g = shape(); this.at = {}; for (const a of ['iP', 'iD', 'iS', 'iA', 'iB']) { this.at[a] = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute(a, this.at[a]); } g.instanceCount = 0;
    const a = new THREE.Mesh(g, material({ vs: VS, fs: FS, side: THREE.DoubleSide }).main); a.frustumCulled = false; scene.add(a);   // they cast no shadow: the beat of a wing would make it flash
  }
  spawn(eye, day, calm, dusk, y) {
    const n = {}; for (const i of this.list) n[i.type] = (n[i.type] || 0) + 1; const add = (type, kind, x, y, z) => this.list.push({ type, kind, K: KINDS[kind], x, y, z, vx: 0, vy: 0, vz: 0, home: [x, y, z], t: R() * 50, rest: 0, to: null, size: rr(0.9, 1.15), hx: R() - 0.5, hz: R() - 0.5 });
    const a = R() * 6.28, d = rr(6, 26), x = eye.x + Math.cos(a) * d, z = eye.z + Math.sin(a) * d;
    if (day > 0.2 && calm > 0.2) { if ((n.fly || 0) < [12, 24, 13][y] * day * calm) { const f = this.w.flower(eye.x, eye.z, 28); if (f) add('fly', pick(y, this.w.cover(f[0], f[2])?.wood ?? 0), f[0], f[1] + 0.5, f[2]); } if ((n.bee || 0) < 18 * day * calm) { const f = this.w.flower(eye.x, eye.z, 18); if (f) add('bee', 'bee', ...f); } }
    if (day > 0.3 && calm > 0.3 && (n.dragon || 0) < 7) { const l = this.w.water(x, z); if (l && l.y - (this.w.height(x, z) ?? 1e9) > 0.03) add('dragon', R() < 0.4 ? 'dragon' : 'damsel', x, l.y + 0.6, z); }
    if (dusk > 0.2 && calm > 0.45 && (n.midge || 0) < 200) { const l = this.w.water(x, z), g = this.w.height(x, z), c = this.w.cover(x, z); if (g !== null && (l || (c && c.wet > 0.6))) for (let i = 0; i < 45; i++) add('midge', 'midge', x, Math.max(g, l ? l.y : g) + 1.6, z); }
  }
  update(dt, eye, sunY, rain, wind, uw, ox, oz, season = 'summer') {
    const y = YEAR[season] ?? 1, day = smooth(0.06, 0.3, sunY) * (1 - smooth(0.02, 0.12, rain)), calm = 1 - smooth(0.35, 0.75, wind), dusk = smooth(0.2, 0.06, sunY) * smooth(-0.22, -0.08, sunY) * (1 - smooth(0.01, 0.06, rain)); if ((this.wait -= dt) < 0) { this.wait = 0.12; this.spawn(eye, day, calm, dusk, y); }
    let n = 0; this.bee = 0; this.beePan = 0; const { iP, iD, iS, iA, iB } = this.at; let nearest = 1e9;
    for (const i of this.list) {
      const K = i.K, dx = i.x - eye.x, dz = i.z - eye.z, d = Math.hypot(dx, i.y - eye.y, dz); i.t += dt; if (d > 42 || (d > 9 && i.type === 'fly' && !K.w[y] && R() < dt * 0.4) || (d > 12 && R() < dt * 0.5 && ((i.type === 'midge' ? dusk : day) * calm < 0.15))) { i.dead = true; continue; } let wing = 0.1, tx, ty, tz, sp = 1, jit = 0;
      if (i.type === 'midge') { const q = i.t * 2.2 + i.hx * 40; i.x = i.home[0] + Math.sin(q * 1.1) * 0.35 + i.hx * 1.3 + Math.sin(i.t * 0.2) * 0.4; i.y = i.home[1] + Math.sin(q * 2.3 + i.hz * 9) * 0.35 + (i.hx + i.hz) * 0.8; i.z = i.home[2] + Math.cos(q * 0.9) * 0.35 + i.hz * 1.3; i.vx = Math.cos(q); i.vz = -Math.sin(q); wing = Math.sin(i.t * 200) * 0.8; }
      else {
        if (i.rest > 0) { i.rest -= dt; i.vx *= 0.9; i.vz *= 0.9; i.vy = 0; wing = i.type === 'bee' ? 0.5 : i.type === 'dragon' ? 0.05 : 0.75 + 0.7 * Math.sin(i.t * 1.3); if (i.type === 'fly' && d < 1.1) i.rest = 0; }
        else {
          if (!i.to) { if (i.type === 'dragon') { const a = R() * 6.28, r = rr(1, 7), x = i.home[0] + Math.cos(a) * r, z = i.home[2] + Math.sin(a) * r, l = this.w.water(x, z); i.to = l ? [x, l.y + rr(0.15, 1.1), z] : [...i.home]; } else i.to = this.w.flower(i.x, i.z, i.type === 'bee' ? 4 : 11) || [i.x + rr(-5, 5), i.y, i.z + rr(-5, 5)]; i.by = i.t + 14; }
          [tx, ty, tz] = i.to; const e = Math.hypot(tx - i.x, tz - i.z), g = this.w.height(i.x, i.z); sp = i.type === 'fly' ? 1.7 : i.type === 'bee' ? 2.2 : 4.5; jit = i.type === 'fly' ? 2.4 : i.type === 'bee' ? 0.9 : 0.4; if (e > 0.6) ty += i.type === 'fly' ? 0.45 : 0.2; if (e < 0.07 && Math.abs(ty - i.y) < 0.12 || i.t > i.by) { i.rest = i.type === 'fly' ? rr(2, 9) : i.type === 'bee' ? rr(0.8, 3.5) : R() < 0.4 ? 0 : rr(0.5, 2); i.to = null; i.vx *= 0.1; i.vz *= 0.1; i.vy = 0; }
          else { const l = Math.max(e, 0.25), k = Math.min(1, dt * (i.type === 'dragon' ? 5 : 3.5)), f = Math.min(1, e * 1.6 + 0.12); i.vx += ((tx - i.x) / l * sp * f + jit * f * Math.sin(i.t * 5.1 + i.hx * 30) - i.vx) * k; i.vz += ((tz - i.z) / l * sp * f + jit * f * Math.cos(i.t * 4.3 + i.hz * 30) - i.vz) * k; i.vy += ((ty - i.y) * 2.2 + jit * 0.55 * f * Math.sin(i.t * 7.7 + i.hx * 11) - i.vy) * k; i.x += (i.vx + uw.x * uw.z * 0.25) * dt; i.z += (i.vz + uw.y * uw.z * 0.25) * dt; i.y += i.vy * dt; if (g !== null && i.y < g + 0.05) i.y = g + 0.05; }
          wing = i.type === 'fly' ? 0.35 + 1.0 * Math.sin(i.t * 52) : 0.25 + 0.75 * Math.sin(i.t * 190 + i.hx);
        }
        if (i.type === 'bee' && d < nearest) { nearest = d; this.beeAt = [dx, dz]; }
      }
      if (n < MAX) { const k = n * 4, h = Math.hypot(i.vx, i.vz); if (h > 0.15) { i.hx2 = i.vx / h; i.hz2 = i.vz / h; } iP.array.set([i.x - ox, i.y, i.z - oz, i.size], k); iD.array.set([i.hx2 ?? 1, i.type === 'bee' ? 0.15 : 0.08, i.hz2 ?? 0, wing], k); iS.array.set(K.s, k); iA.array.set(K.a, k); iB.array.set(K.b, k); n++; }
    }
    this.near = nearest; this.list = this.list.filter(i => !i.dead); this.g.instanceCount = n; for (const a in this.at) this.at[a].needsUpdate = true;
  }
}
