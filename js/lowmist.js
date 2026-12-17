/* Mist on the low ground. On a still, clear, cool night the air chills on the ground and drains down into the hollows,
   and it is dampest over marsh and still water: there the mist gathers, a few metres deep, and lies until the sun lifts it.
   Round the eye is kept a map, 1280 m square, of where the mist lies and how high it stands, found again a few rows each
   frame when the eye has gone far enough. Each point of the picture follows its ray through the mist in that map, and the
   mist lit by the sky and the low sun is laid over what lies behind. */
import * as THREE from 'three';
import { U, LIGHT } from './gfx.js';

const N = 160, CELL = 8, SPAN = N * CELL, ROWS = 4;
const FS = LIGHT + /* glsl */`
uniform sampler2D uDepth, uField; uniform vec2 uNF, uRes; uniform vec3 uLens; uniform mat3 uTurnV; uniform vec4 uAt; uniform float uLow;   /* the map's corner in the world's frame, the top of the highest mist and the height its values are measured from, and the bottom of the lowest */
float dens(vec3 p,vec4 f,float t){
  float w=texture2D(uNoise,p.xz/90.+vec2(t*.0016,t*.0009)).r*.6+texture2D(uNoise,p.xz/23.-vec2(t*.003,-t*.002)).g*.4, h=p.y-uAt.w, top=f.g+(w-.5)*2.2*f.b;
  return f.b*smoothstep(top+.4,top-1.8,h)*smoothstep(f.r-.6,f.r+.2,h)*(.45+w*1.1);
}
void main(){
  vec2 uv=gl_FragCoord.xy/uRes; float z=texture(uDepth,uv).x; bool sky=z>.99999; z=uNF.x*uNF.y/(uNF.y-z*(uNF.y-uNF.x));
  vec3 v=vec3((uv*2.-1.-vec2(0.,uLens.z))*uLens.xy,-1.); float D=sky?1e5:length(v)*z; v=normalize(uTurnV*v);
  float L=min(D,560.), n=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))), T=1., past=0., at=0., m=0.;
  // the march starts and ends at the mist's highest top, so a ray that passes well above it costs little
  float hi=uAt.w+uAt.z, lo=uAt.w+uLow, y=uCam.y; if((y>hi&&v.y>=0.)||(y<lo&&v.y<=0.)) discard;
  float a0=(hi-y)/v.y, a1=(lo-y)/v.y, s0=max(0.,min(a0,a1)), s1=min(L,abs(v.y)<1e-5?L:max(a0,a1)); if(y<=hi&&y>=lo) s0=0.; if(s1<=s0) discard;
  // most of the mist lies just above the ground, so a third of the steps are kept for the last stretch before it
  float e=D<=L?min(40.,(s1-s0)*.5):0.;
  for(int i=0;i<22;i++){ float k=(float(i)+n)/14., t=i<14?mix(s0,s1-e,mix(k,k*k,step(80.,s1-s0))):mix(s1-e,s1,(float(i-14)+n)/8.), st=t-past; past=t; vec3 p=uCam+v*t; vec2 q=(p.xz-uAt.xy)/${SPAN}.; if(q.x<0.||q.y<0.||q.x>1.||q.y>1.) continue;
    vec4 f=texture2D(uField,q); float e=min(min(q.x,q.y),min(1.-q.x,1.-q.y)); float d=dens(p,f,uTime)*smoothstep(0.,.07,e)*uDamp.y*.055; float a=exp(-d*st); at+=t*T*(1.-a); m+=T*(1.-a); T*=a; if(T<.02) break; }
  if(T>.995) discard;
  vec3 w=uCam+v*(at/max(m,1e-4)); float mu=dot(v,uSun), ph=.25+.4*pow(max(mu,0.),6.)+.1*mu*mu;
  vec3 col=ambient(vec3(0,1,0))*.95+uSunCol*smoothstep(-.06,.12,uSun.y)*ph*cloudShade(w)*.7;
  gl_FragColor=vec4(air(col,w)*(1.-T),T);
}`;

