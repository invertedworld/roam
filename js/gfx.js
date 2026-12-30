/* What every surface shares: the uniforms, the light of the sun and sky, shadows, haze, wind and wetness. */
import * as THREE from 'three';
import { gnoise, hash, clamp, RAILWAY } from './util.js';

// four tiling noises in one texture: broad, broad, fine, and speckle
function noiseTexture() {
  const N = 256, d = new Uint8Array(N * N * 4), tile = (x, y, p, s) => {   // gradient noise that repeats every p cells
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = k => ((k % p) + p) % p;
    const g = (i, j) => { const a = hash(w(i), w(j), s) * 6.2832; return Math.cos(a) * (x - i) + Math.sin(a) * (y - j); };
    return (g(xi, yi) * (1 - u) + g(xi + 1, yi) * u) * (1 - v) + (g(xi, yi + 1) * (1 - u) + g(xi + 1, yi + 1) * u) * v;
  };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const k = (j * N + i) * 4, f = (p, o, s) => { let a = 1, r = 0, q = p; for (let e = 0; e < o; e++) { r += a * tile(i / N * q, j / N * q, q, s + e); a *= 0.55; q *= 2; } return clamp(r * 0.62 + 0.5, 0, 1) * 255; };
    d[k] = f(4, 5, 900); d[k + 1] = f(8, 4, 920); d[k + 2] = f(32, 3, 940); d[k + 3] = hash(i, j, 960) * 255;
  }
  const t = new THREE.DataTexture(d, N, N); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}
const v3 = (...a) => new THREE.Vector3(...a), V2 = (...a) => new THREE.Vector2(...a);
export const U = {
  uTime: { value: 0 }, uCam: { value: v3() }, uSun: { value: v3(0, 1, 0) }, uSunCol: { value: v3(1, 1, 1) }, uAmb: { value: 1 }, uPano: { value: null }, uPanoOld: { value: null }, uPanoMix: { value: 1 }, uNoise: { value: noiseTexture() },
  uWind: { value: new THREE.Vector4(1, 0, 0.3, 0) }, uHaze: { value: 4e-5 }, uMist: { value: V2(0, 30) }, uMistBase: { value: v3(0, 0, 0) },
  uWet: { value: 0 }, uPuddle: { value: 0 }, uRain: { value: 0 }, uErode: { value: 0 }, uFlood: { value: 0 }, uSilt: { value: 0 }, uRunoff: { value: 0 }, uDry: { value: 0 }, uLevel: { value: 0 }, uSea: { value: new THREE.Vector3(0, 0, 0) }, uFlash: { value: 0 },
  uCloud: { value: new THREE.Vector4(0.4, 0.8, 1100, 900) }, uCloudOff: { value: V2() }, uCloudSh: { value: null }, uCloudShO: { value: v3(0, 0, 0) }, uCloudShD: { value: V2() }, uCloudY: { value: 0 }, uCirrus: { value: 0.3 },
  uSh0: { value: null }, uSh1: { value: null }, uSh2: { value: null }, uSg0: { value: null }, uSg1: { value: null }, uSg2: { value: null }, uShM: { value: Array.from({ length: 6 }, () => new THREE.Matrix4()) }, uShK: { value: new THREE.Vector3(1, 1, 1) }, uShT: { value: v3(0.05, 0.2, 1.1) }, uShHill: { value: null }, uHillM: { value: new THREE.Matrix4() }, uShSky: { value: null }, uSkyM: { value: new THREE.Matrix4() },
  uTrainSh: { value: null }, uTrainM: { value: new THREE.Matrix4() }, uTrainOn: { value: 0 }, uBore: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, -1e6, 0, 0)) },   // the railway: the train's own shadow map, and the mouths of the tunnels near by
  uRes: { value: V2(1, 1) }, uShadowPass: { value: 0 },
  uSeason: { value: new THREE.Vector4(0, 0, 0, 0) }, uSnow: { value: new THREE.Vector4(0, 0, 0, 0) }, uDamp: { value: new THREE.Vector4() },   // spring, autumn, winter; snow lying, ice, frost, snow falling; dew, low mist
};

