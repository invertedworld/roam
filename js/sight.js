/* Which of a list of points can be seen from the eye. The points are put to the graphics processor, which compares each with
   the depth of the picture just drawn about its place on the screen, and the answer is fetched a frame or two later, so
   that nothing waits for it. One question is asked at a time.

   ask(P, n, tag): P holds four numbers for each of the n points: its place on the screen, 0 to 1 from the left and from the
   bottom, its distance along the line of sight in metres, and 1 if it is on the screen, else 0. answer() gives null, or
   { tag, seen } once it is there, seen holding 1 for each point in view and 0 for each that something stands in front of. */
import * as THREE from 'three';
import { Pass } from './gfx.js';
const W = 128, H = 64;
export const MOST = W * H;
export class Sight {
  constructor(renderer, nf) {
    this.r = renderer; this.data = new Float32Array(W * H * 4); this.tex = new THREE.DataTexture(this.data, W, H, THREE.RGBAFormat, THREE.FloatType); this.out = new Uint8Array(W * H * 4); this.asked = null;
    this.rt = new THREE.WebGLRenderTarget(W, H, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    /* a point is hidden when most of nine places about it lie nearer than it does, by more than a little */
    this.pass = new Pass('uniform sampler2D uPts,uDepth; uniform vec2 uNF; void main(){ vec4 p=texelFetch(uPts,ivec2(gl_FragCoord.xy),0); if(p.w<.5){ gl_FragColor=vec4(1.); return; } vec2 e=2./vec2(textureSize(uDepth,0)); float n=0.; for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ float z=textureLod(uDepth,p.xy+vec2(i,j)*e,0.).x, d=uNF.x*uNF.y/(uNF.y-z*(uNF.y-uNF.x)); n+=step(p.z*.985-.12,d); } gl_FragColor=vec4(step(4.5,n)); }', { uPts: { value: this.tex }, uDepth: { value: null }, uNF: nf });
  }
  get free() { return !this.asked; }
  ask(P, n, tag, depth) {
    if (this.asked) return; const r = this.r, gl = r.getContext(), rows = Math.max(1, Math.ceil(n / W)); this.data.set(P.subarray(0, n * 4)); this.tex.needsUpdate = true; this.pass.u.uDepth.value = depth; this.pass.render(r, this.rt); r.setRenderTarget(this.rt);
    this.buf ||= gl.createBuffer(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.buf); gl.bufferData(gl.PIXEL_PACK_BUFFER, W * rows * 4, gl.STREAM_READ); gl.readPixels(0, 0, W, rows, gl.RGBA, gl.UNSIGNED_BYTE, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); r.setRenderTarget(null);
    this.asked = { n, rows, tag, sync: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), age: 0 }; gl.flush();
  }
  answer() {
    const a = this.asked; if (!a) return null; const gl = this.r.getContext(), s = gl.clientWaitSync(a.sync, 0, 0); if (s === gl.TIMEOUT_EXPIRED && ++a.age < 600) return null;
    gl.deleteSync(a.sync); this.asked = null; if (s !== gl.ALREADY_SIGNALED && s !== gl.CONDITION_SATISFIED) return null;
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, this.buf); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, this.out, 0, W * a.rows * 4); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    const seen = new Uint8Array(a.n); for (let i = 0; i < a.n; i++) seen[i] = this.out[i * 4] > 127 ? 1 : 0; return { tag: a.tag, seen };
  }
}
