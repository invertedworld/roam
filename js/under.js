/* Under the water. The surface near the eye is taken as a plane that leans with the stream and trembles a little. Each point
   of the picture belongs to the air or to the water by the side of that surface on which its line of sight begins, at the
   near plane, so that a view half in the water shows both, with the water's edge drawn across it. The part under water is
   filled first with what is seen through it, dimmed and tinted with distance, and lit from above; the surface itself is
   then drawn over that from below by the water's own shader (water.js), and what floats in the water over that. */
import * as THREE from 'three';
import { U, LIGHT } from './gfx.js';

// how far below the surface the line of sight begins, in metres; less than nought in the air. The water's colour and clearness
export const DIVE = /* glsl */`
uniform vec4 uDive; uniform vec4 uDeepAt;   /* the surface at the eye, its slope, and whether the eye is near it or under it; how clear the water is, how much light reaches the eye's depth, how much the falls near by churn it, and how far it is thinned under a deep flood */
/* the line trembles above the true level when the eye is over the water and below it when the eye is under, so that no
   point is left between them for which neither the surface nor the water is drawn; see "over" in water.js */
float diveAt(vec2 s){ if(uDive.w<.5) return -1.; vec3 q=vec3((s*2.-1.+vec2(uProj[2][0],uProj[2][1]))/vec2(uProj[0][0],uProj[1][1])*uNF.x,-uNF.x), o=q*mat3(uView); vec2 p=uCam.xz+o.xz;
  return uDive.x+dot(uDive.yz,o.xz)+clamp(uCam.y-uDive.x,-.012,.012)+.007*sin(dot(p,vec2(9.,5.))+uTime*2.1)+.005*sin(dot(p,vec2(-13.,17.))+uTime*3.1)-(uCam.y+o.y); }
vec3 murk(float silt){ return (mix(vec3(.225,.175,.235),vec3(.15,.085,.09),uDeepAt.x)+vec3(.12,.24,.32)*silt)*uDeepAt.w; }   /* what each metre takes from the light */
vec3 murkCol(vec3 v,float silt){ vec3 l=uSunCol*max(uSun.y,0.)*.34*cloudShade(uCam)+skyAt(vec3(0,1,0),8.)*1.1, b=mix(mix(vec3(.05,.064,.036),vec3(.02,.06,.057),uDeepAt.x),vec3(.1,.07,.035),min(silt*1.2,1.));
  return b*l*uDeepAt.y*(.62+.6*smoothstep(-.7,1.,v.y)+.35*pow(max(dot(v,normalize(vec3(uSun.x*.75,max(uSun.y,.2)+.35,uSun.z*.75))),0.),5.)*step(0.,uSun.y)); }
`;
const HEAD = `uniform sampler2D uScene,uDepth,uSurf; uniform vec2 uRes,uNF; uniform mat4 uProj,uView; uniform float uSilt;
`, FULL = 'void main(){ gl_Position=vec4(position.xy,0.,1.); }';
const FS = HEAD + LIGHT + DIVE + /* glsl */`
float lin(float z){ return uNF.x*uNF.y/(uNF.y-z*(uNF.y-uNF.x)); }
// light gathered by the ripples overhead into a moving net: a value about 1, with bright threads
float net(vec2 p,float soft){ vec4 a=textureLod(uSurf,p/2.6+uTime*vec2(.017,.011),soft), b=textureLod(uSurf,p*mat2(.8,.6,-.6,.8)/1.9-uTime*vec2(.013,.019),soft); float c=clamp(1.-abs((a.r-.5)*1.7+(b.g-.5)*1.9+(a.g-b.r)*.8)*(1.+soft*.25),0.,1.); return .72+.3*pow(c,4.)+.85*pow(c,14.); }
void main(){
  vec2 s=gl_FragCoord.xy/uRes; float h=diveAt(s); if(h<0.) discard;
  vec3 e=vec3((s*2.-1.+vec2(uProj[2][0],uProj[2][1]))/vec2(uProj[0][0],uProj[1][1]),-1.); float q=length(e); vec3 v=normalize(e*mat3(uView));
  float D=lin(texture2D(uDepth,s).x)*q; vec3 c=min(texture2D(uScene,s).rgb,vec3(20.)), w=uCam+v*D, ext=murk(uSilt), m=murkCol(v,uSilt);
  float dep=uDive.x+dot(uDive.yz,w.xz-uCam.xz)-w.y, sh=uSun.y>.0?smoothstep(0.,.25,uSun.y):0.; vec2 sl=uSun.xz/max(uSun.y,.35)*.75;
  if(dep>0.){ float lit=D<60.?shadowAt(w,vec3(0,1,0))*cloudShade(w)*sh:0.; c*=exp(-ext*dep*.8)*mix(1.,net(w.xz+sl*dep,1.6+min(dep*.5,2.)+D*.08),lit*exp(-dep*.16)*exp(-D*.05)); } else { D=min(D,max((uDive.x-uCam.y)/max(v.y-dot(uDive.yz,v.xz),.00001),.0)+3.); c=mix(c,m,.5); }
  vec3 x=exp(-ext*D); c=c*x+m*(1.-x);
  /* shafts: where the net of light overhead is bright, the water beneath it glows along the way the sun looks down */
  if(sh>0.){ float n=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))), g=0., L=min(D,11.); for(int i=0;i<9;i++){ vec3 p=uCam+v*L*(float(i)+n)/9.; float d=max(uDive.x-p.y,0.); g+=max(net((p.xz+sl*d)*.42,3.)-.8,0.)*exp(-d*.22)*exp(-L*(float(i)+n)/9.*.16); }
    c+=uSunCol*mix(vec3(.05,.066,.03),vec3(.034,.07,.066),uDeepAt.x)*g/9.*L*.05*sh*cloudShade(uCam)*shadowAt(uCam+v*2.,vec3(0,1,0))*(.35+1.4*pow(max(dot(v,uSun),0.),3.))*uDeepAt.y; }
  gl_FragColor=vec4(c,1.);
}`;
// what floats in the water: specks and shreds that drift with it, and near a fall the bubbles it has carried under
const MVS = HEAD + /* glsl */`
attribute vec4 drop; uniform float uTime; uniform vec3 uCam; uniform vec2 uDrift; uniform vec4 uDive; uniform vec4 uDeepAt; varying vec2 vU; varying float vA,vZ,vB;
void main(){ vA=0.; gl_Position=vec4(2.); if(uDive.w<.5) return; float bub=step(1.-.32*uDeepAt.z,drop.w), R=mix(1.6,6.5,drop.z*drop.z); vec3 p=(drop.xyz-.5)*2.*R; p.xz+=uDrift*(.7+.6*drop.w); p.y+=bub*uTime*(.35+.5*drop.x); p+=.09*vec3(sin(uTime*(.3+drop.x*.4)+drop.y*40.),sin(uTime*(.23+drop.z*.3)+drop.x*40.),cos(uTime*(.27+drop.y*.4)+drop.z*40.));
  p=mod(p-uCam+R,2.*R)-R+uCam; if(p.y>uDive.x+dot(uDive.yz,p.xz-uCam.xz)-.03) return; vec4 c=viewMatrix*vec4(p,1.); float l=-c.z, r=mix(.0016+.0055*pow(fract(drop.w*37.),4.),.003+.007*fract(drop.w*23.),bub); vU=vec2(position.x,position.y*2.-1.); float a=drop.x*6.28+uTime*.3*(drop.y-.5); vec2 o=mat2(cos(a),sin(a),-sin(a),cos(a))*(vU*vec2(1.,mix(.35+.65*fract(drop.w*13.),1.,bub)));
  c.xy+=o*max(r,l*.0009); vZ=l; vB=bub; vA=smoothstep(.16,.45,l)*(1.-smoothstep(R*.6,R,length(p-uCam)))*mix(.75,.7,bub)*min(1.,r/(l*.0009)); gl_Position=projectionMatrix*c; }`;