export const NOISE = /* glsl */`
uniform sampler2D uNoise; uniform float uTime; uniform vec3 uCam;
float h12(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 h22(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
`;
// noise laid on a surface from three sides, so that steep faces are not streaked
export const TRI = /* glsl */`
vec4 tri(vec3 w,vec3 n,float s){ vec3 b=n*n; b*=b; b/=b.x+b.y+b.z; return texture2D(uNoise,w.zy*s+.17)*b.x+texture2D(uNoise,w.xz*s)*b.y+texture2D(uNoise,w.xy*s+.53)*b.z; }
// weathered stone: mottled, pitted and cracked, with pale and grey lichen; the bump comes back in N
vec3 stone(vec3 w,inout vec3 N,vec3 base){ vec3 n=N; vec4 a=tri(w,n,.21), b=tri(w+3.,n,.9), c=tri(w*vec3(1.,1.6,1.),n,.055);
  float fw=length(fwidth(w)), ka=1.-smoothstep(.06,.22,fw), kb=1.-smoothstep(.02,.07,fw); a=mix(vec4(.5),a,ka); b=mix(vec4(.5),b,kb);   /* the fine sheets repeat every few metres: as a pixel comes to hold several repeats they fade to their mean, or the cracks line up into a grid */
  float crack=mix(.8,smoothstep(.0,.045,abs(a.g-.5)+.03*b.b),ka), pit=smoothstep(.25,.5,b.b); vec3 o=base*(.5+.55*a.r+.5*(b.g-.3))*mix(.55,1.,crack)*mix(.72,1.05,pit); o=mix(o,o*vec3(1.12,1.,.84),c.r); float li=smoothstep(.56,.66,b.r*.5+a.g*.5); o=mix(o,vec3(.36,.37,.3)*(.6+.6*b.b),li*.4); o=mix(o,vec3(.07,.1,.03),smoothstep(.62,1.05,n.y*.6+c.g*.8)*smoothstep(.42,.6,a.r)*.8); float cl=1.-smoothstep(3.,14.,distance(w,uCam)); if(cl>0.){ vec4 e=tri(w,n,3.7); o*=mix(1.,.62+.5*e.b+.3*e.r,cl); N=normalize(N+(vec3(e.b,e.g,e.r)-.5)*.5*cl); } N=normalize(N+(vec3(a.r,b.r,a.g)-.5)*.7+(vec3(b.b,a.b,b.g)-.5)*.5); return o; }
`;
export const CLOUD = /* glsl */`
uniform vec4 uCloud; uniform vec2 uCloudOff; uniform float uCirrus;   // cover, heap (0 layer to 1 heaps), base, depth
uniform sampler2D uCloudSh; uniform vec3 uCloudShO; uniform vec2 uCloudShD; uniform float uCloudY;   // the map of the clouds' shadows, its centre and breadth; the level the clouds' heights are counted from
// every size of the cloud field is read on a grid turned by its own angle, so that no two ever come round together
const mat2 CR1=mat2(.7986,.6018,-.6018,.7986), CR2=mat2(.2873,.9578,-.9578,.2873), CR3=mat2(-.5446,.8387,-.8387,-.5446);
float cloudSum(float a,float b,float c,float d,float e){ return a*.38+b*.26+c*.26+d*.22+e*.14-.13; }
float cloudForm(vec2 p){ vec2 q=p/16384.+uCloudOff; float n=cloudSum(textureLod(uNoise,q,1.5).r,textureLod(uNoise,CR1*q*.373+.2,.5).g,textureLod(uNoise,CR2*q*4.13+.37,2.5).g,textureLod(uNoise,CR3*q*2.71+.63,2.).r,textureLod(uNoise,CR1*q*11.3+.11,4.).r); return (n-.5)*1.9+.5+.12*uCloud.x-1.+uCloud.x; }
float cloudRaw(vec2 p){ vec2 q=p/16384.+uCloudOff; float n=cloudSum(texture2D(uNoise,q).r,texture2D(uNoise,CR1*q*.373+.2).g,texture2D(uNoise,CR2*q*4.13+.37).g,texture2D(uNoise,CR3*q*2.71+.63).r,texture2D(uNoise,CR1*q*11.3+.11).r);
  n=(n-.5)*1.9+.5; float t=1.-uCloud.x; return n+.12*uCloud.x-t; }
float cloudCov(vec2 p){ return smoothstep(-.02,mix(.3,.13,uCloud.y),cloudRaw(p)); }
`;
export const WIND = /* glsl */`
uniform vec4 uWind;                                                    // direction, strength (0 to 1), distance run
float gust(vec2 p){ vec2 q=(p-uWind.xy*uWind.w*1.0); return texture2D(uNoise,q/128.).r*.6+texture2D(uNoise,q/37.+.3).g*.4; }
float front(vec2 p){ return smoothstep(.4,.72,gust(p)); }                  // the gust as a front rolling over the ground
`;
const DIR = /* glsl */`
vec2 skyUV(vec3 d){ d.y=max(d.y,.0); d/=abs(d.x)+d.y+abs(d.z)+1e-5; return vec2(d.x+d.z,d.x-d.z)*.498+.5; }
uniform sampler2D uPano,uPanoOld; uniform float uPanoMix;
vec3 skyAt(vec3 d,float lod){ vec2 q=skyUV(d); return mix(textureLod(uPanoOld,q,lod).rgb,textureLod(uPano,q,lod).rgb,uPanoMix); }
`;
export const SEASON = /* glsl */`uniform vec4 uSeason,uSnow,uDamp;
`;
export const LIGHT = NOISE + CLOUD + DIR + /* glsl */`
precision highp sampler2DShadow;
` + SEASON + /* glsl */`
uniform vec3 uSun,uSunCol,uMistBase,uShT; uniform float uAmb,uHaze,uWet,uPuddle,uRain,uErode,uFlash; uniform vec2 uMist;
uniform highp sampler2DShadow uSh0,uSh1,uSh2,uSg0,uSg1,uSg2; uniform mat4 uShM[6]; uniform vec3 uShK;   // each map (uSh) fades in over the one before it (uSg)
float tap(sampler2DShadow s,vec3 p,float r){ float a=0.; for(int i=0;i<5;i++){ vec2 o=i==0?vec2(0):vec2(i<3?1.:-1.,i%2==0?1.:-1.)*r; a+=texture(s,vec3(p.xy+o,p.z)); } return a*.2; }
#define PAIR(NAME,NEW,OLD,I,K,T,R) float NAME(vec3 w,vec3 b){ vec4 q=vec4(w+b*T,1.); float s=0.; if(K>.001) s=tap(NEW,(uShM[I]*q).xyz,R/float(textureSize(NEW,0).x))*K; if(K<.999) s+=tap(OLD,(uShM[I+3]*q).xyz,R/float(textureSize(OLD,0).x))*(1.-K); return s; }
PAIR(at0,uSh0,uSg0,0,uShK.x,uShT.x,1.25)
PAIR(at1,uSh1,uSg1,1,uShK.y,uShT.y,.9)
PAIR(at2,uSh2,uSg2,2,uShK.z,uShT.z,.9)
/* the shade of the hills, from a map of the land alone, nine kilometres across: whatever stands more than some eighty metres
   nearer the sun. The maps above hold what is close by, and a hill beyond them would let the low sun through. */
uniform highp sampler2DShadow uShHill; uniform mat4 uHillM;
float hillShade(vec3 w){ if(uSun.y>.6) return 1.; vec3 q=(uHillM*vec4(w+vec3(0.,3.,0.)+uSun*80.,1.)).xyz; float e=max(abs(q.x-.5),abs(q.y-.5)); if(e>.495||q.z<0.||q.z>1.) return 1.; const float r=1.1/1024.; float s=(texture(uShHill,vec3(q.xy+vec2(r,r*.4),q.z))+texture(uShHill,vec3(q.xy+vec2(-r*.4,r),q.z))+texture(uShHill,vec3(q.xy+vec2(-r,-r*.4),q.z))+texture(uShHill,vec3(q.xy+vec2(r*.4,-r),q.z)))*.25; return mix(s,1.,smoothstep(.44,.495,e)); }
float hillLit(vec3 w){ if(uSun.y>.6) return 1.; vec3 q=(uHillM*vec4(w+vec3(0.,3.,0.)+uSun*80.,1.)).xyz; float e=max(abs(q.x-.5),abs(q.y-.5)); return e>.495||q.z<0.||q.z>1.?1.:mix(texture(uShHill,q),1.,smoothstep(.44,.495,e)); }   // the same, read once, for the air
` + (RAILWAY ? /* glsl */`uniform highp sampler2DShadow uTrainSh; uniform mat4 uTrainM; uniform float uTrainOn;
float trainShade(vec3 w,vec3 b){ if(uTrainOn<.5) return 1.; vec3 q=(uTrainM*vec4(w+b*.03,1.)).xyz; if(any(lessThan(q,vec3(0.)))||any(greaterThan(q,vec3(1.)))) return 1.; return tap(uTrainSh,q,1.1/float(textureSize(uTrainSh,0).x)); }
` : '#define trainShade(w,b) 1.\n') + /* glsl */`float shadowAt(vec3 w,vec3 n){
  float d=distance(w,uCam), s=1.; vec3 b=n+uSun;
  if(d<25.){ s=at0(w,b); if(d>19.) s=mix(s,at1(w,b),(d-19.)/6.); }
  else if(d<120.){ s=at1(w,b); if(d>95.) s=mix(s,at2(w,b),(d-95.)/25.); }
  else if(d<700.) s=mix(at2(w,b),1.,smoothstep(580.,700.,d));
  return s>0.?s*hillShade(w)*trainShade(w,b):0.;
}
// how much of the sky is seen from a point: a map made looking straight down, softened over two or three metres
uniform highp sampler2DShadow uShSky; uniform mat4 uSkyM;
vec3 skyLight(vec3 w){ float d=distance(w,uCam); if(d>104.) return vec3(1.); vec3 p=(uSkyM*vec4(w+vec3(0.,.45,0.),1.)).xyz; float v=0.; for(int i=0;i<8;i++){ float a=float(i)*2.39996, r=sqrt((float(i)+.5)/8.)*2.6/220.; v+=texture(uShSky,vec3(p.xy+r*vec2(cos(a),sin(a)),p.z)); } v=mix(v*.125,1.,smoothstep(70.,104.,d)); return mix(vec3(.36,.4,.3),vec3(1.),v); }
/* the sunlight the clouds let through to a point: read from the map of their shadows where the ray towards the sun meets the cloud base, and taken from the plain field beyond it */
float cloudShade(vec3 w){ vec2 p=w.xz+uSun.xz/max(uSun.y,.12)*max(uCloudY+uCloud.z-w.y,0.), u=(p+uCloudShD-uCloudShO.xy)/max(uCloudShO.z,1.)+.5; float t=uCloudShO.z>0.&&all(greaterThan(u,vec2(.01)))&&all(lessThan(u,vec2(.99)))?.07+.93*texture2D(uCloudSh,u).r:1.-.93*cloudCov(p+uSun.xz/max(uSun.y,.12)*uCloud.w*.25); return mix(1.,t,smoothstep(0.,.15,uCloud.x)); }
vec3 ambient(vec3 n){ vec3 a=skyAt(normalize(vec3(n.x*.7,max(n.y,0.)+.45,n.z*.7)),7.); vec3 g=skyAt(vec3(0,1,0),8.)*vec3(.16,.17,.1)+uSunCol*max(uSun.y,0.)*vec3(.018,.02,.01); a=mix(vec3(dot(a,vec3(.3,.5,.2))),a,.4); return (mix(g,a,n.y*.42+.58)*uAmb+uFlash*vec3(.5,.55,.7)); }
/* a surface in shade does not mirror the glow about a low sun, which whatever shades it hides */
vec3 glint(vec3 R,float sh){ R.y=max(R.y,.45*(1.-sh)*(1.-smoothstep(.22,.38,uSun.y))); return normalize(R); }
vec3 air(vec3 c,vec3 w){
  vec3 v=w-uCam; float d=length(v); v/=d; float m=uMist.x*exp(-max(uCam.y-uMistBase.y-.0*w.x,-20.)/uMist.y), k=clamp(v.y*d/uMist.y,-20.,20.); m*=abs(k)<.01?1.:(1.-exp(-k))/k;
  float f=1.-exp(-d*uHaze-min(d*m,12.)); vec3 s=skyAt(normalize(vec3(v.x,.035,v.z)),4.6);
  /* towards a low sun the haze glows, but not the air that lies in the shade of a hill: that has the colour of the sky to the side */
  float to=smoothstep(.2,.55,dot(v.xz,uSun.xz)/(length(v.xz)*length(uSun.xz)+1e-4))*(1.-smoothstep(.22,.38,uSun.y))*smoothstep(8.,24.,d); if(to>0.){ float lit=(hillLit(w)+hillLit(uCam+v*d*.4))*.5; if(lit<1.) s=mix(s,min(s,skyAt(normalize(vec3(-uSun.z,.035*length(uSun.xz),uSun.x)),4.6)*1.1),to*(1.-lit)); }
  return mix(c,s,f);
}
// snow on a surface that faces up: a little lies first in the flattest places, and more spreads from them
float snowOn(vec3 w,float up){ float n=texture2D(uNoise,w.xz/23.).r*.6+texture2D(uNoise,w.xz/3.1+.3).g*.4; return smoothstep(.5,.85,up+uSnow.x*.55-.55+(n-.5)*.35)*smoothstep(0.,.25,uSnow.x); }
const vec3 SNOW=vec3(.86,.88,.92);
`;
/* where the ground is left out: the mouths of tunnels, each as the middle of its sill and the bearing into the hill */
export const BORES = RAILWAY ? /* glsl */`uniform vec4 uBore[6];
void bored(vec3 w){ for(int i=0;i<6;i++){ vec3 d=w-uBore[i].xyz; if(d.y<.12||d.y>7.4||dot(d.xz,d.xz)>700.) continue; float s=sin(uBore[i].w), c=cos(uBore[i].w), f=-d.x*s-d.z*c, l=abs(d.x*c-d.z*s)/4.3; if(f>-.5&&f<22.&&l<1.&&d.y<3.1+4.2*sqrt(1.-l*l)) discard; } }
` : '#define bored(w)\n';
export const DITHER = /* glsl */`
float dith(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
`;
// the colours of grass and moor, shared by the ground and the blades that stand on it, as the year turns them
export const GRASSCOL = /* glsl */`
vec3 grassCol(vec2 p,float lush,float moor,float wood){
  float a=(texture2D(uNoise,p/256.).r+texture2D(uNoise,mat2(.43,.9,-.9,.43)*p/151.).r-1.)*.74+.5, b=(texture2D(uNoise,mat2(.8,.6,-.6,.8)*p/41.).g+texture2D(uNoise,mat2(.17,-.985,.985,.17)*p/67.).g-1.)*.74+.5, c=texture2D(uNoise,mat2(.55,-.835,.835,.55)*p/9.).r, e=texture2D(uNoise,mat2(.95,.31,-.31,.95)*p/1024.+.4).g;
  vec3 low=mix(vec3(.095,.165,.028),vec3(.185,.235,.052),a*1.5-.35+(e-.5)), dry=mix(vec3(.21,.215,.07),vec3(.29,.25,.105),b);
  vec3 g=mix(dry,low,clamp(lush*1.5-.1+(a-.5)*.9+(b-.5)*.7,0.,1.)); g=mix(g,vec3(.06,.13,.03),clamp((c-.5)*1.1+lush*.25-.1,0.,.5));
  vec3 m=mix(vec3(.2,.165,.075),vec3(.27,.225,.11),b); m=mix(m,vec3(.12,.14,.045),clamp((a-.45)*3.,0.,.8)); g=mix(g,m,moor);
  if(uSeason.x>0.) g=mix(g,mix(vec3(.12,.22,.04),vec3(.2,.27,.06),a)*mix(1.,.8,moor),uSeason.x*.6);   /* spring: fresh and short */
  if(uSeason.y>0.) g=mix(g,mix(vec3(.17,.17,.06),vec3(.26,.2,.09),b)*mix(1.,.85,moor),uSeason.y*.55);   /* autumn: duller, the moor gone tawny */
  if(uSeason.z>0.) g=mix(g,mix(mix(vec3(.075,.11,.04),vec3(.13,.145,.07),b*.7),vec3(.2,.15,.09)*(.8+.4*a),moor),uSeason.z*.75);   /* winter: the pasture a dull grey-green, the moor straw */
  return mix(g,g*vec3(.55,.75,.6),wood*.8);
}
`;

