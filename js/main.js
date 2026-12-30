/* Roam: an endless English countryside. This file holds the frame, the walker and the controls. */
import * as THREE from 'three';
import { setSeed, seedNumber, clamp, lerp, smooth } from './util.js';
import { U, Pass, Shadows, NOISE, WIND } from './gfx.js';
import { baseLevel } from './landform.js';
import { Pool } from './pool.js';
import { Ground } from './ground.js';
import { Trees } from './trees.js';
import { Plants } from './plants.js';
import { Water } from './water.js';
import { Sky, cloudNoise } from './sky.js';
import { Rays } from './rays.js';
import { createFlight } from './flight.js'; import { Sight } from './sight.js';
import { LowMist } from './lowmist.js';
import { Weather, KINDS } from './weather.js';
import { Birds } from './birds.js'; import { Under } from './under.js'; import { Ducks } from './ducks.js';
import { Insects } from './insects.js';
import { Sound } from './sound.js';
import { createPhoto } from '../photo/camera.js';
import { createShare, decodeScene } from './share.js';
import * as travel from './travel.js'; import * as loading from './loading.js';
import { createAttract } from './attract.js';
import { gpu } from './gpu.js';
import { Trails } from './trails.js';
import { PLANTS } from './landscape.js';

const $ = id => document.getElementById(id), q = new URLSearchParams(location.search), store = { get: (k, d) => { try { const v = localStorage.getItem('albion.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } }, set: (k, v) => { try { localStorage.setItem('albion.' + k, JSON.stringify(v)); } catch {} } };
// a shared scene carries its seed, so it is read before anything is made
const shared = q.has('s') ? await decodeScene(q.get('s')).catch(() => null) : null; travel.arrive();
// a visitor with no seed in the address returns to the last world they were in; on the first visit it is a new one, of six letters and figures
const randomSeed = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), b => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b & 31]).join('');
const seed = (shared?.seed || q.get('seed') || (q.has('test') ? 'ALBION' : null) || randomSeed()).toUpperCase().slice(0, 40); try { for (const k of Object.keys(localStorage)) if (k.startsWith('albion.state.') && k !== 'albion.state.' + seed) localStorage.removeItem(k); } catch {} const touch = matchMedia('(pointer:coarse)').matches; setSeed(seedNumber(seed));
// the graphics processor sets where the resolution, the ground's detail and the shadows begin; a choice made in the menu is kept over them
const G = gpu(q.get('gpu')), START = { full: [touch ? 0.9 : 1, touch ? 0.8 : 1, touch ? 1024 : 2048], low: [touch ? 0.75 : 0.8, 0.7, 1024], none: [0.55, 0.6, 1024] }[G.tier];
if (!G.webgl2) { loading.fail('Roam needs a browser with WebGL 2, which this browser does not provide.'); throw new Error('no WebGL 2'); }
const opt = { scale: store.get('scale', START[0]), detail: store.get('detail', START[1]), fov: store.get('fov', 65), vol: store.get('vol', 0.8), day: store.get('day', 24), shadow: store.get('shadow', START[2]), grass: store.get('grass', { full: 1, low: 0.7, none: 0.4 }[G.tier]), reach: store.get('reach', G.tier === 'none' ? 1600 : 2600), water: store.get('water', G.tier === 'none' ? 0 : 1), aa: store.get('aa', G.tier === 'none' ? 0 : 4), ao: store.get('ao', true), glow: store.get('glow', true), mist: store.get('mist', true) }; if (q.has('scale')) opt.scale = +q.get('scale');

const renderer = new THREE.WebGLRenderer({ canvas: $('scene'), antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: q.has('test') }); renderer.autoClear = false; renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.info.autoReset = false;
// a phone may take the graphics processor from a page left in the background: nothing more is drawn, and when it is given back the page is made afresh at the place last kept
$('scene').addEventListener('webglcontextlost', () => { ready = false; }); $('scene').addEventListener('webglcontextrestored', () => { location.search = '?seed=' + encodeURIComponent(seed); });
const scene = new THREE.Scene(), wet = new THREE.Scene(), camera = new THREE.PerspectiveCamera(opt.fov, 1, 0.18, 16000), shadows = new Shadows(opt.shadow), sky = new Sky(renderer, scene), weather = new Weather(), sound = new Sound(); sound.vol = opt.vol; sound.on = !store.get('mute', false);
for (const s of [scene, wet, shadows.scene]) s.matrixWorldAutoUpdate = true;
for (const m of [...shadows.maps, shadows.hill]) { renderer.setRenderTarget(m); renderer.clear(); } renderer.setRenderTarget(null);
// a phone or a tablet restarts a page that takes much more than a gigabyte, its share of the graphics processor's memory included, so there fewer copies of the land are held and the leaves are drawn smaller
const pool = new Pool(clamp((navigator.hardwareConcurrency || 4) - 2, 2, touch ? 2 : 10), seedNumber(seed), touch ? { keep: 6, all: 40, renew: true } : {}); const ground = new Ground(scene, shadows.scene, pool), trees = new Trees(renderer, scene, shadows.scene, pool, touch ? 512 : 1024), plants = new Plants(scene, shadows.scene, pool), water = new Water(wet, pool); water.height = (x, z) => ground.heightAt(x, z); water.ground = ground; ground.detail = opt.detail;
const world = { height: (x, z) => ground.heightAt(x, z), cover: (x, z) => ground.coverAt(x, z), water: (x, z) => water.levelAt(x, z), flower: (x, z, R) => plants.flower(x, z, R), wind: U.uWind.value }, birds = new Birds(scene, shadows.scene, world), ducks = new Ducks(scene, shadows.scene, world), insects = new Insects(scene, world);

/* ---------- rain ---------- */
const RN = 9000, rainG = new THREE.InstancedBufferGeometry(); rainG.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3)); rainG.setIndex([0, 1, 2, 0, 2, 3]); rainG.setAttribute('drop', new THREE.InstancedBufferAttribute(Float32Array.from({ length: RN * 4 }, Math.random), 4)); rainG.instanceCount = RN;
const rainM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, vertexShader: 'attribute vec4 drop; uniform float uRain; varying float vA,vW; varying vec2 vU; ' + NOISE + WIND + `void main(){ vA=0.; gl_Position=vec4(2.); if(drop.w>uRain*1.1) return; float R=drop.w<.0?30.:mix(9.,26.,drop.z); float sp=mix(6.5,9.5,drop.z*.5+.3)*mix(.6,1.,smoothstep(0.,.4,uRain)); vec3 v=vec3(uWind.x*uWind.z*5.,-sp,uWind.y*uWind.z*5.); vec3 p=drop.xyz*vec3(2.*R,20.,2.*R)+v*uTime; p=mod(p-uCam+vec3(R,8.,R),vec3(2.*R,20.,2.*R))-vec3(R,8.,R)+uCam; vec3 d=normalize(v), e=normalize(uCam-p), s=normalize(cross(d,e)); float l=distance(p,uCam); vec3 w=p-d*position.y*sp*.028+s*position.x*max(.0011,l*.00042); vec4 c=viewMatrix*vec4(w,1.); vW=-c.z; vA=smoothstep(.6,2.,l)*(1.-smoothstep(R*.7,R,l))*.34; vU=position.xy; gl_Position=projectionMatrix*c; }`, fragmentShader: 'varying float vA,vW; varying vec2 vU; uniform sampler2D uDepth,uPano; uniform vec2 uRes,uNF; void main(){ float z=texture2D(uDepth,gl_FragCoord.xy/uRes).x; if(uNF.x*uNF.y/(uNF.y-z*(uNF.y-uNF.x))<vW) discard; gl_FragColor=vec4(textureLod(uPano,vec2(.5),8.).rgb*1.5,vA*(1.-vU.x*vU.x)); }' }); rainM.uniforms = { ...U, uDepth: water.u.uDepth, uNF: water.u.uNF }; const rain = new THREE.Mesh(rainG, rainM); rain.frustumCulled = false; rain.renderOrder = 50; wet.add(rain);
// falling snow: flakes that drift down the wind and wander as they fall, drawn with the same scattered points as the rain
const snowM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, vertexShader: 'attribute vec4 drop; uniform vec4 uSnow; varying float vA,vW; varying vec2 vU; ' + NOISE + WIND + `void main(){ vA=0.; gl_Position=vec4(2.); if(drop.w>uSnow.w*1.6) return; float R=mix(5.,24.,drop.z*drop.z); float sp=mix(.7,1.3,fract(drop.w*17.)); vec3 v=vec3(uWind.x*uWind.z*3.,-sp,uWind.y*uWind.z*3.); vec3 p=drop.xyz*vec3(2.*R,16.,2.*R)+v*uTime; p.x+=sin(uTime*(.9+drop.x)+drop.y*40.)*.4; p.z+=cos(uTime*(.7+drop.y)+drop.x*40.)*.4; p=mod(p-uCam+vec3(R,8.,R),vec3(2.*R,16.,2.*R))-vec3(R,8.,R)+uCam; vec4 c=viewMatrix*vec4(p,1.); float l=-c.z; vU=vec2(position.x,position.y*2.-1.); c.xy+=vU*max(.009+.009*fract(drop.w*31.),l*.0011); vW=l; vA=smoothstep(.25,1.,l)*(1.-smoothstep(R*.7,R,length(p-uCam)))*.9; gl_Position=projectionMatrix*c; }`, fragmentShader: 'varying float vA,vW; varying vec2 vU; uniform sampler2D uDepth,uPano; uniform vec2 uRes,uNF; void main(){ float z=texture2D(uDepth,gl_FragCoord.xy/uRes).x; if(uNF.x*uNF.y/(uNF.y-z*(uNF.y-uNF.x))<vW) discard; float r=dot(vU,vU); if(r>1.) discard; gl_FragColor=vec4(textureLod(uPano,vec2(.5),8.).rgb*2.4,vA*(1.-r*r)); }' }); snowM.uniforms = { ...U, uDepth: water.u.uDepth, uNF: water.u.uNF }; const flakes = new THREE.Mesh(rainG, snowM); flakes.frustumCulled = false; flakes.renderOrder = 51; wet.add(flakes);

const under = new Under(wet, water, rainG);

/* ---------- the frame's targets ---------- */
// stages of the picture that may be left out for testing, named in the address as ?off=ao,bloom,rays,mist,vignette
const OFF = new Set((new URLSearchParams(location.search).get('off') || '').split(','));
let opaque, full; const size = new THREE.Vector2(); /* A point whose value is not a number, or is out of all bounds, takes that of its neighbours, or the glow would spread it. */ const copy = new Pass('varying vec2 vUv; uniform sampler2D uSrc,uShade; uniform float uAO; vec3 got(vec2 p){ uvec3 b=floatBitsToUint(texture2D(uSrc,p).rgb); if(any(greaterThanEqual(b&0x7fffffffu,uvec3(0x47000000u)))) return vec3(-1.); return max(uintBitsToFloat(b),0.); } void main(){ vec2 s=1./vec2(textureSize(uSrc,0)); float a=mix(1.,texture2D(uShade,vUv).r,uAO); vec3 c=got(vUv); if(c.x<0.){ c=vec3(0); float n=0.; for(int i=0;i<8;i++){ float t=float(i)*.7854; vec3 e=got(vUv+vec2(cos(t),sin(t))*1.5*s); if(e.x>=0.){ c+=e; n++; } } c/=max(n,1.); } gl_FragColor=vec4(min(c,vec3(80.))*a,1.); }', { uSrc: { value: null }, uShade: { value: null }, uAO: { value: 1 } });
// shade in corners and where things touch, found from the depth of the picture at half its size, then smoothed without crossing an edge
// (the ground never shades the ground, which the ground's own pass marks in the picture's fourth channel; and a point shades
//  another only if it stands some centimetres clear of the other's plane, so that small creases are not taken for corners)
let nook, nook2; const LIN = 'varying vec2 vUv; uniform sampler2D uDepth,uSrc; uniform vec2 uNF,uRes,uDir; uniform vec3 uLens; float lin(float z){ return uNF.x*uNF.y/(uNF.y-z*(uNF.y-uNF.x)); } ';
const shade = new Pass(LIN + `uniform sampler2D uCol; vec3 at(vec2 p){ float z=lin(textureLod(uDepth,p,0.).x); return vec3((p*2.-1.-vec2(0.,uLens.z))*uLens.xy*z,z); }
void main(){ vec3 p=at(vUv); if(p.z>90.){ gl_FragColor=vec4(1.); return; } vec2 e=2./uRes; vec3 a=at(vUv+vec2(e.x,0.))-p, b=p-at(vUv-vec2(e.x,0.)), c=at(vUv+vec2(0.,e.y))-p, d=p-at(vUv-vec2(0.,e.y)); vec3 n=normalize(cross(abs(a.z)<abs(b.z)?a:b,abs(c.z)<abs(d.z)?c:d)); if(n.z>0.) n=-n;
  float t=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))), o=0.; bool soil=textureLod(uCol,vUv,0.).a<.5; for(int i=0;i<12;i++){ float k=(float(i)+t)/12., g=float(i)*2.39996+t*6.2832, R=mix(.06,1.1,k*k); vec2 q=vUv+vec2(cos(g),sin(g))*min(R/p.z,.22)/uLens.xy*.5; if(soil&&textureLod(uCol,q,0.).a<.5) continue; vec3 v=at(q)-p; float l=length(v)+1e-4, h=dot(v,n); o+=max(h/l-.2,0.)*1.1*smoothstep(.015+.005*p.z,.05+.012*p.z,h)*smoothstep(1.7*R+.25,R*.6,l); }
  gl_FragColor=vec4(mix(pow(clamp(1.-o*2.1/12.,0.,1.),1.5),1.,smoothstep(50.,90.,p.z))); }`, { uDepth: { value: null }, uCol: { value: null }, uNF: { value: new THREE.Vector2(0.18, 16000) }, uLens: { value: new THREE.Vector3(1, 1, 1) } });
