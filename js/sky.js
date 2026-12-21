/* The sky: the air's own scattering, clouds with depth, sun, moon and stars.

   The sky is drawn into a picture of the whole upper hemisphere, a strip of it each frame, and the pictures are blended
   from one to the next. Every surface takes the light of the sky and the colour of the haze from the same picture, so
   that the land always matches the weather above it. */
import * as THREE from 'three';
import { U, Pass, NOISE, CLOUD } from './gfx.js';
import { clamp } from './util.js';

// the noise the clouds are shaped with: Cloud Lab's volume of layered noise and three sizes of cell (engine/cells.dat)
const cells = fetch(new URL('../assets/cloud-cells.dat', import.meta.url)).then(r => r.arrayBuffer());
export async function cloudNoise() { const t = new THREE.Data3DTexture(new Uint8Array(await cells), 96, 96, 96); t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.needsUpdate = true; return t; }
const AIR = /* glsl */`
const vec3 BR=vec3(5.8e-6,13.5e-6,33.1e-6); const float BM=5e-6, RE=6.36e6, RA=6.42e6; const vec3 BO=vec3(.65e-6,1.88e-6,.085e-6);
float hit(vec3 o,vec3 d,float r){ float b=dot(o,d), c=dot(o,o)-r*r, h=b*b-c; return h<0.?-1.:-b+sqrt(h); }
vec3 through(vec3 p,vec3 d){ float t=hit(p,d,RA)/6.; vec3 s=vec3(0); for(int i=0;i<6;i++){ float h=max(length(p+d*t*(float(i)+.5))-RE,0.); s+=vec3(exp(-h/8000.),exp(-h/1200.),max(0.,1.-abs(h-25000.)/15000.))*t; } return exp(-(BR*s.x+BM*1.1*s.y*uTurb+BO*s.z)); }
vec3 airLight(vec3 d,vec3 sun){
  vec3 o=vec3(0,RE+200.,0), R=vec3(0), M=vec3(0); float T=hit(o,d,RA), q=0., m=dot(d,sun); vec2 od=vec2(0); float oz=0.;
  for(int i=0;i<14;i++){ float a=float(i)/14., b=float(i+1)/14.; a*=a; b*=b; float t=(a+b)*.5*T, s=(b-a)*T; vec3 p=o+d*t; float h=length(p)-RE, r=exp(-h/8000.)*s, e=exp(-h/1200.)*s; od+=vec2(r,e); oz+=max(0.,1.-abs(h-25000.)/15000.)*s;
    vec3 L=hit(p,sun,RE-300.)>0.&&dot(p,sun)<0.?vec3(0):through(p,sun), v=exp(-(BR*od.x+BM*1.1*od.y*uTurb+BO*oz)); R+=L*v*r; M+=L*v*e; R+=.11*r*v*exp(-max(0.,-sun.y)*22.)*mix(vec3(.55,.6,.9),vec3(1.),smoothstep(0.,.3,sun.y)); }
  float pr=.0597*(1.+m*m), g=.78, pm=.1194*((1.-g*g)*(1.+m*m))/((2.+g*g)*pow(1.+g*g-2.*g*m,1.5)); return R*BR*pr+M*BM*uTurb*pm; }
`;
// the shape of the clouds, shared by the sky and the map of their shadows
const FORM = /* glsl */`
vec4 noise3(vec3 p){ return textureLod(uPuff,p,0.); }
float cell(vec4 a){ return dot(a.gba,vec3(.64,.265,.095))-.485; }
float form(vec3 p,int fine){ float h=(p.y-uCloud.z)/uCloud.w; if(h<0.||h>1.) return -1.; vec3 q=vec3(p.x,p.y,p.z)+vec3(uCloudOff.x,0.,uCloudOff.y)*16384.; q.xz+=900.*(textureLod(uNoise,CR3*q.xz/23700.,1.).rg-.5); vec4 m=noise3(vec3(CR1*q.xz,q.y).xzy/3100.); float raw=cloudForm(p.xz+520.*(m.gb-.5)*(.3+h));
  float heap=min(raw*3.1-h*h*1.25-h*.12+.05,h*7.), layer=min(raw*3.4+.1,min(h*6.,(1.-h)*2.2)-.1), d=mix(layer,heap,uCloud.y); if(d<-.72) return d;
  vec4 a=noise3(vec3(CR2*q.xz,q.y).xzy/1730.+.064*(m.brg-.5)); d+=(.85*cell(a)+.42*(a.r-.5)+.3*(m.r-.5))*mix(.55,1.,uCloud.y); if(fine<1||d<-.35) return d; vec4 b=noise3(vec3(CR3*q.xz,q.y).xzy/690.+.046*(a.rab-.5)); d+=.4*cell(b); if(fine<2) return d; vec4 c=noise3(vec3(CR1*q.xz,q.y+90.).xzy/290.+.041*(b.rga-.5)); d+=.19*cell(c); if(fine>2){ vec4 e=noise3(q/118.+.05*(c.rab-.5)); d+=.11*cell(e); if(fine>3) d+=.07*cell(noise3(vec3(CR2*q.xz,q.y+40.).xzy/44.+.05*(e.gba-.5))); } return d; }
float mask(float d){ return smoothstep(-.018,.181,d); }
`;
const PANO = NOISE + CLOUD + /* glsl */`
precision highp sampler3D; varying vec2 vUv; uniform sampler3D uPuff; uniform vec3 uSky,uSunTrue,uSkyLight,uKey; uniform float uCloudE,uTurb,uNight,uFlash,uStorm,uOvercast,uTurn,uKeep; uniform sampler2D uPanoOld2; uniform vec3 uKeepBy; uniform float uGone;
vec2 skyUV(vec3 d){ d.y=max(d.y,.0); d/=abs(d.x)+d.y+abs(d.z)+1e-5; return vec2(d.x+d.z,d.x-d.z)*.498+.5; }
vec2 drift(vec3 d,vec3 s){ if(d.y<.02) return skyUV(d); vec3 v=d*(s.z/d.y); v.xz+=s.xy; return skyUV(normalize(v)); }   /* where the cloud now seen this way lay in a picture made when it was s.xy off, at the height s.z */
vec4 crisp(vec2 q){ vec2 n=vec2(textureSize(uPanoOld2,0)), p=q*n-.5, i=floor(p), f=p-i; ivec2 m=ivec2(n)-1; vec4 w[2]; w[0]=vec4(((-.5*f.x+1.)*f.x-.5)*f.x,(1.5*f.x-2.5)*f.x*f.x+1.,((-1.5*f.x+2.)*f.x+.5)*f.x,(.5*f.x-.5)*f.x*f.x); w[1]=vec4(((-.5*f.y+1.)*f.y-.5)*f.y,(1.5*f.y-2.5)*f.y*f.y+1.,((-1.5*f.y+2.)*f.y+.5)*f.y,(.5*f.y-.5)*f.y*f.y);
  vec4 s=vec4(0), lo=vec4(1e5), hi=vec4(0); for(int b=0;b<4;b++) for(int a=0;a<4;a++){ vec4 t=texelFetch(uPanoOld2,clamp(ivec2(i)+ivec2(a-1,b-1),ivec2(0),m),0); s+=t*w[0][a]*w[1][b]; if(a>0&&a<3&&b>0&&b<3){ lo=min(lo,t); hi=max(hi,t); } } return clamp(s,lo,hi); }   /* a cubic reading, which does not soften the picture each time it is carried on */

` + AIR + /* glsl */`
// The shaping and lighting of the clouds follow Cloud Lab by Lovis Odin (https://github.com/lovisdotio/cloud-lab), MIT
// licence (licenses/cloud-lab-MIT.txt): a soft distance worn away by cells at falling sizes, and light scattered in
// successive orders. Here the form comes from the weather's own field instead of one seeded cloud.
` + FORM + /* glsl */`
float lobe(float mu,float g){ float d=1.+g*g-2.*g*mu; return (1.-g*g)/(d*sqrt(d)); }
void main(){
  vec2 p=vUv*2.-1.; p/=.996; vec3 d=vec3((p.x+p.y)*.5,0.,(p.x-p.y)*.5); d.y=max(1.-abs(d.x)-abs(d.z),.0); d=normalize(d+vec3(0,.0015,0));
  vec3 c=airLight(d,uSunTrue)*22.; c+=uNight*mix(vec3(.0030,.0045,.0085),vec3(.0012,.002,.0045),sqrt(d.y)); float tr=1., seen=0.;
  // high ice cloud in combed streaks
  if(uCirrus>.01){ vec2 q=d.xz/(d.y+.06)*8000./32768.+uCloudOff*.6; q+=.03*(texture2D(uNoise,q*2.).rg-.5); float s=texture2D(uNoise,vec2(q.x*1.2+q.y*.5,q.y*4.5-q.x*1.4)).r*.55+texture2D(uNoise,q*1.3+.2).g*.65; s=smoothstep(.78-uCirrus*.42,1.05-uCirrus*.3,s)*uCirrus*smoothstep(.02,.2,d.y); float f=pow(max(dot(d,uSky),0.),6.); c=mix(c,uKey*(.14+.5*f)+uSkyLight*1.15,s*.75); tr*=1.-s*.6; }
  if(uCloud.x>.01){
    float b0=uCloud.z-uCloudE, t0=b0/max(d.y,.012), t1=min((b0+uCloud.w)/max(d.y,.012),t0+min(uCloud.w*4.5,11000.)); t0=min(t0,45000.); t1=max(t1,t0+1.); float st=max((t1-t0)/110.,22.+t0*.0035), t=t0+st*fract(h12(gl_FragCoord.xy)+uTurn*.618034), T=1.; vec3 L=vec3(0); float mu=dot(d,uSky), far=0., w=0., ext=mix(.045,.065,uStorm);
    float phase=.22+.335*lobe(mu,.64)+.043*lobe(mu,.89)+.13*lobe(mu,-.28);
    bool in_=false; for(int i=0;i<190;i++){ if(t>t1||T<.012) break; vec3 q=d*t+vec3(0.,uCloudE,0.); float e=form(q,0); if(e<-.45){ in_=false; t+=st*(e<-.65?2.2:1.2); continue; } e=form(q,t<6000.?4:t<14000.?3:2); float k=mask(e);
      if(k>.002){ float o=.35*k; for(int j=1;j<5;j++){ float l=j==1?32.:j==2?95.:j==3?230.:520.; o+=mask(form(q+uSky*l,j<2&&t<6000.?3:j<3?2:1))*(j==1?45.:j==2?95.:j==3?200.:380.)*.018; } float h=clamp((q.y-uCloud.z)/uCloud.w,0.,1.), open_=clamp(.25+h*.9-e*.5,0.,1.);
        float beam=phase*exp(-o), many=(.406+.103*mu)*exp(-.32*o)+(.221+.02*mu)*exp(-.094*o)+.068*exp(-.034*o); vec3 fill=uSkyLight*(.2+.2*h+(.3+.45*h)*open_)*mix(1.,.6,uStorm*(1.-h))+uKey*.045*(1.-h)*(1.-uStorm); float shoulder=mix(1.,.49*mix(.42,1.,open_)+.06,smoothstep(.03,.91,-mu)*.55);
        vec3 c2=(uKey*(beam*.8+many*1.12)*shoulder+fill); float x=T*(1.-exp(-k*ext*st*.45)); L+=x*c2; far+=x*t; w+=x; T-=x; } t+=st*.45; }
    T*=smoothstep(.012,.03,T); seen=w; float fade=w>0.?exp(-far/w*2.6e-5*(1.+uTurb*.3)):1.; vec3 haze=c; c=c*T+mix(haze*(1.-T),L,fade); tr*=T; }
  // under a full cover the lowest sky is the murk below the cloud
  c=mix(c,uSkyLight*.62+uKey*.02,uOvercast*(1.-smoothstep(.0,.28,d.y))*.85); vec4 now=vec4(c,tr), old=uKeep<=0.?now:dot(uKeepBy.xy,uKeepBy.xy)<.01?texelFetch(uPanoOld2,ivec2(gl_FragCoord.xy),0):crisp(vUv+drift(d,uKeepBy)-skyUV(d));
  /* the last picture is moved as if every cloud stood at one height: when the eye has gone far (uGone), it is not kept where the two do not agree, or the clouds would leave trails */
  float differ=max(abs(old.a-now.a)*1.5,length(old.rgb-now.rgb)/(length(now.rgb)+.02)); gl_FragColor=mix(now,old,uKeep*(1.-uGone*(seen>0.?smoothstep(.04,.3,differ):smoothstep(.0,.02,differ))));   /* clear sky has no grain to smooth, so there nothing of a cloud that has passed is left */
}`;
const DOME = NOISE + /* glsl */`
varying vec3 vD; uniform sampler2D uPano,uPanoOld; uniform float uPanoMix,uNight,uBow,uFlash; uniform vec3 uSunTrue,uMoon,uSunDisc; uniform mat3 uStars; uniform vec3 uBowDir;
uniform vec3 uOldBy,uNewBy;
vec2 skyUV(vec3 d){ d.y=max(d.y,.0); d/=abs(d.x)+d.y+abs(d.z)+1e-5; return vec2(d.x+d.z,d.x-d.z)*.498+.5; }
vec2 drift(vec3 d,vec3 s){ if(d.y<.02) return skyUV(d); vec3 v=d*(s.z/d.y); v.xz+=s.xy; return skyUV(normalize(v)); }   /* where the cloud now seen this way lay in a picture made when it was s.xy off, at the height s.z */
float star(vec3 d){ vec3 a=abs(d); vec2 p; float f; if(a.x>a.y&&a.x>a.z){ p=d.yz/a.x; f=sign(d.x); } else if(a.y>a.z){ p=d.xz/a.y; f=2.*sign(d.y); } else { p=d.xy/a.z; f=3.*sign(d.z); }
  float s=0.; for(int k=0;k<2;k++){ float n=k==0?38.:90.; vec2 q=p*n, i=floor(q), o=h22(i+f*71.+float(k)*13.); float m=h12(i+f*17.); vec2 e=q-i-.2-.6*o; float r=dot(e,e); s+=smoothstep(k==0?.9:.8,1.,m*m*(k==0?1.:1.))*exp(-r*(k==0?420.:150.))*(k==0?1.5:.42); } return s; }
void main(){ vec3 d=normalize(vD); vec2 q=skyUV(d); vec4 s=mix(texture2D(uPanoOld,drift(d,uOldBy)),texture2D(uPano,drift(d,uNewBy)),uPanoMix); vec3 c=s.rgb+uFlash*vec3(.7,.8,1.1)*.8*(1.-s.a); float up=smoothstep(-.004,.004,d.y);
  float m=dot(d,uSunTrue); c+=s.a*s.a*uSunDisc*(smoothstep(.99992,.999956,m)*60.+pow(max(m,0.),650.)*.5)*up;
  if(uNight>.01){ vec3 e=uStars*d; c+=uNight*s.a*up*smoothstep(0.,.25,d.y)*star(e)*vec3(.85,.92,1.)*.32*(.75+.25*sin(uTime*3.+e.x*900.));
    float k=dot(d,uMoon); if(k>.9998){ vec3 r=normalize(cross(uMoon,vec3(0,1,0))), u=cross(r,uMoon); vec2 f=vec2(dot(d,r),dot(d,u))/.0125; float l=length(f); float mare=texture2D(uNoise,f*.13+.4).r; c=mix(c,vec3(.92,.9,.84)*(.75+.7*smoothstep(.35,.65,mare))*uNight,s.a*(1.-smoothstep(.93,1.,l))*up); } c+=uNight*s.a*vec3(.05,.055,.065)*pow(max(k,0.),900.)*up; }
  if(uBow>.003){ float a=acos(clamp(dot(d,uBowDir),-1.,1.))*57.2958; vec3 b=vec3(exp(-pow((a-42.1)/.62,2.)),exp(-pow((a-41.4)/.62,2.)),exp(-pow((a-40.6)/.7,2.))), b2=vec3(exp(-pow((a-50.6)/1.,2.)),exp(-pow((a-51.7)/1.,2.)),exp(-pow((a-53.)/1.,2.))); c+=uBow*up*(b+.28*b2+vec3(.12)*(1.-smoothstep(38.,41.,a))); }
  gl_FragColor=vec4(c,1.); }`;