export class LowMist {
  constructor(wet, ground, water, depth, nf, lens) {
    this.ground = ground; this.water = water; this.data = new Uint16Array(N * N * 4); this.h = new Float32Array(N * N); this.wet = new Float32Array(N * N); this.lvl = new Float32Array(N * N); this.row = -1; this.cx = 1e9; this.cz = 1e9; this.has = false;
    this.tex = new THREE.DataTexture(this.data, N, N, THREE.RGBAFormat, THREE.HalfFloatType); this.tex.magFilter = this.tex.minFilter = THREE.LinearFilter; this.tex.wrapS = this.tex.wrapT = THREE.ClampToEdgeWrapping;
    const m = this.mat = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, vertexShader: 'void main(){ gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: FS });
    m.uniforms = { ...U, uDepth: depth, uNF: nf, uLens: lens, uField: { value: this.tex }, uTurnV: { value: new THREE.Matrix3() }, uAt: { value: new THREE.Vector4() }, uLow: { value: 0 } };
    const q = this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); q.frustumCulled = false; q.renderOrder = 9e5; q.visible = false; wet.add(q);
  }
  // the map is found a few rows a frame, round the place the eye had when it began, and shown when it is whole
  update(x, z, ox, oz, camera) {
    const on = U.uDamp.value.y > 0.01;
    if (on && this.row < 0 && (Math.abs(x - this.cx) > SPAN * 0.14 || Math.abs(z - this.cz) > SPAN * 0.14)) { this.row = 0; this.nx = Math.round(x / CELL) * CELL - SPAN / 2; this.nz = Math.round(z / CELL) * CELL - SPAN / 2; this.base = this.ground.heightAt(x, z) ?? 0; }
    if (this.row >= 0) { for (let j = this.row; j < Math.min(N, this.row + ROWS); j++) this.fill(j); this.row += ROWS; if (this.row >= N) { this.row = -1; this.finish(); } }
    this.mesh.visible = on && this.has; if (!this.mesh.visible) return;
    this.mat.uniforms.uTurnV.value.setFromMatrix4(camera.matrixWorld); this.mat.uniforms.uAt.value.set(this.x0 - ox, this.z0 - oz, this.topMax, this.b0); this.mat.uniforms.uLow.value = this.lowMin;
  }
  fill(j) {
    const g = this.ground, w = this.water;
    for (let i = 0; i < N; i++) { const k = j * N + i, x = this.nx + (i + 0.5) * CELL, z = this.nz + (j + 0.5) * CELL, h = g.heightAt(x, z), c = h == null ? null : g.coverAt(x, z), l = h == null ? null : w.levelAt(x, z);
      this.h[k] = h ?? NaN; this.wet[k] = c ? c.wet : 0; this.lvl[k] = l && l.y > h - 0.5 ? (l.lake ? l.y : -l.y - 1e4) : NaN; }   // still water keeps its level; running water only counts as damp
  }
  finish() {
    const H = this.h, n = N * N, base = this.base, blur = (a, r) => {   // a box blur by running sums, along the rows and then the columns, that passes over the missing values
      const o = new Float32Array(n), t = new Float32Array(n), S = new Float64Array(N + 1), C = new Float64Array(N + 1);
      const pass = (src, dst, step, line) => { for (let l = 0; l < N; l++) { for (let i = 0; i < N; i++) { const v = src[l * line + i * step]; S[i + 1] = S[i] + (v === v ? v : 0); C[i + 1] = C[i] + (v === v ? 1 : 0); }
        for (let i = 0; i < N; i++) { const lo = Math.max(0, i - r), hi = Math.min(N, i + r + 1), c = C[hi] - C[lo]; dst[l * line + i * step] = c ? (S[hi] - S[lo]) / c : NaN; } } };
      pass(a, t, 1, N); pass(t, o, N, 1); return o; };
    const wide = blur(H, 28), near = blur(H, 3), amt = new Float32Array(n), top = new Float32Array(n), floor = new Float32Array(n);
    for (let k = 0; k < n; k++) { const h = H[k]; if (h !== h) { amt[k] = 0; top[k] = floor[k] = NaN; continue; }
      const i = k % N, j = (k / N) | 0, gx = (H[j * N + Math.min(i + 1, N - 1)] - H[j * N + Math.max(i - 1, 0)]) / (2 * CELL), gz = (H[Math.min(j + 1, N - 1) * N + i] - H[Math.max(j - 1, 0) * N + i]) / (2 * CELL), slope = Math.hypot(gx || 0, gz || 0);
      const lv = this.lvl[k], lake = lv === lv && lv > -5e3, stream = lv === lv && !lake, low = Math.min(1, Math.max(0, (wide[k] - h - 1) / 10)), flat = 1 - Math.min(1, Math.max(0, (slope - 0.05) / 0.2));
      amt[k] = Math.max(lake ? 0.9 : 0, Math.min(1, 0.25 + this.wet[k] * 1.1 + (stream ? 0.3 : 0)) * low) * (0.35 + 0.65 * flat);   // the mist keeps to the low ground, thickest where it is wet
      floor[k] = lake ? lv : h - 20; top[k] = (lake ? lv : Math.min(near[k], h + 1)) + 1.2 + 4.5 * amt[k]; }
    const A = blur(amt, 2), Tp = blur(top, 2); let hi = -1e9, lo = 1e9;
    for (let k = 0; k < n; k++) { const a = A[k] === A[k] ? A[k] : 0, t = Tp[k] === Tp[k] ? Tp[k] - base : -999, f = floor[k] === floor[k] ? floor[k] - base : -999; if (a > 0.02) { hi = Math.max(hi, t + 1.5); lo = Math.min(lo, Math.max(f, H[k] === H[k] ? H[k] - base - 1 : t - 8)); }
      this.data[k * 4] = THREE.DataUtils.toHalfFloat(f); this.data[k * 4 + 1] = THREE.DataUtils.toHalfFloat(t); this.data[k * 4 + 2] = THREE.DataUtils.toHalfFloat(a); this.data[k * 4 + 3] = 0; }
    this.amt = A; this.tex.needsUpdate = true; this.x0 = this.nx; this.z0 = this.nz; this.b0 = base; this.topMax = Math.max(hi, -500); this.lowMin = Math.min(lo, this.topMax - 1); this.cx = this.nx + SPAN / 2; this.cz = this.nz + SPAN / 2; this.has = true;
  }
}
