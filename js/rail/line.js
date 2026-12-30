/* The line itself: ballast, sleepers, chairs and rails, the viaducts and the tunnels, the signals and the telegraph.
   Whatever follows the line is made once as a short straight piece and bent along the course as it is drawn, so that a few
   small models do for the whole of the railway. */
import * as THREE from 'three';
import { U, LIGHT, material } from '../gfx.js';
import { clamp, lerp, smooth, hash } from '../util.js';
import { REC, OPEN, ARCHES, TUNNEL, PORTAL, WING, TRACK, RAIL, section, sectionsIn } from './route.js';
import { Build, surface, paint, lamps } from './stuff.js';

export const JOINT = 5;                                   // samples to a length of rail
export const cantOf = k => clamp(k * 28, -0.075, 0.075);  // how far the line leans into a curve
export const BORE = { half: 4.1, wall: 2.9, top: 7.1 };   // the inside of a tunnel: half its width, the height of its walls and of its crown

/* ---------- places along the line ----------
   A place is a section and the distance along it. pose gives where the middle of the line is there, in the world. */
export function settle(p) { for (;;) { const s = section(p.k, p.i); if (!s) return false; if (p.s < 0) { p.i--; const q = section(p.k, p.i); if (!q) { p.i++; return false; } p.s += q.L; } else if (p.s > s.L) { if (!section(p.k, p.i + 1)) return false; p.s -= s.L; p.i++; } else return true; } }
export function pose(k, i, s, o = {}) {
  const p = { k, i, s }; if (!settle(p)) return null; const S = section(k, p.i), r = S.rec, f = clamp(p.s / S.ds, 0, S.n - 1e-6), q = Math.floor(f), u = f - q, a = q * REC, b = a + REC, L = S.ds, u2 = u * u, u3 = u2 * u, h0 = 2 * u3 - 3 * u2 + 1, h1 = u3 - 2 * u2 + u, h2 = 3 * u2 - 2 * u3, h3 = u3 - u2;
  o.x = h0 * r[a] - h1 * Math.sin(r[a + 3]) * L + h2 * r[b] - h3 * Math.sin(r[b + 3]) * L; o.z = h0 * r[a + 2] - h1 * Math.cos(r[a + 3]) * L + h2 * r[b + 2] - h3 * Math.cos(r[b + 3]) * L; o.y = h0 * r[a + 1] + h1 * r[a + 4] * L + h2 * r[b + 1] + h3 * r[b + 4] * L;
  o.yaw = lerp(r[a + 3], r[b + 3], u); o.grade = lerp(r[a + 4], r[b + 4], u); o.curv = lerp(r[a + 5], r[b + 5], u); o.cant = cantOf(o.curv); o.kind = Math.max(r[a + 6], r[b + 6]); o.sec = S; o.i = p.i; o.s = p.s; return o;
}
/* how much daylight there is at a place on the line: all of it in the open, and in a tunnel what comes in at its ends */
export function daylight(S, s) { for (const z of S.zones) if (z.kind === TUNNEL && s > z.a - S.ds && s < z.b + S.ds) { const f = d => 1 / (1 + (d / 6.5) ** 2); return clamp(f(s - z.a + S.ds) + f(z.b + S.ds - s), 0, 1); } return 1; }
export const tunnelAt = (S, s) => S.zones.find(z => z.kind === TUNNEL && s > z.a - S.ds && s < z.b + S.ds) || null;

const BEND = /* glsl */`
attribute vec4 iA,iB,iC,iD;                                              // each end's place and bearing; the gradients and leans; two values of the piece's own, how far along it begins, its length
void bend(float u,float s,float h,out vec3 p,out mat3 F){ float L=iD.w, u2=u*u, u3=u2*u; vec3 ab=iB.xyz-iA.xyz, ta=vec3(-sin(iA.w),iC.x,-cos(iA.w))*L, tb=vec3(-sin(iB.w),iC.y,-cos(iB.w))*L;
  vec3 c=iA.xyz+(u3-2.*u2+u)*ta+(3.*u2-2.*u3)*ab+(u3-u2)*tb, t=normalize((3.*u2-4.*u+1.)*ta+(6.*u-6.*u2)*ab+(3.*u2-2.*u)*tb); float k=mix(iC.z,iC.w,u);
  vec3 r=normalize(cross(t,vec3(0,1,0))), v=cross(r,t), x=r*cos(k)-v*sin(k), y=v*cos(k)+r*sin(k); F=mat3(x,y,-t); p=c+x*s+y*h; }
`;
const GLOW = /* glsl */`uniform vec4 uGlowA,uGlowB; vec3 trainGlow(vec3 w){ if(uGlowA.w<=0.) return vec3(0.); vec3 e=uGlowB.xyz-uGlowA.xyz, d=w-uGlowA.xyz-e*clamp(dot(w-uGlowA.xyz,e)/dot(e,e),0.,1.); return vec3(1.,.62,.3)*uGlowA.w*.5/(1.+dot(d,d)*.16); }
`;
const STONES = /* glsl */`vec4 stones(vec2 p){ vec2 i=floor(p), f=p-i; float a=9.,b=9.; vec2 id=vec2(0),v=vec2(0); for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){ vec2 g=vec2(x,y), r=h22(mod(i+g,512.)), o=g+r*.8+.1-f; float t=r.x*6.3, c=cos(t), s=sin(t); vec2 e=vec2(c*o.x+s*o.y,(c*o.y-s*o.x)*(1.15+.7*r.y)); float d=max(abs(e.x)*.8+abs(e.y)*.62,length(e)*.9)-.16*r.y; if(d<a){ b=a; a=d; id=i+g; v=o; } else b=min(b,d); } return vec4(b-a,h12(mod(id,512.)+7.),-v); }
`;

