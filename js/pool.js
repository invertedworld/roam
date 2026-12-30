/* The workers, and the tiles of land they share. A job names the ground it needs; it waits until the tiles under that
   ground have been made. The job of the lowest priority number goes first. A tile takes some 7 MB, so the page keeps the one
   full set, and a worker holds only those its last few jobs have called for: a job goes to the idle worker that has the most of its
   tiles, which is first given the rest. keep: the tiles a worker holds; all: the tiles the page holds. */
import { TILE } from './landform.js';
import { box, sectionsIn, addSection, dropSection } from './rail/route.js';
export class Pool {
  constructor(n, seed, { keep = 12, all = 90, renew = false, rail = false } = {}) { this.rail = rail; this.sections = new Map(); this.keep = keep; this.all = all; this.renew = renew; this.sent = 0; this.seed = seed; this.w = Array.from({ length: n }, () => this.worker()); this.jobs = []; this.wait = new Map(); this.id = 1; this.tiles = new Map(); this.made = 0; this.ran = 0; }
  worker() { const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); w.busy = 0; w.made = 0; w.has = new Map(); w.onmessage = e => this.done(w, e.data); w.onerror = e => console.error('worker', e.message, e.filename, e.lineno); w.postMessage({ t: 'seed', seed: this.seed }); for (const e of this.sections.values()) if (e.s) w.postMessage({ t: 'addSection', s: e.s }); return w; }
  /* Making a tile leaves a worker with some 200 MB that the browser is slow to clear away. With renew, when no more tiles are
     wanted, each worker that has made any gives its place to a new one, once that one answers. */
  retire(w) {
    w.made = 0; w.leaving = true; const n = w.heir = this.worker(), hear = n.onmessage, stern = n.onerror; n.onerror = () => { n.terminate(); w.leaving = false; }; n.postMessage({ t: 'none', id: 0 });
    n.onmessage = () => { n.onmessage = hear; n.onerror = stern; w.next = n; if (!w.busy) { this.swap(w); this.pump(); } };
  }
  swap(w) { this.w[this.w.indexOf(w)] = w.next; w.terminate(); }
  run(m, region, pri = 1) { let ok; const p = new Promise(r => ok = r); p.m = m; p.ok = ok; p.region = region; p.pri = pri; p.cancelled = false; this.jobs.push(p); this.kick ||= setTimeout(() => { this.kick = 0; this.pump(); }, 0); return p; }
  need(r) { const out = []; for (let j = Math.floor(r[1] / TILE); j <= Math.floor(r[3] / TILE); j++) for (let i = Math.floor(r[0] / TILE); i <= Math.floor(r[2] / TILE); i++) { const k = i + ',' + j, t = this.tiles.get(k); if (t) t.used = performance.now(); if (!t || !t.ready) out.push([k, i, j]); } return out; }
  /* With the railway, whatever is made of the ground waits until the sections of line that may cross it have been surveyed; a survey
     waits in its turn for the land under it. Every worker is given each section, as is the page. */
  survey(k, i, pri = 0) {
    const key = k + ':' + i; let e = this.sections.get(key); if (e) { e.used = performance.now(); return e; } const b = box(k, i); e = { s: null, used: performance.now() }; this.sections.set(key, e);
    e.done = this.run({ t: 'survey', k, i }, [b[0], b[1] - 210, b[2], b[3] + 210], pri); e.done.section = key; return e;
  }
  lacks(j) {
    if (!this.rail || j.section || j.m.t === 'none' || j.m.size > 2048) return false; const r = j.region; j.lines ||= sectionsIn(r[0] - 60, r[1] - 60, r[2] + 60, r[3] + 60); let miss = false; for (const [k, i] of j.lines) if (!this.survey(k, i, j.pri - 0.01).s) miss = true; return miss;
  }
  surveyed(key, s) {
    const e = this.sections.get(key); if (!e) return; e.s = s; addSection(s); for (const w of this.w) for (const o of [w, w.heir]) o?.postMessage({ t: 'addSection', s }); if (this.sections.size <= 90) return;
    for (const [q] of [...this.sections].filter(e => e[1].s).sort((a, b) => a[1].used - b[1].used).slice(0, 20)) { this.sections.delete(q); dropSection(q); for (const w of this.w) for (const o of [w, w.heir]) o?.postMessage({ t: 'dropSection', key: q }); }
  }
  pump() {
    if (this.rail) for (const j of [...this.jobs]) if (!j.cancelled) j.lack = this.lacks(j);
    const idle = this.w.filter(w => w.busy < 1); if (!idle.length) return; this.jobs = this.jobs.filter(j => !j.cancelled); this.jobs.sort((a, b) => a.pri - b.pri); const keep = [];
    // the tiles still to come; a large piece of ground is blended at its edges with the tiles beside its own, and waits for those that are on their way
    const want = new Set(); for (const j of this.jobs) for (const [k] of this.need(j.region)) want.add(k); for (const [k, t] of this.tiles) if (!t.ready) want.add(k);
    const early = j => want.size > 0 && j.m.size >= 1024 && this.around(j.region).some(k => want.has(k));
    // of the foremost jobs, those whose tiles an idle worker holds already are given out first, so that few tiles are sent about
    for (let q = 0, n = 0; q < this.jobs.length && n < 40 && idle.length; q++, n++) { const j = this.jobs[q]; if (j.lack || this.need(j.region).length || early(j)) continue; const keys = this.near(j.region), e = idle.findIndex(w => keys.every(k => w.has.has(k))); if (e < 0) continue; const w = idle.splice(e, 1)[0]; for (const k of keys) { w.has.delete(k); w.has.set(k, 1); } this.jobs.splice(q--, 1); this.send(w, j); }
    for (const j of this.jobs) { if (!idle.length || j.lack) { keep.push(j); continue; } const miss = this.need(j.region); if (!miss.length) { if (early(j)) keep.push(j); else this.send(this.pick(idle, j), j); continue; } keep.push(j); for (const [k, i, q] of miss) { if (this.tiles.has(k) || !idle.length) continue; this.tiles.set(k, { ready: false, used: performance.now() }); const p = { m: { t: 'tile', tx: i, tz: q }, ok: () => {}, key: k }; this.send(idle.pop(), p); } }
    this.jobs = keep;
  }
  // the tiles made so far that bear on a region: those under it and, as a path or a stream may reach over from the next, within 900 m
  near(r) { return this.around(r).filter(k => this.tiles.get(k)?.ready); }
  around(r) { const out = []; for (let j = Math.floor((r[1] - 900) / TILE); j <= Math.floor((r[3] + 900) / TILE); j++) for (let i = Math.floor((r[0] - 900) / TILE); i <= Math.floor((r[2] + 900) / TILE); i++) out.push(i + ',' + j); return out; }
  // takes from the idle workers the one that holds the most of a job's tiles, and gives it the others
  pick(idle, j) {
    const keys = this.near(j.region); let b = idle.length - 1, most = -1; for (let q = idle.length - 1; q >= 0; q--) { const n = keys.reduce((s, k) => s + (idle[q].has.has(k) ? 1 : 0), 0); if (n > most) { most = n; b = q; } }
    const w = idle.splice(b, 1)[0]; for (const k of keys) { if (w.has.has(k)) w.has.delete(k); else { w.postMessage({ t: 'addTile', tile: this.tiles.get(k).data }); this.sent++; } w.has.set(k, 1); } this.trim(w, keys.length); return w;
  }
  trim(w, least = 0) { for (const k of w.has.keys()) { if (w.has.size <= Math.max(this.keep, least)) break; w.has.delete(k); w.postMessage({ t: 'dropTile', key: k }); } }   // the longest unused go first
  send(w, j) { const id = this.id++; j.at = performance.now(); this.wait.set(id, j); w.busy++; w.postMessage({ ...j.m, id }); }
  done(w, { id, r }) {
    w.busy--; const j = this.wait.get(id); { const k = j.m.t + (j.m.size || ''), a = (this.spent ||= {})[k] ||= [0, 0]; a[0]++; a[1] += Math.round(performance.now() - j.at); } this.wait.delete(id); this.ran++;
    if (j.key) { this.made++; const t = this.tiles.get(j.key); t.ready = true; t.data = r; w.made++; w.has.set(j.key, 1); this.trim(w); if (this.tiles.size > this.all) { const a = [...this.tiles].filter(e => e[1].ready).sort((a, b) => a[1].used - b[1].used).slice(0, 12); for (const [k] of a) { this.tiles.delete(k); for (const o of this.w) if (o.has.delete(k)) o.postMessage({ t: 'dropTile', key: k }); } } } else if (!j.cancelled) { if (j.section) this.surveyed(j.section, r); j.ok(r); }
    if (w.next) this.swap(w); else if (this.renew && this.w.some(o => o.made) && ![...this.tiles.values()].some(t => !t.ready) && !this.jobs.some(o => !o.cancelled && this.need(o.region).length)) for (const o of this.w) if (o.made && !o.leaving) this.retire(o);
    this.pump();
  }
}
