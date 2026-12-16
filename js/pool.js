/* The workers, and the tiles of land they share. A job names the ground it needs; it waits until the tiles under that
   ground have been made and given to every worker. The job of the lowest priority number goes first. */
import { TILE } from './landform.js';
export class Pool {
  constructor(n, seed) { this.w = Array.from({ length: n }, () => { const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); w.busy = 0; w.onmessage = e => this.done(w, e.data); w.onerror = e => console.error('worker', e.message, e.filename, e.lineno); w.postMessage({ t: 'seed', seed }); return w; }); this.jobs = []; this.wait = new Map(); this.id = 1; this.tiles = new Map(); this.made = 0; this.ran = 0; }
  run(m, region, pri = 1) { let ok; const p = new Promise(r => ok = r); p.m = m; p.ok = ok; p.region = region; p.pri = pri; p.cancelled = false; this.jobs.push(p); this.kick ||= setTimeout(() => { this.kick = 0; this.pump(); }, 0); return p; }
  need(r) { const out = []; for (let j = Math.floor(r[1] / TILE); j <= Math.floor(r[3] / TILE); j++) for (let i = Math.floor(r[0] / TILE); i <= Math.floor(r[2] / TILE); i++) { const k = i + ',' + j, t = this.tiles.get(k); if (t) t.used = performance.now(); if (!t || !t.ready) out.push([k, i, j]); } return out; }
  pump() {
    const idle = this.w.filter(w => w.busy < 1); if (!idle.length) return; this.jobs = this.jobs.filter(j => !j.cancelled); this.jobs.sort((a, b) => a.pri - b.pri); const keep = [];
    for (const j of this.jobs) { if (!idle.length) { keep.push(j); continue; } const miss = this.need(j.region); if (!miss.length) { this.send(idle.pop(), j); continue; } keep.push(j); for (const [k, i, q] of miss) { if (this.tiles.has(k) || !idle.length) continue; this.tiles.set(k, { ready: false, used: performance.now() }); const p = { m: { t: 'tile', tx: i, tz: q }, ok: () => {}, key: k }; this.send(idle.pop(), p); } }
    this.jobs = keep;
  }
  send(w, j) { const id = this.id++; j.at = performance.now(); this.wait.set(id, j); w.busy++; w.postMessage({ ...j.m, id }); }
  done(w, { id, r }) {
    w.busy--; const j = this.wait.get(id); { const k = j.m.t + (j.m.size || ''), a = (this.spent ||= {})[k] ||= [0, 0]; a[0]++; a[1] += Math.round(performance.now() - j.at); } this.wait.delete(id); this.ran++;
    if (j.key) { this.made++; this.tiles.get(j.key).ready = true; for (const o of this.w) if (o !== w) o.postMessage({ t: 'addTile', tile: r }); if (this.tiles.size > 90) { const a = [...this.tiles].filter(e => e[1].ready).sort((a, b) => a[1].used - b[1].used).slice(0, 12); for (const [k] of a) { this.tiles.delete(k); for (const o of this.w) o.postMessage({ t: 'dropTile', key: k }); } } } else if (!j.cancelled) j.ok(r);
    this.pump();
  }
}