/* ---------- the permanent way ---------- */
const BED = 0, STEEL = 1, WOOD = 2, IRON = 3;
function wayGeometry(level) {                             // 0 every sleeper and chair, 1 rails and ballast with the sleepers painted on it, 2 the ballast alone
  const b = new Build(), kind = k => b.use({ c: [1, 1, 1], gloss: k, metal: 0, glow: 0 });
  kind(BED).sweep([[4.6, -0.75], [3.55, 0.5], [3.1, 0.55], [0.55, 0.53], [0, 0.49], [-0.55, 0.53], [-3.1, 0.55], [-3.55, 0.5], [-4.6, -0.75]], -1, 0, { soft: 0.3 });
  if (level < 2) for (const t of [-TRACK, TRACK]) for (const g of [-0.7525, 0.7525]) { const x = t + g; kind(STEEL).sweep(level ? [[x + 0.035, 0.56], [x + 0.035, RAIL], [x - 0.035, RAIL], [x - 0.035, 0.56]] : [[x + 0.034, 0.575], [x + 0.03, 0.6], [x + 0.01, 0.62], [x + 0.01, 0.665], [x + 0.034, 0.685], [x + 0.034, 0.71], [x + 0.025, RAIL], [x - 0.025, RAIL], [x - 0.034, 0.71], [x - 0.034, 0.685], [x - 0.01, 0.665], [x - 0.01, 0.62], [x - 0.03, 0.6], [x - 0.034, 0.575]], -1, 0, { soft: 0.6 }); }
  if (!level) for (let k = 0; k < 5; k++) { const z = -(k + 0.5) / 5, w = 0.127 / 4; for (const t of [-TRACK, TRACK]) { kind(WOOD).box(t - 1.295, 0.4, z - w, t + 1.295, 0.565, z + w, 'y'); for (const g of [-0.7525, 0.7525]) { const s = 0.075 / 4; kind(IRON).box(t + g - 0.18, 0.56, z - s * 1.15, t + g + 0.18, 0.592, z + s * 1.15, 'y'); for (const e of [-1, 1]) b.quad(...(e > 0 ? [[t + g + 0.115, 0.59, z + s], [t + g + 0.115, 0.59, z - s], [t + g + 0.036, 0.682, z - s], [t + g + 0.036, 0.682, z + s]] : [[t + g - 0.115, 0.59, z - s], [t + g - 0.115, 0.59, z + s], [t + g - 0.036, 0.682, z + s], [t + g - 0.036, 0.682, z - s]])); b.box(t + g + (g > 0 ? 0.03 : -0.1), 0.6, z - s * 0.5, t + g + (g > 0 ? 0.1 : -0.03), 0.675, z + s * 0.5, 'y'); } } }
  return b.geometry(THREE.InstancedBufferGeometry);
}
const WVS = BEND + /* glsl */`
attribute vec4 mat; varying vec3 vW,vN; varying vec4 vS; varying float vDay;
void main(){ mat3 F; vec3 p; float u=-position.z; bend(u,position.x,position.y,p,F); vW=p; vN=F*normal; vS=vec4(position.x,position.y,iD.z+u*iD.w,mat.x); vDay=mix(iD.x,iD.y,u); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;
const WFS = /* glsl */`
#ifdef DEPTH
void main(){ gl_FragColor=vec4(1.); }
#else
varying vec3 vW,vN; varying vec4 vS; varying float vDay;
` + LIGHT + GLOW + STONES + /* glsl */`
void main(){
  vec3 N=normalize(vN), V=normalize(uCam-vW); float D=distance(vW,uCam), near=1.-smoothstep(9.,34.,D), kind=floor(vS.w+.5), gloss=.1, metal=0., ao=1.; vec2 q=vec2(vS.x,vS.z); vec3 c, up=N;
  float t=abs(abs(vS.x)-${TRACK.toFixed(2)}), rl=abs(t-.7525); vec4 n1=texture2D(uNoise,vW.xz/19.), n2=texture2D(uNoise,vW.xz/3.1+.3), n3=texture2D(uNoise,vW.xz/.9+.7); float fwx=fwidth(vS.x), fwz=fwidth(vS.z);
  if(kind<.5){
    c=mix(vec3(.105,.098,.088),vec3(.185,.176,.16),n2.r)*(.75+.5*n1.g); vec3 b=vec3(0);
    if(near>0.){ vec4 s=stones(q*27.), g=stones(q*15.+3.); float a=smoothstep(0.,.12,s.x), e=step(.6,g.y)*smoothstep(.02,.14,g.x); vec3 k=mix(vec3(.105,.098,.09),vec3(.24,.228,.205),fract(s.y*7.3))*(.75+.5*n3.b), k2=mix(vec3(.12,.114,.106),vec3(.26,.246,.222),fract(g.y*5.1))*(.8+.4*n3.g); vec3 f=mix(k*mix(.5,1.,a),k2*mix(.6,1.,smoothstep(.0,.16,g.x)),e); c=mix(c,f*(.75+.5*n1.g),near); { float y=mix(s.y,g.y,e); b.xz=(mix(s.zw,g.zw,e)*1.1+(vec2(fract(y*13.),fract(y*31.))-.5)*1.7)*near; } ao*=mix(1.,.55+.45*max(a,e),near); }
    /* oil and ash between the rails, brown dust from the brakes beside them, and moss creeping in from the edges */
    c=mix(c,vec3(.045,.041,.037),.55*smoothstep(.55,.1,t)*(.6+.8*n2.g)); c=mix(c,vec3(.15,.085,.045),.4*smoothstep(.55,.0,rl)*smoothstep(1.3,.9,t)); c=mix(c,vec3(.07,.1,.03)*(.6+.8*n2.b),smoothstep(3.6,4.5,abs(vS.x)+(n2.g-.5)*1.3)*.7*step(.02,vDay)); N=normalize(N+(F_(b))*.55);
#ifdef PAINTED
    { float x=abs(fract(vS.z/.8)-.5), w=fwz/.8, on=mix(smoothstep(.16+w*.5,.16-w*.5,x),.32,smoothstep(.35,1.1,w))*smoothstep(1.295+fwx,1.295-fwx,t); c=mix(c,mix(vec3(.075,.06,.047),vec3(.12,.1,.082),n2.g),on*.9); }
    c=mix(c,vec3(.12,.075,.05),.5*smoothstep(.07+fwx,.02,rl));
#endif
#ifdef DISTANT
    { float on=clamp(.07/max(fwx,.02),0.,1.)*smoothstep(.04+fwx,.0,rl); c=mix(c,vec3(.3,.29,.28),on*.7); gloss=mix(gloss,.8,on*.6); }
#endif
  } else if(kind<1.5){ float top=smoothstep(.8,.97,N.y)*step(.7,vS.y), on=smoothstep(.027+fwx*.5,.02,rl); c=mix(mix(vec3(.13,.07,.04),vec3(.075,.045,.03),n2.r)*(.7+.6*n3.g),vec3(.62,.61,.6),top*on); metal=top*on; gloss=mix(.25,.86,top*on); ao=mix(.55,1.,smoothstep(.58,.7,vS.y)); float j=abs(mod(vS.z+${(JOINT * 2).toFixed(1)},${(JOINT * 4).toFixed(1)})-${(JOINT * 2).toFixed(1)}); c*=mix(1.,.15,smoothstep(.006+fwz*.5,.003,j)*near); metal*=1.-.8*smoothstep(.3,.25,j)*(1.-top); }
  else if(kind<2.5){ float g=texture2D(uNoise,vec2(vS.x*.13,vS.z*2.3)).b; c=mix(vec3(.062,.05,.04),vec3(.135,.115,.095),g)*(.75+.5*n2.r); c=mix(c,vec3(.05,.045,.04),.5*smoothstep(.5,.1,t)); ao=mix(.5,1.,smoothstep(.45,.56,vS.y)); }
  else { c=mix(vec3(.09,.05,.032),vec3(.055,.042,.035),n3.r); gloss=.3; ao=.85; }
  c*=mix(1.,mix(.55,.8,metal),uWet*vDay); gloss=mix(gloss,max(gloss,.62),uWet*.6*vDay); if(uSnow.x>.01&&vDay>.6){ float s=snowOn(vW,N.y)*(1.-metal)*(kind>.5&&kind<1.5?.4:1.)*smoothstep(.0,.4,t+.1*uSnow.x); c=mix(c,SNOW*(.85+.15*n2.r),s); gloss*=1.-.5*s; }
  float sh=shadowAt(vW,N)*cloudShade(vW)*smoothstep(.55,.95,vDay), nl=max(dot(N,uSun),0.); vec3 sky=skyLight(vW)*vDay, o=c*(1.-metal*.8)*(uSunCol*nl*sh+ambient(N)*sky*ao+trainGlow(vW)); vec3 H=normalize(V+uSun), F=mix(vec3(.03),c,metal); F+=(max(vec3(gloss*.8),F)-F)*pow(1.-max(dot(N,V),0.),5.);
  o+=uSunCol*sh*F*pow(max(dot(N,H),0.),mix(6.,500.,gloss*gloss))*mix(.2,8.,gloss*gloss)*step(0.,uSun.y); o+=F*skyAt(glint(reflect(-V,N),sh),mix(7.,2.,gloss))*sky*ao*gloss;
  gl_FragColor=vec4(mix(o,air(o,vW),vDay),1.); }