const smoothed = new Pass(LIN + 'void main(){ float z=lin(texture2D(uDepth,vUv).x), s=0., w=0.; for(int i=-3;i<=3;i++){ vec2 q=vUv+uDir*float(i)*2./uRes; float k=exp(-float(i*i)*.12)*exp(-abs(lin(texture2D(uDepth,q).x)-z)*(6./(1.+z*.12))); s+=texture2D(uSrc,q).r*k; w+=k; } gl_FragColor=vec4(s/max(w,1e-4)); }', { uDepth: { value: null }, uSrc: { value: null }, uNF: shade.u.uNF, uDir: { value: new THREE.Vector2() } });
const final = new Pass(NOISE + `varying vec2 vUv; uniform sampler2D uSrc,uSharp; uniform float uExpo,uDusk,uBloom,uVig; uniform sampler2D uEyeL; uniform vec2 uRes; uniform vec3 uSunS;
vec3 film(vec3 x){ x=mat3(.842479,.042328,.042376,.078434,.878469,.078434,.079224,.079166,.879143)*x; x=clamp((log2(max(x,1e-6))+12.47393)/16.5,0.,1.); vec3 a=x*x,b=a*a; x=15.5*b*a-40.14*b*x+31.96*b-6.868*a*x+.4298*a+.1191*x-.00232; return x; }
void main(){ vec3 c=texture2D(uSharp,vUv).rgb; vec3 b=vec3(0); for(int i=0;i<4;i++){ float l=2.5+float(i)*1.2; vec2 o=exp2(l)*.55/uRes; b+=min(textureLod(uSrc,vUv+o,l).rgb,4.)+min(textureLod(uSrc,vUv-o,l).rgb,4.)+min(textureLod(uSrc,vUv+vec2(o.x,-o.y),l).rgb,4.)+min(textureLod(uSrc,vUv+vec2(-o.x,o.y),l).rgb,4.); } b/=16.; c=mix(c,b,.055*uBloom);
  c*=uExpo*mix(clamp(pow(.2/exp(texture2D(uEyeL,vec2(.5)).r),.62),.9,4.),1.,uDusk); float g=dot(c,vec3(.2126,.7152,.0722)); c=mix(c,g*vec3(.8,.95,1.25),uDusk*.55*(1.-smoothstep(.0,.25,g))); c=film(c); c=mat3(1.19688,-.052897,-.052972,-.098021,1.151903,-.098043,-.099030,-.098961,1.151074)*c; float y=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(y),c,1.22); c=pow(max(c,0.),vec3(1.24))*1.04; vec2 v=vUv-.5; c*=1.-.28*dot(v,v)*uVig; c+=(h12(gl_FragCoord.xy+fract(uTime)*91.)-.5)/255.; gl_FragColor=vec4(c,1.); }`, { uSrc: { value: null }, uSharp: { value: null }, uExpo: { value: 1 }, uDusk: { value: 0 }, uBloom: { value: 1 }, uVig: { value: 1 }, uSunS: { value: new THREE.Vector3() } });
// the eye: the mean brightness of the picture, followed over a second or so, opens it under trees
const eyes = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })), adapt = new Pass('uniform sampler2D uSrc,uWas; uniform float uExpo,uK; void main(){ float s=0.,n=0.; for(int j=0;j<6;j++)for(int i=0;i<8;i++){ vec2 p=(vec2(i,j)+.5)/vec2(8.,6.); float w=1.-.6*length(p-.5); s+=w*log(dot(textureLod(uSrc,p,6.).rgb,vec3(.2126,.7152,.0722))*uExpo+.002); n+=w; } float w0=texture2D(uWas,vec2(.5)).r, w1=clamp(s/n,-7.,4.); if(!(w1>-8.)) w1=-1.; if(!(w0>-8.)) w0=w1; gl_FragColor=vec4(mix(w0,w1,uK)); }', { uSrc: { value: null }, uWas: { value: null }, uExpo: { value: 1 }, uK: { value: 1 } }); let eyeI = 0, eyeNew = 3; final.u.uEyeL = { value: null };
let auto = 1; const FLOOR = G.tier === 'full' ? 0.55 : 0.45; function resize() {
  const s = Math.min(opt.scale, 2) * auto, w = Math.max(320, Math.round(innerWidth * s)), h = Math.max(200, Math.round(innerHeight * s)); const cw = Math.round(innerWidth * Math.min(opt.scale, 2)), ch = Math.round(innerHeight * Math.min(opt.scale, 2));
  if (renderer.domElement.width !== cw || renderer.domElement.height !== ch) { renderer.setPixelRatio(1); renderer.setSize(cw, ch, false); } size.set(w, h);   /* the canvas keeps its size when only the frame's own resolution changes, as a change of size blanks it */
  opaque?.dispose(); opaque?.depthTexture.dispose(); full?.dispose(); const o = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
  opaque = new THREE.WebGLRenderTarget(w, h, { ...o, samples: Math.min(opt.aa, renderer.capabilities.maxSamples) }); opaque.depthTexture = new THREE.DepthTexture(w, h, THREE.FloatType); full = new THREE.WebGLRenderTarget(w, h, { ...o, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); nook?.dispose(); nook2?.dispose(); [nook, nook2] = [0, 1].map(() => new THREE.WebGLRenderTarget(w >> 1, h >> 1, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter })); shade.u.uDepth.value = smoothed.u.uDepth.value = opaque.depthTexture; shade.u.uCol.value = opaque.texture; copy.u.uShade.value = nook.texture; copy.u.uSrc.value = opaque.texture; final.u.uSrc.value = full.texture; water.u.uScene.value = opaque.texture; water.u.uDepth.value = opaque.depthTexture; U.uRes.value.set(w, h); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
} addEventListener('resize', resize); resize();  if (OFF.has('vignette')) final.u.uVig.value = 0; water.u.uNF.value.set(camera.near, camera.far); const rays = new Rays(wet, shade.u.uLens, shade.u.uNF, shade.u.uDepth), lowMist = new LowMist(wet, ground, water, shade.u.uDepth, shade.u.uNF, shade.u.uLens);

/* ---------- the walker ---------- */
const me = { x: 2048, y: 0, z: 2048, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, roll: 0, eye: 1.65, fly: false, floor: true, stride: 0, crouch: false, bob: 0, zoom: 1, start: null }; let hour = q.has('h') ? +q.get('h') : 9.2, season = 'summer', paused = false, held = false, ox = 0, oz = 0, ready = false; const key = {}, pad = { x: 0, y: 0 };
function origin() { const a = Math.round(me.x / 4096) * 4096, b = Math.round(me.z / 4096) * 4096; if (Math.abs(me.x - ox) < 3300 && Math.abs(me.z - oz) < 3300 && ready) return; if (a === ox && b === oz && ready) return; ox = a; oz = b; for (const o of [ground, trees, plants, water]) o.setOrigin(ox, oz); shadows.frame = 0; }
/* while a flight is edited, Control or Option held down makes the keys move the camera slowly, for placing it exactly: 0.8 m/s in the air, 0.25 m/s on foot or swimming, and about a tenth of the usual turning and rolling. Control and Shift with the letters is full speed, as elsewhere. Option is there because a Mac keeps Control with the arrows for itself */
const fine = () => !!(key.ControlLeft || key.ControlRight || key.AltLeft || key.AltRight) && flight.editing && !flight.playing;
function walk(dt) {
  /* the arrows: up and down move level whatever the pitch, with Shift they climb and descend in flight; left and right roll the view in flight, and with Shift bring it back level; on the ground it is level */
  const aw = (key.ArrowUp ? 1 : 0) - (key.ArrowDown ? 1 : 0), lift = !!(aw && me.fly && (key.ShiftLeft || key.ShiftRight)), lv = lift ? 0 : aw, rl = me.fly ? (key.ArrowLeft ? 1 : 0) - (key.ArrowRight ? 1 : 0) : 0; if (rl && (key.ShiftLeft || key.ShiftRight)) me.roll = Math.abs(me.roll) < 0.002 ? 0 : me.roll * Math.exp(-dt * (fine() ? 0.5 : 5)); else if (rl) me.roll = clamp(me.roll + rl * dt * (fine() ? 0.09 : 0.9), -1.4, 1.4); else if (!me.fly) me.roll *= Math.exp(-dt * 3);
  let f = (key.KeyW ? 1 : 0) - (key.KeyS ? 1 : 0) - pad.y + (me.fly ? 0 : lv), s = (key.KeyD ? 1 : 0) - (key.KeyA ? 1 : 0) + pad.x; const l = Math.hypot(f, s); if (l > 1) { f /= l; s /= l; } me.yaw += ((key.KeyQ ? 1 : 0) - (key.KeyE ? 1 : 0)) * dt * (fine() ? 0.1 : 1.7);
  if (stroll.on) { if (l > 0.05 || key.Space || key.PadUp || me.fly) strollOff(); else { steer(dt); f = 1; s = 0; } }
  const run = !lift && (key.ShiftLeft || key.ShiftRight) || key.PadRun || (stroll.on && stroll.join && Math.hypot(stroll.join.x - me.x, stroll.join.z - me.z) > 25) || l > 0.97 && pad.run, wy = stroll.on ? stroll.head : me.yaw, sy = Math.sin(wy), cy = Math.cos(wy), dx = -sy * f + cy * s, dz = -cy * f - sy * s, gh = ground.heightAt(me.x, me.z), slow = !run && fine(); if (gh === null) return;
  if (me.fly) {
    const v = run ? (key.ControlLeft || key.ControlRight || key.PadFast ? 180 : 60) : slow ? 0.8 : 16, up = (key.Space || key.PadUp ? 1 : 0) - (key.KeyZ || key.KeyC || key.PadDown ? 1 : 0) + (lift ? aw : 0), cp = Math.cos(me.pitch), k = 1 - Math.exp(-dt * 4); me.vx += ((-sy * (f * cp + lv) + cy * s) * v - me.vx) * k; me.vz += ((-cy * (f * cp + lv) - sy * s) * v - me.vz) * k; me.vy += ((Math.sin(me.pitch) * f + up * 0.7) * v - me.vy) * k; me.x += me.vx * dt; me.y += me.vy * dt; me.z += me.vz * dt; const g = ground.heightAt(me.x, me.z) ?? gh; const W = water.levelAt(me.x, me.z)?.y ?? -1e9; me.y = clamp(me.y, W > g + 0.6 ? g - 1.2 : g + 0.3, Math.max(g, W) + 620); return;   /* over deep water it may go down to the bed */
  }
  const w = water.levelAt(me.x, me.z), deep = w ? Math.max(0, w.y - me.y) : 0, e = 2, gx = ((ground.heightAt(me.x + e, me.z) ?? gh) - (ground.heightAt(me.x - e, me.z) ?? gh)) / (2 * e), gz = ((ground.heightAt(me.x, me.z + e) ?? gh) - (ground.heightAt(me.x, me.z - e) ?? gh)) / (2 * e), rise = dx * gx + dz * gz;
  /* flat out, on foot as in flight: nothing on the way slows or stops it, and the eye glides over the smaller bumps */
  const flat = run && !stroll.on && (key.ControlLeft || key.ControlRight || key.PadFast);
  if (swim(dt, w, gh, f, s, run, flat, slow)) return;
  let v = flat ? 180 : (run ? 5.4 : slow ? 0.25 : 1.75) * (me.crouch ? 0.5 : 1) / (1 + Math.max(0, rise) * 1.2) * (1 - 0.6 * smooth(0.15, 1.1, deep)); if (q.has('fast')) v *= 6; const quick = flat || Math.hypot(me.vx, me.vz) > 15, k = 1 - Math.exp(-dt * (quick ? 4 : me.floor ? 10 : 1.5)); me.vx += (dx * v - me.vx) * k; me.vz += (dz * v - me.vz) * k; if (w && deep > 0.5 && !quick) { me.x += w.dir[0] * dt * 0.25 * deep * (1 + U.uFlood.value); me.z += w.dir[1] * dt * 0.25 * deep * (1 + U.uFlood.value); }
  // any hill and any path may be climbed; only ground steeper than about 56 degrees, off a path, pushes the walker back
  const st = Math.hypot(gx, gz); if (st > 1.5 && me.floor && !quick && !((ground.coverAt(me.x, me.z)?.path ?? 0) > 0.25)) { me.vx -= gx / st * dt * 12; me.vz -= gz / st * dt * 12; } me.x += me.vx * dt; me.z += me.vz * dt;
  if (!quick) for (const list of [trees.solid, plants.solid]) for (const t of list) { const ax = me.x - t[0], az = me.z - t[1], d = Math.hypot(ax, az), r = t[2] + 0.28; if (d < r && d > 1e-4) { const top = t[3] + t[4]; if (t[4] < 4 && me.y > top - 0.45) continue; me.x = t[0] + ax / d * r; me.z = t[1] + az / d * r; } }
  let g = ground.heightAt(me.x, me.z) ?? gh; if (!quick) for (const list of [trees.solid, plants.solid]) for (const t of list) if (t[4] < 4) { const d = Math.hypot(me.x - t[0], me.z - t[1]) / t[2]; if (d < 1) { const top = t[3] + t[4] * 0.85 * Math.sqrt(1 - d * d * 0.8); if (me.y > top - 0.5) g = Math.max(g, top); } }
  const w2 = water.levelAt(me.x, me.z); if (w2 && w2.y - g > 1.25) g = w2.y - 1.25; if (quick) { me.y = Math.max(g, me.y + (g - me.y) * (1 - Math.exp(-dt * 9))); me.vy = 0; me.floor = true; me.eye += (1.65 - me.eye) * Math.min(1, dt * 8); return; } const stood = me.y; me.vy -= 9.8 * dt; me.y += me.vy * dt; if (me.y <= g || (me.floor && me.vy <= 0 && me.y - g < 0.35)) { if (me.vy < -3) me.bob = Math.min(0.25, -me.vy * 0.03); me.y = stood < g ? Math.max(g - 0.3, stood + (g - stood) * Math.min(1, dt * 18)) : g; /* measured from where the feet were, so that standing still is still */ me.vy = 0; me.floor = true; } else me.floor = false; if ((key.Space || key.PadUp) && me.floor) { me.vy = 3.9; me.floor = false; }
  const sp = Math.hypot(me.vx, me.vz); if (me.floor) { const a = me.stride; me.stride += sp * dt / (run ? 1.35 : 0.78); if (Math.floor(a) !== Math.floor(me.stride)) sound.step({ ...(ground.coverAt(me.x, me.z) || {}), water: w2 && w2.y > me.y + 0.04 }, weather.wet, run); } me.bob *= Math.exp(-dt * 7); me.eye += ((me.crouch ? 0.75 : 1.65) - me.eye) * Math.min(1, dt * 8);
}
/* a pinch while a flight is edited moves the eye along the line of sight, and on foot along the ground: the metres still to go are covered smoothly */
let push = 0; const dolly = by => { push = clamp(push + Math.log(by) * 15, -60, 60); };
function pushStep(dt) {
  if (!push) return; const s = Math.abs(push) < 0.005 ? push : push * (1 - Math.exp(-dt * 12)), air = me.fly || me.swim, cp = air ? Math.cos(me.pitch) : 1, x = me.x - Math.sin(me.yaw) * cp * s, z = me.z - Math.cos(me.yaw) * cp * s, g = ground.heightAt(x, z); push -= s; if (g === null) { push = 0; return; }
  me.x = x; me.z = z; if (air) me.y += Math.sin(me.pitch) * s; else if (me.floor) me.y = Math.max(g, (water.levelAt(x, z)?.y ?? -1e9) - 1.25);
}
/* ---------- swimming ----------
   In water deep enough to cover the head one goes under by holding Z, or by looking down and going forward. There the way is
   the way one looks; Space rises, and at the surface one comes up again and floats, or stands where it is shallow. Left
   alone a swimmer stays at the same depth and is carried a little by the current. */
