/* The ground's pieces, from 32 m to 4 km across, fine near the eye and coarse far off, and the grass that stands on them. */
import * as THREE from 'three';
import { U, LIGHT, TRI, WIND, GRASSCOL, SEASON, BORES, material } from './gfx.js';
import { Q, VERTS } from './landscape.js';

const MIN = 32, LEVELS = 8, REACH = 2.7;                  // piece sizes 32 << level; a piece is split within REACH of its size
function sharedGeometry() {
  const g = new Float32Array(VERTS * 2), idx = []; let k = 0; const put = (i, j) => { g[k++] = i; g[k++] = j; };
  for (let j = 0; j < 65; j++) for (let i = 0; i < 65; i++) put(i, j); for (let i = 0; i < 65; i++) put(i, 0); for (let i = 0; i < 65; i++) put(i, 64); for (let i = 0; i < 65; i++) put(0, i); for (let i = 0; i < 65; i++) put(64, i);
  for (let j = 0; j < 64; j++) for (let i = 0; i < 64; i++) { const a = j * 65 + i; idx.push(a, a + 65, a + 1, a + 1, a + 65, a + 66); }
  const o = 65 * 65; for (let i = 0; i < 64; i++) { const s = (t, b, f) => f ? idx.push(t(i), b + i, t(i + 1), t(i + 1), b + i, b + i + 1) : idx.push(t(i), t(i + 1), b + i, t(i + 1), b + i + 1, b + i); s(i => i, o, 0); s(i => 64 * 65 + i, o + 65, 1); s(i => i * 65, o + 130, 1); s(i => i * 65 + 64, o + 195, 0); }
  return { grid: new THREE.BufferAttribute(g, 2), index: new THREE.BufferAttribute(new Uint16Array(idx), 1) };
}
const VS = /* glsl */`
attribute vec2 grid,y; attribute vec4 slope,m1,m2; uniform vec4 uPiece; uniform vec3 uCam; varying vec3 vW,vN; varying vec4 vA,vB; uniform vec3 uEye;
void main(){ vec2 p=uPiece.xy+grid*uPiece.z; float h=y.x, d=distance(vec3(p.x,h,p.y),uEye), r=uPiece.w, k=clamp((d-r*.62)/(r*.3),0.,1.); h=mix(h,y.y,k); vec2 s=mix(slope.xy,slope.zw,k);
  vW=vec3(p.x,h,p.y); vN=vec3(s.x,sqrt(max(0.,1.-dot(s,s))),s.y); vA=m1; vB=m2; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.); }`;