#endif`.replace('F_(b)', 'vec3(b.x,0.,b.z)');

/* ---------- masonry: the arches of a viaduct, the lining of a tunnel and its mouths ---------- */
const MFS = /* glsl */`
#ifdef DEPTH
void main(){ gl_FragColor=vec4(1.); }
#else
varying vec3 vW,vN; varying vec4 vP; varying vec2 vDay;                    // vP: across, up and along the stones' courses, and what they are; the daylight, and the height from the formation
` + LIGHT + GLOW + /* glsl */`
void main(){
  vec3 N=normalize(vN), V=normalize(uCam-vW); float D=distance(vW,uCam), kind=floor(vP.w+.5), day=vDay.x; vec2 q=vP.xy; vec4 n1=texture2D(uNoise,q/17.+vP.z*.01), n2=texture2D(uNoise,q/3.7+.3), n3=texture2D(uNoise,q/1.1+.7); vec3 c; float ao=1., gloss=.08;
  bool brick=kind>2.5; vec2 S=brick?vec2(.23,.076):kind>1.5?vec2(.62,.4):vec2(.86,.37); vec2 g=q/S; float row=floor(g.y); g.x+=fract(row*.5)+.23*h12(vec2(row,3.)); vec2 id=vec2(floor(g.x),row), f=fract(g), w=fwidth(q/S); float fade=1.-smoothstep(.25,.8,max(w.x,w.y));
  vec2 m=vec2(.018,.018)/S, e=smoothstep(vec2(0.),m+w,f)*smoothstep(vec2(0.),m+w,1.-f); float joint=mix(1.,min(e.x,e.y),fade), r=mix(.5,h12(mod(id,511.)+kind),fade);
  if(brick){ c=mix(vec3(.13,.052,.034),vec3(.2,.092,.06),r)*(.7+.6*n2.r); c=mix(vec3(.12,.11,.1),c,joint); float soot=clamp(.5+.55*smoothstep(1.,6.5,vDay.y)+(n1.r-.5)*.7,0.,.97); c=mix(c,vec3(.018,.016,.015),soot); float seep=smoothstep(.62,.72,texture2D(uNoise,vec2(vP.z*.027,q.y*.012)).g); c=mix(c,vec3(.2,.19,.16),seep*.35*n3.b); gloss=mix(.12,.5,seep); }
  else { c=mix(vec3(.17,.155,.125),vec3(.31,.285,.235),r*.6+n2.r*.4)*(.72+.5*n1.r); if(kind>1.5) c=mix(c,vec3(.3,.28,.235),.4); c*=mix(.42,1.,joint); N=normalize(N+(vec3(n3.r,n3.g,n3.b)-.5)*.5*fade+(vec3(h12(id+3.),h12(id+5.),h12(id+9.))-.5)*.14*fade);
    /* the weather: black streaks from the ledges, and moss and damp towards the foot */
    float st=texture2D(uNoise,vec2(q.x*.12,q.y*.008)).b*.6+n1.g*.4; c=mix(c,vec3(.045,.042,.036),.75*smoothstep(.45,.75,st)); c=mix(c,vec3(.075,.095,.035)*(.6+.7*n3.b),smoothstep(.5,.72,n1.b*.5+n2.g*.5)*.55); }
  c*=mix(1.,.62,uWet*step(.3,day)); if(uSnow.x>.01&&day>.6) c=mix(c,SNOW,snowOn(vW,N.y));
  float sh=shadowAt(vW,N)*cloudShade(vW)*smoothstep(.55,.95,day), nl=max(dot(N,uSun),0.); vec3 o=c*(uSunCol*nl*sh+ambient(N)*skyLight(vW)*day*ao+trainGlow(vW)); vec3 H=normalize(V+uSun); o+=(uSunCol*sh*pow(max(dot(N,H),0.),30.)*.05+trainGlow(vW)*pow(max(dot(N,V),0.),12.)*.12)*(gloss+uWet*.3);
  gl_FragColor=vec4(mix(o,air(o,vW),min(day*1.4,1.)),1.); }
#endif`;
/* One arch. A vertex is told by what it belongs to: 0 the deck, at a share t of the way along; 1 the curve of the arch, 2 its springing, 3 the foot
   of the pier, 4 and 5 the same on the middle line of the pier; 6 straight above the curve; 7 the outer edge of the ring of
   stones round the arch. iD holds the rise of the arch and how deep the piers go at each end */
