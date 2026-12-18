/* The footpaths as waypoints for the walk along them. Each path is a chain of points a few metres apart, as the land
   was made with it; where paths meet they share a point, which becomes a junction, and a point with one neighbour is a
   path's end. The points are fetched from the workers for some way round the walker, and again as it goes further. */
const key = (x, z) => Math.round(x * 10) + ':' + Math.round(z * 10);

export class Trails {
  constructor(pool) { this.pool = pool; this.at = new Map(); this.box = null; this.asking = false; this.segs = new Float64Array(0); }
  // fetches the paths within 1.4 km once the walker is within 600 m of the edge of those it holds
  update(x, z) {
    const b = this.box; if (this.asking || (b && x > b[0] + 600 && x < b[2] - 600 && z > b[1] + 600 && z < b[3] - 600)) return;
    const R = 1400, box = [x - R, z - R, x + R, z + R]; this.asking = true;
    this.pool.run({ t: 'paths', x0: box[0], z0: box[1], x1: box[2], z1: box[3] }, [box[0] - 900, box[1] - 900, box[2] + 900, box[3] + 900], 0.5)
      .then(s => { this.build(s); this.box = box; }).finally(() => { this.asking = false; });
  }
  build(s) {
    const at = new Map(), node = (x, z) => { const k = key(x, z); let n = at.get(k); if (!n) at.set(k, n = { k, x, z, next: [] }); return n; };
    for (let q = 0; q < s.length; q += 4) { const a = node(s[q], s[q + 1]), b = node(s[q + 2], s[q + 3]); if (a === b) continue; if (!a.next.includes(b)) a.next.push(b); if (!b.next.includes(a)) b.next.push(a); }
    this.at = at; this.segs = s;
  }
  get(k) { return this.at.get(k); }
  get ready() { return this.box !== null; }
  // the nearest point on any path within r, with the two waypoints of the piece it lies on
  nearest(x, z, r = 600, ban = []) {   // ban: points given up as out of reach, near which no path is taken
    const s = this.segs; let best = null, bd = r;
    for (let q = 0; q < s.length; q += 4) {
      const ax = s[q], az = s[q + 1], dx = s[q + 2] - ax, dz = s[q + 3] - az; if (Math.abs(ax - x) > bd + 40 || Math.abs(az - z) > bd + 40) continue;
      const l = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l)), px = ax + dx * t, pz = az + dz * t, d = Math.hypot(px - x, pz - z);
      if (d < bd && !ban.some(b => Math.hypot(b[0] - px, b[1] - pz) < 20)) { bd = d; best = { x: px, z: pz, d, a: this.at.get(key(ax, az)), b: this.at.get(key(s[q + 2], s[q + 3])) }; }
    }
    return best;
  }
}