const afloat = () => { const w = water.levelAt(me.x, me.z); return me.swim || (!!w && w.y - (ground.heightAt(me.x, me.z) ?? 1e9) > 0.6); };   // whether the water here is deep enough to go under
function swim(dt, w, g, f, s, run, flat, slow) {
  const eyeY = me.y + me.eye, L = w ? w.y : -1e9, down = key.KeyZ || key.PadDown, up = key.Space || key.PadUp;
  if (!me.swim) { if (stroll.on || !w || L - g < 0.6 || eyeY > L + 0.75 || !(down || (f > 0 && me.pitch < -0.35 && L - g > 0.95))) return false; me.swim = true; me.crouch = false; me.vy = down ? -0.6 : 0; }
  const cp = Math.cos(me.pitch), sp = Math.sin(me.pitch), sy = Math.sin(me.yaw), cy = Math.cos(me.yaw), v = flat ? 60 : run ? 3.4 : slow ? 0.25 : 1.3, k = 1 - Math.exp(-dt * 3.2);
  me.vx += ((-sy * f * cp + cy * s) * v - me.vx) * k; me.vz += ((-cy * f * cp - sy * s) * v - me.vz) * k; me.vy += ((sp * f + (up ? 0.8 : 0) - (down ? 0.8 : 0)) * v - me.vy) * k; me.x += (me.vx + (w?.dir[0] || 0) * 0.3) * dt; me.z += (me.vz + (w?.dir[1] || 0) * 0.3) * dt;
  for (const list of [trees.solid, plants.solid]) for (const t of list) { const ax = me.x - t[0], az = me.z - t[1], d = Math.hypot(ax, az), q = t[2] + 0.25; if (d < q && d > 1e-4 && eyeY < t[3] + t[4]) { me.x = t[0] + ax / d * q; me.z = t[1] + az / d * q; } }
  const h = ground.heightAt(me.x, me.z) ?? g, n = water.levelAt(me.x, me.z), top = n ? n.y : -1e9; let e = eyeY + me.vy * dt; if (e < h + 0.28) { e = h + 0.28; me.vy = Math.max(0, me.vy); }
  // out of the water: up through the surface, on to a bank, or over a fall
  if (top - h < 0.5 || e > top + 0.12) { me.swim = false; me.floor = true; me.vy = 0; const base = Math.max(h, top - 1.25); me.y = Math.min(base, e - 0.3); me.eye = e - me.y; if (me.y < base) { me.eye = Math.max(0.3, e - base); me.y = base; } return true; }
  me.eye = 0.3; me.y = e - 0.3; me.floor = false; me.bob *= Math.exp(-dt * 7); return true;
}
/* ---------- the walk along the paths ----------
   The walker follows the footpaths by their waypoints (trails.js): from each to the next, at a junction along the branch it
   has least lately taken and that turns least, leaning one way or the other by its mood of the moment, and back only where a
   path ends. Off a path it goes to the nearest point of one, round trunks and away from water and steep ground. The view
   turns with the way, except for a few seconds after one looks about. */
