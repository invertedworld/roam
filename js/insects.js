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
attribute vec4 part,iP,iD,iS,iA,iB; varying vec3 vW,vN; varying vec4 vT,vA,vB; varying float vK; // iP place and size; iD heading and wing angle; iS body length, body breadth, wing length, wing breadth; iA wings and pattern; iB body
void main(){ vec3 q=position, n; float s=part.w; if(part.x<.5){ n=vec3(q.xy,0.)*8.; q*=vec3(iS.y,iS.y,iS.x); } else { float a=iD.w*(part.x>1.5?.92:1.), x=abs(q.x)*iS.z; q=vec3(s*cos(a)*x,sin(a)*x+.01,q.z*iS.z*iS.w+.1*iS.x); n=vec3(-s*sin(a),cos(a),0.); }
  vec3 f=normalize(iD.xyz), r=normalize(cross(vec3(0,1,0),f)), u=cross(f,r); vW=iP.xyz+(r*q.x+u*q.y+f*q.z)*iP.w; vN=r*n.x+u*n.y+f*n.z; vT=part; vT.z=part.z; vA=iA; vB=iB; vK=part.y; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`;
const FS = /* glsl */`
#ifdef DEPTH
varying vec4 vT,vA; void main(){ if(vA.w<0.&&vT.x>.5) discard; gl_FragColor=vec4(1.); }
#else
varying vec3 vW,vN; varying vec4 vT,vA,vB; varying float vK;
` + LIGHT + /* glsl */`
void main(){ vec3 V=normalize(uCam-vW), N=normalize(vN), c; bool wing=vT.x>.5; if(wing&&dot(N,V)<0.) N=-N; float m=vA.w, a=1.;
  if(!wing){ c=vB.rgb; if(vB.w>.5) c=mix(c,vB.w>1.5?vec3(.03,.2,.32):vec3(.42,.24,.02),step(.5,fract(vT.y*(vB.w>1.5?9.:3.4)+.2))); }
  else if(m<0.){ c=vec3(.5,.55,.58); float vein=step(.82,fract(vT.y*9.))*.3; a=.22+vein; if(dot(reflect(-V,N),uSun)>.8) a=.75; if(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)>a) discard; }
  else { c=vA.rgb; float tip=smoothstep(.7,.76,vT.y)*step(vT.x,1.5), rim=smoothstep(.8,.9,vT.z);
    if(m>.5&&m<1.5){ c=mix(c,vec3(.03,.025,.02),rim*.9); vec2 e=vec2(vT.y-.74,vT.z-.62); float d=length(e*vec2(1.6,1.)); c=mix(c,vec3(.12,.2,.5),smoothstep(.2,.14,d)); c=mix(c,vec3(.6,.5,.2),smoothstep(.09,.05,d)); }   // an eye on each wing
    else if(m>1.5&&m<2.5) c=mix(c,vec3(.8,.28,.015),tip); else if(m>2.5&&m<3.5) c=mix(c,vec3(.75),rim*.8); else if(m>3.5) c=mix(c,vec3(.03),max(tip,rim*.75)*.85); else c=mix(c,vec3(.04),tip*.8); }
  float sh=shadowAt(vW,vec3(0,1,0))*cloudShade(vW), d=dot(N,uSun); gl_FragColor=vec4(air(c*(uSunCol*sh*(max(d,0.)+(wing?max(-d,0.)*.5:0.))+ambient(N)),vW),1.); }
