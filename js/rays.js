/* Rays of sunlight in the air. A ray from the eye is followed through the shadow maps of the trees and, further off, through
   the shadows of the clouds; where the sun reaches it, the air scatters light towards the eye, most of it when one looks
   towards the sun. Damp and misty air scatters more. It is found at half the picture's size, smoothed, and added at the end. */
import * as THREE from 'three';
import { U, Pass, LIGHT } from './gfx.js';
const FS = LIGHT + /* glsl */`
varying vec2 vUv; uniform sampler2D uDepth; uniform vec2 uNF; uniform vec3 uLens; uniform mat3 uTurnV; uniform vec3 uSunAt;   /* the sun's place in the picture, and how far it counts */
#define ONE(NEW,OLD,I,K) (K>.999?texture(NEW,(uShM[I]*q).xyz):mix(texture(OLD,(uShM[I+3]*q).xyz),texture(NEW,(uShM[I]*q).xyz),K))
float lit(vec3 w,float d){ vec4 q=vec4(w,1.); return d<24.?ONE(uSh0,uSg0,0,uShK.x):d<112.?ONE(uSh1,uSg1,1,uShK.y):ONE(uSh2,uSg2,2,uShK.z); }
float under(vec3 w){ vec2 p=w.xz+uSun.xz/max(uSun.y,.12)*max(uCloud.z+uCloud.w*.25-w.y,0.); return 1.-.93*cloudCov(p); }
void main(){
  float z=textureLod(uDepth,vUv,0.).x; z=uNF.x*uNF.y/(uNF.y-z*(uNF.y-uNF.x)); vec3 v=vec3((vUv*2.-1.-vec2(0.,uLens.z))*uLens.xy,-1.); float D=length(v)*z; v=normalize(uTurnV*v);
  float mu=dot(v,uSun), P=.4*.51/pow(1.49-1.4*mu,1.5)/18.9+.6*pow(mu*.5+.5,7.), haze=.0045+.006*uWet+min(uMist.x*1.2,.02), n=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  // among the trees
  float L=min(D,170.), on=0., all=0., past=0.; for(int i=0;i<22;i++){ float k=(float(i)+n)/22.; k=k*k*.8+k*.2; float t=k*L, st=t-past; past=t; float a=exp(-t*.009)*st; on+=a*lit(uCam+v*t,t); all+=a; }
  float part=1.-on/max(all,1e-3), open_=smoothstep(0.,.15,uCloud.x), here=mix(1.,under(uCam+v*min(L,40.)),open_), near=(1.-exp(-haze*on*2.4))*here*mix(.1,1.,smoothstep(.04,.45,part));
  // under broken cloud
  float far=0.; if(uCloud.x>.04&&uCloud.x<.97&&D>200.){ float T=min(D,6500.); if(v.y>.01) T=min(T,uCloud.z/v.y); float s=0., s2=0.; for(int i=0;i<9;i++){ float k=(float(i)+n)/9., e=under(uCam+v*T*k); s+=e; s2+=e*e; } s/=9.; far=s*(1.-exp(-T*(.00016+uHaze*2.)))*smoothstep(.02,.3,1.-s); }
  // beams that fan out from the gaps round the sun
  float beam=0.; if(uSunAt.z>.001&&mu>.3){ float s=0., w=0., sky=0.; for(int i=0;i<12;i++){ float g=float(i)*2.39996; vec2 q=uSunAt.xy+vec2(cos(g),sin(g))*sqrt((float(i)+.5)/12.)*.13/uLens.xy*.5; sky+=step(.99999,textureLod(uDepth,clamp(q,.001,.999),0.).x)/12.; } for(int i=0;i<36;i++){ float k=(float(i)+n)/36.; vec2 q=mix(vUv,uSunAt.xy,k); if(abs(q.x-.5)>.5||abs(q.y-.5)>.5) break; float g=step(.99999,textureLod(uDepth,q,0.).x); vec2 e=(q-uSunAt.xy)*uLens.xy*2.; float a=1.-.55*k; s+=a*g*(exp(-dot(e,e)*130.)*2.2+exp(-dot(e,e)*22.)*.5); w+=a; } s/=36.*.72; beam=s*mix(1.,.12,smoothstep(.45,1.,sky))*uSunAt.z*here*(z>uNF.y*.9?.25:1.)*pow(max(mu,0.),5.); }
  gl_FragColor=vec4(sqrt(clamp((beam*1.5*(.7+min(haze*20.,.6))+near*(P+.012)*.95+far*(P*.8+.01)*.6)*mix(1.25,.75,clamp(uSun.y,0.,1.)),0.,1.)),0.,0.,1.);
}`;
export class Rays {
  constructor(wet, lens, nf, depth) {
    this.pass = new Pass(FS, { uDepth: depth, uNF: nf, uLens: lens, uTurnV: { value: new THREE.Matrix3() }, uSunAt: { value: new THREE.Vector3() } }); this.p = new THREE.Vector4(); this.tex = { value: null };
    const m = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, vertexShader: 'void main(){ gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: 'uniform sampler2D uRay; uniform vec2 uRes; uniform vec3 uSunCol; uniform float uPower; void main(){ float v=texture2D(uRay,gl_FragCoord.xy/uRes).r; gl_FragColor=vec4(uSunCol*v*v*uPower,0.); }' });
    m.uniforms = { uRay: this.tex, uRes: U.uRes, uSunCol: U.uSunCol, uPower: this.power = { value: 0.8 } }; const q = this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m); q.frustumCulled = false; q.renderOrder = 1e6; wet.add(q);
  }
  render(r, camera, smoothed, a, b) {
    this.pass.u.uTurnV.value.setFromMatrix4(camera.matrixWorld); const p = this.p.set(...U.uSun.value.toArray(), 0).applyMatrix4(camera.matrixWorldInverse), f = -p.z; p.w = 0; p.applyMatrix4(camera.projectionMatrix); const x = p.x / Math.max(p.w, 0.01) / 2 + 0.5, y = p.y / Math.max(p.w, 0.01) / 2 + 0.5, out = Math.max(Math.abs(x - 0.5), Math.abs(y - 0.5)); this.pass.u.uSunAt.value.set(x, y, f > 0.1 ? Math.max(0, Math.min(1, (0.62 - out) / 0.16)) : 0); this.pass.render(r, a); for (const [s, t, x, y] of [[a, b, 1, 0], [b, a, 0, 1]]) { smoothed.u.uSrc.value = s.texture; smoothed.u.uDir.value.set(x, y); smoothed.render(r, t); } this.tex.value = a.texture;
  }
}