const MFS = HEAD + LIGHT + DIVE + /* glsl */`
varying vec2 vU; varying float vA,vZ,vB;
void main(){ vec2 s=gl_FragCoord.xy/uRes; float z=texture2D(uDepth,s).x, r=dot(vU,vU); if(r>1.||uNF.x*uNF.y/(uNF.y-z*(uNF.y-uNF.x))<vZ||diveAt(s)<.004) discard; vec3 m=murkCol(vec3(0,.6,0),uSilt); float rim=smoothstep(.45,.95,r); gl_FragColor=vec4(mix(m*4.2+uSunCol*.02*max(uSun.y,0.)*uDeepAt.y,m*(1.6+6.*rim)+uSunCol*.05*step(length(vU-vec2(-.3,.4)),.25)*uDeepAt.y,vB),vA*mix(1.-r,.25+.75*rim,vB)*exp(-vZ*.18)); }`;
// the water's edge across the lens: the skin of the water is seen edge on, dark below and bright where it bends the light
const LFS = HEAD + LIGHT + DIVE + /* glsl */`
void main(){ vec2 s=gl_FragCoord.xy/uRes; float h=diveAt(s); if(uDive.w<.5||abs(h)>.03) discard; float w=.0032, up=smoothstep(w*2.6,0.,abs(h-w*.4)), lo=smoothstep(w*1.1,0.,abs(h+w*.9)); if(up+lo<.01) discard;
  float y=clamp(.5+h/w*.16,0.,1.); vec3 c=mix(min(texture2D(uScene,clamp(vec2(s.x,1.-s.y),.02,.98)).rgb,vec3(3.))*.55,murkCol(vec3(0,.3,0),uSilt)*1.1,.55); c+=skyAt(vec3(0,1,0),6.)*lo*.55; gl_FragColor=vec4(c,clamp(max(up*.85,lo*.6),0.,1.)); }`;