const trails = new Trails(pool);
const stroll = { on: false, next: null, head: 0, aim: 0, lean: 0, leanT: 0, t: 0, from: null, to: null, join: null, used: new Map(), looked: -1e9, chk: 0, at: [0, 0], free: 0, ban: [], gt: 0, gd: 0 };
function footing(x, z) { const c = ground.coverAt(x, z), h = ground.heightAt(x, z); if (!c || h === null) return null; const w = water.levelAt(x, z); return { path: c.path, wet: w && w.y > h + 0.12 ? 1 : 0, h }; }
function score(a, d0 = 2.5) {   // the worth of a bearing over open ground: no water, no steep ground and no trunk in the way
  let v = 0, h0 = ground.heightAt(me.x, me.z) ?? me.y; const sx = -Math.sin(a), sz = -Math.cos(a);
  for (const d of [d0, d0 * 2, d0 * 3.4]) { const x = me.x + sx * d, z = me.z + sz * d, o = footing(x, z); if (!o) { v -= 1; continue; } v += 0.5 * o.path - 4 * o.wet - 3 * Math.max(0, Math.abs(o.h - h0) / d - 0.45); h0 = o.h; d0 = d; }
  return v - blocked(a);
}
function blocked(a, far = 9) {   // how much stands in the way along a bearing: trunks, boulders, bushes and stones
  let v = 0; const sx = -Math.sin(a), sz = -Math.cos(a); for (const list of [trees.solid, plants.solid]) for (const t of list) { const dx = t[0] - me.x, dz = t[1] - me.z, along = dx * sx + dz * sz; if (along < 0 || along > far) continue; const off = Math.abs(dx * sz - dz * sx) - t[2] - 0.45; if (off < 0.6) v += (1.4 - Math.max(0, off)) * (1.2 - along / far); }
  return v;
}
function clearing(a) { let w = 0; for (const d of [15, 40, 80]) w += ground.coverAt(me.x - Math.sin(a) * d, me.z - Math.cos(a) * d)?.wood ?? 0.5; return -w; }   // the way out of a wood
const bearing = (a, b) => Math.atan2(-(b.x - a.x), -(b.z - a.z)), turn = (a, b) => ((b - a + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
function onward(from, at) {   // the next waypoint after at, come to from from
  const S = stroll, ways = at.next.filter(n => n !== from); if (!ways.length) return from; if (ways.length === 1) return ways[0];
  const now = performance.now(), inn = bearing(from, at); let best = null, bv = -1e9;
  for (const n of ways) { let far = n, prev = at; for (let k = 0; k < 4 && far.next.length === 2; k++) { const f = far.next[0] === prev ? far.next[1] : far.next[0]; prev = far; far = f; }   // the branch's bearing a few waypoints on
    const t = turn(inn, bearing(at, far)), last = S.used.get(at.k + '>' + n.k), v = (Math.abs(t) > 2.3 ? -20 : 0) - 0.8 * Math.abs(t) + S.lean * t * 2 + (last ? -2.5 * Math.exp(-(now - last) / 600000) : 0) + 0.6 * Math.random(); if (v > bv) { bv = v; best = n; } }
  S.used.set(at.k + '>' + best.k, now); return best;
}
function steer(dt) {
  const S = stroll; S.free -= dt; trails.update(me.x, me.z);
  // one who has gone nowhere for two seconds is caught against a trunk, a bank or in a thicket, turns aside for a moment, and then finds the path again
  if ((S.chk += dt) > 2) { S.chk = 0; if (Math.hypot(me.x - S.at[0], me.z - S.at[1]) < 0.5 && S.to && !S.hopped && me.floor) { S.hopped = true; me.vy = 3.9; me.floor = false; S.at = [me.x, me.z]; return; }   // a stone or a log on the path is jumped first
    S.hopped = false; if (Math.hypot(me.x - S.at[0], me.z - S.at[1]) < 0.5) { S.head += (Math.random() < 0.5 ? -1 : 1) * (1 + Math.random()); S.aim = S.head; S.free = 2; S.to = S.from = null; if (S.join) { S.ban.push([S.join.x, S.join.z]); if (S.ban.length > 12) S.ban.shift(); } S.join = null; } S.at = [me.x, me.z]; }
  if (S.free > 0) return;
  S.leanT -= dt; if (S.leanT < 0) { S.leanT = 25 + Math.random() * 40; S.lean = (Math.random() - 0.5) * 0.5; }
  if ((S.t -= dt) < 0) {
    S.t = 0.1; const here = { x: me.x, z: me.z };
    if (S.to) { S.to = trails.get(S.to.k) || null; S.from = S.from && (trails.get(S.from.k) || null); S.next = S.next && (trails.get(S.next.k) || null); }   // the waypoints again, after the paths are fetched afresh
    if (S.to && S.from) {   // along the path: to the next waypoint, and on from it when it is reached
      const ax = S.from.x, az = S.from.z, dx = S.to.x - ax, dz = S.to.z - az, l = Math.hypot(dx, dz) || 1, off = Math.abs((me.x - ax) * dz - (me.z - az) * dx) / l;
      if (off > 9) S.to = S.from = null;   // pushed well off it: it is found again
      else {   // towards a point a few metres on along the path's own line, which draws the walker back to it
        const along = () => { const dx = S.to.x - S.from.x, dz = S.to.z - S.from.z, l = Math.hypot(dx, dz) || 1; return [((me.x - S.from.x) * dx + (me.z - S.from.z) * dz) / (l * l), l]; };
        let [t, l] = along(); for (let k = 0; k < 8 && (t >= 1 || Math.hypot(S.to.x - me.x, S.to.z - me.z) < 0.8); k++) { const n = S.next || onward(S.from, S.to); S.from = S.to; S.to = n; S.next = null; [t, l] = along(); }
        S.next ||= onward(S.from, S.to); let L = Math.max(2.5, Math.hypot(me.vx, me.vz) * 0.8), a = S.from, b = S.to, u = clamp(t, 0, 1) + L / l;
        if (u > 1 && S.next !== S.from) { L = (u - 1) * l; a = S.to; b = S.next; u = Math.min(1, L / (Math.hypot(b.x - a.x, b.z - a.z) || 1)); } else u = Math.min(u, 1);
        const c = { x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u }, to = bearing(here, c); S.aim = to;
        if (blocked(to, 4) > 0.3) { let best = -1e9; for (let q = -1.2; q <= 1.201; q += 0.15) { const v = 2.5 * Math.cos(q) - 1.5 * blocked(to + q, 4); if (v > best) { best = v; S.aim = to + q; } } }   // round whatever stands on the path
      }
    }
    if (!S.to || !S.from) {
      if (!S.join && trails.ready) { const n = trails.nearest(me.x, me.z, 600, S.ban); if (n && n.a && n.b) { if (n.d < 2.5) { const fwd = Math.cos(turn(S.head, bearing(n.a, n.b))) > 0; S.from = fwd ? n.a : n.b; S.to = fwd ? n.b : n.a; S.next = null; S.aim = bearing(here, S.to); return; } S.join = n; S.gt = 0; S.gd = n.d; } }
      if (S.join) {   // to the nearest path, round trunks, water and steep ground; one that comes no nearer in five seconds is given up for another
        const d = Math.hypot(S.join.x - me.x, S.join.z - me.z); if (d < 2.5) { S.join = null; return; }
        if ((S.gt += 0.1) > 5) { if (d > S.gd - 2) { S.ban.push([S.join.x, S.join.z]); if (S.ban.length > 12) S.ban.shift(); S.join = null; } S.gt = 0; S.gd = d; }
      }
      const to = S.join ? bearing(here, S.join) : null; let best = -1e9, ba = 0;
      for (let a = -Math.PI; a < Math.PI; a += 0.13) { const h = S.head + a, v = score(h) * 0.6 + (to !== null ? 2.5 * Math.cos(h - to) : 1.2 * clearing(h)) - 0.15 * Math.abs(a); if (v > best) { best = v; ba = a; } } S.aim = S.head + ba;
    }
  }
  let d = turn(S.head, S.aim); if (Math.abs(d) > 2.5) { S.head += d; d = 0; } const w = Math.max(1.3, Math.hypot(me.vx, me.vz) / 1.4); S.head += clamp(d * Math.min(1, dt * 4), -dt * w, dt * w);   // a quicker walker turns quicker, or it would circle a waypoint it could not reach
  if (performance.now() - S.looked > 4000) { const e = turn(me.yaw, S.head); me.yaw += e * Math.min(1, dt * 1.4); me.pitch += (-0.06 - me.pitch) * Math.min(1, dt * 1.2); }
}
function strollOn() { if (me.fly) toggleFly(false); Object.assign(stroll, { on: true, next: null, head: me.yaw, aim: me.yaw, from: null, to: null, join: null, t: 0, leanT: 0, looked: -1e9, chk: 0, at: [me.x, me.z], free: 0, ban: [], gt: 0 }); trails.update(me.x, me.z); moving(); note('Walking along the paths'); }
function strollOff() { if (!stroll.on) return; stroll.on = false; moving(); note('Walking by hand'); }
function moving() { $('free').setAttribute('aria-pressed', !stroll.on && !me.fly); $('walk').setAttribute('aria-pressed', !!stroll.on); $('fly').setAttribute('aria-pressed', me.fly); }
/* ---------- the telescope (as in Coast) ----------
   V raises a telescope to the eye and lowers it again. It magnifies from 8 to 60 times, set with + and − or the mouse wheel,
   and the view is seen through a round eyepiece. A double click through it flies the player
   to the ground at the middle of its view and sets them down there; the flight takes longer the further it is, up to
   four seconds. Any of the number keys lowers it. */
const tele = { on: false, mag: 8, k: 1, jump: null, clickT: 0, touchT: -1e9, tapT: -1e9 }, TELE_MIN = 8, TELE_MAX = 60;
function teleRaise() { if (tele.on || !ready || photo.on || attract.on) return; Object.assign(tele, { on: true, mag: TELE_MIN, k: 1 }); $('tele').classList.add('on'); }
function teleLower() { if (!tele.on) return; tele.on = false; me.zoom = 1; $('tele').classList.remove('on'); }
const teleMag = f => { tele.mag = clamp(tele.mag * f, TELE_MIN, TELE_MAX); };
function teleStep(dt) {
  if (tele.on && (photo.on || attract.on)) teleLower(); if (!tele.on) return;
  tele.k *= Math.pow(tele.mag / tele.k, 1 - Math.exp(-dt * 12)); me.zoom = tele.k; const t = Math.round(tele.mag) + '×'; if ($('teleMag').textContent !== t) $('teleMag').textContent = t;
}
// the line of sight is followed to the ground, as far as any land is drawn, its steps lengthening with the distance; one that
// passes just over a skyline is taken to mean the ground it comes nearest to
function teleGoThere() {
  if (!tele.on || tele.jump) return false; const cp = Math.cos(me.pitch), D = [-Math.sin(me.yaw) * cp, Math.sin(me.pitch), -Math.cos(me.yaw) * cp], P = [me.x, me.y + me.eye, me.z]; let t = -1;
  let near = -1, gap = Math.tan(opt.fov * Math.PI / 360) / tele.k * 0.3;
  const over = m => { const g = ground.heightAt(P[0] + D[0] * m, P[2] + D[2] * m); return g === null ? Infinity : P[1] + D[1] * m - Math.max(g, water.levelAt(P[0] + D[0] * m, P[2] + D[2] * m)?.y ?? -1e9); }, below = m => over(m) <= 0;
  for (let s = 4, s0 = 0; s <= 15000; s0 = s, s += Math.max(2, s * 0.003)) { if (P[1] + D[1] * s > 1500) break; const e = over(s); if (e > 0) { if (s > 40 && e / s < gap) { gap = e / s; near = s; } } else { let a = s0, b = s; for (let i = 0; i < 12; i++) { const m = (a + b) / 2; if (below(m)) b = m; else a = m; } t = b; break; } }
  if (t < 0) t = near; if (t < 0) { note('No ground there'); return false; } const x = P[0] + D[0] * Math.max(0, t - 1.5), z = P[2] + D[2] * Math.max(0, t - 1.5);
  strollOff(); teleLower(); tele.jump = { x0: me.x, y0: me.y, z0: me.z, x, z, y: ground.heightAt(x, z) ?? me.y, t: 0, dur: clamp(1.2 + t / 700, 1.5, 4), arc: Math.min(400, t * 0.06) }; me.fly = true; moving(); return true;
}
function jumpStep(dt) {
  const J = tele.jump; J.t += dt / J.dur; const u = smooth(0, 1, Math.min(1, J.t)), g = ground.heightAt(J.x, J.z); if (g !== null) J.y = g;
  me.x = lerp(J.x0, J.x, u); me.z = lerp(J.z0, J.z, u); me.y = lerp(J.y0, J.y, u) + J.arc * Math.sin(Math.PI * u); me.vx = me.vy = me.vz = 0;
  const under = ground.heightAt(me.x, me.z); if (under !== null) me.y = Math.max(me.y, under + 0.5);
  if (J.t >= 1) { tele.jump = null; me.fly = false; me.floor = true; me.y = J.y; moving(); }
}
// through the telescope the mouse is captured, so the double click is taken from two presses of its left button
addEventListener('mousedown', e => { if (e.button !== 0 || !tele.on || e.target !== cv || performance.now() - tele.touchT < 1000) return; const now = performance.now(); if (now - tele.clickT < 400) { tele.clickT = 0; if (teleGoThere()) e.stopImmediatePropagation(); } else tele.clickT = now; }, true);
addEventListener('keydown', e => { if (!tele.on || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || '')) return; if (['Equal', 'NumpadAdd', 'Minus', 'NumpadSubtract'].includes(e.code)) { e.preventDefault(); e.stopImmediatePropagation(); teleMag(e.code === 'Equal' || e.code === 'NumpadAdd' ? 1.08 : 1 / 1.08); } else if (/^(Digit|Numpad)[0-9]$/.test(e.code) || e.code === 'KeyC' || e.code === 'Escape') teleLower(); }, true);
// Space twice within 300 ms takes off, and twice again lands, as in Coast
let spaceT = 0; addEventListener('keydown', e => { if (e.code !== 'Space' || e.repeat || !ready || photo?.on || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || '')) return; const now = performance.now(); if (now - spaceT > 300) { spaceT = now; return; } spaceT = 0; toggleFly(); });
function toggleFly(on = !me.fly) { if (on) strollOff(); if (me.swim) { me.y -= 1.65 - me.eye; me.eye = 1.65; me.swim = false; } me.fly = on; me.floor = false; me.vy = on ? 6 : 0; if (on) me.y = Math.max(me.y, (ground.heightAt(me.x, me.z) ?? me.y) + 2.5) + (me.eye - 1.65); moving(); note(on ? 'Flying' : 'Landing'); }
// back at the start, standing on its ground: if the ground there is no longer held, the world waits for it, so that one never falls onto it
async function home() { if (!me.start || !ready) return; strollOff(); Object.assign(me, { x: me.start.x, z: me.start.z, yaw: me.start.yaw, pitch: 0, fly: false, vx: 0, vy: 0, vz: 0 }); moving(); const h = ground.heightAt(me.x, me.z); if (h !== null) { me.y = h; return; } ready = false; const trip = $('trip'), bar = trip.querySelector('i'), t0 = performance.now(), tick = setInterval(() => { bar.style.width = (1 - Math.exp(-(performance.now() - t0) / 2500)) * 100 + '%'; }, 100); bar.style.width = '0'; trip.hidden = false; origin(); me.y = (await built()) ?? me.y; clearInterval(tick); trip.hidden = true; ready = true; last = performance.now(); eyeNew = 3; }