const FS = /* glsl */`
varying vec3 vW;
` + BORES + /* glsl */`
#ifdef DEPTH
void main(){ bored(vW); gl_FragColor=vec4(1.); }
#else
varying vec3 vN; varying vec4 vA,vB;
` + LIGHT + TRI + GRASSCOL + /* glsl */`
uniform float uRunoff,uDry,uLevel;
// The noise sheet laid at s metres without its repeats being seen: it is shifted by another amount in each of many irregular
// patches, one passing into the next.
vec4 loose(vec2 p,float s){ vec2 q=p/s, dx=dFdx(q), dy=dFdy(q); float k=texture2D(uNoise,mat2(.79,.61,-.61,.79)*q*.083+.19).r*22., i=floor(k), f=smoothstep(.15,.85,fract(k)); return mix(textureGrad(uNoise,q+sin(vec2(3.1,7.3)*i)*.5,dx,dy),textureGrad(uNoise,q+sin(vec2(3.1,7.3)*(i+1.))*.5,dx,dy),f); }
// stones lying close together: x the nearest stone's edge, y its shade, zw its slope
vec4 stones(vec2 p){ vec2 i=floor(p), f=p-i; float a=9.,b=9.; vec2 id=vec2(0),v=vec2(0); for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){ vec2 g=vec2(x,y), o=g+h22(mod(i+g,512.))*.8+.1-f; float d=dot(o,o); if(d<a){ b=a; a=d; id=i+g; v=o; } else b=min(b,d); } return vec4(sqrt(b)-sqrt(a),h12(mod(id,512.)+7.),-v); }
/* how much of a point's sky is hidden by the crowns of trees, from the map made looking straight down, over the four
   metres or so that the leaves blow out from under them; the map reaches only a hundred metres from the eye */
float underTrees(vec3 w,float D){ if(D>100.) return 0.; vec3 q=(uSkyM*vec4(w+vec3(0.,3.,0.),1.)).xyz; float v=0.; for(int i=0;i<6;i++){ float a=float(i)*2.39996+.7, r=sqrt((float(i)+.5)/6.)*4.2/220.; v+=texture(uShSky,vec3(q.xy+r*vec2(cos(a),sin(a)),q.z)); } return (1.-v/6.)*(1.-smoothstep(75.,100.,D)); }
/* fallen leaves: one leaf to a cell, turned and coloured by the cell, its shadow cast a little down and across the leaf below */
vec3 leafTone(float r,float old){ vec3 c=r<.3?vec3(.33,.15,.045):r<.55?vec3(.42,.21,.055):r<.75?vec3(.26,.1,.04):r<.9?vec3(.2,.12,.055):vec3(.27,.16,.085); return mix(c*(.8+.4*fract(r*13.1)),mix(vec3(.13,.08,.045),vec3(.19,.12,.07),fract(r*7.3)),old); }
void leaf(inout vec3 c,inout vec2 b,vec2 q,float old,float k){ vec4 s=stones(q); float a=s.y*6.2832; mat2 R=mat2(cos(a),sin(a),-sin(a),cos(a)); vec2 u=R*s.zw, sh=R*(s.zw+vec2(.07,.09));
  float L=.38+.12*fract(s.y*5.7), W=L*(.36+.2*fract(s.y*3.1)), x=u.x/L, wy=W*pow(max(1.-x*x,0.),.75), m=smoothstep(.02,-.02,abs(u.y)-wy)*step(abs(x),1.), xs=sh.x/L, ms=smoothstep(.06,-.04,abs(sh.y)-W*pow(max(1.-xs*xs,0.),.75))*step(abs(xs),1.);
  c*=1.-.45*ms*(1.-m)*k; vec3 t=leafTone(fract(s.y*31.7),old)*(.82+.3*smoothstep(0.,wy+.001,wy-abs(u.y)))*(1.-.35*smoothstep(.012,0.,abs(u.y))*step(abs(x),.9)); c=mix(c,t,m*k); b+=m*k*(R*vec2(0.,-u.y)*1.6+R*vec2(-x*.5,0.)); }
void main(){ bored(vW);
  vec2 p=vW.xz; float D=distance(vW,uCam); vec3 N=normalize(vN), V=normalize(uCam-vW); float near=1.-smoothstep(25.,70.,D), mid=1.-smoothstep(150.,500.,D);
  vec4 n1=loose(p,128.), n2=loose(mat2(.6,.8,-.8,.6)*p,16.3), n3=texture2D(uNoise,p/2.+.7); float fine=mix(.5,n3.b,near), e2=(n2.r-.5);
  vec3 face=normalize(cross(dFdx(vW),dFdy(vW))); face*=sign(face.y+1e-5);
  float wood=clamp(vA.x+(n2.g-.5)*.5*step(.02,vA.x),0.,1.), moor=vA.y, wet=vA.w, path=vB.x, crumb=1.-smoothstep(.44,.6,normalize(vN).y), rock=max(max(vA.z,vB.y*crumb*.8*(1.-vB.z)),.75*smoothstep(.56,.42,mix(normalize(vN).y,face.y,smoothstep(.14,.34,normalize(vN).y-face.y)*smoothstep(.02,.2,vA.z)))*(1.-smoothstep(.25,.6,vB.y)*step(.42,normalize(vN).y))), grav=vB.y*(1.-crumb), stream=smoothstep(.3,.7,min(vB.y,vB.z)), bare=vB.z*(1.-stream), rough=vB.w;
  float lush=clamp(.62-.4*rough+.35*wet+(n1.r-.5)*.3,0.,1.); vec3 c=grassCol(p,lush,clamp(moor,0.,1.),wood*.6); float gloss=.08, ao=1.; vec3 bump=vec3(0);
  c*=mix(1.,.72+.56*fine,near); c*=.86+.28*n2.r;
  // bracken and heather as they colour a hillside
  float br=smoothstep(.52,.66,n1.g*.6+loose(mat2(.28,.96,-.96,.28)*p,61.).r*.45)*rough*(1.-wet)*(1.-wood); vec3 bc=mix(vec3(.11,.17,.035),vec3(.19,.2,.06),n2.b); bc=mix(bc,mix(vec3(.25,.13,.06),vec3(.31,.18,.09),n2.b),uSeason.y); bc=mix(bc,mix(vec3(.17,.1,.055),vec3(.23,.14,.08),n2.b),uSeason.z); bc=mix(bc,vec3(.14,.17,.05),uSeason.x*.5); c=mix(c,bc,br*.75*smoothstep(20.,90.,D));   /* bracken: russet from autumn to spring */
  float he=moor*smoothstep(.38,.6,n1.r*.55+loose(mat2(.92,-.39,.39,.92)*p,37.).g*.5)*(1.-smoothstep(.5,.85,wet)); vec3 hc=mix(vec3(.2,.095,.15),vec3(.15,.08,.12),n2.b); hc=mix(hc,mix(vec3(.11,.1,.05),vec3(.14,.09,.07),n2.b),clamp(uSeason.x+uSeason.y*.6+uSeason.z,0.,1.)); c=mix(c,mix(vec3(.085,.07,.045),hc,smoothstep(.42,.62,n2.g)),he*.9);   /* heather is purple only in late summer */
  // the floor of a wood: old leaves, moss and shade; far off, the trees themselves
  vec3 lit=mix(vec3(.07,.046,.025),vec3(.125,.082,.042),n3.g*near+.5*(1.-near)); lit=mix(lit,vec3(.07,.11,.025),smoothstep(.5,.72,n2.r)*.8); if(near>0.){ vec4 s=stones(p*9.); lit*=mix(1.,.65+.6*s.y,near*.8); }
  lit=mix(lit,mix(vec3(.16,.08,.03),vec3(.24,.13,.05),n3.g*near+.5*(1.-near)),uSeason.y*.7+uSeason.z*.35); c=mix(c,lit,wood*.86); float canopy=wood*smoothstep(1400.,2600.,D); vec3 cc=mix(vec3(.035,.062,.016),vec3(.062,.095,.024),n2.r); cc=mix(cc,mix(vec3(.1,.07,.025),vec3(.15,.11,.03),n2.r),uSeason.y*.8); cc=mix(cc,mix(vec3(.065,.055,.05),vec3(.09,.075,.065),n2.r),uSeason.z); c=mix(c,cc,canopy); ao*=1.-.42*wood*smoothstep(60.,500.,D)*(1.-canopy);
  // bare earth: where the ground is worn already the rain opens it further, and dry weather lets the turf back
  float er=mix(.5,.13,uErode), b=smoothstep(er,er+.2,bare+e2*.42+(fine-.5)*.2), pa=smoothstep(.24,.5,path+e2*.22+(fine-.5)*.2+uErode*.1*step(.05,path)); vec3 soil=mix(vec3(.155,.112,.073),vec3(.098,.068,.044),n2.g); soil=mix(soil,vec3(.048,.032,.024),moor*.9); soil*=.78+.44*fine; soil=mix(soil,vec3(dot(soil,vec3(.36,.4,.24)))*vec3(1.03,1.,.94),pa*.7);   /* a trodden path is greyer than bare earth */
  if(near>0.&&(b>0.||pa>0.)){ vec4 s=stones(p*5.); float k=step(.66,s.y)*smoothstep(.1,.0,length(s.zw)*(1.+.6*(n3.b-.5))-.12-.24*fract(s.y*13.7))*smoothstep(.02,.1,s.x)*near; soil=mix(soil,mix(vec3(.2,.18,.15),vec3(.1,.092,.084),fract(s.y*7.3))*(.75+.5*n3.g),k*.8*(1.-moor*.7)); bump.xz+=s.zw*k*.6; }
  float earth=max(b,pa); c=mix(c,soil,earth);
  /* dead leaves, from autumn through the winter and a few left in spring: a carpet over the floor of a wood and under every
     tree, and a scatter over the open ground where the wind has taken them. Close by each leaf is drawn; farther off, their colours */
  float fallS=uSeason.y+uSeason.z+uSeason.x*.3, ut=fallS>0.?smoothstep(.08-.05*uSeason.z,.45-.3*uSeason.z,underTrees(vW,D)+(n2.g-.5)*.4+(n3.b-.5)*.3*near):0., old=clamp(uSeason.z+uSeason.x,0.,1.);
  float lf=fallS*clamp(max(smoothstep(.05,.35,wood),ut)+.16*smoothstep(.45,.7,n1.b*.6+n2.g*.4)*(1.-moor)*uSeason.y,0.,1.)*(1.-rock)*(1.-smoothstep(.3,.7,wet)*.6)*(1.-.55*pa)*(1.-.8*grav);
  if(lf>.01){ vec3 lc=mix(leafTone(n2.b,old),leafTone(fract(n3.g*3.7+n2.r),old),.5)*(.75+.5*n3.r*near+.25*(1.-near)); lc=mix(lc,mix(vec3(.13,.075,.04),vec3(.17,.1,.05),n2.r),.25+.35*old);
    float dl=1.-smoothstep(7.,16.,D); if(dl>0.){ vec3 lv=mix(vec3(.08,.05,.03),vec3(.12,.07,.035),n3.g); vec2 lb=vec2(0); leaf(lv,lb,p*13.,old,1.); leaf(lv,lb,mat2(.8,.6,-.6,.8)*p*10.5+3.1,old,1.); leaf(lv,lb,mat2(.28,.96,-.96,.28)*p*16.+7.7,old,1.); leaf(lv,lb,mat2(-.5,.87,-.87,-.5)*p*12.+1.9,old,.9); lc=mix(lc,lv,dl); bump.xz+=lb*dl*.25*lf; }
    c=mix(c,lc,lf); gloss=mix(gloss,.12+.18*old,lf); earth=max(earth,lf*.5); }
  // gravel
  if(grav>.01){ float g=smoothstep(.25,.55,grav+e2*.5+(fine-.5)*.15);
    float loose_=smoothstep(.015,.05,rock)*(1.-smoothstep(.3,.5,rock))*(1.-smoothstep(.93,.985,vN.y)), hh=0., sk=.5, sm=.5; if(loose_>.01){ hh=(abs(vN.x)>abs(vN.z)?p.y:p.x); sk=texture2D(uNoise,vec2(hh*.021+(n2.g-.5)*.05,vW.y*.0045)).r; sm=texture2D(uNoise,vec2(hh*.071+(n2.r-.5)*.06,vW.y*.013)+.4).g;
      g=mix(g,smoothstep(.3,.95,grav*1.25+(sk-.5)*1.3+(sm-.5)*.9+(n2.b-.5)*.7+(fine-.5)*.3),loose_); }   /* its edges run out down the slope in streaks, with turf between them */
    vec3 gc=vec3(.2,.18,.15)*(.7+.6*n2.r); if(D<90.){ float k=1.-smoothstep(35.,90.,D); vec2 wp=p+(n3.rg-.5)*.16; vec4 s=stones(wp*10.+(n3.b-.5)*.35), t=stones(wp*2.9+3.+(n3.b-.5)*.3); float rs=(.3+.2*fract(s.y*7.7)), ds=length(s.zw)/rs, rt=.2+.26*fract(t.y*9.3), dt=length(t.zw*vec2(1.,1.25))/rt; float small=smoothstep(1.1,.8,ds)*smoothstep(.0,.1,s.x), large=step(.45,t.y)*smoothstep(1.06,.94,dt);
      vec3 grit=mix(vec3(.12,.1,.075),vec3(.2,.17,.125),n3.b)*(.7+.6*n3.g), sc=mix(vec3(.27,.245,.205),vec3(.11,.108,.105),fract(s.y*5.3))*(.8+.4*n3.b), tc=mix(vec3(.25,.23,.19),vec3(.125,.122,.115),fract(t.y*4.1))*(.65+.45*n3.g+.3*n3.b); gc=mix(gc,mix(mix(grit*.75,sc*(1.-.35*ds*ds),small),tc*(1.-.3*dt*dt*dt),large),k); bump.xz+=k*g*mix(s.zw*small*1.5,t.zw*large*2.2,large); } vec3 fr=mix(vec3(.1,.097,.09),vec3(.155,.149,.136),n1.r)*(.62+.9*n2.r*(.6+.8*n3.g)); fr=mix(fr,c,.55*smoothstep(.45,.6,n2.g)); gc=mix(gc,mix(vec3(.085,.088,.066)*(.6+.8*n2.r),fr,smoothstep(.0,.06,rock)),smoothstep(60.,170.,D)*.9);
    if(loose_>.01){   /* scree: angular stone, sorted into runs down the slope */
      vec3 sc=mix(vec3(.085,.082,.077),vec3(.16,.154,.143),smoothstep(.32,.68,sk*.6+sm*.4))*(.72+.56*n2.r);
      float k=1.-smoothstep(28.,110.,D); if(k>0.){   /* close by, single stones of several sizes, each lying apart from the next on finer stuff */
        vec2 ps=mix(p,vec2(hh,vW.y*1.2),step(.5,smoothstep(.86,.68,vN.y)+(n3.b-.5)*.25))+(n3.rg-.5)*.12; vec3 q=vec3(.062,.06,.056)*(.55+.9*n3.g); vec2 tb=vec2(0);
        for(int i=0;i<3;i++){ float z=i==0?13.:i==1?6.1:2.3; vec4 s=stones(ps*z*(i==1?mat2(.8,.6,-.6,.8):mat2(1.))+float(i)*5.); float a=s.y*6.2832; vec2 u=mat2(cos(a),sin(a),-sin(a),cos(a))*s.zw; float R=(i==2?.16:.24)+.2*fract(s.y*7.7), d=max(abs(u.x)*.8+abs(u.y)*.75,max(abs(u.x),abs(u.y)*1.25))/R, on=smoothstep(1.06,.94,d)*step(i==2?.55:.12,fract(s.y*3.7)); q*=1.-.45*smoothstep(1.5,.9,length(u+vec2(.05,.07))/R)*(1.-on);
          q=mix(q,mix(vec3(.078,.077,.074),vec3(.175,.168,.155),fract(s.y*9.1))*(.7+.35*n3.b+.25*n3.g)*(1.-.25*d*d),on); tb=mix(tb,(vec2(fract(s.y*5.7),fract(s.y*3.3))-.5)*1.5+s.zw*step(.6,d)*1.2,on); }
        sc=mix(sc,q*(.95+.6*smoothstep(.32,.68,sk*.6+sm*.4)),k); bump.xz+=k*g*tb; }
      gc=mix(gc,sc,loose_); } c=mix(c,gc,g); earth=max(earth,g); }
  // rock in its beds
  if(rock>.01){ float r=smoothstep(.16,.5,rock+e2*.5+(fine-.5)*.15); vec3 vn0=normalize(vN), rn=normalize(mix(vn0,face,smoothstep(.12,.35,vn0.y-face.y)));   /* over the edge of a cliff a triangle hangs from level ground, whose slope is not its own */ bump+=r*(rn-vn0)*1.2; vec3 rn0=rn, rc=stone(vW,rn,mix(vec3(.08,.078,.075),vec3(.132,.127,.118),n1.r)); vec4 big=tri(vW*vec3(1.,2.1,1.),normalize(vN),.021); vec4 vast=texture2D(uNoise,mat2(.8,.6,-.6,.8)*p/431.+vW.y*.0013), wide=texture2D(uNoise,mat2(.28,.96,-.96,.28)*p/97.+vW.y*.006); big=mix(big,vec4(wide.r*.6+vast.g*.4,wide.g*.5+vast.r*.5,big.ba),.35+.45*smoothstep(120.,600.,D)); rc*=.66+.75*smoothstep(.3,.62,big.r)*(.7+.6*big.g); float sheer=1.-smoothstep(.4,.68,rn.y); if(sheer>.01){   /* a sheer face: beds of unequal thickness that come and go, long fractures that wander down it, and the facets it has broken into, which are known by the light on them and have no outlines */
      float ax=smoothstep(-.12,.12,abs(vN.x)-abs(vN.z)+(n2.g-.5)*.3), h=mix(p.x,p.y,step(.5,ax))+(n2.b-.5)*2.2, y=vW.y+dot(p,vec2(.055,-.034))+(n1.g-.5)*3., sf=1.-smoothstep(120.,420.,D);
      vec4 g0=texture2D(uNoise,vec2(h*.0083,y*.0121)+.31), g1=texture2D(uNoise,vec2(h*.031,y*.047)+.77); float yy=y*.031+(g0.g-.5)*.035+(g1.r-.5)*.012;
      float bd=texture2D(uNoise,vec2(yy,h*.0011)).r*.55+texture2D(uNoise,vec2(yy*3.7+.4,h*.0037)).g*.45, seen=smoothstep(.36,.64,g0.b); rc*=mix(1.,.72+.56*smoothstep(.3,.7,bd),sheer*(.35+.65*seen)*(1.-.6*smoothstep(250.,1100.,D)));
      if(sf>.01){ float a1=texture2D(uNoise,vec2(h*.019+(g1.g-.5)*.05,y*.0052+.2)).g, a2=texture2D(uNoise,vec2(h*.043+y*.012+(g1.r-.5)*.04,y*.017+.6)).r, w=.006+D*.00006; float cr=(1.-smoothstep(w*.4,w*2.2,abs(a1-.5)))*smoothstep(.4,.62,g0.r)+.6*(1.-smoothstep(w*.4,w*2.,abs(a2-.52)))*smoothstep(.5,.68,g1.b);
        vec2 q=vec2(h,y*.8)+(g1.rg-.5)*3.4; vec4 s=stones(q*.23+3.), t=stones(q*mat2(.8,.6,-.6,.8)*.71); vec3 along=normalize(vec3(-rn.z,0.,rn.x)+1e-4); vec2 k=vec2(fract(s.y*17.3),fract(s.y*7.9))-.5, k2=vec2(fract(t.y*13.7),fract(t.y*5.3))-.5;
        bump+=sheer*sf*(along*(k.x*.75+k2.x*.5*mid)+vec3(0.,k.y*.6+k2.y*.45*mid,0.)); rc*=mix(1.,(1.-.5*min(cr,1.))*(.88+.24*s.y)*(.92+.16*t.y),sheer*sf); } }
    rc=mix(rc,c*.8,smoothstep(.5,.62,big.g*.6+n2.g*.4)*smoothstep(.5,.85,vN.y)*(1.-smoothstep(.85,.97,wet)));   /* no turf on rock that lies under water */ c=mix(c,rc,r); bump+=r*mid*((rn-rn0)*1.1+vec3(big.r-.5,0.,big.g-.5)*1.2); earth=max(earth,r*.6); gloss=mix(gloss,.2,r); }
  if(near>0.){ float l=.18+.4*earth; vec2 q=p/2.+.7; float e=1./256.; vec2 g=vec2(texture2D(uNoise,q+vec2(e,0)).b-n3.b,texture2D(uNoise,q+vec2(0,e)).b-n3.b)*2.5; bump.xz-=g*l*near; }
  if(mid>0.){ vec2 q=p/16.+.31; float e=1./256., m=texture2D(uNoise,q).r; bump.xz-=vec2(texture2D(uNoise,q+vec2(e,0)).r-m,texture2D(uNoise,q+vec2(0,e)).r-m)*3.2*mid*(.35+rough*.3+moor*.5); }
  N=normalize(N+bump*.8);
  // rain: wet ground is darker, hollows fill, water runs down the paths and gullies
  float soak=max(uWet,smoothstep(.62,.9,wet)*.55); c*=mix(1.,mix(.72,.5,earth),soak); gloss=mix(gloss,.42,soak*(.35+.65*earth));
  float flat_=smoothstep(.93,.985,vN.y), low=smoothstep(.6-.26*uPuddle,.52-.26*uPuddle,n2.r*.75+fine*.12+.12), pud=uPuddle*low*flat_*clamp(pa*1.2+b*.8+smoothstep(.72,.92,wet)*.5*(1.-wood),0.,1.)*(1.-smoothstep(120.,300.,D));
  float run=0.; if(uRunoff>.01&&near>0.){ vec2 dn=vN.xz/(length(vN.xz)+1e-4); float s=uTime*.4, t0=fract(s), t1=fract(s+.5); vec2 p0=p-dn*t0*1.6, p1=p-dn*t1*1.6+7.3; float a0=smoothstep(.5,.62,texture2D(uNoise,vec2(p0.x+p0.y,p0.x-p0.y)/23.).b), a1=smoothstep(.5,.62,texture2D(uNoise,vec2(p1.x+p1.y,p1.x-p1.y)/23.).b); run=uRunoff*max(pa,b)*(1.-flat_)*(a0*(1.-abs(2.*t0-1.))+a1*(1.-abs(2.*t1-1.)))*near; }
  /* runoff runs downhill: two staggered phases each carry the pattern down the slope and fade out before they jump back */
  pud=max(pud,run*.6);
  vec3 R=c; if(pud>.01){ N=normalize(mix(N,mix(normalize(vN),vec3(0,1,0),flat_),pud*.95)); if(uRain>.02&&D<30.){ vec2 q=p*3.5, i=floor(q); vec2 h=h22(mod(i,512.)+floor(uTime*1.7+h12(i))*3.1); float t=fract(uTime*1.7+h12(i)), r=length(q-i-.3-.4*h), w=sin((r-t*.45)*42.)*exp(-abs(r-t*.45)*16.)*(1.-t)*step(h.x,uRain); N.xz+=normalize(q-i-.3-.4*h+1e-4)*w*.35*pud; N=normalize(N); } c=mix(c,c*.42,pud); gloss=mix(gloss,.97,pud); }
  // hoar frost on the turf, and snow where the ground is flat enough to hold it, thinner under trees and on bare rock faces
  if(uSnow.z>.01){ float f=uSnow.z*(1.-wood*.7)*(1.-earth*.5)*smoothstep(.3,.6,n3.g*.5+n2.r*.5+uSnow.z*.4); c=mix(c,vec3(.5,.54,.58)*(.85+.3*fine),f*.75); }
  if(uDamp.x>.01){ float d=uDamp.x*(1.-earth*.8)*(1.-wood*.6)*(1.-he*.4); c=mix(c,c*.8+vec3(.035,.045,.055),d*.7); gloss=mix(gloss,.34,d*.6); }   /* dew: a grey sheen over the turf */
  if(uSnow.x>.01){ float s=snowOn(vW,vN.y*1.1-.12)*(1.-wood*.45*(1.-canopy)); s*=1.-smoothstep(.0,.5,pud)*.7; c=mix(c,SNOW*(.88+.12*fine+.08*(n2.r-.5)),s); N=normalize(mix(N,normalize(vN+vec3(n3.r-.5,0.,n3.g-.5)*.08),s)); gloss=mix(gloss,.25,s); pud*=1.-s; }
  float sh=shadowAt(vW,N)*cloudShade(vW), nl=max(dot(N,uSun),0.); ao*=1.-.25*wood*mid; vec3 o=c*(uSunCol*nl*sh+ambient(N)*skyLight(vW)*ao);
  vec3 H=normalize(V+uSun); float fr=.03+.97*pow(1.-max(dot(N,V),0.),5.), sp=pow(max(dot(N,H),0.),mix(6.,700.,gloss*gloss)); o+=uSunCol*sh*sp*gloss*gloss*mix(.12,5.,pud)*fr*8.*step(0.,uSun.y); o+=skyAt(glint(reflect(-V,N),max(sh,pud)),mix(7.,1.,gloss))*fr*gloss*gloss*ao*.9;
  /* far off the ground is too coarse to hold a stream's channel, and hides the water in it: there the bed itself is drawn as water */
  float far=stream*(1.-max(uDry,smoothstep(-1.2,-2.4,uLevel)))*smoothstep(150.,450.,D); if(far>.01){ vec3 W=normalize(mix(vec3(0,1,0),normalize(vN),smoothstep(.96,.86,vN.y))+vec3((n2.r-.5)*.12,0.,(n2.g-.5)*.12)); float F=.02+.98*pow(1.-max(dot(W,V),0.),5.); vec3 w=vec3(.022,.034,.024)*(uSunCol*sh*max(uSun.y,0.)*.35+skyAt(vec3(0,1,0),8.)); o=mix(o,mix(w,skyAt(reflect(-V,W),3.),F),far); }
  gl_FragColor=vec4(air(o,vW),0.);   // a nought kept with the colour marks the ground itself, for the shade in corners
}
#endif`;