export class Sky {
  constructor(renderer, scene) {
    this.r = renderer; const N = this.N = 1536, opt = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false };
    this.work = new THREE.WebGLRenderTarget(N, N, opt); this.done = [0, 1].map(() => new THREE.WebGLRenderTarget(N, N, { ...opt, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter })); this.cur = 0; this.row = 0; this.now = new THREE.Vector2(); this.rows = 24; this.at = [0, 0, 0].map(() => new THREE.Vector2());   // where the clouds were in each finished picture, and in the one being drawn
   
    const n = v => ({ value: v }); this.offEye = n(new THREE.Vector2()); this.u = { uCloudE: n(0), uPuff: n(null), uTurn: n(0), uKeep: n(0), uGone: n(0), uPanoOld2: n(null), uKeepBy: n(new THREE.Vector3(0, 0, 1)), uOldBy: n(new THREE.Vector3(0, 0, 1)), uNewBy: n(new THREE.Vector3(0, 0, 1)), uSky: n(new THREE.Vector3(0, 1, 0)), uSunTrue: n(new THREE.Vector3(0, 1, 0)), uSkyLight: n(new THREE.Vector3()), uKey: n(new THREE.Vector3()), uTurb: n(1), uNight: n(0), uStorm: n(0), uOvercast: n(0), uSunDisc: n(new THREE.Vector3()), uMoon: n(new THREE.Vector3(0, 1, 0)), uStars: n(new THREE.Matrix3()), uBow: n(0), uBowDir: n(new THREE.Vector3()) };
    // every strip of a picture is drawn under the conditions at its start, so that no line shows where two strips meet
    this.held = ['uSky', 'uSunTrue', 'uSkyLight', 'uKey', 'uTurb', 'uNight', 'uStorm', 'uOvercast', 'uCloud', 'uCloudOff', 'uCirrus', 'uCloudE'].map(k => { const from = k === 'uCloudOff' ? this.offEye : this.u[k] || U[k], v = from.value; return { k, from, to: { value: v.clone ? v.clone() : v } }; });
    this.pass = new Pass(PANO, { ...this.u, ...Object.fromEntries(this.held.map(h => [h.k, h.to])) }); this.copy = new Pass('varying vec2 vUv; uniform sampler2D uSrc; void main(){ gl_FragColor=min(texture2D(uSrc,vUv),vec4(60.)); }', { uSrc: n(this.work.texture) });
    const m = new THREE.ShaderMaterial({ vertexShader: 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position=p.xyww; }', fragmentShader: DOME, side: THREE.BackSide, depthWrite: false }); m.uniforms = { ...U, ...this.u };
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24), m); this.dome.frustumCulled = false; this.dome.renderOrder = 1000; scene.add(this.dome);
  }
  // the sun's place for an hour of the day, at 53 degrees north; its declination is that of the season, from mid April, early June, mid October or late December
  static dec = 0.38;
  static sunAt(h, out, dec = Sky.dec, lat = 0.925) { const a = (h - 13) / 24 * Math.PI * 2, s = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(a); const e = -Math.cos(dec) * Math.sin(a), n = Math.sin(dec) * Math.cos(lat) - Math.cos(dec) * Math.sin(lat) * Math.cos(a); return out.set(e, s, -n).normalize(); }
  light(sun) {                                            // the sun's colour once the air has taken its share
    const y = Math.max(sun.y, -0.02), am = 1 / (y + 0.15 * Math.pow(93.885 - Math.acos(clamp(y, -1, 1)) * 57.2958, -1.253) || 1), t = this.u.uTurb.value, on = clamp((sun.y + 0.012) / 0.04, 0, 1);
    return new THREE.Vector3(Math.exp(-am * (0.052 + 0.011 * t)), Math.exp(-am * (0.115 + 0.012 * t)), Math.exp(-am * (0.27 + 0.014 * t))).multiplyScalar(on);
  }
  set(w, hour) {
    const u = this.u, sun = Sky.sunAt(hour, u.uSunTrue.value), moon = Sky.sunAt(hour + 11.3, u.uMoon.value, -0.1); u.uTurb.value = 0.8 + 2.2 * w.haze; const L = this.light(sun), night = 1 - clamp((sun.y + 0.17) / 0.17, 0, 1), day = clamp((sun.y + 0.012) / 0.03, 0, 1);
    u.uNight.value = night; const moonUp = clamp(moon.y / 0.12, 0, 1); U.uSunCol.value.copy(L).multiplyScalar(3.1); u.uSunDisc.value.copy(L);
    const useMoon = sun.y < -0.02; if (useMoon) U.uSunCol.value.set(0.036, 0.045, 0.062).multiplyScalar(moonUp * clamp((-0.02 - sun.y) / 0.08, 0, 1)); U.uSun.value.copy(useMoon ? moon : sun); if (U.uSun.value.y < 0.03) { U.uSun.value.y = 0.03; U.uSun.value.normalize(); }
    u.uSky.value.copy(useMoon ? moon : sun); if (useMoon) u.uKey.value.copy(U.uSunCol.value).multiplyScalar(1.1); else { const lift = this.light(new THREE.Vector3(0, Math.min(1, sun.y + 0.035), 0)); u.uKey.value.copy(lift).multiplyScalar(2.5); }
    const e = clamp((sun.y + 0.1) / 0.5, 0, 1), tw = Math.pow(e, 1.25), thick = w.cover * clamp(w.depth / 1800, 0.3, 1); u.uSkyLight.value.set(0.30, 0.37, 0.50).lerp(new THREE.Vector3(0.40, 0.42, 0.46), w.cover).multiplyScalar(tw * (1.15 - 0.62 * thick * w.dark) + 0.0001).add(new THREE.Vector3(0.0035, 0.0045, 0.0075).multiplyScalar(night * (0.5 + moonUp)));
    u.uStorm.value = w.dark; u.uOvercast.value = clamp((w.cover - 0.72) / 0.25, 0, 1); U.uCloud.value.set(w.cover, w.heap, w.base, w.depth); U.uCirrus.value = w.cirrus;
    const a = hour / 24 * Math.PI * 2, M = new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(0, Math.sin(0.925), -Math.cos(0.925)), a); u.uStars.value.setFromMatrix4(M);
    u.uBowDir.value.copy(sun).negate(); u.uBow.value = w.bow * day * (sun.y < 0.66 ? 1 : 0) * 0.16 * L.x;
    this.sunny = L; this.sun = sun; this.night = night;
  }
  /* How far the conditions have run since the last frame, counted so that 1 is the most that two pictures blended into one
     another may differ by: some three degrees of the sun, a hundred metres of the eye or the clouds, a little cover. */
  change() {
    const u = this.u, c = U.uCloud.value, now = [u.uSunTrue.value.x / 0.05, u.uSunTrue.value.y / 0.05, u.uSunTrue.value.z / 0.05, this.offEye.value.x * 163.84, this.offEye.value.y * 163.84, u.uCloudE.value / 100, c.x / 0.08, c.y / 0.15, c.z / 120, c.w / 200, u.uStorm.value / 0.15, U.uCirrus.value / 0.2], was = this.had || now;
    this.had = now; return Math.max(Math.hypot(now[0] - was[0], now[1] - was[1], now[2] - was[2]), Math.hypot(now[3] - was[3], now[4] - was[4]), ...now.slice(5).map((v, i) => Math.abs(v - was[i + 5])));
  }
  step(all, quick) {                                      // draws a strip, or the whole picture, and passes the picture on when it is whole; when quick, as many strips as the change since the last frame calls for
    /* the clouds are drawn as seen from the eye itself: its place in the field, and its height over the level the clouds are counted from */
    const c = U.uCam.value; this.offEye.value.set(U.uCloudOff.value.x + c.x / 16384, U.uCloudOff.value.y + c.z / 16384); this.u.uCloudE.value = clamp(c.y - U.uCloudY.value, 0, U.uCloud.value.z * 0.8);
    const r = this.r, N = this.N, ran = this.change(), move = Math.hypot(this.offEye.value.x - (this.eyeWas ??= this.offEye.value.clone()).x, this.offEye.value.y - this.eyeWas.y) * 16384; this.eyeWas.copy(this.offEye.value); this.pace = Math.max(ran, (this.pace || 0) * 0.9); const n = all ? this.rows : (quick ? [1, 2, 3, 4, 6, 8].find(k => k >= this.pace * this.rows) || 8 : move * this.rows > 90 ? 3 : move * this.rows > 45 ? 2 : 1), keep = (all ? (this.warm ? 0.8 : 0) : 0.8 * (1 - clamp(this.pace * this.rows / n, 0, 1)));   /* the less two pictures are alike, the less is kept of the last */
    this.warm = all; this.u.uPanoOld2.value = this.done[this.cur].texture; if (all) this.row = 0; let left = n; do {
      if (!this.row) for (const a of this.held) { if (a.to.value.copy) a.to.value.copy(a.from.value); else a.to.value = a.from.value; if (a.k === 'uCloudOff') { this.at[2].copy(a.from.value); this.apart(this.u.uKeepBy.value, this.at[2], this.at[this.cur]); this.u.uKeep.value = this.far ? 0 : keep; const b = this.u.uKeepBy.value, up = Math.abs(this.u.uCloudE.value - (this.high ?? this.u.uCloudE.value)); this.high = this.u.uCloudE.value; this.u.uGone.value = clamp(((Math.hypot(b.x, b.y) + up) * Math.max(1, 1000 / Math.max(b.z, 100)) - 8) / 16, 0, 1); }   /* the nearer the clouds, the less far is far */ } const h = N / this.rows, rows = Math.min(left, this.rows - this.row); this.work.scissorTest = true; this.work.scissor.set(0, this.row * h, N, rows * h); this.pass.render(r, this.work); this.row += rows; left = 0;
      if (this.row === this.rows) { this.row = 0; this.u.uTurn.value = (this.u.uTurn.value + 1) % 64; this.cur ^= 1; this.at[this.cur].copy(this.at[2]); this.copy.render(r, this.done[this.cur]); U.uPano.value = this.done[this.cur].texture; U.uPanoOld.value = this.done[this.cur ^ 1].texture; this.u.uPanoOld2.value = this.done[this.cur].texture; }
    } while (all && this.row);
    // a sky drawn at once has nothing to blend from: the picture before it is taken to be the same, clouds and all, until the next is whole
    if (all) { U.uPanoOld.value = U.uPano.value; this.at[this.cur ^ 1].copy(this.at[this.cur]); }
    const m = U.uPanoMix.value = Math.min(1, (this.row + n) / this.rows), a = this.at[this.cur ^ 1], b = this.at[this.cur], now = all ? b : this.now.copy(a).lerp(b, m); this.apart(this.u.uOldBy.value, now, all ? b : a); if (this.far) U.uPanoMix.value = 1; this.apart(this.u.uNewBy.value, now, b);
  }
  /* a picture made more than 400 m away cannot be lined up with this one: it is dropped, and not blended in where it lay */
  apart(out, a, b) { const x = (a.x - b.x) * 16384, z = (a.y - b.y) * 16384, far = this.far = Math.abs(x) + Math.abs(z) > 400; return out.set(far ? 0 : x, far ? 0 : z, U.uCloud.value.z + 0.3 * U.uCloud.value.w - this.u.uCloudE.value); }
  /* The map of the clouds' shadows: for each point of the cloud base within 4.5 km, the light left after the sun's ray has
     crossed the layer through the same clouds the sky shows. It is made again every eighth frame, and slid along with the clouds in between, and at once when the eye
     has gone far from its centre. */
  shade(r) {
    if (!this.u.uPuff.value) return; const S = 9000, n = 384, px = S / n, c = U.uCam.value, o = U.uCloudShO.value; this.shT = (this.shT || 0) + 1; const f = U.uCloudOff.value; if (this.shF) U.uCloudShD.value.set((f.x - this.shF.x) * 16384, (f.y - this.shF.y) * 16384);   /* the map is slid along with the clouds between its makings */
    if (o.z > 0 && this.shT % 8 && Math.abs(c.x - o.x) < S * 0.15 && Math.abs(c.z - o.y) < S * 0.15) return;
    if (!this.shadeRT) { this.shadeRT = new THREE.WebGLRenderTarget(n, n, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false }); U.uCloudSh.value = this.shadeRT.texture;
      this.shadePass = new Pass(NOISE + CLOUD + 'precision highp sampler3D; uniform sampler3D uPuff; uniform vec3 uSun; varying vec2 vUv;\n' + FORM + `void main(){ vec2 b=uCloudShO.xy+(vUv-.5)*uCloudShO.z; vec3 s=vec3(uSun.x,max(uSun.y,.12),uSun.z)/max(uSun.y,.12); float st=uCloud.w/10., l=st*length(s), od=0.; for(int i=0;i<10;i++){ vec3 p=vec3(b.x,uCloud.z,b.y)+s*(float(i)+.5)*st; od+=mask(form(p,1))*l; } gl_FragColor=vec4(exp(-od*.02),0.,0.,1.); }`, { uPuff: this.u.uPuff }); }
    o.set(Math.round(c.x / px) * px, Math.round(c.z / px) * px, S); this.shadePass.render(r, this.shadeRT); this.shF = (this.shF || f.clone()).copy(f); U.uCloudShD.value.set(0, 0);
  }
}