/* ---------- controls ---------- */
let noteT; function note(t) { $('note').textContent = t; $('note').classList.add('on'); clearTimeout(noteT); noteT = setTimeout(() => $('note').classList.remove('on'), 1800); }
const clock = () => { const h = ((hour % 24) + 24) % 24, m = Math.floor(h * 60 + 1e-6); return String(m / 60 | 0).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
const kinds = [null, ...Object.keys(KINDS)]; for (const k of kinds.slice(1)) $('wx').add(new Option(KINDS[k].name, k));
const nextWeather = back => { const i = kinds.indexOf(weather.manual); setWeather(kinds[(i + (back ? kinds.length - 1 : 1)) % kinds.length]); };
// the sky is drawn again from the eye's own place, or the clouds would slide across from where the eye last was
function eyeSky() { U.uCam.value.set(me.x - ox, me.y + me.eye, me.z - oz); weather.origin = [ox, oz]; }
function setWeather(k) { weather.set(k); weather.jump(hour, sky.sun?.y ?? 0.5); eyeSky(); weather.frame(0, U); sky.set(weather.now, hour); sky.row = 0; sky.warm = false; sky.step(true); sky.step(true); eyeNew = 3; rays.seen = false; still = 0; $('wx').value = k || ''; note(k ? KINDS[k].name : 'Automatic weather'); }
const panel = on => { const p = $('panel'); p.hidden = on === undefined ? !p.hidden : !on; $('toast').classList.remove('on'); if (!p.hidden) { document.exitPointerLock?.(); for (const k in key) key[k] = false; } else $('scene').focus(); };
// another hour at once: its light, its sky, its haze and the eye's adjustment to them
// the season: the sun's course, the leaves and the plants, the cold, and what lies on the ground
const SEASONS = ['spring', 'summer', 'autumn', 'winter'], DEC = { spring: 0.17, summer: 0.38, autumn: -0.16, winter: -0.4 };
function setSeason(k, quiet) {
  if (!SEASONS.includes(k)) k = 'summer'; const was = season; season = k; mixSeason(k, k, 0);
  for (const r of document.getElementsByName('season')) r.checked = r.value === k; if (!quiet) { store.set('season', k); if (was !== k) { weather.snow = weather.ice = weather.frost = 0; } weather.jump(hour, Sky.sunAt(hour, new THREE.Vector3()).y); setHour(hour); note(k[0].toUpperCase() + k.slice(1)); }
}
// part way from one season to another, as a flight played back passes between key frames of two seasons
const SV = { spring: [1, 0, 0], summer: [0, 0, 0], autumn: [0, 1, 0], winter: [0, 0, 1] };
function mixSeason(a, b, t) {
  const u = SV[a], v = SV[b], k = t < 0.5 ? a : b; Sky.dec = lerp(DEC[a], DEC[b], t); trees.blend(a, b, t, renderer); plants.blend(a, b, t); U.uSeason.value.set(lerp(u[0], v[0], t), lerp(u[1], v[1], t), lerp(u[2], v[2], t), 0); weather.season = k; ducks.young = k === 'spring' || k === 'summer';
  if (k !== season) { season = k; for (const r of document.getElementsByName('season')) r.checked = r.value === k; }
}
function setHour(h) { hour = h; eyeSky(); weather.update(0, hour, Sky.sunAt(hour, new THREE.Vector3()).y, [ox, oz], true); weather.frame(0, U); sky.set(weather.now, hour); sky.row = 0; sky.warm = false; sky.step(true); sky.step(true); eyeNew = 3; rays.seen = false; still = 0; }
const shift = d => { owed = clamp(owed + d, -12, 12); const h = (((hour + owed) % 24) + 24) % 24, m = Math.round(h * 60) % 1440; note(String(m / 60 | 0).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0')); }, night = () => { const n = hour % 24 > 21 || hour % 24 < 4; setHour(n ? 10 : 23); note(clock()); }, stop = v => { held = v; $('day').value = held ? 0 : opt.day; }, freeze = v => { paused = v; sound.frozen = v; if (sound.c) v ? sound.c.suspend() : sound.c.resume(); }, pause = () => { freeze(!paused); note(paused ? 'Paused' : 'Running'); }, mute = () => { sound.set(!sound.on); store.set('mute', !sound.on); note(sound.on ? 'Sound on' : 'Sound off'); };
/* the level of the rivers and lakes above or below their own, in metres; it follows the keys smoothly */
let waterTo = 0, levelOff = false, levelT = 0, bedT = -1e9; const levelBy = up => { const a = Math.abs(waterTo) + (up === waterTo > 0 ? 0.01 : -0.01); setLevel(waterTo + (up ? 1 : -1) * (a < 2 ? 0.1 : a < 10 ? 0.5 : 2)); }, setLevel = v => { waterTo = Math.round(Math.max(v, -3) * 10) / 10; if (Math.abs(waterTo) < 0.05) waterTo = 0; note('Water level ' + (waterTo > 0 ? '+' : waterTo < 0 ? '−' : '') + Math.abs(waterTo).toFixed(1) + ' m'); }, levelStep = dt => { const up = key.Equal || key.NumpadAdd, down = key.Minus || key.NumpadSubtract; if (up || down) { levelT -= dt; if (levelT <= 0 && !tele.on) { levelT = 0.08; levelBy(!!up); } } const v = U.uLevel.value, to = levelOff ? 0 : waterTo, d = to - v; if (d) U.uLevel.value = Math.abs(d) < 0.002 ? to : v + d * (1 - Math.exp(-dt * 3)); };
const fullScreen = () => { const d = document, p = d.fullscreenElement ? d.exitFullscreen() : d.documentElement.requestFullscreen?.(); p?.catch(() => note('Full screen is unavailable')); };
addEventListener('keydown', e => {
  if (!$('gpu').hidden) { if (e.code === 'Escape' || e.code === 'Enter') { e.preventDefault(); $('gpu').querySelector('[data-g=ok]').click(); } return; }
  if (e.target.matches('input[type=text],select')) { if (e.code === 'Enter' && e.target.id === 'seed') $('go').click(); if (e.code === 'Escape') panel(false); return; } const c = e.code, slowly = e.altKey && flight.editing && /^(Alt|Arrow|Space|Shift|Key[WASDQECZ]$)/.test(c); if (e.metaKey || (e.altKey && !slowly)) return; if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(c) && $('panel').hidden) e.preventDefault(); if (slowly || (e.ctrlKey && flight.editing && /^Key[WASDQEC]$/.test(c))) e.preventDefault(); /* the browser's own use of Control and Option with the keys that move the camera */ sound.start(); if (c === 'KeyH' || (c === 'Escape' && !$('panel').hidden)) { panel(); return; } if (!$('panel').hidden) return; key[c] = true; if (c === 'KeyT') { if (!e.repeat) { shift(e.shiftKey ? -1 : 1); timeT = 0.35; } return; } if (e.repeat) return;
  if (c === 'Digit9') toggleFly(); else if (c === 'Digit1') home(); else if (c === 'KeyK') nextWeather(e.shiftKey); else if (c === 'KeyR') (stroll.on ? strollOff() : strollOn()); else if (c === 'KeyN') night(); else if (c === 'KeyP') pause(); else if (c === 'KeyM') mute(); else if (['Equal', 'NumpadAdd', 'Minus', 'NumpadSubtract'].includes(c) && !e.ctrlKey) { if (!e.repeat) { levelBy(c === 'Equal' || c === 'NumpadAdd'); levelT = 0.4; } } else if (c === 'KeyB') { if (e.repeat) return; const now = performance.now(), twice = now - bedT < 500; bedT = twice ? -1e9 : now; wet.visible = twice || !wet.visible; U.uDry.value = wet.visible ? 0 : 1; if (twice) setLevel(0); else toast(wet.visible ? 'Water shown' : 'Water hidden'); } else if (c === 'KeyO') perf($('perf').hidden); else if (c === 'Tab') { $('compass').hidden = !$('compass').hidden; } else if (c === 'KeyZ' && !me.fly) { if (!afloat()) me.crouch = !me.crouch; } else if (c === 'KeyV') (tele.on ? teleLower() : teleRaise()); else if (c === 'KeyF' && !e.ctrlKey) fullScreen();
}); addEventListener('keyup', e => key[e.code] = false); addEventListener('blur', () => { for (const k in key) key[k] = false; });
// a press outside the open panel closes it, and goes no further: it neither takes the mouse nor works a control beneath
let shut = 0, owed = 0, timeT = 0;   // owed: the hours still to be run through after T, three of them a second
 addEventListener('pointerdown', e => { const p = $('panel'); if (p.hidden || p.contains(e.target) || $('menu').contains(e.target) || !$('gpu').hidden) return; panel(false); shut = performance.now(); e.preventDefault(); e.stopPropagation(); }, true);
addEventListener('click', e => { if (performance.now() - shut < 800) { shut = 0; e.stopPropagation(); e.preventDefault(); } }, true);
const cv = $('scene'); cv.addEventListener('click', () => { if (!$('gpu').hidden) return; sound.start(); if (!touch && !photo.on) cv.requestPointerLock?.(); }); const look = (dx, dy, k = 0.0021) => { stroll.looked = performance.now(); k *= photo.lookScale(); me.yaw -= dx * k / me.zoom; me.pitch = clamp(me.pitch - dy * k / me.zoom, -1.5, 1.5); }; addEventListener('mousemove', e => { if (document.pointerLockElement === cv) look(e.movementX, e.movementY); else if (photo.on && e.buttons & 1 && e.target === cv) look(-e.movementX, -e.movementY, 0.0016); }); let wheel = 1; addEventListener('wheel', e => { if (tele.on) teleMag(Math.exp(-clamp(e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY, -150, 150) * 0.002)); }, { passive: true });
const touches = new Map(); cv.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') return; sound.start(); if (tele.on) tele.touchT = performance.now(); let left = !tele.on && e.clientX < innerWidth * 0.4; const o = flight.editing && !tele.on && touches.size === 1 && [...touches.values()][0], grip = !!o && (!left && !o.left || performance.now() - o.t < 250 && Math.hypot(o.x - o.sx, o.y - o.sy) < 12 && Math.hypot(pad.x, pad.y) < 0.3); if (grip) { left = o.left = false; o.grip = true; pad.x = pad.y = 0; $('stick').style.display = 'none'; } /* two fingers put down together while a flight is edited move the eye; a thumb already walking goes on walking */ touches.set(e.pointerId, { t: performance.now(), x: e.clientX, y: e.clientY, left, grip, sx: e.clientX, sy: e.clientY }); if (left) { $('stick').style.cssText = `display:block;left:${e.clientX}px;top:${e.clientY}px`; } cv.setPointerCapture(e.pointerId); }); cv.addEventListener('pointermove', e => { const t = touches.get(e.pointerId); if (!t) return; if (t.grip) { const o = [...touches.values()].find(q => q !== t && q.grip); if (o && flight.editing) dolly(Math.max(20, Math.hypot(e.clientX - o.x, e.clientY - o.y)) / Math.max(20, Math.hypot(t.x - o.x, t.y - o.y))); t.x = e.clientX; t.y = e.clientY; } else if (t.left) { const a = (e.clientX - t.sx) / 50, b = (e.clientY - t.sy) / 50, l = Math.max(1, Math.hypot(a, b)); pad.x = a / l; pad.y = b / l; pad.run = l > 1.6; $('stick').firstChild.style.transform = `translate(${pad.x * 33}px,${pad.y * 33}px)`; } else { const o = tele.on && touches.size === 2 && [...touches.values()].find(q => q !== t); if (o) { teleMag(Math.hypot(e.clientX - o.x, e.clientY - o.y) / Math.max(20, Math.hypot(t.x - o.x, t.y - o.y))); t.pinch = o.pinch = true; } else look(e.clientX - t.x, e.clientY - t.y, 0.005); t.x = e.clientX; t.y = e.clientY; } });   /* through the telescope two fingers set how far it magnifies */ const lift = e => { const t = touches.get(e.pointerId); if (t?.left) { pad.x = pad.y = 0; $('stick').style.display = 'none'; } touches.delete(e.pointerId);
  if (t && tele.on && e.type === 'pointerup' && !t.pinch && Math.hypot(e.clientX - t.sx, e.clientY - t.sy) < 12) { const now = performance.now(); tele.touchT = now; if (now - t.t > 300) return; if (now - tele.tapT < 400) { tele.tapT = -1e9; teleGoThere(); } else tele.tapT = now; } };   /* two taps go there, as a double click does */ cv.addEventListener('pointerup', lift); cv.addEventListener('pointercancel', lift);
/* The page is never scrolled, but iOS leaves it so by the height of the status bar when the game, opened from an icon on
   the Home Screen, is turned on its side and back: the buttons are drawn where they were and answer a touch only that much
   higher up, the menu button off the top of the screen. So it is put back a moment after the turn, when iOS has done, though
   not while a field is being typed into, as the page is then scrolled to show it above the keyboard */
{ let t = 0; const back = () => { const a = document.activeElement; if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== 'range') return; if (scrollX || scrollY) scrollTo(0, 0); };
  const later = () => { clearTimeout(t); t = setTimeout(() => { back(); t = setTimeout(back, 700); }, 250); };
  for (const k of ['resize', 'orientationchange', 'scroll', 'focusout', 'pageshow']) addEventListener(k, later); }
/* a tap on a button acts as the finger is lifted, without waiting for the click the browser makes of it, which Safari on a
   phone does not always send. A touch that moved, scrolling the panel, is no tap; a mouse or a keyboard still clicks */
{ let t0 = null; const TAPS = '#menu, #tele button, #panel button, #share button, #gpu button';
  document.addEventListener('touchstart', e => { const b = e.target.closest?.(TAPS), t = e.changedTouches[0]; t0 = b ? { b, id: t.identifier, x: t.clientX, y: t.clientY } : null; }, { passive: true });
  document.addEventListener('touchcancel', () => { t0 = null; });
  document.addEventListener('touchend', e => { const s = t0, t = s && [...e.changedTouches].find(q => q.identifier === s.id); if (!t) return; t0 = null;
    if (!e.cancelable || Math.hypot(t.clientX - s.x, t.clientY - s.y) > 12 || s.b.disabled || !s.b.contains(document.elementFromPoint(t.clientX, t.clientY))) return; e.preventDefault(); s.b.click(); }, { passive: false }); }
$('menu').onclick = () => panel(); $('close').onclick = () => panel(false); $('home').onclick = () => { home(); panel(false); }; $('share_').onclick = () => { panel(false); share.open(); }; $('camera').onclick = () => { panel(false); photo.api.enter(); }; $('gallery').onclick = () => { panel(false); photo.api.openGallery(); }; $('record').onclick = () => { panel(false); flight.start(); }; $('scope').onclick = () => { panel(false); teleRaise(); if (!touch) cv.requestPointerLock?.()?.catch?.(() => {}); }; $('teleDown').onclick = () => teleLower(); $('teleGo').onclick = () => teleGoThere(); $('fly').onclick = () => { toggleFly(true); panel(false); }; $('free').onclick = () => { strollOff(); if (me.fly) toggleFly(false); moving(); panel(false); }; $('walk').onclick = () => { strollOn(); panel(false); }; $('wx').onchange = e => setWeather(e.target.value || null); weather.lie = store.get('lie', '') === 'snow' ? 'snow' : null; $('lie').checked = !!weather.lie; $('lie').onchange = e => { weather.lie = e.target.checked ? 'snow' : null; store.set('lie', weather.lie || ''); weather.snow = weather.lie ? 1 : 0; setHour(hour); };   /* cleared, the snow goes at once; only falling snow lays more */ for (const r of document.getElementsByName('season')) r.onchange = e => setSeason(e.target.value); let slid = 0; $('time').oninput = e => { const h = +e.target.value; cancelAnimationFrame(slid); slid = requestAnimationFrame(() => { setHour(h); $('timeV').textContent = clock(); }); }; $('seed').value = seed; const open = s => { location.search = '?seed=' + encodeURIComponent(s); }; $('go').onclick = () => open($('seed').value.trim() || randomSeed()); $('random').onclick = () => open(randomSeed());
// the panel's tabs, the one last open shown again
const TABS = ['exp', 'env', 'world', 'keys', 'gfx', 'about'], tab = k => { if (!TABS.includes(k)) k = 'exp'; for (const t of TABS) { $('t-' + t).setAttribute('aria-selected', t === k); $('t-' + t).tabIndex = t === k ? 0 : -1; $('p-' + t).hidden = t !== k; } store.set('tab', k); };
for (const t of TABS) $('t-' + t).onclick = () => tab(t); $('panel').querySelector('nav').addEventListener('keydown', e => { const i = TABS.findIndex(t => $('t-' + t).getAttribute('aria-selected') === 'true'), d = e.code === 'ArrowRight' ? 1 : e.code === 'ArrowLeft' ? -1 : 0; if (d) { e.preventDefault(); const k = TABS[(i + d + TABS.length) % TABS.length]; tab(k); $('t-' + k).focus(); } }); tab(store.get('tab', 'exp'));
const perf = on => { $('perf').hidden = !on; $('perfB').setAttribute('aria-pressed', on); stats.reset(); if (on) stats.place(); };
/* the performance overlay: the frame rate and the memory in use over the last half minute, as two graphs, in a box that
   may be dragged anywhere within the window and is found there again on the next visit */