/* ---------- grass ----------
   The heights and cover of the pieces near the eye are kept in one float texture of 8 by 8 places. A patch of grass is one
   mesh of blades 8 m square, set down again and again; each blade finds its ground in the texture. */
const SLOTS = 8, SP = 66, ATL = SLOTS * SP;
const GVS = /* glsl */`
attribute vec4 blade; attribute vec3 vert; attribute vec4 patch_; attribute vec2 slot; uniform sampler2D uField; uniform vec3 uLayer; uniform highp sampler2DShadow uShSky; uniform mat4 uSkyM; centroid varying vec3 vW,vN,vC; centroid varying float vT,vG;
` + NOISEWIND() + GRASSCOL + /* glsl */`
vec4 field(vec2 g){ vec2 i=floor(g), f=g-i; ivec2 o=ivec2(slot*${SP}.)+ivec2(i); ivec2 m=ivec2(slot*${SP}.)+64; vec4 a=texelFetch(uField,min(o,m),0),b=texelFetch(uField,min(o+ivec2(1,0),m),0),c=texelFetch(uField,min(o+ivec2(0,1),m),0),d=texelFetch(uField,min(o+ivec2(1),m),0);
  return f.x+f.y<1.?a+(b-a)*f.x+(c-a)*f.y:d+(c-d)*(1.-f.x)+(b-d)*(1.-f.y); }   // on the ground's own triangles
void main(){
  vec2 p=patch_.xy+blade.xy, g=(p-patch_.zw)/PIECE; vec4 f=field(clamp(g,0.,63.999)); float dx=field(clamp(g+vec2(1.,0.),0.,63.99)).x-f.x, dz=field(clamp(g+vec2(0.,1.),0.,63.99)).x-f.x; vec3 n=normalize(vec3(-dx,PIECE,-dz)); if(g.x>62.9||g.y>62.9) n=normalize(vec3(0,1,0));
  float d=distance(vec3(p.x,f.x,p.y),uCam), k=1.-smoothstep(uLayer.x*(.55+.4*blade.z),uLayer.x*(.62+.4*blade.z),d), r=blade.z, tall=texture2D(uNoise,p/32.).r, tuft=texture2D(uNoise,p/4.).g;
  float cover=smoothstep(r*.8,r*.8+.15,f.y), moor=f.z, H=(.1+.26*smoothstep(.3,.75,tall)+.16*tuft*moor+.1*f.w)*(.55+.75*fract(r*17.3))*k*cover*uLayer.z; float seed=step(.93,fract(r*91.7))*smoothstep(.5,.7,tall); H*=1.+.7*seed*(1.-uSeason.x-uSeason.z-uSeason.y*.6); H*=1.-.25*uSeason.x-.15*uSeason.y-.35*uSeason.z; H*=1.-smoothstep(.15,.7,uSnow.x)*.85; float lv=uSeason.y+uSeason.z; if(lv>0.&&H>0.){ vec3 q=(uSkyM*vec4(p.x,f.x+3.,p.y,1.)).xyz; float v=texture(uShSky,vec3(q.xy+vec2(2.5/220.,0.),q.z))+texture(uShSky,vec3(q.xy+vec2(-1.25,2.17)/220.,q.z))+texture(uShSky,vec3(q.xy-vec2(1.25,2.17)/220.,q.z)); H*=1.-.85*lv*smoothstep(.1,.6,1.-v/3.)*(1.-smoothstep(80.,100.,d)); }   /* under the trees the fallen leaves bury the grass */
  float a=blade.w, t=vert.y; vec2 dir=vec2(cos(a),sin(a)); float calm=1.; if(d<100.){ vec3 q0=(uSkyM*vec4(p.x,f.x+3.,p.y,1.)).xyz; calm=mix(mix(.15,1.,texture(uShSky,q0)),1.,smoothstep(80.,100.,d)); }   /* under trees the air is still */
  float gu=front(p); // the blade leans along an arc and keeps its length, pressed by rolling gusts, after Horizon Grass by SuddleMercury (MIT, licenses/horizon-grass-MIT.txt)
  float sw=sin(dot(p,uWind.xy)*.32-uTime*2.4+r*2.)*.5+.5, fl=sin(uTime*7.+r*40.+dot(p,vec2(1.7,1.3))); vec2 bend=dir*(.3+.45*fract(r*53.1))+(uWind.xy*uWind.z*(.1+.28*sw+1.05*gu)+vec2(-dir.y,dir.x)*fl*uWind.z*.07)*calm; vec2 av=p-uCam.xz; float press=exp(-dot(av,av)*3.2)*step(uCam.y-f.x,2.4); bend+=av/(length(av)+.05)*press*1.9; float lean=clamp(length(bend),.001,1.45); vec2 bd=normalize(bend+1e-4); float wd=uLayer.y*(1.-.45*moor)*(1.+.25*seed)*step(.002,H);
  vec3 q=vec3(p.x,f.x-.015,p.y); q.xz+=bd*H*(1.-cos(lean*t))/lean; q.y+=H*sin(lean*t)/lean; vec2 side=vec2(-dir.y,dir.x); vec3 vv=normalize(uCam-q); float turn=abs(dot(normalize(vec2(vv.x,vv.z)),side)); q.xz+=side*vert.x*wd*(1.+.6*turn*step(6.,d));
  vec3 bn=normalize(vec3(dir.x,.35,dir.y)*sign(dot(dir,vv.xz)+.001)); vN=normalize(mix(n,bn,.32*(1.-smoothstep(10.,45.,d)))+vec3(0,.25,0)); vW=q; vT=t; vG=gu*min(uWind.z,1.);
  vec3 c=grassCol(p,clamp(.2+f.w*.95,0.,1.),moor,0.); c*=.8+.5*fract(r*7.7); c=mix(c,vec3(.33,.29,.15),seed*smoothstep(.55,.9,t)); c=mix(c,vec3(.3,.26,.12),step(.86,fract(r*37.))*.6); c=mix(c,vec3(.55,.58,.62),uSnow.z*.6*smoothstep(.3,1.,t)); c=mix(c,c*.78+vec3(.045,.055,.065),uDamp.x*.6*smoothstep(.2,1.,t)); c=mix(c,vec3(.82,.84,.88),smoothstep(.2,.8,uSnow.x)*t*t*.6); vC=c*mix(mix(.34,1.,smoothstep(15.,70.,d)),1.22,t); gl_Position=projectionMatrix*viewMatrix*vec4(q,1.);
}`;
function NOISEWIND() { return 'uniform sampler2D uNoise; uniform float uTime; uniform vec3 uCam;\n' + SEASON + WIND; }
const GFS = /* glsl */`
centroid varying vec3 vW,vN,vC; centroid varying float vT,vG;
` + LIGHT + /* glsl */`
void main(){ vec3 N=normalize(vN), V=normalize(uCam-vW); float s=shadowAt(vW,vec3(0,1,0))*cloudShade(vW), nl=max(dot(N,uSun),0.), back=pow(max(dot(-V,uSun),0.),4.)*vT; vec3 c=vC*mix(1.,.78,uWet); vec3 o=c*(uSunCol*s*(nl*.9+.1+back*1.1*vec3(1.1,1.2,.5))+ambient(N)*skyLight(vW)*mix(.55,1.,vT)); vec3 H=normalize(V+uSun); o+=uSunCol*s*pow(max(dot(N,H),0.),24.)*(.018+.09*uWet)*vT; o+=c*vG*vT*vT*(uSunCol*s*.22+.1*skyAt(vec3(0,1,0),8.));
  // dew: the wet blades take the sky's light, and drops on them catch the sun, most of all when one looks towards it
  if(uDamp.x>.01){ float fr=pow(1.-abs(dot(N,V)),3.); o+=skyAt(reflect(-V,N),4.)*uDamp.x*(.05+.25*fr)*vT; float g=fract(sin(dot(floor(vW*vec3(70.,55.,70.)),vec3(12.99,78.23,37.71)))*43758.55), near=1.-smoothstep(6.,30.,distance(uCam,vW)); o+=uSunCol*s*step(1.-.07*uDamp.x,g)*(pow(max(dot(N,H),0.),6.)*.8+back*3.)*near*vT*smoothstep(.15,.9,dot(uSunCol,vec3(.33)))*2.5; }
  gl_FragColor=vec4(air(o,vW),1.); }`;