export class Under {
  constructor(wet, water, drops) {
    this.dive = { value: new THREE.Vector4(0, 0, 0, 0) }; this.deep = { value: new THREE.Vector4(1, 1, 0, 1) }; this.drift = { value: new THREE.Vector2() }; this.on = false; this.reach = 0; this.in = false; this.water = water; const W = water.u; W.uDive = this.dive; W.uDeepAt = this.deep;
    const u = { ...U, uScene: W.uScene, uDepth: W.uDepth, uSurf: W.uSurf, uNF: W.uNF, uProj: W.uProj, uView: W.uView, uDive: this.dive, uDeepAt: this.deep, uDrift: this.drift }, quad = new THREE.PlaneGeometry(2, 2), add = (g, o, order) => { const m = new THREE.ShaderMaterial({ depthWrite: false, ...o }); m.uniforms = u; const q = new THREE.Mesh(g, m); q.frustumCulled = false; q.renderOrder = order; q.visible = false; wet.add(q); return q; };
    this.meshes = [add(quad, { vertexShader: FULL, fragmentShader: FS, depthTest: false }, -100), add(drops, { vertexShader: MVS, fragmentShader: MFS, transparent: true, depthTest: true, side: THREE.DoubleSide }, 60), add(quad, { vertexShader: FULL, fragmentShader: LFS, transparent: true, depthTest: false }, 2e6)];
  }
  /* the surface at the eye: its height, its lean found from the heights a little way off, and the current there, which carries
     what floats. x, z: where the eye is in the world; eye: the same in the scene. this.reach is
     how far from the eye the picture begins. Under a flood many metres deep the water is thinned in proportion, so that the
     drowned ground can be made out from the surface whatever the level */
  update(x, z, eye, dt, falls) {
    const l = this.water.levelAt(x, z), y = l ? l.y : null, d = this.dive.value; this.level = y; this.on = y !== null && eye.y < y + Math.max(0.3, this.reach); this.in = y !== null && eye.y < y - 0.02; for (const m of this.meshes) m.visible = this.on; if (!this.on) { d.w = 0; return; }
    const s = this.water.sheetAt(x), sea = s !== null && y <= s + 0.01; let gx = sea ? U.uSea.value.y : 0, gz = 0; if (!l.lake) { const e = 0.7, a = this.water.levelAt(x + e, z)?.y ?? y, b = this.water.levelAt(x - e, z)?.y ?? y, c = this.water.levelAt(x, z + e)?.y ?? y, f = this.water.levelAt(x, z - e)?.y ?? y, k = Math.max(1, Math.hypot(a - b, c - f) / (2 * e) / 0.5); gx = (a - b) / (2 * e) / k; gz = (c - f) / (2 * e) / k; }
    d.set(y, gx, gz, 1); const clear = this.water.clearness(x, l, y), deep = Math.max(0, y - eye.y), thin = sea ? 1 / (1 + Math.max(0, U.uLevel.value - 1) / 5.5) : 1; this.deep.value.set(clear, Math.exp(-deep * (0.2 - 0.12 * clear) * thin), falls, thin); const v = l.lake ? 0.04 : 0.25, D = this.drift.value; D.x += ((l.dir?.[0] || 0) * v + U.uWind.value.x * 0.02) * dt; D.y += ((l.dir?.[1] || 0) * v + U.uWind.value.y * 0.02) * dt;
  }
}