const stats = (() => {
  const el = $('perf'), S = { n: 0, sum: 0, t: 0, last: performance.now(), N: 120, fps: [], mem: [] }, v = k => el.querySelector(`[data-v=${k}]`), g = k => el.querySelector(`[data-g=${k}]`), col = getComputedStyle(document.documentElement).getPropertyValue('--on').trim() || '#c9b25a';
  const graph = (cv, data, top, marks) => {
    const r = Math.min(2, devicePixelRatio || 1), w = Math.round(cv.clientWidth * r), h = Math.round(cv.clientHeight * r); if (!w || !h) return; if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const c = cv.getContext('2d'); c.clearRect(0, 0, w, h); c.fillStyle = 'rgba(245,233,215,0.06)'; c.fillRect(0, 0, w, h); c.strokeStyle = 'rgba(245,233,215,0.18)'; c.lineWidth = 1;
    for (const m of marks) { const y = Math.round(h - m / top * h) + 0.5; c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); }
    if (data.length < 2) return; const dx = w / (S.N - 1), x0 = w - (data.length - 1) * dx, Y = q => h - clamp(q / top, 0, 1) * h;
    c.beginPath(); c.moveTo(x0, h); data.forEach((q, i) => c.lineTo(x0 + i * dx, Y(q))); c.lineTo(w, h); c.closePath(); c.globalAlpha = 0.3; c.fillStyle = col; c.fill(); c.globalAlpha = 1;
    c.beginPath(); data.forEach((q, i) => i ? c.lineTo(x0 + i * dx, Y(q)) : c.moveTo(x0, Y(q))); c.strokeStyle = col; c.lineWidth = 1.5 * r; c.stroke();
  };
  const place = (x, y) => { if (x === undefined) { const p = store.get('perfAt', null); if (!p) return; [x, y] = p; } const b = el.getBoundingClientRect(); x = clamp(x, 0, Math.max(0, innerWidth - b.width)); y = clamp(y, 0, Math.max(0, innerHeight - b.height)); el.style.left = x + 'px'; el.style.top = y + 'px'; return [x, y]; };
  el.addEventListener('pointerdown', e => { e.stopPropagation(); e.preventDefault(); const b = el.getBoundingClientRect(), dx = e.clientX - b.left, dy = e.clientY - b.top; el.setPointerCapture(e.pointerId); el.classList.add('drag'); let at = null;
    const mv = ev => { at = place(ev.clientX - dx, ev.clientY - dy); }, up = () => { el.classList.remove('drag'); el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); if (at) store.set('perfAt', at); };
    el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); });
  addEventListener('resize', () => { if (!el.hidden && el.style.left) place(parseFloat(el.style.left), parseFloat(el.style.top)); });
  return {
    place, reset() { S.n = S.sum = S.t = 0; },
    frame(now) {
      const gap = now - S.last; S.last = now; if (el.hidden) return; S.n++; S.sum += gap; S.t += gap; if (S.t < 250) return;
      const fps = 1000 * S.n / S.sum, pm = performance.memory, info = renderer.info, mem = pm ? 100 * pm.usedJSHeapSize / pm.jsHeapSizeLimit : info.memory.geometries + info.memory.textures;
      for (const [a, q] of [[S.fps, fps], [S.mem, mem]]) { a.push(q); if (a.length > S.N) a.shift(); }
      v('fps').textContent = `${fps.toFixed(0)} fps`; v('memk').textContent = pm ? 'Memory' : 'GPU objects'; v('mem').textContent = pm ? `${Math.round(pm.usedJSHeapSize / 1048576)} of ${Math.round(pm.jsHeapSizeLimit / 1048576)} MB` : `${mem}`;
      graph(g('fps'), S.fps, Math.max(60, ...S.fps) * 1.05, [30, 60]); graph(g('mem'), S.mem, pm ? 100 : Math.max(...S.mem) * 1.25, pm ? [50] : []); S.n = S.sum = S.t = 0;
    },
  };
})(); $('perfB').onclick = () => perf($('perf').hidden); $('chip').textContent = G.name || 'The browser does not give the name of the graphics processor.';
const slide = (id, text, f) => { const e = $(id); e.value = opt[id]; const g = () => $(id + 'V') && ($(id + 'V').textContent = text(opt[id])); g(); e.addEventListener('input', () => { opt[id] = +e.value; store.set(id, opt[id]); g(); f?.(); }); }; slide('scale', v => Math.round(v * 100) + '%', resize); slide('detail', v => Math.round(v * 100) + '%', () => { ground.detail = opt.detail; for (const p of ground.pieces.values()) if (p.ready) p.u.uPiece.value.w = ground.reach(p.l); }); slide('fov', v => v + '°'); slide('vol', v => Math.round(v * 100) + '%', () => { sound.vol = opt.vol; sound.set(true); store.set('mute', false); }); stop(store.get('stop', false) && !q.has('test')); $('day').onchange = e => { const v = +e.target.value; if (v) { opt.day = v; store.set('day', v); } stop(!v); store.set('stop', !v); }; moving();
// the graphics: each choice kept, and put to work at once
const pick = (id, f) => { const e = $(id), box = e.type === 'checkbox'; box ? e.checked = opt[id] : e.value = opt[id]; e.onchange = () => { opt[id] = box ? e.checked : +e.value; store.set(id, opt[id]); f?.(); }; f?.(); };
pick('shadow', () => shadows.resize(opt.shadow)); pick('grass', () => ground.thin(opt.grass)); pick('reach', () => { trees.FAR = opt.reach; trees.impU.uFade.value.z = opt.reach; }); pick('water', () => water.u.uWQ.value = opt.water); pick('aa', () => { if (opaque) resize(); }); pick('ao'); pick('glow'); pick('mist');
function compass() { const c = $('compass'); if (c.hidden) return; const w = c.clientWidth, h = 34, r = devicePixelRatio; if (c.width !== w * r) { c.width = w * r; c.height = h * r; } const g = c.getContext('2d'); g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, w, h); g.textAlign = 'center'; const b = ((-me.yaw * 57.2958) % 360 + 360) % 360; for (let d = Math.ceil((b - 70) / 5) * 5; d <= b + 70; d += 5) { const x = w / 2 + (d - b) / 140 * w, a = 1 - Math.abs(d - b) / 70, n = ((d % 360) + 360) % 360; g.globalAlpha = Math.min(1, a * 1.6); g.fillStyle = n === 0 ? '#e0866b' : '#fff'; g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 3; g.fillRect(x - 0.5, 26, 1, n % 15 ? 4 : 8); if (n % 45 === 0) { g.font = '17px Gill Sans,sans-serif'; g.fillText(['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][n / 45], x, 19); } else if (n % 15 === 0) { g.font = '11px Gill Sans,sans-serif'; g.fillText(n, x, 19); } } g.globalAlpha = 1; }

/* ---------- a game controller ----------
   Any controller the browser reads in the standard layout, by Bluetooth or by cable: the sticks walk and look, and the buttons
   do what the keys do. Its buttons are read once a frame, and a press acts when it begins. */
let padWas = [], padLast = performance.now(); const PADKEYS = ['PadRun', 'PadFast', 'PadUp', 'PadDown', 'PadT', 'PadRev'];
const padOf = () => { const all = [...(navigator.getGamepads?.() || [])].filter(g => g && g.connected); return all.find(g => g.mapping === 'standard') || all[0] || null; };
const padName = () => { const g = padOf(); $('padName').textContent = g ? 'Connected: ' + g.id.replace(/\s*\(.*\)\s*$/, '') : ''; };
addEventListener('gamepadconnected', () => { note('Controller connected'); padName(); }); addEventListener('gamepaddisconnected', () => { note('Controller disconnected'); padName(); for (const k of PADKEYS) key[k] = false; pad.x = pad.y = 0; });
function gamepad() {
  const g = padOf(); if (!g) return; const dt = Math.min(0.1, (performance.now() - padLast) / 1000); padLast = performance.now();
  const b = i => !!g.buttons[i]?.pressed, val = i => g.buttons[i]?.value || 0, hit = i => b(i) && !padWas[i], dz = x => Math.abs(x) < 0.16 ? 0 : (x - Math.sign(x) * 0.16) / 0.84, ax = [0, 1, 2, 3].map(i => dz(g.axes[i] || 0));
  const done = () => { padWas = g.buttons.map(x => x.pressed); }; if (ax.some(Boolean) || g.buttons.some(x => x.pressed)) attract.use();
  for (const k of PADKEYS) key[k] = false; if (attract.on || photo.api.studio.isOpen || !$('share').hidden) return done();
  if (!$('gpu').hidden) { if (hit(0) || hit(1) || hit(9)) $('gpu').querySelector('[data-g=ok]').click(); return done(); }
  if (!$('panel').hidden) { if (hit(1) || hit(9)) panel(false); else if (hit(4) || hit(5)) { const i = TABS.findIndex(t => !$('p-' + t).hidden); tab(TABS[(i + (hit(5) ? 1 : 2)) % 3]); } return done(); }
  if (hit(9)) { panel(true); return done(); }
  if (![...touches.values()].some(t => t.left)) { pad.x = ax[0]; pad.y = ax[1]; pad.run = false; }
  key.PadRun = val(7) > 0.4; key.PadFast = val(6) > 0.4; key.PadUp = b(0); key.PadDown = (me.fly || afloat()) && b(1); 
  if (ax[2] || ax[3]) look(ax[2] * Math.abs(ax[2]) * dt * 1100, ax[3] * Math.abs(ax[3]) * dt * 750);
  if (hit(1) && !me.fly && !afloat()) me.crouch = !me.crouch; if (hit(3)) toggleFly(); if (hit(2)) stroll.on ? strollOff() : strollOn(); if (hit(4) || hit(5)) nextWeather(hit(4)); if (hit(14)) night(); if (hit(15)) photo.api.quick(); if (hit(11)) (tele.on ? teleLower() : teleRaise()); if (hit(10)) $('compass').hidden = !$('compass').hidden; if (hit(8)) pause(); if (hit(12) || hit(13)) shift(hit(13) ? -1 : 1);
  done();
}

/* ---------- the note on weak graphics, shown on the first visit ---------- */
const GPU_ADJ = "Graphics settings have been adjusted to suit your system's capabilities. You can adjust these settings in the help panel (press H).";
const GPU_TEXT = { none: ['No graphics processor', GPU_ADJ], low: ['Built-in graphics', GPU_ADJ] };
// on a desktop, a greeting naming the help key once the world is on the screen, though not on arriving at a shared scene
let toastT; const toast = (text, ms = 1600) => { const el = $('toast'); el.textContent = text; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), ms); };
const welcome = () => { if (!touch && !shared && !travel.going() && !travel.came && !q.has('test')) toast('Welcome! Press H for help', 6000); };
function gpuNote() {
  const t = GPU_TEXT[G.tier], box = $('gpu'), g = k => box.querySelector(`[data-g=${k}]`); if (!t || (G.tier === 'low' && touch) || q.has('test') || store.get('gpuNote', false)) return welcome();
  $('gpuH').textContent = t[0]; g('text').textContent = t[1]; g('chip').textContent = G.name; g('chip').hidden = !G.name; document.exitPointerLock?.(); for (const k in key) key[k] = false; box.hidden = false; g('ok').focus();
  g('ok').onclick = () => { box.hidden = true; store.set('gpuNote', true); cv.focus(); welcome(); };
}

/* ---------- the camera, the gallery and the Art Studio ---------- */
const origin3 = new THREE.Vector3(), place = () => ({ seed, x: me.x, y: me.y, z: me.z, yaw: me.yaw, pitch: me.pitch, fly: me.fly, hour, season, weather: JSON.parse(JSON.stringify(weather.save())) });
const built = async () => { let h = null; const t0 = performance.now(); for (;;) { ground.update(me.x, me.fly ? me.y : (h ?? me.y) + 2, me.z, 8200); trees.update(me.x, h ?? me.y, me.z); water.update(me.x, me.z); h = ground.heightAt(me.x, me.z); travel.progress(1 - Math.exp(-(performance.now() - t0) / 4000)); if ((ground.missing === 0 && trees.missing === 0 && h !== null) || performance.now() - t0 > 30000) return h; await new Promise(r => setTimeout(r, 60)); } };
// to another land for a flight recorded there: the flight is kept for the page that is made with that land's seed, which begins it once it is built
const FLIGHT_KEY = 'roam.flight';
function away(f, kind, pic, id) {
  const k = f.keys[0]; try { sessionStorage.setItem(FLIGHT_KEY, JSON.stringify({ t: Date.now(), f, kind, id })); } catch (e) { return note('The flight could not be taken to its land'); }
  if (pic) travel.leave(pic, opt.fov, pic.width / pic.height); store.set('state.' + k.seed, { ...k, fly: true }); location.search = '?seed=' + encodeURIComponent(k.seed);
}
function resumeFlight() {
  let g = null; try { g = JSON.parse(sessionStorage.getItem(FLIGHT_KEY) || 'null'); sessionStorage.removeItem(FLIGHT_KEY); } catch (e) { return; }
  if (!g || Date.now() - g.t > 120000 || g.f?.keys?.[0]?.seed !== seed) return; setTimeout(() => g.kind === 'edit' ? flight.edit(g.f, null, g.id) : g.kind ? flight.film(g.f, g.kind) : flight.play(g.f), 1200);
}
/* the graphics settings at their highest while a film is made, and afterwards as they were, along with what had been lowered for the frame rate; the choices kept in the browser are not touched. A picture more than twice as wide as the film gains nothing, so the resolution goes no further than that */
const BEST = { scale: 2, detail: 1.5, shadow: 4096, grass: 1, reach: 3800, water: 1, aa: 8, ao: true, glow: true, mist: true }; let wasSet = null;
function best(on) {
  if (on === !!wasSet) return; const d = on ? BEST.detail : wasSet.ground; if (on) { wasSet = { opt: { ...opt }, auto, ground: ground.detail }; Object.assign(opt, BEST, { scale: Math.max(Math.min(2, 3840 / Math.max(innerWidth, innerHeight)), Math.min(1, opt.scale)) }); auto = 1; } else { Object.assign(opt, wasSet.opt); auto = wasSet.auto; wasSet = null; }
  ground.detail = d; for (const p of ground.pieces.values()) if (p.ready) p.u.uPiece.value.w = ground.reach(p.l); shadows.resize(opt.shadow); ground.thin(opt.grass); trees.FAR = opt.reach; trees.impU.uFade.value.z = opt.reach; water.u.uWQ.value = opt.water; resize();
}
/* whether all that is seen from here has been made and put in the picture: the ground, every tree as far as they are drawn, the water, the plants */
const whole = () => { if (ground.missing || trees.dirty || plants.dirty) return false; for (const t of trees.tiles.values()) if (t.used === trees.tick && !t.u && !t.empty) return false; for (const t of water.tiles.values()) if (t.used >= water.tick - 10 && !t.done) return false; for (const t of plants.tiles.values()) if (t.used === plants.tick && !t.done) return false; return true; };
// a frame of a film: what comes into it is there at once, without fading in
const shoot = dt => { plants.instant = true; water.flood(me.x, me.z); draw(dt); };
/* The first frame of a film. The land is drawn until all of it has been there for a dozen frames, and then the shadows, the
   low mist, the plants and the eye's adjustment, which are otherwise worked out little by little, are found again from the whole */
async function firstFrame(stopped) {
  const t0 = performance.now(), rest = () => new Promise(r => setTimeout(r, 30)); for (let n = 0; n < 12 && performance.now() - t0 < 120000 && !stopped(); n = whole() ? n + 1 : 0) { shoot(0); await rest(); }
  lowMist.cx = 1e9; plants.gen += 2; plants.last.set(1e9, 0, 0); shadows.sun.set(9, 9, 9); shadows.overAt.set(1e9, 0, 0); for (let n = 0; n < 60 && !stopped(); n++) { shoot(0); if (n > 4 && lowMist.row < 0) break; await rest(); }
  shadows.sun.set(9, 9, 9); shadows.overAt.set(1e9, 0, 0); rays.seen = false; eyeNew = 4; for (let n = 0; n < 4; n++) shoot(0);
}
const sight = new Sight(renderer, shade.u.uNF);
const flight = createFlight({ store, sight, depth: () => opaque.depthTexture, me, ground, water, level: () => waterTo, setLevel: v => { waterTo = v; U.uLevel.value = v; }, best, weather, place, mixSeason, prepare: list => trees.prepare(list, renderer), note, arrive: p => arriveAt(p, true), setHour: h => { hour = h; }, setSeason: k => setSeason(k, true), capture: () => photo.api.capture(), keep: c => photo.api.studio.add(c), shutter: () => sound.shutter(),
  calm: () => ready && $('panel').hidden && $('share').hidden && $('gpu').hidden && !photo.on && !photo.api.studio.isOpen && !attract.on && !travel.going(), allowed: () => ready, render: shoot, loaded: whole, firstFrame,
  canvas: renderer.domElement, took: () => { moving(); $('wx').value = weather.manual || ''; }, away,
  camera, origin: () => [ox, oz], look: (dx, dy) => look(dx, dy), dolly: by => { if (!tele.on && !touches.size) dolly(by); }, halt: () => { push = 0; }, save: (id, f, c) => photo.api.studio.saveFlight(id, f, c) });   /* made before the camera, so that it hears Enter first while a flight is recorded */
const photo = createPhoto({ flight: { play: (f, c) => flight.play(f, c), film: (f, kind, c) => flight.film(f, kind, c), edit: (f, c, id) => flight.edit(f, c, id) }, renderer, scene, camera, canvas: cv, origin: origin3, allowed: () => ready && $('panel').hidden, onShutter: () => sound.shutter(), sceneOf: place, onCopy: ok => note(ok === 'saved' ? 'Picture saved to Downloads' : ok ? 'Picture copied' : 'The picture could not be copied'),
  onGalleryClose: () => { if (!touch && !photo.on && !flight.editing) cv.requestPointerLock?.()?.catch?.(() => {}); },
  // returns to the place, the hour and the weather of a picture, which stays on the screen while the land there is made
  async goTo(p, { ready: grown, canvas: pic, fov, aspect }) {
    await grown.catch(() => {}); if (p.seed !== seed) { travel.leave(pic, fov, aspect); store.set('state.' + p.seed, p); location.search = '?seed=' + encodeURIComponent(p.seed); return true; }
    try { await travel.show(pic.toDataURL('image/jpeg', 0.9), fov, aspect).im.decode(); } catch { /* shown all the same */ } arriveAt(p); return 'here';
  } });
async function arriveAt(p, quiet) {
    if (photo.on) photo.api.exit(); push = 0; Object.assign(me, { x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, roll: p.roll || 0, fly: p.fly, ...(p.eye === undefined ? {} : { eye: p.eye, swim: !!p.swim && !p.fly }), vx: 0, vy: 0, vz: 0, zoom: 1 }); if (p.level !== undefined) { waterTo = p.level; U.uLevel.value = p.level; } hour = p.hour; if (p.season && p.season !== season) setSeason(p.season, true); weather.load(JSON.parse(JSON.stringify(p.weather))); $('wx').value = weather.manual || ''; ready = false; origin(); const h = await built(); if (!me.fly && !me.swim && h !== null) me.y = h; ready = true; last = performance.now(); U.uCloudY.value = ground.heightAt(me.x, me.z) ?? me.y; eyeSky(); weather.frame(0, U); sky.set(weather.now, hour); sky.row = 0; sky.warm = false; sky.step(true); sky.step(true); eyeNew = 3; rays.seen = false; still = 0; if (!quiet) requestAnimationFrame(() => requestAnimationFrame(() => travel.reveal(opt.fov)));
}
const share = createShare({ sceneOf: place, allowed: () => ready && $('panel').hidden && !photo.api.studio.isOpen && !travel.going(), opened: () => { for (const k in key) key[k] = false; } });

const attract = createAttract({ me, ground, pool, dec: DEC, place, seasons: SEASONS, arrive: p => arriveAt(p, true), setHour, setWeather, paused: () => paused, setPaused: v => freeze(v), water: (v, keep) => { levelOff = v; if (keep) waterTo = 0; U.uLevel.value = v ? 0 : waterTo; }, took: () => moving(), onChange: on => { if (on && stroll.on) { stroll.on = false; moving(); } },
  /* walking the paths keeps it from starting by itself, but Shift+Tab starts it all the same */
  allowed: asked => ready && !flight.busy && (asked || !stroll.on) && $('panel').hidden && $('share').hidden && $('gpu').hidden && !photo.on && !photo.api.studio.isOpen && !travel.going() });

/* ---------- the frame ---------- */
let still = 0, resized = false, hold = 0, began = 0, checked = 0, last = performance.now(), gust = 0, frames = 0, fps = 60, slow = 0, shown = 0; const dir = new THREE.Vector3(), eye = new THREE.Vector3();
function draw(dt) {
  /* P stops everything, the sky and the water and the wind, the creatures and the sounds; a day's length of nothing
     stops only the sun, the moon and the stars, and the weather goes on changing at the day's last pace */
  const run = paused || held || flight.busy ? 0 : 1; if (key.KeyT) timeT -= dt; const on = key.KeyT && timeT <= 0;   /* a tap runs through one hour; held down, the key itself drives the time, which stops when it is let go */ if (on) { owed = 0; note(clock()); } const go = on ? (key.ShiftLeft || key.ShiftRight ? -3 : 3) * dt : owed ? Math.sign(owed) * Math.min(Math.abs(owed), dt * 3) : 0, dh = dt * run * 24 / (opt.day * 60) + go; if (!on) owed -= go; hour = (hour + dh + 24) % 24; if (!q.has('freeze') && !paused) U.uTime.value = (U.uTime.value + dt) % 3600; weather.update(Math.max(0, held && !paused && !run && !flight.busy ? dt * 24 / (opt.day * 60) : dh), hour, sky.sun?.y ?? 0.5, [ox, oz]); weather.frame(paused ? 0 : dt, U); sky.set(weather.now, hour); if (flight.exporting) { sky.warm = false; sky.step(true); still = 0; }   /* for a film the sky is drawn whole for each frame, afresh, with nothing kept from the frame before */
  else if (go || tele.jump || flight.sky) { sky.step(false, true); still = 0; }   /* the hour, the weather or the eye's place runs on quickly: more strips are drawn in each frame, as many as the change calls for */ else if (!paused) { sky.step(false); still = 0; } else if (still < 4 * sky.rows) { still++; sky.step(false); }   /* with time stopped the sky is finished and then left alone */
 
  origin(); const gy = ground.heightAt(me.x, me.z) ?? me.y, sway = me.fly || !me.floor ? 0 : 1, sp = Math.hypot(me.vx, me.vz); eye.set(me.x - ox + Math.cos(me.yaw) * Math.sin(me.stride * Math.PI) * 0.012 * sway, me.y + me.eye - me.bob - Math.abs(Math.sin(me.stride * Math.PI)) * 0.028 * Math.min(1, sp / 1.5) * sway, me.z - oz); camera.position.copy(eye); camera.rotation.set(me.pitch, me.yaw, me.roll, 'YXZ'); const fov = me.zoom > 1 ? 2 * Math.atan(Math.tan(opt.fov * Math.PI / 360) / me.zoom) * 180 / Math.PI : opt.fov; let clear = eye.y - gy; for (let k = 0; k < 6; k++) { const h = ground.heightAt(me.x + Math.cos(k * 1.047) * 12, me.z + Math.sin(k * 1.047) * 12); if (h != null) clear = Math.min(clear, eye.y - h); }
  const pool = water.levelAt(me.x, me.z), tall = Math.tan(fov * Math.PI / 360), corner = Math.hypot(1, tall, tall * camera.aspect), over = pool ? eye.y - pool.y : 1e9;   // how far the corners of the near plane lie from the eye, for each metre of it; and how high the eye is over the water. The plane must not cut the surface before the eye is at it, however deep the water, and under the surface it stays close
  const near = Math.max(0.18, Math.min(over * 0.9 / corner, Math.max(clamp(0.18 + (clear - 40) * 0.1, 0.18, 6), tele.on ? 0.25 * me.zoom : 0))); under.reach = near * 1.04 * corner + 0.02;   // high above the ground nothing is close, and the near plane is drawn out so that the depth is finer far off, where the canopies of distant trees cross
  if (Math.abs(camera.fov - fov) > 0.01 || Math.abs(camera.near - near) > camera.near * 0.04) { camera.fov = fov; camera.near = near; camera.updateProjectionMatrix(); shade.u.uNF.value.set(near, camera.far); water.u.uNF.value.set(near, camera.far); } camera.updateMatrixWorld(); U.uCam.value.copy(eye); U.uMistBase.value.set(0, Math.min(gy, baseLevel(me.x) + 35), 0); { const d = gy - U.uCloudY.value; U.uCloudY.value += Math.abs(d) > 500 ? d : d * Math.min(1, dt * 0.1); }   /* the clouds' heights are counted from the ground under the eye, followed slowly */ camera.getWorldDirection(dir);
  photo.frame(dt, () => view(dt, gy)); compass();
}
function view(dt, gy) {
  camera.updateMatrixWorld(); ground.update(me.x, eye.y, me.z, 8200); trees.update(me.x, eye.y, me.z, ground.horizon); plants.update(me.x, eye.y, me.z, eye.y - gy, dir); water.update(me.x, me.z); water.setStones(plants.beds, me.x, me.z); ground.grass(camera, eye.y - gy < 60);
  birds.update(paused ? 0 : dt, { x: me.x, y: eye.y, z: me.z }, hour, sky.sun.y, weather.now.rainNow, trees.solid, ox, oz); ducks.update(paused ? 0 : dt, { x: me.x, y: eye.y, z: me.z }, ox, oz); insects.update(paused ? 0 : dt, { x: me.x, y: eye.y, z: me.z }, sky.sun.y, season === 'winter' ? 1 : weather.now.rainNow, weather.now.wind, U.uWind.value, ox, oz, season);
  renderer.info.reset(); sky.shade(renderer); shadows.render(renderer, eye, U.uSun.value, false); renderer.setRenderTarget(opaque); renderer.clear(); renderer.render(scene, camera); const tn = Math.tan(camera.fov * Math.PI / 360); shade.u.uLens.value.set(tn * camera.aspect, tn, -camera.projectionMatrix.elements[9]); const ao = opt.ao && !OFF.has('ao'); copy.u.uAO.value = ao ? 1 : 0; final.u.uBloom.value = opt.glow && !OFF.has('bloom') ? 1 : 0; if (ao) { shade.render(renderer, nook); smoothed.u.uSrc.value = nook.texture; smoothed.u.uDir.value.set(1, 0); smoothed.render(renderer, nook2); smoothed.u.uSrc.value = nook2.texture; smoothed.u.uDir.value.set(0, 1); smoothed.render(renderer, nook); } full.texture.generateMipmaps = false; copy.render(renderer, full); full.texture.generateMipmaps = true;   /* its smaller copies are made once, after the water is drawn */
  renderer.setRenderTarget(full); renderer.clearDepth(); water.u.uProj.value.copy(camera.projectionMatrix); water.u.uView.value.copy(camera.matrixWorldInverse); under.update(me.x, me.z, eye, paused ? 0 : dt, churn, under.reach); rain.visible = U.uRain.value > 0.01 && !under.in; flakes.visible = !under.in; lowMist.update(me.x, me.z, ox, oz, camera); if (!opt.mist || OFF.has('mist') || under.in) lowMist.mesh.visible = false; { /* shafts of light are seen only when the air holds enough to catch them: a low sun, mist or haze, damp air after rain, or broken cloud; on a clear dry day with the sun high they are faint or absent */
    const n = weather.now, sy = U.uSun.value.y, air = Math.max(1 - smooth(0.12, 0.45, sy), smooth(0.05, 0.4, n.mist), smooth(0.2, 0.7, weather.wet) * 0.8, smooth(0.25, 0.5, n.cover) * (1 - smooth(0.75, 0.95, n.cover)) * 0.7);
    rays.power.value = 0.8 * air; rays.mesh.visible = air > 0.04; }
  if (!opt.mist || OFF.has('rays') || under.in) rays.mesh.visible = false; if (rays.mesh.visible) rays.render(renderer, camera, smoothed, nook, nook2, dt); else rays.seen = false; renderer.setRenderTarget(full); renderer.render(wet, camera);
  const s = sky.sun.y, lum = 0.1 + 0.9 * smooth(-0.2, 0.25, s), bright = (0.35 + 1.0 * smooth(0, 0.6, s)) * (1 - 0.5 * weather.now.cover * (0.6 + 0.4 * weather.now.dark)); final.u.uExpo.value = s > 0.02 ? 0.92 / Math.pow(bright, 0.72) : lerp(0.92 / Math.pow(0.35, 0.72), 9, smooth(0.02, -0.2, -0) * 0 + (1 - smooth(-0.22, 0.02, s))); final.u.uDusk.value = 1 - smooth(-0.2, -0.04, s); adapt.u.uSrc.value = full.texture; adapt.u.uWas.value = eyes[eyeI].texture; adapt.u.uExpo.value = final.u.uExpo.value; adapt.u.uK.value = eyeNew > 0 ? (eyeNew--, 1) : 1 - Math.exp(-dt * 1.6); eyeI ^= 1; adapt.render(renderer, eyes[eyeI]); final.u.uEyeL.value = eyes[eyeI].texture; final.u.uSharp.value = photo.on ? photo.renderLens(full.texture, opaque.depthTexture, size.x, size.y) : full.texture; final.render(renderer, null);
}
let hear = null, hearT = 0, churn = 0; function listen(dt) { hearT -= dt; if (hearT < 0) { hearT = 0.3; const c = ground.coverAt(me.x, me.z) || { wood: 0, moor: 0 }, ear = me.y + me.eye; let near = 0; for (const t of trees.solid) if (t[4] === 9 && Math.hypot(t[0] - me.x, t[1] - me.z, Math.max(0, ear - t[3] - t[5])) < 25) near++; let wd = 0; for (let k = 0; k < 16; k++) { const r = k < 8 ? 45 : 100, a = k * 0.785 + (k < 8 ? 0 : 0.39); wd += ground.coverAt(me.x + Math.cos(a) * r, me.z + Math.sin(a) * r)?.wood ?? 0; } hear = { trees: clamp(near / 14, 0, 1), woods: clamp(wd / 16 * 2.5, 0, 1), moor: c.moor, water: water.nearest(me.x, me.z, ear), falls: water.fallsNear(me.x, me.z, 260, ear), shore: water.shore(me.x, me.z, ear) }; churn = under.on ? clamp(hear.falls.reduce((s, q) => s + Math.min(1, q.drop / 4) * Math.max(0, 1 - q.d / 14), 0), 0, 1) : 0; } gust += (Math.sin(U.uTime.value * 0.31) * 0.3 + Math.sin(U.uTime.value * 0.83 + 2) * 0.25 + 0.5 - gust) * Math.min(1, dt * 1.5); const n = weather.now; sound.update(dt, { under: under.in ? 1 : 0, deep: under.in ? Math.max(0, under.level - eye.y) : 0, churn, wind: n.wind, gust, rain: n.rainNow - (n.snowNow || 0), ...hear, hour, sunY: sky.sun.y, flocks: birds.flocks, bee: insects.near < 6 ? 0.5 / (1 + insects.near * insects.near * 0.8) : 0, beePan: insects.beeAt ? Math.sin(Math.atan2(insects.beeAt[0], -insects.beeAt[1]) + me.yaw) * 0.8 : 0, yaw: me.yaw, flood: weather.flood, high: smooth(10, 120, me.y - (ground.heightAt(me.x, me.z) ?? me.y)), lift: Math.max(0, me.y + me.eye - (ground.heightAt(me.x, me.z) ?? me.y)), season, x: me.x, y: me.y, z: me.z }); for (const q of [birds.calls, ducks.calls]) { for (const c of q) sound.call(c.what, c.x - me.x, c.y - me.y, c.z - me.z, me.yaw); q.length = 0; } for (const s of weather.strikes) { sound.thunder(s.far); } weather.strikes.length = 0; }
function frame(now) {
  requestAnimationFrame(frame); if (document.hidden || flight.exporting) { last = now; return; } const dt = Math.min(0.1, (now - last) / 1000); last = now; if (!ready) return; if (resized) { resized = false; resize(); } gamepad(); if (attract.on) { attract.step(dt); me.roll *= Math.exp(-dt * 3); } else if (flight.playing) flight.step(dt); else if (tele.jump) jumpStep(dt); else { if (flight.editing) pushStep(dt); walk(dt); } if (!flight.editing || flight.playing || tele.jump) push = 0; teleStep(dt); levelStep(dt); water.flood(me.x, me.z); draw(dt); flight.paint(); attract.after(renderer.domElement); listen(dt); fps += (1 / Math.max(dt, 0.001) - fps) * 0.05; frames++;
  // the resolution follows the frame rate, counted in seconds so that a slow machine is helped as soon as a slow one is; at the least resolution the ground's detail is drawn in as well
  if (!began) began = now; if (!q.has('test') && now - began > 3000 && now - checked > 700) { checked = now; if (fps < 38 && auto > FLOOR) { auto = Math.max(FLOOR, auto * 0.85); resized = true; hold = now + 30000; } else if (fps < 30 && ground.detail > 0.6) { ground.detail = Math.max(0.6, ground.detail - 0.1); for (const p of ground.pieces.values()) if (p.ready) p.u.uPiece.value.w = ground.reach(p.l); hold = now + 30000; } else if (fps > 57 && auto < 1 && now > hold) { if (++slow > 12) { auto = Math.min(1, auto * 1.06); resized = true; slow = 0; } } }
  stats.frame(now); if (frames % 15 === 0) { $('lie').checked = weather.lie === 'snow' || weather.snow > 0.25;   /* whether snow lies, by the setting or by the weather */ if (!$('panel').hidden && document.activeElement !== $('time')) { $('time').value = hour; } $('timeV').textContent = clock(); } if (now - shown > 4000 && !attract.on && !flight.busy) { shown = now; if (!q.has('test')) store.set('state.' + seed, { x: me.x, z: me.z, y: me.y, yaw: me.yaw, fly: me.fly, hour, season, weather: weather.save() }); }
}
async function begin() {
  setSeason(store.get('season', 'summer'), true);
  // the loading screen is told of the work done: the scripts read, the tiles of land made, then the pieces of ground, water and wood cut from them
  let land = 0, cutting = false; const barT = setInterval(() => loading.progress(0.16 + 0.32 * Math.min(1, pool.made / Math.max(1, land)) + (cutting ? 0.42 * pool.ran / (pool.ran + pool.jobs.length + 1) : 0)), 70);
  // the land the first view needs, nearest first, is begun at once
  { const g = shared || (q.has('test') || q.has('at') ? null : store.get('state.' + seed, null)), at = q.has('at') ? q.get('at').split(',').map(Number) : g ? [g.x, g.z] : [2048, 2048]; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const a = Math.floor(at[0] / 4096) + i, b = Math.floor(at[1] / 4096) + j, d = Math.hypot(Math.max(a * 4096 - at[0], 0, at[0] - a * 4096 - 4096), Math.max(b * 4096 - at[1], 0, at[1] - b * 4096 - 4096)); if (d < 8000) land++, pool.run({ t: 'none' }, [a * 4096 + 1, b * 4096 + 1, a * 4096 + 4000, b * 4096 + 4000], d / 4096); } }
  sky.u.uPuff.value = await cloudNoise(); if (travel.going()) $('load').style.display = 'none'; const s = await (pool.run({ t: 'start', tx: 0, tz: 0 }, [10, 10, 4000, 4000], 0)); me.start = s; const old = shared || (q.has('test') || q.has('at') ? null : store.get('state.' + seed, null)); Object.assign(me, { x: s.x, z: s.z, yaw: s.yaw }); if (old) { me.x = old.x; me.z = old.z; me.yaw = old.yaw; me.fly = old.fly; me.pitch = old.pitch || 0; hour = old.hour; if (old.season) setSeason(old.season, true); weather.load(old.weather); $('wx').value = weather.manual || ''; } if (q.has('at')) { const a = q.get('at').split(',').map(Number); me.x = a[0]; me.z = a[1]; me.yaw = a[2] || 0; me.pitch = a[3] || 0; if (a[4]) { me.fly = true; me.y = a[4]; } }
  if (q.has('season')) setSeason(q.get('season'), true); if (q.has('wx')) { weather.set((q.get('wx') in KINDS ? q.get('wx') : null)); } weather.pick(); if (!old) for (let i = 0; i < (q.has('wx') ? 40 : 1); i++) weather.update(0.1, hour, Sky.sunAt(hour, new THREE.Vector3()).y, [0, 0], i === 0); origin(); const t0 = performance.now(); let h = null;
  for (;;) { ground.update(me.x, me.fly && h !== null ? h + me.y : (h ?? 60) + 2, me.z, 8200); trees.update(me.x, h ?? 60, me.z); water.update(me.x, me.z); h = ground.heightAt(me.x, me.z); const t = performance.now() - t0, done = ground.missing === 0 && trees.missing === 0 && h !== null; cutting = true; if (done || (t > 45000 && ground.missing === 0 && h !== null) || t > 900000) break;   /* a slow machine may be let in before the last of the trees, but never before the ground */ await new Promise(r => setTimeout(r, 60)); }
  if (!old && !q.has('at')) {                             // a place to stand with nothing growing in front of the face
    // the tall plants near by are fetched first, so that the place chosen has none of them before the face either
    const look = new THREE.Vector3(0, 0, -1); for (let k = 0; k < 60; k++) { plants.update(s.x, (h ?? 0) + 1.6, s.z, 1, look); plants.dirty = true; let miss = 0; for (const t of plants.tiles.values()) if (!t.a && Math.abs(t.x + 16 - s.x) < 80 && Math.abs(t.z + 16 - s.z) < 80) miss++; if (!miss) break; await new Promise(r => setTimeout(r, 60)); }
    const bush = [], TALL = new Set(['fern', 'bracken', 'bramble', 'nettle', 'reed', 'rush', 'iris', 'willowherb', 'meadowsweet'].map(n => PLANTS.indexOf(n))); for (const t of plants.tiles.values()) if (t.a) for (let o = 0; o < t.a.length; o += 8) if (TALL.has(t.a[o + 3])) { const x = t.x + t.a[o], z = t.z + t.a[o + 2]; if (Math.abs(x - s.x) < 60 && Math.abs(z - s.z) < 60) bush.push([x, z]); }
    for (const t of trees.tiles.values()) if (t.a) for (let o = 0; o < t.a.length; o += 8) { const x = t.x + t.a[o], z = t.z + t.a[o + 2]; if (Math.abs(x - s.x) < 60 && Math.abs(z - s.z) < 60) bush.push([x, z]); } let top = -1e9, at = [s.x, s.z]; const fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw);
    for (let k = 0; k < 90; k++) { const r = 2.6 * Math.sqrt(k), a = k * 2.4, x = s.x + r * Math.cos(a), z = s.z + r * Math.sin(a); let v = -r * 0.06; for (const b of bush) { const dx = b[0] - x, dz = b[1] - z, d = Math.hypot(dx, dz), c = (dx * fx + dz * fz) / (d + 0.01); if (d < 5) v -= 3; else if (c > 0.6) v -= 14 / (d * d * 0.2 + 4); } const c = ground.coverAt(x, z); if (c && (c.rock > 0.1 || c.gravel > 0.1)) v -= 4; if (v > top) { top = v; at = [x, z]; } }
    me.x = s.x = at[0]; me.z = s.z = at[1]; h = ground.heightAt(me.x, me.z) ?? h;
  }
  me.y = me.fly ? (old ? old.y : h + me.y) : h; plants.update(me.x, me.y + 1.6, me.z, 1, new THREE.Vector3(0, 0, -1)); // the first sky is drawn from the eye's own place, with the clouds' drift counted from the origin now in use, or it would be drawn again from there strip by strip and the clouds would jump
  U.uCloudY.value = h; U.uCam.value.set(me.x - ox, me.y + me.eye, me.z - oz); weather.origin = [ox, oz]; weather.frame(0, U); sky.set(weather.now, hour); sky.step(true); sky.step(true); clearInterval(barT); ready = true; last = performance.now(); console.info('ready in', ((performance.now() - t0) / 1000).toFixed(1), 's'); cv.focus(); if (q.has('seed') || shared) { const u = new URLSearchParams(location.search); u.delete('seed'); u.delete('s'); history.replaceState(null, '', location.pathname + (u.size ? '?' + u : '')); } requestAnimationFrame(() => requestAnimationFrame(async () => { const e = loading.finish(); travel.reveal(opt.fov); await e; $('load').style.opacity = 0; setTimeout(loading.clear, 1500); setTimeout(gpuNote, 600); })); resumeFlight();
}
window.__albion = { get samples() { return opaque.samples; }, under, flight, tele, G, trails, stroll, strollOn, strollOff, rays, lowMist, attract, photo: photo.api, place, share, set auto(v) { auto = v; if (typeof resized === "undefined") resize(); else resized = true; }, me, shadows, setWeather, pause, get paused() { return paused; }, weather, sky, ground, trees, plants, water, birds, ducks, insects, sound, pool, renderer, camera, U, draw, set hour(h) { setHour(h); }, get hour() { return hour; }, get ready() { return ready; }, get fps() { return fps; }, origin, get o() { return [ox, oz]; } };
requestAnimationFrame(frame); begin();