function bladeGeometry(n, joints, seed) {
  const per = joints * 2 + 1, b = new Float32Array(n * per * 4), v = new Float32Array(n * per * 3), idx = []; let s = seed; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < n; i++) {
    const g = [R() * 8, R() * 8, R(), R() * 6.2832]; for (let k = 0; k < per; k++) { const o = i * per + k; b.set(g, o * 4); const t = k === per - 1 ? 1 : (k >> 1) / joints, w = k === per - 1 ? 0 : (k & 1 ? 1 : -1) * (1 - 0.55 * t * t); v.set([w, t, 0], o * 3); }
    for (let k = 0; k < joints - 1; k++) { const o = i * per + k * 2; idx.push(o, o + 1, o + 2, o + 2, o + 1, o + 3); } const o = i * per + (joints - 1) * 2; idx.push(o, o + 1, o + 2);
  }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('blade', new THREE.BufferAttribute(b, 4)); g.setAttribute('vert', new THREE.BufferAttribute(v, 3)); g.setIndex(idx); return g;
}

/* What the hills hide. For each bearing, the steepest slope met out to each ring; anything whose top lies below it cannot
   be seen. The method is that of Horizon Grass by SuddleMercury, https://github.com/SuddleMercury/horizon-grass (MIT). */
class Horizon {
  constructor() { this.A = 144; this.R = 30; this.max = 2600; this.h = new Float32Array(this.A * this.R).fill(-1e3); this.x = 1e9; this.y = this.z = 0; }
  compute(g, x, y, z) {
    if (Math.hypot(x - this.x, y - this.y, z - this.z) < 3 && !g.missing && this.full) return; this.x = x; this.y = y; this.z = z; this.full = !g.missing; const { A, R, h, max } = this;
    for (let a = 0; a < A; a++) { const t = (a + 0.5) / A * 6.28318, dx = Math.cos(t), dz = Math.sin(t); let m = -1e3, r = 3, k = 0; while (k < R) { while (k < R && max * (k / R) ** 2 <= r) h[k++ * A + a] = m; const e = g.heightAt(x + dx * r, z + dz * r); if (e !== null) m = Math.max(m, (e - 1.5 - y) / r); r += 3 + r * 0.06; } }
  }
  hides(x0, z0, s, top) {                                 // a square of ground with side s, nothing on it higher than top
    const { A, R, h, max } = this, cx = x0 + s / 2 - this.x, cz = z0 + s / 2 - this.z, d = Math.hypot(cx, cz), r = s * 0.71, near = d - r; if (near < 25) return false; const k = Math.min(R - 1, Math.floor(Math.sqrt(near * 0.97 / max) * R)), sl = (top - this.y) / (top > this.y ? near : d + r) + 0.004, az = Math.atan2(cz, cx) / 6.28318, w = Math.asin(Math.min(1, r / d)) / 6.28318; for (let a = Math.floor((az - w) * A) - 1; a <= Math.floor((az + w) * A) + 1; a++) if (sl >= h[k * A + ((a % A) + A) % A]) return false; return true;
  }
}
export class Ground {
  constructor(scene, shadowScene, pool) {
    this.scene = scene; this.shadowScene = shadowScene; this.pool = pool; this.shared = sharedGeometry(); this.pieces = new Map(); this.shown = new Set(); this.eye = { value: new THREE.Vector3() }; this.ox = this.oz = 0; this.detail = 1;
    this.free = Array.from({ length: SLOTS * SLOTS }, (_, i) => SLOTS * SLOTS - 1 - i); this.data = new Float32Array(ATL * ATL * 4); this.field = new THREE.DataTexture(this.data, ATL, ATL, THREE.RGBAFormat, THREE.FloatType); this.field.needsUpdate = true; this.upload = [];
    this.layers = [[30 * 64, 1, [98, 0.028, 1.12]], [62 * 64, 2, [44, 0.0105, 1]], [270 * 64, 3, [17, 0.0052, 0.92]], [122 * 64, 3, [9.5, 0.0046, 0.88]]].map(([n, j, l], i) => {
      const g = bladeGeometry(n, j, 77 + i * 31), cap = [760, 180, 40, 20][i]; g.setAttribute('patch_', new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('slot', new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2).setUsage(THREE.DynamicDrawUsage)); g.instanceCount = 0;
      const m = material({ vs: GVS.replaceAll('PIECE', '.5'), fs: GFS, uniforms: { uField: { value: this.field }, uLayer: { value: new THREE.Vector3(...l) } }, side: THREE.DoubleSide, depth: false }); const me = new THREE.Mesh(g, m.main); me.frustumCulled = false; scene.add(me); return { me, reach: l[0], cap, n, per: (j - 1) * 6 + 3 };
    });
    this.horizon = new Horizon(); this.tmp = new THREE.Vector3(); this.fr = new THREE.Frustum(); this.box = new THREE.Box3(); this.pm = new THREE.Matrix4();
  }
  key(l, i, j) { return (l * 2097152 + i + 1048576) * 2097152 + j + 1048576; }   // a number, which is found in a map far faster than text
  reach(l) { return (MIN << l) * REACH * this.detail; }
  request(l, i, j, pri) {
    const k = this.key(l, i, j); let p = this.pieces.get(k); if (p) { p.used = this.tick; if (!p.ready && p.job) p.job.pri = pri; return p; }
    const s = MIN << l; p = { k, l, i, j, s, x: i * s, z: j * s, used: this.tick, ready: false }; this.pieces.set(k, p);
    p.job = this.pool.run({ t: 'ground', x: p.x, z: p.z, size: s }, l > 4 ? [p.x + 1, p.z + 1, p.x + s - 1, p.z + s - 1] : [p.x - 220, p.z - 220, p.x + s + 220, p.z + s + 220], pri); p.job.then(r => { if (p.dead || !r) return; this.build(p, r); }); return p;
  }
  build(p, r) {
    const g = new THREE.BufferGeometry(); g.setAttribute('grid', this.shared.grid); g.setIndex(this.shared.index); g.setAttribute('y', new THREE.BufferAttribute(r.y, 2)); g.setAttribute('slope', new THREE.BufferAttribute(r.n, 4, true));
    const ib = new THREE.InterleavedBuffer(r.m, 8); g.setAttribute('m1', new THREE.InterleavedBufferAttribute(ib, 4, 0, true)); g.setAttribute('m2', new THREE.InterleavedBufferAttribute(ib, 4, 4, true)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Math.hypot(p.s * 0.7072, (r.hi - r.lo) / 2 + 1));
    const u = { uPiece: { value: new THREE.Vector4(0, 0, p.s / Q, this.reach(p.l)) }, uEye: this.eye }, m = material({ vs: VS, fs: FS, uniforms: u }); p.u = u; p.lo = r.lo; p.hi = r.hi; p.y = r.y; p.g = g;
    p.mesh = new THREE.Mesh(g, m.main); p.sh = new THREE.Mesh(g, m.shadow); p.mesh.visible = false; p.sh.userData.on = false; p.sh.userData.cascade = c => c === 3 ? p.l >= 2 : c === 2 ? p.l >= 1 || this.shown.has(p) : p.l <= 2; for (const q of [p.mesh, p.sh]) { q.matrixAutoUpdate = false; } this.scene.add(p.mesh); this.shadowScene.add(p.sh); p.grass = r.grass; p.ready = true; this.place(p);
  }
  place(p) { p.u.uPiece.value.x = p.x - this.ox; p.u.uPiece.value.y = p.z - this.oz; p.g.boundingSphere.center.set(p.x - this.ox + p.s / 2, (p.lo + p.hi) / 2, p.z - this.oz + p.s / 2); }
  setOrigin(ox, oz) { this.ox = ox; this.oz = oz; for (const p of this.pieces.values()) if (p.ready) this.place(p); }
  drop(p) { p.dead = true; this.pieces.delete(p.k); if (p.job) p.job.cancelled = true; if (p.ready) { this.scene.remove(p.mesh); this.shadowScene.remove(p.sh); p.g.dispose(); p.mesh.material.dispose(); p.sh.material.dispose(); } if (p.slot !== undefined) this.free.push(p.slot); }
  update(x, y, z, far) {                                  // chooses the pieces to draw; a piece gives way to its quarters only once all four are ready
    this.tick = (this.tick || 0) + 1; this.eye.value.set(x - this.ox, y, z - this.oz); const show = new Set(), top = LEVELS - 1, S = MIN << top; this.missing = 0;
    const dist = (px, pz, s, p) => { const dx = Math.max(px - x, 0, x - px - s), dz = Math.max(pz - z, 0, z - pz - s), dy = p && p.ready ? Math.max(p.lo - y, 0, y - p.hi) : 0; return Math.hypot(dx, dz, dy); };
    const visit = (l, i, j) => {
      const s = MIN << l, d = dist(i * s, j * s, s, this.pieces.get(this.key(l, i, j))), p = this.request(l, i, j, d / s + l * 0.02);
      if (l && d < this.reach(l - 1)) { const q = [0, 1, 2, 3].map(e => { const a = i * 2 + (e & 1), b = j * 2 + (e >> 1); return this.request(l - 1, a, b, dist(a * s / 2, b * s / 2, s / 2) / s); }); if (q.every(e => e.ready)) { for (const e of q) visit(l - 1, e.i, e.j); return; } this.missing++; }
      if (p.ready) show.add(p); else this.missing++;
    };
    for (let j = Math.floor((z - far) / S); j <= Math.floor((z + far) / S); j++) for (let i = Math.floor((x - far) / S); i <= Math.floor((x + far) / S); i++) if (dist(i * S, j * S, S) < far) visit(top, i, j);
    for (const p of this.shown) if (!show.has(p) && p.ready) { p.mesh.visible = false; p.sh.userData.on = false; } this.horizon.compute(this, x, y, z); for (const p of show) { p.mesh.visible = !(p.s >= 64 && this.horizon.hides(p.x, p.z, p.s, p.hi)); p.sh.userData.on = true; } this.shown = show;
    for (const p of this.pieces.values()) if (this.tick - p.used > 240) this.drop(p); else if (p.slot !== undefined && !show.has(p)) { this.free.push(p.slot); p.slot = undefined; }
    for (const p of show) if (p.l === 0 && p.slot === undefined && this.free.length && dist(p.x, p.z, p.s, p) < 100) { p.slot = this.free.pop(); const sx = (p.slot % SLOTS) * SP, sy = Math.floor(p.slot / SLOTS) * SP; for (let j = 0; j < 65; j++) this.data.set(p.grass.subarray(j * 260, j * 260 + 260), ((sy + j) * ATL + sx) * 4); this.upload.push([sx, sy]); }
    if (this.upload.length) { this.field.needsUpdate = true; this.upload.length = 0; }
  }
  thin(k) { for (const l of this.layers) l.me.geometry.setDrawRange(0, Math.max(1, Math.round(l.n * k)) * l.per); }   // the blades are in no order, so the first of them are a fair share
  grass(camera, on = true) {
    this.fr.setFromProjectionMatrix(this.pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); const n = [0, 0, 0, 0], e = this.eye.value;
    if (on) for (const p of this.shown) if (p.l === 0 && p.slot !== undefined) for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) {
      const x = p.x - this.ox + a * 8, z = p.z - this.oz + b * 8, d = Math.hypot(Math.max(x - e.x, 0, e.x - x - 8), Math.max(z - e.z, 0, e.z - z - 8), Math.max(0, e.y - p.hi)); if (d > 98) continue; this.box.min.set(x - 1, p.lo, z - 1); this.box.max.set(x + 9, p.hi + 1, z + 9); if (!this.fr.intersectsBox(this.box) || this.horizon.hides(x + this.ox, z + this.oz, 8, p.hi + 0.6)) continue;
      this.layers.forEach((l, i) => { if (d > l.reach || n[i] >= l.cap) return; const g = l.me.geometry; g.attributes.patch_.array.set([x, z, p.x - this.ox, p.z - this.oz], n[i] * 4); g.attributes.slot.array.set([p.slot % SLOTS, Math.floor(p.slot / SLOTS)], n[i] * 2); n[i]++; });
    }
    this.layers.forEach((l, i) => { const g = l.me.geometry; g.instanceCount = n[i]; l.me.visible = n[i] > 0; if (n[i]) { g.attributes.patch_.needsUpdate = g.attributes.slot.needsUpdate = true; } });
  }
  heightAt(x, z) {                                        // on the finest piece held, along its triangles
    for (let l = 0; l < LEVELS; l++) { const s = MIN << l, p = this.pieces.get(this.key(l, Math.floor(x / s), Math.floor(z / s))); if (!p || !p.ready) continue; const u = Math.min((x - p.x) / s * Q, 63.9999), v = Math.min((z - p.z) / s * Q, 63.9999), i = u | 0, j = v | 0, a = u - i, b = v - j, y = p.y, o = (j * 65 + i) * 2; return a + b < 1 ? y[o] + (y[o + 2] - y[o]) * a + (y[o + 130] - y[o]) * b : y[o + 132] + (y[o + 130] - y[o + 132]) * (1 - a) + (y[o + 2] - y[o + 132]) * (1 - b); }
    return null;
  }
  coverAt(x, z) { for (let l = 0; l < 3; l++) { const s = MIN << l, p = this.pieces.get(this.key(l, Math.floor(x / s), Math.floor(z / s))); if (p && p.ready) { const i = Math.round((x - p.x) / s * Q), j = Math.round((z - p.z) / s * Q), m = p.g.attributes.m1.data.array, o = (j * 65 + i) * 8; return { wood: m[o] / 255, moor: m[o + 1] / 255, rock: m[o + 2] / 255, wet: m[o + 3] / 255, path: m[o + 4] / 255, gravel: m[o + 5] / 255 }; } } return null; }
}