export function material({ vs, fs, uniforms = {}, defines = {}, side = THREE.FrontSide, a2c = false, depth = true, ...rest }) {
  const u = { ...U, ...uniforms }, mk = (shadow) => {
    const m = new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, defines: { ...defines, ...(shadow ? { DEPTH: 1 } : {}) }, side, ...rest }); m.uniforms = u; if (a2c && !shadow) m.alphaToCoverage = true; return m;
  };
  return { main: mk(false), shadow: depth ? mk(true) : null };
}

// gives up a model's numbers once they have gone to the graphics processor. Only for one that is never disposed of nor read again
export function handOver(g) { g.computeBoundingSphere(); for (const a of [...Object.values(g.attributes), g.index]) a?.onUpload(function () { this.array = null; }); return g; }

// three nested shadow maps round the eye
export class Shadows {
  constructor(size = 2048) {   // the maps' size in texels: smaller on weaker graphics
    this.size = size; this.scene = new THREE.Scene(); this.R = [30, 135, 740]; this.maps = [...this.R, ...this.R].map((r, i) => {
      const t = new THREE.WebGLRenderTarget(size, size, { generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); t.depthTexture = new THREE.DepthTexture(size, size, THREE.UnsignedIntType);
      t.depthTexture.compareFunction = THREE.LessEqualCompare; t.depthTexture.minFilter = t.depthTexture.magFilter = THREE.LinearFilter; U[(i < 3 ? 'uSh' : 'uSg') + i % 3].value = t.depthTexture; return t;
    });
    const s = this.sky = new THREE.WebGLRenderTarget(1024, 1024, { generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); s.depthTexture = new THREE.DepthTexture(1024, 1024, THREE.UnsignedIntType); s.depthTexture.compareFunction = THREE.LessEqualCompare; s.depthTexture.minFilter = s.depthTexture.magFilter = THREE.LinearFilter; U.uShSky.value = s.depthTexture; const hl = this.hill = new THREE.WebGLRenderTarget(1024, 1024, { generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); hl.depthTexture = new THREE.DepthTexture(1024, 1024, THREE.UnsignedIntType); hl.depthTexture.compareFunction = THREE.LessEqualCompare; hl.depthTexture.minFilter = hl.depthTexture.magFilter = THREE.LinearFilter; U.uShHill.value = hl.depthTexture; this.hillCam = new THREE.OrthographicCamera(-4500, 4500, 4500, -4500, 1, 18000); this.hillAt = new THREE.Vector3(1e9, 0, 0); this.maps.push(s); this.age = [99, 99, 99]; this.from = this.R.map(() => new THREE.Vector3(1e9, 0, 0)); this.over = new THREE.OrthographicCamera(-110, 110, 110, -110, 1, 900); this.overAt = new THREE.Vector3(1e9, 0, 0);
    this.cams = this.R.map(r => new THREE.OrthographicCamera(-r, r, r, -r, 1, 4000)); this.frame = 0; this.bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1); this.sun = new THREE.Vector3();
  }
  resize(n) {                                             // another size of map, drawn afresh on the next frame
    if (n === this.size) return; this.size = n; for (const t of this.maps) { t.setSize(n, n); t.depthTexture.image.width = t.depthTexture.image.height = n; t.depthTexture.needsUpdate = true; } this.sun.set(9, 9, 9);
  }
  render(renderer, eye, sun, all) {
    const ax = Math.round(eye.x / 48) * 48, az = Math.round(eye.z / 48) * 48; if (!this.hold || Math.hypot(eye.x - this.hold.x, eye.z - this.hold.z) > 60) this.hold = new THREE.Vector3(ax, eye.y, az);
    const f = this.frame++, up = new THREE.Vector3(0, 0, 1), jump = all || this.sun.distanceTo(sun) > 0.02;
    for (let i = 0; i < 3; i++) {
      // a new map is made every so often, and fades in over the last. One who moves fast would outrun the old map, which is then dropped at once
      const every = [9, 12, 24][i], far = eye.distanceTo(this.from[i]) > [2.2, 8, 25][i]; this.age[i]++; const k = Math.min(1, this.age[i] / every); U.uShK.value.setComponent(i, k); if (!jump && !far && (k < 1 || f % 3 !== i)) continue; if (i === 2) this.sun.copy(sun);
      const a = this.maps[i]; this.maps[i] = this.maps[i + 3]; this.maps[i + 3] = a; U.uShM.value[i + 3].copy(U.uShM.value[i]); U['uSh' + i].value = this.maps[i].depthTexture; U['uSg' + i].value = a.depthTexture; const snap = jump || far; this.age[i] = snap ? 99 : 0; U.uShK.value.setComponent(i, snap ? 1 : 0); this.from[i].copy(eye);
      const c = this.cams[i], r = this.R[i], step = 2 * r / this.size; c.up.copy(up); c.position.copy(sun).multiplyScalar(2000).add(eye); c.lookAt(eye); c.updateMatrixWorld();
      const p = eye.clone().applyMatrix4(c.matrixWorldInverse.copy(c.matrixWorld).invert()), o = this.hold.clone().applyMatrix4(c.matrixWorldInverse);
      // the map moves by whole texels, so that edges do not crawl as one walks; they are counted from a point near by, so that they do not jump as the sun turns
      const dx = ((o.x / step) % 1) * step, dy = ((o.y / step) % 1) * step; c.left = -r + p.x + dx; c.right = r + p.x + dx; c.top = r + p.y + dy; c.bottom = -r + p.y + dy; c.updateProjectionMatrix();
      U.uShM.value[i].copy(this.bias).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse); U.uShadowPass.value = i + 1;
      this.scene.traverse(m => { if (m.isMesh) m.visible = m.userData.on !== false && (m.userData.cascade === undefined || m.userData.cascade(i)); });
      renderer.setRenderTarget(this.maps[i]); renderer.clear(); renderer.render(this.scene, c);
    }
    // the hills' own shadows, of the land alone; the map moves by whole texels, as those above do
    if (sun.y < 0.6 && (jump || f % 20 === 7 || (this.hillSun ??= sun.clone()).distanceTo(sun) > 0.006 || Math.hypot(eye.x - this.hillAt.x, eye.z - this.hillAt.z) > 250)) { this.hillSun = (this.hillSun || sun.clone()).copy(sun);
      const c = this.hillCam, step = 9000 / 1024; this.hillAt.copy(eye); c.up.copy(up); c.position.copy(sun).multiplyScalar(9000).add(eye); c.lookAt(eye); c.updateMatrixWorld(); c.matrixWorldInverse.copy(c.matrixWorld).invert(); const o = this.hold.clone().applyMatrix4(c.matrixWorldInverse), dx = o.x % step, dy = o.y % step; c.left = -4500 + dx; c.right = 4500 + dx; c.top = 4500 + dy; c.bottom = -4500 + dy; c.updateProjectionMatrix();
      U.uHillM.value.copy(this.bias).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse); U.uShadowPass.value = 3; this.scene.traverse(m => { if (m.isMesh) m.visible = m.userData.on !== false && !!m.userData.cascade?.(3); }); renderer.setRenderTarget(this.hill); renderer.clear(); renderer.render(this.scene, c);
    }
    // what stands overhead changes only as one walks and as trees arrive
    if (all || f % 90 === 20 || Math.hypot(eye.x - this.overAt.x, eye.z - this.overAt.z) > 8) {
      const c = this.over, q = 220 / 1024; this.overAt.set(Math.round(eye.x / q) * q, eye.y, Math.round(eye.z / q) * q); c.up.set(0, 0, -1); c.position.copy(this.overAt); c.position.y += 400; c.lookAt(this.overAt); c.updateMatrixWorld(); c.matrixWorldInverse.copy(c.matrixWorld).invert(); U.uSkyM.value.copy(this.bias).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse); U.uShadowPass.value = 2;
      this.scene.traverse(m => { if (m.isMesh) m.visible = m.userData.on !== false && (m.userData.cascade === undefined || m.userData.cascade(1)); }); renderer.setRenderTarget(this.sky); renderer.clear(); renderer.render(this.scene, c);
    }
    U.uShadowPass.value = 0;
  }
}

export class Pass {                                       // a shader over the whole of a target
  constructor(fs, uniforms = {}, opt = {}) {
    this.mat = new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: fs, depthTest: false, depthWrite: false, ...opt }); this.mat.uniforms = { ...U, ...uniforms }; this.u = this.mat.uniforms;
    this.scene = new THREE.Scene(); const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); m.frustumCulled = false; this.scene.add(m); this.cam = new THREE.Camera();
  }
  render(r, target) { r.setRenderTarget(target); r.render(this.scene, this.cam); }
}