const DECK = 4.75, CROWN = 0.95;
function archGeometry() {
  const p = [], n = [], k = [], idx = []; const quad = (q, nn, kind) => { const o = p.length / 3; for (const [mode, t, s, h] of q) { p.push(t, s, h); n.push(...nn); k.push(mode, kind); } idx.push(o, o + 1, o + 2, o, o + 2, o + 3); }, T = 14;
  for (const e of [-1, 1]) {
    const s = e * DECK, N = [0, e, 0], f = (a, b, c, d, kind = 1, nn = N) => quad(e > 0 ? [a, b, c, d] : [b, a, d, c], nn, kind);
    for (let i = 0; i < T; i++) { const a = i / T, b = (i + 1) / T; f([7, a, s, 0], [7, b, s, 0], [6, b, s, -0.2], [6, a, s, -0.2]); const o = s + e * 0.06; f([1, a, o, 0], [1, b, o, 0], [7, b, o, 0], [7, a, o, 0], 2); quad(e > 0 ? [[7, b, s, 0], [7, a, s, 0], [7, a, o, 0], [7, b, o, 0]] : [[7, a, s, 0], [7, b, s, 0], [7, b, o, 0], [7, a, o, 0]], [0, 0, 1], 2); }
    for (const t of [0, 1]) { const c = [4, t, s, 0], d = [2, t, s, 0], u = [0, t, s, -0.2], v = [6, t, s, -0.2], c2 = [5, t, s, 0], d2 = [3, t, s, 0]; if (t) { f(d, c, u, v); f(d2, c2, c, d); } else { f(c, d, v, u); f(c2, d2, d, c); } }
    // the string course, the parapet and its coping
    const bar = (s0, s1, h0, h1, kind) => { const a = e * s0, b = e * s1; f([0, 0, b, h0], [0, 1, b, h0], [0, 1, b, h1], [0, 0, b, h1], kind); f([0, 0, b, h1], [0, 1, b, h1], [0, 1, a, h1], [0, 0, a, h1], kind, [0, 0, 1]); f([0, 0, a, h0], [0, 1, a, h0], [0, 1, b, h0], [0, 0, b, h0], kind, [0, 0, -1]); f([0, 1, a, h0], [0, 0, a, h0], [0, 0, a, h1], [0, 1, a, h1], kind, [0, -e, 0]); };
    bar(DECK - 0.05, DECK + 0.2, -0.32, -0.02, 2); bar(DECK - 0.32, DECK + 0.02, -0.05, 1.5, 1); bar(DECK - 0.4, DECK + 0.12, 1.5, 1.68, 2);
  }
  for (let i = 0; i < T; i++) for (let j = 0; j < 2; j++) { const a = i / T, b = (i + 1) / T, s0 = lerp(-DECK - 0.06, DECK + 0.06, j / 2), s1 = lerp(-DECK - 0.06, DECK + 0.06, (j + 1) / 2); quad([[1, a, s0, 0], [1, a, s1, 0], [1, b, s1, 0], [1, b, s0, 0]], [0, 0, 0], 1); }
  for (const t of [0, 1]) { const g = t ? -1 : 1, q = [[3, t, -DECK, 0], [3, t, DECK, 0], [2, t, DECK, 0], [2, t, -DECK, 0]]; quad(t ? [q[1], q[0], q[3], q[2]] : q, [g, 0, 0], 1); }
  quad([[0, 0, -DECK, -0.02], [0, 0, DECK, -0.02], [0, 1, DECK, -0.02], [0, 1, -DECK, -0.02]], [0, 0, 1], 1);
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n), 3)); g.setAttribute('code', new THREE.BufferAttribute(new Float32Array(k), 2)); g.setIndex(idx); return g;
}
const AVS = BEND + /* glsl */`
attribute vec2 code; varying vec3 vW,vN; varying vec4 vP; varying vec2 vDay;
void main(){ float L=iD.w, pw=clamp(L*.085,.7,1.25), rise=iD.x, m=code.x, t=position.x, s=position.y, h=position.z, x, y; vec3 n=normal; float half_=L*.5-pw, tau=2.*t-1., cs=sqrt(max(0.,1.-tau*tau)), drop=t<.5?iD.y:iD.z, foot=max(drop+h,0.);
  vec2 g=normalize(vec2(tau/half_,cs/rise+1e-4));
  if(m<.5){ x=t*L; y=h; } else if(m<1.5){ x=pw+2.*half_*t; y=-${CROWN}-rise*(1.-cs); if(dot(n,n)<.5) n=vec3(-g.x,0.,-g.y); } else if(m<2.5){ x=t<.5?pw:L-pw; y=-${CROWN}-rise; } else if(m<3.5){ float b=.022*max(drop-rise,0.); x=t<.5?pw+b:L-pw-b; y=-max(drop,rise+${CROWN}); s+=sign(s)*b; }
  else if(m<4.5){ x=t*L; y=-${CROWN}-rise; } else if(m<5.5){ x=t*L; y=-max(drop,rise+${CROWN}); s+=sign(s)*.022*max(drop-rise,0.); } else if(m<6.5){ x=pw+2.*half_*t; y=h; } else { x=pw+2.*half_*t+g.x*.55; y=-${CROWN}-rise*(1.-cs)+g.y*.55; }
  mat3 F; vec3 p; bend(x/L,s,y,p,F); vW=p; vN=F*vec3(n.y,n.z,-n.x); vP=vec4(abs(n.x)>.5||abs(n.z)>.5?(abs(n.z)>.5&&m<1.5&&m>.5?s:s):iD.w*0.+x,abs(n.z)>.6?x:y,x,code.y); if(code.y>1.5&&m>.5&&(m<1.5||m>6.5)) vP.xy=vec2(m>6.5?.55:0.,t*(2.*half_)*1.3); vDay=vec2(1.,y); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;

const bore = (n = 16) => { const a = [[BORE.half, -0.4], [BORE.half, BORE.wall]]; for (let i = 1; i < n; i++) { const t = Math.PI * i / n; a.push([BORE.half * Math.cos(t), BORE.wall + (BORE.top - BORE.wall) * Math.sin(t)]); } a.push([-BORE.half, BORE.wall], [-BORE.half, -0.4]); return a; };
function liningGeometry() { const line = bore().reverse(), b = new Build(); let run = 0; b.use({ c: [0, 0, 0], gloss: 3, metal: 0, glow: 0 }); b.sweep(line, -1, 0, { soft: 0.6 }); const g = b.geometry(THREE.InstancedBufferGeometry), p = g.attributes.position, c = g.attributes.color, at = line.map((q, i) => run += i ? Math.hypot(q[0] - line[i - 1][0], q[1] - line[i - 1][1]) : 0); for (let i = 0; i < p.count; i++) { let e = 0; line.forEach((q, k) => { if (Math.abs(q[0] - p.getX(i)) + Math.abs(q[1] - p.getY(i)) < 1e-3) e = at[k]; }); c.setX(i, e); } return g; }
const LVS = BEND + /* glsl */`
attribute vec3 color; varying vec3 vW,vN; varying vec4 vP; varying vec2 vDay;
void main(){ mat3 F; vec3 p; float u=-position.z; bend(u,position.x,position.y,p,F); vW=p; vN=F*normal; float x=iD.z+u*iD.w; vP=vec4(x,color.x,x,3.); vDay=vec2(mix(iD.x,iD.y,u)*.85,position.y); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;
function mouthGeometry() {
  const b = new Build(), dressed = { c: [0, 0, 0], gloss: 2, metal: 0, glow: 0 }, stone = { c: [0, 0, 0], gloss: 1, metal: 0, glow: 0 }, hole = bore(20), T = PORTAL, W = WING, out = [[-W - 4.6, -1], [W + 4.6, -1], [W + 4.6, T - 4.6], [W, T], [-W, T], [-W - 4.6, T - 4.6]];
  const v = a => a.map(p => new THREE.Vector2(...p)), h = hole.map(([x, y]) => [x, Math.max(y, -0.4)]), all = [...out, ...h], tri = THREE.ShapeUtils.triangulateShape(v(out), [v(h)]); b.use(stone); const q = all.map(p => b.point([p[0], p[1], 0], [0, 0, 1])); for (const [i, j, k] of tri) { const [A, B, C] = [all[i], all[j], all[k]]; if ((B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]) > 0) b.tri(q[i], q[j], q[k]); else b.tri(q[i], q[k], q[j]); }
  b.use(dressed); const ring = hole.slice(1, -1), grow = ring.map(([x, y]) => { const a = Math.atan2(y - BORE.wall, x); return [x + Math.cos(a) * 0.7, y + Math.sin(a) * 0.75]; }); for (let i = 0; i + 1 < ring.length; i++) { b.quad([...ring[i], 0.14], [...grow[i], 0.14], [...grow[i + 1], 0.14], [...ring[i + 1], 0.14]); b.quad([...grow[i], 0.14], [...grow[i], 0], [...grow[i + 1], 0], [...grow[i + 1], 0.14]); }
  b.use(stone).sweep(hole.slice().reverse(), -1.6, 0.14, { soft: 0.6 });
  b.use(dressed); for (const s of [-1, 1]) { b.box(s * 5.85 - 0.55, -1, 0, s * 5.85 + 0.55, T + 0.1, 0.32, 'z'); b.push(); b.move(s * W, T, 0); b.turn('Z', s > 0 ? -Math.PI / 4 : Math.PI / 4); if (s > 0) b.box(-0.05, -0.05, -1.3, 6.5, 0.32, 0.22); else b.box(-6.5, -0.05, -1.3, 0.05, 0.32, 0.22); b.pop(); }
  b.box(-W - 0.25, T - 0.05, -1.4, W + 0.25, T + 0.35, 0.36); b.box(-W, T - 1.15, 0, W, T - 0.85, 0.24); b.box(-0.45, BORE.top - 0.15, 0, 0.45, BORE.top + 0.95, 0.3);   // the coping, a string course and the keystone
  return b.geometry(THREE.InstancedBufferGeometry);
}
const PVS = /* glsl */`
attribute vec4 iA,mat; varying vec3 vW,vN; varying vec4 vP; varying vec2 vDay;
void main(){ float s=sin(iA.w), c=cos(iA.w); mat3 R=mat3(c,0.,-s,0.,1.,0.,s,0.,c); vec3 p=iA.xyz+R*position; vW=p; vN=R*normal; vP=vec4(abs(normal.z)>.5||abs(normal.y)>.5?position.x+20.:position.z,abs(normal.y)>.7?position.z:position.y,position.z,mat.x); vDay=vec2(mix(1.,.72,smoothstep(0.,-1.6,position.z)),position.y); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;

/* ---------- a set of like pieces ---------- */
class Set_ {
  constructor(line, geometry, mat, cap, names, shade) { this.g = geometry; this.cap = cap; this.n = 0; this.names = names; this.a = names.map(() => new Float32Array(cap * 4)); names.forEach((k, i) => { const t = new THREE.InstancedBufferAttribute(this.a[i], 4); t.setUsage(THREE.DynamicDrawUsage); geometry.setAttribute(k, t); }); geometry.instanceCount = 0; this.mesh = new THREE.Mesh(geometry, mat.main); this.mesh.frustumCulled = false; line.scene.add(this.mesh); if (shade && mat.shadow) { this.sh = new THREE.Mesh(geometry, mat.shadow); this.sh.frustumCulled = false; this.sh.userData.cascade = i => i < 3 && this.n > 0; line.shadowScene.add(this.sh); } }
  clear() { this.n = 0; } add(...v) { if (this.n >= this.cap) return; v.forEach((q, i) => this.a[i].set(q, this.n * 4)); this.n++; }
  done() { this.g.instanceCount = this.n; this.mesh.visible = this.n > 0; for (const k of this.names) { const a = this.g.attributes[k]; a.clearUpdateRanges(); a.addUpdateRange(0, this.n * 4); a.needsUpdate = true; } }
}

/* ---------- signals ----------
   Semaphores with arms that drop to show a clear line. A stop signal has a red arm, square at its end; the distant signal that
   warns of it, some seven hundred metres before, a yellow arm with a notch cut in the end. Each stands at danger until a train draws near, and goes back when the
   train has passed. */
const POST = 7.4, PIVOT = POST - 0.32, EYE = 0.29, DROP = 0.87;   // the height of the post and of the arm's axle, how far from it the lamp stands, and how far the arm drops, 50 degrees
const P = { white: paint('#d9d5c8', 0.35), black: paint('#17171a', 0.4), red: paint('#b3160e', 0.45), yellow: paint('#dca01a', 0.45), iron: paint('#1f1f22', 0.35, 0.2), wood: paint('#4b3a2a', 0.12), redGlass: paint('#8d120c', 0.9), greenGlass: paint('#175a72', 0.9), amberGlass: paint('#a8650c', 0.9), lens: paint('#d8d2bd', 0.9), china: paint('#d8dcd6', 0.8) };
function postModel() {
  const b = new Build(); b.use(P.white); for (const [y0, y1, ink] of [[-0.8, 1.15, P.black], [1.15, POST, P.white]]) { const w = y => lerp(0.13, 0.085, clamp(y / POST, 0, 1)), l = w(y0), t = w(y1); b.use(ink); for (let k = 0; k < 4; k++) { b.push(); b.turn('Y', k * Math.PI / 2); b.quad([-l, y0, l], [l, y0, l], [t, y1, t], [-t, y1, t]); b.pop(); } }
  // the cap and the finial, a ball with a spike
  b.use(P.iron).box(-0.12, POST, -0.12, 0.12, POST + 0.05, 0.12); b.use(P.red); b.push(); b.move(0, POST + 0.05, 0); b.turn('X', -Math.PI / 2); b.lathe([[0, 0.09], [0.05, 0.05], [0.1, 0.035], [0.12, 0.06], [0.17, 0.1], [0.22, 0.11], [0.27, 0.1], [0.32, 0.055], [0.35, 0.03], [0.62, 0.006]], 14); b.pop();
  // the ladder up the back
  b.use(P.iron); for (const x of [-0.16, 0.16]) b.rod([x, 0.1, -0.42], [x, PIVOT - 0.35, -0.3], 0.017, 5, false); for (let y = 0.4; y < PIVOT - 0.4; y += 0.28) { const z = lerp(-0.42, -0.3, y / PIVOT); b.rod([-0.16, y, z], [0.16, y, z], 0.01, 4, false); } for (const y of [1.6, 3.9, 6.2]) for (const x of [-0.16, 0.16]) b.rod([x * 0.5, y, -0.08], [x, y, lerp(-0.42, -0.3, y / PIVOT)], 0.012, 4, false);
  // the lamp, on a bracket at the right of the post, with its lens forward; the axle of the arm; and the rod from it down to the balance weight
  const L = PIVOT; b.box(0.06, L - 0.17, -0.09, EYE + 0.1, L - 0.14, 0.05); b.rod([0.07, L - 0.42, -0.02], [EYE + 0.06, L - 0.17, -0.02], 0.014, 5, false); b.use(P.black).box(EYE - 0.08, L - 0.14, -0.1, EYE + 0.08, L + 0.1, 0.06); b.box(EYE - 0.055, L + 0.1, -0.075, EYE + 0.055, L + 0.15, 0.035); b.push(); b.move(EYE, L, 0.06); b.lathe([[0, 0.075], [0.03, 0.07], [0.03, 0.07], [0.03, 0.055]], 14); b.use(P.lens).lathe([[0.02, 0.056], [0.035, 0]], 14); b.pop(); b.use(P.iron).rod([0, L, -0.14], [0, L, 0.2], 0.026, 8); b.box(-0.07, L - 0.07, 0.08, 0.07, L + 0.07, 0.115);
  b.rod([0.13, 1.33, 0.15], [0.13, L - 0.12, 0.15], 0.011, 5, false); b.box(-0.04, 1.27, 0.12, 0.62, 1.32, 0.17); b.rod([0, 1.295, 0.1], [0, 1.295, 0.2], 0.03, 8); b.push(); b.move(0.6, 1.295, 0.145); b.lathe([[-0.06, 0], [-0.06, 0.13], [-0.05, 0.145], [0.05, 0.145], [0.06, 0.13], [0.06, 0]], 14); b.pop(); return b.geometry();
}
/* the arm, which turns about the origin and lies out to the left as the driver sees it. The casting on its other end carries the two glasses, the danger glass
   before the lamp when the arm is level, and the clear glass below, which the dropping of the arm brings up in its turn */
function armModel(distant) {
  const b = new Build(), L = 1.34, h = 0.135, at = -0.1, tip = distant ? [[-L, h], [-L + 0.15, 0], [-L, -h]] : [[-L, h], [-L, -h]], line = [[at, -h], [at, h], ...tip], ccw = line.slice().reverse(), stripe = distant ? [[-L + 0.42, h], [-L + 0.57, 0], [-L + 0.42, -h], [-L + 0.27, -h], [-L + 0.42, 0], [-L + 0.27, h]] : [[-L + 0.46, h], [-L + 0.46, -h], [-L + 0.28, -h], [-L + 0.28, h]];
  b.use(distant ? P.yellow : P.red).sweep(ccw, 0, 0.02, { closed: true, soft: 2 }); b.plate(line, 0.02, 1); b.use(distant ? P.black : P.white).plate(stripe, 0.0225, 1); b.use(P.white).plate(line, 0, -1); b.use(P.black).plate(stripe, -0.0025, -1);
  const a = [EYE, 0], c = [EYE * Math.cos(DROP), -EYE * Math.sin(DROP)], r = 0.088, R = 0.135, out = []; for (let i = 0; i <= 8; i++) { const t = lerp(1.35, -0.45, i / 8); out.push([a[0] + R * Math.cos(t), a[1] + R * Math.sin(t)]); } for (let i = 0; i <= 8; i++) { const t = lerp(-0.45, -2.6, i / 8); out.push([c[0] + R * Math.cos(t), c[1] + R * Math.sin(t)]); } out.push([-0.16, -h * 0.8], [-0.2, h * 0.8], [0, 0.15]); out.reverse();
  const ring = ([x, y], n = 18) => Array.from({ length: n }, (_, i) => [x + r * Math.cos(i / n * 6.28319), y + r * Math.sin(i / n * 6.28319)]), v = q => q.map(p => new THREE.Vector2(...p)), H = [ring(a), ring(c)], all = [...out, ...H[0], ...H[1]], tris = THREE.ShapeUtils.triangulateShape(v(out), H.map(v)); b.use(P.iron); for (const [z, s] of [[0.045, 1], [0.012, -1]]) { const q = all.map(p => b.point([p[0], p[1], z], [0, 0, s])); for (const [i, j, k] of tris) { const [A, B, C] = [all[i], all[j], all[k]], w = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]); w * s > 0 ? b.tri(q[i], q[j], q[k]) : b.tri(q[i], q[k], q[j]); } } b.sweep(out, 0.012, 0.045, { closed: true, soft: 0.6 });
  for (const [[x, y], glass] of [[a, distant ? P.amberGlass : P.redGlass], [c, P.greenGlass]]) { b.push(); b.move(x, y, 0); b.use(P.iron).lathe([[0.045, r + 0.022], [0.056, r + 0.018], [0.056, r], [0.056, r], [0.02, r]], 18); b.use(glass).lathe([[0.026, r], [0.034, r * 0.6], [0.037, 0]], 18); b.turn('Y', Math.PI); b.lathe([[-0.026, r], [-0.022, 0]], 18); b.pop(); } b.use(P.iron); b.push(); b.lathe([[0.045, 0.055], [0.07, 0.05], [0.07, 0.05], [0.07, 0]], 12); b.pop(); return b.geometry();
}
// the light of the lamp as the glass before it colours it
const shine = hex => { const b = new Build(); b.use(paint(hex, 0.2, 0, 2.2)); b.push(); b.move(EYE, 0, 0.041); b.lathe([[0, 0.074], [0.004, 0]], 14); b.pop(); return b.geometry(); };
const POLE = 7.6;
function poleModel() { const b = new Build(); b.use(P.wood); b.push(); b.turn('X', -Math.PI / 2); b.lathe([[-2, 0.14], [POLE, 0.095], [POLE, 0.095], [POLE + 0.08, 0]], 8); b.pop(); for (const [y, w] of ARMS) { b.use(P.wood).box(-w, y - 0.05, -0.06, w, y + 0.05, 0.06); for (const s of [-1, 1]) { b.use(P.iron).rod([s * w * 0.72, y - 0.02, -0.02], [s * 0.09, y - 0.42, 0], 0.012, 4, false); for (const x of [w - 0.08, w - 0.42]) { b.use(P.china).push(); b.move(s * x, y + 0.05, 0); b.turn('X', -Math.PI / 2); b.lathe([[0, 0.012], [0.04, 0.012], [0.04, 0.038], [0.09, 0.034], [0.12, 0.02], [0.13, 0]], 7); b.pop(); } } } return b.geometry(); }
const ARMS = [[POLE - 0.25, 0.85], [POLE - 0.7, 0.85]], GAP = 13;   // the cross-arms; samples between one pole and the next

export class Line {
  constructor(scene, wet, shadowScene, height, uDepth, uNF) {
    this.scene = scene; this.shadowScene = shadowScene; this.height = height; this.ox = this.oz = 0; this.at = [1e9, 0, 1e9]; this.seen = 0; this.glow = { uGlowA: { value: new THREE.Vector4() }, uGlowB: { value: new THREE.Vector4() } }; const u = this.glow, w = (fs, vs, uniforms = {}, defines = {}) => material({ vs, fs, uniforms: { ...u, ...uniforms }, defines }), four = ['iA', 'iB', 'iC', 'iD'], stone = w(MFS, AVS);
    this.way = [0, 1, 2].map(l => new Set_(this, wayGeometry(l), w(WFS, WVS, {}, l ? { PAINTED: 1, ...(l > 1 ? { DISTANT: 1 } : {}) } : {}), [160, 700, 3600][l], four)); this.arches = new Set_(this, archGeometry(), stone, 900, four, true); this.lining = new Set_(this, liningGeometry(), w(MFS, LVS), 700, four); this.mouths = new Set_(this, mouthGeometry(), w(MFS, PVS), 40, ['iA'], true);
    const dark = new THREE.InstancedBufferGeometry(); dark.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3)); dark.setIndex([0, 1, 2, 0, 2, 3]); this.plugs = new Set_(this, dark, material({ vs: 'attribute vec4 iA; void main(){ float s=sin(iA.w), c=cos(iA.w); vec3 q=position*vec3(4.3,7.6,1.)-vec3(0.,.4,0.); gl_Position=projectionMatrix*viewMatrix*vec4(iA.xyz+vec3(c*q.x,q.y,-s*q.x),1.); }', fs: 'void main(){ gl_FragColor=vec4(.0004,.0004,.0004,1.); }', side: THREE.DoubleSide, depth: false }), 60, ['iA']);
    // the signals and the telegraph
    const paints = surface(), many = (g, cap, shade = true) => { const m = new THREE.InstancedMesh(g, paints.main, cap); m.count = 0; m.frustumCulled = false; scene.add(m); if (shade) { const s = new THREE.InstancedMesh(g, paints.shadow, cap); s.instanceMatrix = m.instanceMatrix; s.frustumCulled = false; s.count = 0; s.userData.cascade = i => i < 2 && m.count > 0; m.sh = s; shadowScene.add(s); } return m; };
    this.posts = many(postModel(), 40); this.stops = many(armModel(false), 24); this.distants = many(armModel(true), 24); this.lights = { stop: many(shine('#ff2408'), 24, false), distant: many(shine('#ffa21c'), 24, false), clear: many(shine('#25e08a'), 40, false) }; this.poles = many(poleModel(), 160); this.signals = []; this.drop = new Map();
    const wg = new THREE.InstancedBufferGeometry(), wp = [], wi = []; for (const [y, a] of ARMS) for (const s of [-1, 1]) for (const x of [a - 0.08, a - 0.42]) { for (let i = 0; i <= 8; i++) for (const e of [-1, 1]) { wp.push(i / 8, s * x, y + 0.16 + e * 1e-3); } const o = wp.length / 3 - 18; for (let i = 0; i < 8; i++) wi.push(o + i * 2, o + i * 2 + 1, o + i * 2 + 2, o + i * 2 + 2, o + i * 2 + 1, o + i * 2 + 3); } wg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(wp), 3)); wg.setIndex(wi);
    const wire = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, vertexShader: 'attribute vec4 iA,iB; uniform vec3 uCam; uniform vec2 uRes; varying float vA,vZ; varying vec3 vW; void main(){ float t=position.x, e=sign(fract(position.z*100.+.5)-.5), h=floor(position.z*100.+.5)/100.; vec3 a=iA.xyz+vec3(cos(iA.w)*position.y,h,-sin(iA.w)*position.y), b=iB.xyz+vec3(cos(iB.w)*position.y,h,-sin(iB.w)*position.y), p=mix(a,b,t); p.y-=1.5*t*(1.-t); float d=distance(p,uCam), px=2.*d/(uRes.y*projectionMatrix[1][1]), w=max(.004,px*.9); vec3 s=normalize(cross(b-a,uCam-p)); p+=s*w*(gl_VertexID%2==0?-1.:1.); vA=min(1.,.0045/w)*(1.-smoothstep(220.,330.,d)); vW=p; vec4 c=viewMatrix*vec4(p,1.); vZ=-c.z; gl_Position=projectionMatrix*c; }', fragmentShader: 'uniform sampler2D uDepth,uPano; uniform vec2 uRes,uNF; varying float vA,vZ; varying vec3 vW; void main(){ float z=texture2D(uDepth,gl_FragCoord.xy/uRes).x; if(uNF.x*uNF.y/(uNF.y-z*(uNF.y-uNF.x))<vZ-.05) discard; gl_FragColor=vec4(textureLod(uPano,vec2(.5),8.).rgb*.12,vA*.9); }' }); wire.uniforms = { ...U, uDepth, uNF }; this.wires = new Set_({ scene: wet }, wg, { main: wire }, 160, ['iA', 'iB']); this.wires.mesh.renderOrder = 12;
    this.M = new THREE.Matrix4(); this.Q = new THREE.Quaternion(); this.E = new THREE.Euler(0, 0, 0, 'YXZ'); this.v = new THREE.Vector3(); this.one = new THREE.Vector3(1, 1, 1);
  }
  setOrigin(ox, oz) { this.ox = ox; this.oz = oz; this.at[0] = 1e9; }
  // the signals of a section: how far along, which track (-1 the left as the line runs, 1 the right), and which kind
  signalsOf(S) {
    if (S.signals) return S.signals; const out = []; for (const t of [-1, 1]) for (const [f, kind, back] of [[0.3, 'stop', 0], [0.3, 'distant', 700], [0.8, 'stop', 0], [0.8, 'distant', 700]]) { let q = Math.round((f * S.L + (hash(S.i, S.k * 7 + t, 520) - 0.5) * 300 + t * back) / S.ds); for (let e = 0; e < 80; e++) { const a = q + (e & 1 ? 1 : -1) * ((e + 1) >> 1); if (a > 3 && a < S.n - 3 && [-2, -1, 0, 1, 2].every(d => S.rec[(a + d) * REC + 6] === OPEN)) { q = a; break; } } if (q > 3 && q < S.n - 3) out.push({ key: `${S.k}:${S.i}:${t}:${f}:${kind}`, k: S.k, i: S.i, s: q * S.ds, track: t, kind }); }
    return S.signals = out;
  }
  put(set, S, a, b, day, lean = 1) { const r = S.rec, A = a * REC, B = b * REC, { ox, oz } = this, L = (b - a) * S.ds; set.add([r[A] - ox, r[A + 1], r[A + 2] - oz, r[A + 3]], [r[B] - ox, r[B + 1], r[B + 2] - oz, r[B + 3]], [r[A + 4], r[B + 4], lean * cantOf(r[A + 5]), lean * cantOf(r[B + 5])], [day ? daylight(S, a * S.ds) : 1, day ? daylight(S, b * S.ds) : 1, (a % (JOINT * 12)) * 4, L]); }
  /* sets out afresh whatever is to be drawn about the eye (x, y, z in the world) */
  build(x, y, z) {
    const { ox, oz } = this; for (const s of [...this.way, this.arches, this.lining, this.mouths, this.plugs, this.wires]) s.clear(); this.signals.length = 0; const poles = [], mouths = [], REACH = 5600;
    for (const [k, i] of sectionsIn(x - REACH, z - REACH, x + REACH, z + REACH)) {
      const S = section(k, i); if (!S) continue; const r = S.rec, n = S.n, near = (q, a = 0) => { const o = Math.min(q, n) * REC; return Math.hypot(r[o] - x, r[o + 1] - y, r[o + 2] - z) - a; };
      for (let q = 0; q < n; q += 4) { const d = near(q + 2, 8), e = Math.min(q + 4, n); if (d > REACH) continue; if (d < 120) for (let a = q; a < e; a++) this.put(this.way[0], S, a, a + 1, true); else if (d < 620) for (let a = q; a < e; a++) this.put(this.way[1], S, a, a + 1, true); else this.put(this.way[2], S, q, e, true); }
      for (const Z of S.zones) {
        const a = Math.max(0, Math.round(Z.a / S.ds) - 1), b = Math.min(n, Math.round(Z.b / S.ds) + 1); if (near((a + b) >> 1, (b - a) * 2.2) > 5000) continue;
        if (Z.kind === ARCHES) {
          const len = (b - a) * S.ds; let c = len < 30 ? 1 : Math.max(3, Math.round(len / (9.5 + Math.min(6, Z.top * 0.28)))); const span = len / c, ends = []; for (let e = 0; e <= c; e++) { const s = Math.min(a * S.ds + e * span, S.L - 1e-3), o = pose(k, i, s, {}), f = s / S.ds, q = Math.floor(f), u = f - q, low = lerp(S.foot[q], S.foot[Math.min(n, q + 1)], u); ends.push([o, o.y - low + 1.6]); }
          for (let e = 0; e < c; e++) { const [A, da] = ends[e], [B, db] = ends[e + 1], pw = clamp(span * 0.085, 0.7, 1.25), H = c === 1 ? Math.max(...S.low.subarray(a, b).reduce((m, l, j) => [Math.max(m[0], r[(a + j) * REC + 1] - l)], [0])) : Math.max(da, db) - 1.6, rise = Math.min(span / 2 - pw, Math.max(1.6, c === 1 ? H - 2.4 : H * 0.62)); this.arches.add([A.x - ox, A.y, A.z - oz, A.yaw], [B.x - ox, B.y, B.z - oz, B.yaw], [A.grade, B.grade, 0, 0], [rise, da, db, span]); }
        } else {
          const A = a * REC, B = b * REC; mouths.push([r[A], r[A + 1], r[A + 2], r[A + 3]], [r[B], r[B + 1], r[B + 2], r[B + 3] + Math.PI]); let on = false; for (let q = a; q < b; q++) { const d = near(q), draw = d < 420 || ((q - a < 12 || b - q <= 12) && d < 3000); if (draw) this.put(this.lining, S, q, q + 1, true, 0); if (q > a && draw !== on) { const o = q * REC; this.plugs.add([r[o] - ox, r[o + 1], r[o + 2] - oz, r[o + 3]]); } on = draw; }
        }
      }
      for (const s of this.signalsOf(S)) if (near(Math.round(s.s / S.ds)) < 1500) this.signals.push(s);
      let was = null; for (let q = GAP; q < n; q += GAP) { const o = q * REC; if (near(q) > 420) { was = null; continue; } if (r[o + 6] !== OPEN) { if (r[o + 6] === TUNNEL) was = null; continue; } const yw = r[o + 3], px = r[o] + Math.cos(yw) * 8.4, pz = r[o + 2] - Math.sin(yw) * 8.4, g = this.height(px, pz); if (g === null) { was = null; continue; } const p = [px - ox, g, pz - oz, yw]; poles.push(p); if (was) this.wires.add(was, p); was = p; }
    }
    mouths.sort((a, b) => Math.hypot(a[0] - x, a[2] - z) - Math.hypot(b[0] - x, b[2] - z)); mouths.forEach((m, j) => { if (j < 40) this.mouths.add([m[0] - ox, m[1], m[2] - oz, m[3]]); }); for (let j = 0; j < 6; j++) { const m = mouths[j]; if (m) U.uBore.value[j].set(m[0] - ox, m[1], m[2] - oz, m[3]); else U.uBore.value[j].set(0, -1e6, 0, 0); }
    for (const s of [...this.way, this.arches, this.lining, this.mouths, this.plugs, this.wires]) s.done();
    this.spread(this.poles, poles.map(p => this.M.compose(this.v.set(p[0], p[1], p[2]), this.Q.setFromEuler(this.E.set(0, p[3], 0)), this.one).clone()));
  }
  spread(mesh, list) { mesh.count = Math.min(list.length, mesh.instanceMatrix.count); for (let i = 0; i < mesh.count; i++) mesh.setMatrixAt(i, list[i]); mesh.instanceMatrix.needsUpdate = true; mesh.visible = mesh.count > 0; if (mesh.sh) mesh.sh.count = mesh.count; }
  /* clear(signal): whether a signal should show a clear line; sections: how many have been surveyed so far */
  update(x, y, z, dt, clear, sections, night) {
    if (Math.hypot(x - this.at[0], y - this.at[1], z - this.at[2]) > 10 || sections !== this.seen || (this.again -= dt) < 0) { this.at = [x, y, z]; this.seen = sections; this.again = 1.5; this.build(x, y, z); }
    const posts = [], arms = { stop: [], distant: [] }, lit = { stop: [], distant: [], clear: [] }; for (const s of this.signals) {
      const o = pose(s.k, s.i, s.s, {}); if (!o) continue; const yw = o.yaw + (s.track > 0 ? Math.PI : 0), lat = s.track * 4.28; let d = this.drop.get(s.key); if (!d) this.drop.set(s.key, d = { a: 0, v: 0, on: false }); const on = clear(s); if (on !== d.on) { d.on = on; d.moved = true; } const to = on ? 1 : 0; d.v += ((to - d.a) * 60 - d.v * 7) * Math.min(dt, 0.03); d.a = clamp(d.a + d.v * Math.min(dt, 0.03), -0.04, 1.06); s.o = o;
      const px = o.x + Math.cos(o.yaw) * lat - this.ox, pz = o.z - Math.sin(o.yaw) * lat - this.oz; posts.push(new THREE.Matrix4().compose(this.v.set(px, o.y, pz), this.Q.setFromEuler(this.E.set(0, yw, 0)), this.one)); const m = posts[posts.length - 1].clone().multiply(this.M.makeTranslation(0, PIVOT, 0.125)); if (d.a < 0.25 || d.a > 0.8) lit[d.a > 0.5 ? 'clear' : s.kind].push(m.clone()); arms[s.kind].push(m.multiply(this.M.makeRotationZ(d.a * DROP))); }
    this.spread(this.posts, posts); this.spread(this.stops, arms.stop); this.spread(this.distants, arms.distant); for (const k in lit) this.spread(this.lights[k], lit[k]);
  }
}