#endif`;
//                 wings                      pattern  body                 stripe  size: body, breadth, wing, wing breadth   chance
export const KINDS = {
  white: { a: [0.8, 0.8, 0.74, 0], b: [0.12, 0.12, 0.11, 0], s: [0.02, 0.02, 0.029, 1], w: 3 }, orangetip: { a: [0.8, 0.8, 0.76, 2], b: [0.12, 0.12, 0.12, 0], s: [0.018, 0.018, 0.025, 1], w: 1 }, brimstone: { a: [0.72, 0.72, 0.09, 5], b: [0.2, 0.2, 0.1, 0], s: [0.022, 0.02, 0.031, 1], w: 1 },
  peacock: { a: [0.36, 0.055, 0.02, 1], b: [0.03, 0.025, 0.02, 0], s: [0.024, 0.022, 0.032, 1], w: 2 }, blue: { a: [0.12, 0.2, 0.62, 3], b: [0.1, 0.11, 0.16, 0], s: [0.014, 0.015, 0.017, 1], w: 2 }, brown: { a: [0.14, 0.075, 0.03, 1], b: [0.05, 0.035, 0.02, 0], s: [0.018, 0.017, 0.024, 1], w: 2 }, tortoiseshell: { a: [0.62, 0.16, 0.015, 4], b: [0.04, 0.03, 0.02, 0], s: [0.021, 0.02, 0.027, 1], w: 2 },
  bee: { a: [1, 1, 1, -1], b: [0.02, 0.016, 0.012, 1], s: [0.021, 0.05, 0.016, 0.7] }, dragon: { a: [1, 1, 1, -1], b: [0.02, 0.12, 0.2, 2], s: [0.068, 0.02, 0.044, 0.42] }, damsel: { a: [1, 1, 1, -1], b: [0.01, 0.16, 0.42, 0], s: [0.036, 0.009, 0.021, 0.4] }, midge: { a: [1, 1, 1, -1], b: [0.02, 0.02, 0.018, 0], s: [0.006, 0.012, 0.006, 0.8] },
};
const FLIES = Object.keys(KINDS).filter(k => KINDS[k].w), pick = () => { let t = R() * FLIES.reduce((s, k) => s + KINDS[k].w, 0); for (const k of FLIES) if ((t -= KINDS[k].w) < 0) return k; return FLIES[0]; };
export class Insects {
  constructor(scene, world) {
    this.w = world; this.list = []; this.wait = 0; const g = this.g = shape(); this.at = {}; for (const a of ['iP', 'iD', 'iS', 'iA', 'iB']) { this.at[a] = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute(a, this.at[a]); } g.instanceCount = 0;
    const a = new THREE.Mesh(g, material({ vs: VS, fs: FS, side: THREE.DoubleSide }).main); a.frustumCulled = false; scene.add(a);   // they cast no shadow: the beat of a wing would make it flash
  }
  spawn(eye, day, calm, dusk) {
    const n = {}; for (const i of this.list) n[i.type] = (n[i.type] || 0) + 1; const add = (type, kind, x, y, z) => this.list.push({ type, kind, K: KINDS[kind], x, y, z, vx: 0, vy: 0, vz: 0, home: [x, y, z], t: R() * 50, rest: 0, to: null, size: rr(0.9, 1.15), hx: R() - 0.5, hz: R() - 0.5 });
    const a = R() * 6.28, d = rr(6, 26), x = eye.x + Math.cos(a) * d, z = eye.z + Math.sin(a) * d;
    if (day > 0.2 && calm > 0.2) { if ((n.fly || 0) < 16 * day * calm) { const f = this.w.flower(eye.x, eye.z, 28); if (f) add('fly', pick(), f[0], f[1] + 0.5, f[2]); } if ((n.bee || 0) < 18 * day * calm) { const f = this.w.flower(eye.x, eye.z, 18); if (f) add('bee', 'bee', ...f); } }
    if (day > 0.3 && calm > 0.3 && (n.dragon || 0) < 7) { const l = this.w.water(x, z); if (l && l.y - (this.w.height(x, z) ?? 1e9) > 0.03) add('dragon', R() < 0.4 ? 'dragon' : 'damsel', x, l.y + 0.6, z); }
    if (dusk > 0.2 && calm > 0.45 && (n.midge || 0) < 200) { const l = this.w.water(x, z), g = this.w.height(x, z), c = this.w.cover(x, z); if (g !== null && (l || (c && c.wet > 0.6))) for (let i = 0; i < 45; i++) add('midge', 'midge', x, Math.max(g, l ? l.y : g) + 1.6, z); }
  }
  update(dt, eye, sunY, rain, wind, uw, ox, oz) {
    const day = smooth(0.06, 0.3, sunY) * (1 - smooth(0.02, 0.12, rain)), calm = 1 - smooth(0.35, 0.75, wind), dusk = smooth(0.2, 0.06, sunY) * smooth(-0.22, -0.08, sunY) * (1 - smooth(0.01, 0.06, rain)); if ((this.wait -= dt) < 0) { this.wait = 0.12; this.spawn(eye, day, calm, dusk); }
    let n = 0; this.bee = 0; this.beePan = 0; const { iP, iD, iS, iA, iB } = this.at; let nearest = 1e9;
    for (const i of this.list) {
      const K = i.K, dx = i.x - eye.x, dz = i.z - eye.z, d = Math.hypot(dx, i.y - eye.y, dz); i.t += dt; if (d > 42 || (d > 12 && R() < dt * 0.5 && ((i.type === 'midge' ? dusk : day) * calm < 0.15))) { i.dead = true; continue; } let wing = 0.1, tx, ty, tz, sp = 1, jit = 0;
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
