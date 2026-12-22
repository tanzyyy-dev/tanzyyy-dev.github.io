import { mulberry } from '../world/kit';

/** Length of one segment, and how close a grain of light counts as reached. */
const SEG = 0.125;
const REACHED = 0.3;
/** Seconds between two growth steps at full strength. */
const BEAT = 0.085;
/** Shoots that may appear in one step: growing is watched, not switched on. */
const HASTE = 4;
/** The space the tree may use, in metres around its root. */
export const CROWN = { wide: 4.5, low: 1.15, high: 7.3 };

type V3 = { x: number; y: number; z: number };

interface Grain extends V3 {
  /** Nearest node and its distance. */
  near: number;
  d: number;
  life: number;
}

/**
 * A tree that grows by space colonisation: grains of light float around the
 * visitor's lamp, each pulls on the closest twig, and a twig that arrives eats
 * them. Where grains pull two ways, it forks. Nothing here knows about drawing.
 */
export class Tree {
  count = 0;
  /** End point of each segment; node 0 is the seed. */
  readonly p: Float32Array;
  /** Direction each segment has grown in. */
  readonly d: Float32Array;
  readonly parent: Int32Array;
  /** 1 for the shoot that carries its parent on, 0 for a side twig. */
  readonly leader: Uint8Array;
  /** Way from the seed along the wood. */
  readonly way: Float32Array;
  readonly born: Float32Array;
  readonly r: Float32Array;
  private children: Uint8Array;
  private flow: Float32Array;
  private grains: Grain[] = [];
  private beat = 0;
  private rnd = mulberry(77);
  top = 0;
  /** Called with the node that has just forked. */
  onFork: (i: number) => void = () => {};

  constructor(readonly max: number) {
    this.p = new Float32Array(max * 3);
    this.d = new Float32Array(max * 3);
    this.parent = new Int32Array(max);
    this.leader = new Uint8Array(max);
    this.way = new Float32Array(max);
    this.born = new Float32Array(max);
    this.r = new Float32Array(max);
    this.children = new Uint8Array(max);
    this.flow = new Float32Array(max);
    this.reset();
  }

  reset() {
    this.count = 0;
    this.grains = [];
    this.top = 0;
    this.children.fill(0);
    this.push(-1, 0, 0.02, 0, 0, 1, 0, -99);
  }
  get full() {
    return this.count >= this.max;
  }

  private push(parent: number, x: number, y: number, z: number, dx: number, dy: number, dz: number, time: number) {
    const i = this.count++;
    this.p.set([x, y, z], i * 3);
    this.d.set([dx, dy, dz], i * 3);
    this.parent[i] = parent;
    this.born[i] = time;
    this.r[i] = 0.004;
    this.way[i] = parent < 0 ? 0 : this.way[parent] + SEG;
    this.leader[i] = parent < 0 || this.children[parent] === 0 ? 1 : 0;
    if (parent >= 0) this.children[parent]++;
    this.top = Math.max(this.top, y);
    for (const g of this.grains) {
      const d = Math.hypot(g.x - x, g.y - y, g.z - z);
      if (d < g.d) {
        g.d = d;
        g.near = i;
      }
    }
    return i;
  }

  private grain(x: number, y: number, z: number, life: number) {
    if (y < CROWN.low || y > CROWN.high || Math.hypot(x, z) > CROWN.wide) return;
    const g: Grain = { x, y, z, near: 0, d: 1e9, life };
    for (let i = 0; i < this.count; i++) {
      const d = Math.hypot(this.p[i * 3] - x, this.p[i * 3 + 1] - y, this.p[i * 3 + 2] - z);
      if (d < g.d) {
        g.d = d;
        g.near = i;
      }
    }
    if (g.d > REACHED) this.grains.push(g);
  }

  /** Let time pass with the light at `light`; returns how many segments grew. */
  grow(light: V3 | null, strength: number, dt: number, time: number) {
    this.beat += dt * (light ? strength : 0.6);
    let grown = 0;
    while (this.beat > BEAT) {
      this.beat -= BEAT;
      grown += this.step(light, time);
    }
    return grown;
  }

  private step(light: V3 | null, time: number) {
    const { rnd } = this;
    if (light && !this.full) {
      for (let i = 0; i < 9 && this.grains.length < 150; i++) {
        // Uniform in a ball around the light.
        const u = rnd() * 2 - 1;
        const a = rnd() * Math.PI * 2;
        const q = 0.95 * Math.cbrt(rnd());
        const s = Math.sqrt(1 - u * u);
        this.grain(light.x + Math.cos(a) * s * q, light.y + u * q, light.z + Math.sin(a) * s * q, 1.6);
      }
    }
    const pull = new Map<number, [number, number, number]>();
    this.grains = this.grains.filter((g) => {
      g.life -= BEAT;
      if (g.life < 0 || g.d < REACHED) return false;
      const i = g.near * 3;
      const v = pull.get(g.near) ?? [0, 0, 0];
      v[0] += (g.x - this.p[i]) / g.d;
      v[1] += (g.y - this.p[i + 1]) / g.d;
      v[2] += (g.z - this.p[i + 2]) / g.d;
      pull.set(g.near, v);
      return true;
    });
    let grown = 0;
    for (const [n, v] of pull) {
      if (this.full || grown >= HASTE) break;
      if (this.children[n] > 2) continue;
      const i = n * 3;
      const l = Math.hypot(v[0], v[1], v[2]) || 1;
      const y = this.p[i + 1];
      // Straight up while young, then a little inertia, a little sky, a little chance.
      const up = 0.10 + 1.5 * Math.max(0, 1 - y / 1.25);
      const keep = this.children[n] ? 0.12 : 0.62;
      let dx = v[0] / l + this.d[i] * keep + (rnd() - 0.5) * 0.42;
      let dy = v[1] / l + this.d[i + 1] * keep + (rnd() - 0.5) * 0.34 + up;
      let dz = v[2] / l + this.d[i + 2] * keep + (rnd() - 0.5) * 0.42;
      const m = Math.hypot(dx, dy, dz) || 1;
      dx /= m;
      dy /= m;
      dz /= m;
      // A second shoot must leave its elder, not lie on top of it.
      if (this.children[n]) {
        const along = dx * this.d[i] + dy * this.d[i + 1] + dz * this.d[i + 2];
        if (along > 0.86) continue;
      }
      const k = this.push(n, this.p[i] + dx * SEG, y + dy * SEG, this.p[i + 2] + dz * SEG, dx, dy, dz, time);
      grown++;
      if (this.children[n] === 2) this.onFork(n);
      // Now and then a shoot leaves a grain of its own beside it, so that long
      // reaches do not stay bare.
      if (y > 1.35 && rnd() < 0.17) {
        const a = rnd() * Math.PI * 2;
        const far = 0.36 + rnd() * 0.42;
        const o = k * 3;
        for (let q = 0; q < 2; q++) {
          this.grain(this.p[o] + Math.cos(a) * far + (rnd() - 0.5) * 0.4, this.p[o + 1] + (rnd() - 0.25) * 0.6, this.p[o + 2] + Math.sin(a) * far + (rnd() - 0.5) * 0.4, 5);
        }
      }
    }
    return grown;
  }

  /** Pipe model: a branch is as thick as everything it carries. */
  thicken(rate: number) {
    const { flow, r, parent, count, p } = this;
    flow.fill(0, 0, count);
    let moving = 0;
    for (let i = count - 1; i >= 0; i--) {
      flow[i] += this.children[i] ? 0.07 : 1;
      if (parent[i] >= 0) flow[parent[i]] += flow[i];
      const flare = 1 + 0.75 * Math.exp(-Math.max(0, p[i * 3 + 1]) / 0.16);
      const want = 0.0066 * flow[i] ** 0.462 * flare;
      const step = (want - r[i]) * rate;
      r[i] += step;
      moving = Math.max(moving, Math.abs(step));
    }
    return moving > 1e-5;
  }
  /** Whether the wood is thin enough here to carry blossom. */
  twig(i: number) {
    return this.r[i] < 0.023 && this.p[i * 3 + 1] > 1.1;
  }

  save() {
    const b = new DataView(new ArrayBuffer(this.count * 8));
    for (let i = 0; i < this.count; i++) {
      b.setUint16(i * 8, this.parent[i] + 1);
      for (let c = 0; c < 3; c++) b.setInt16(i * 8 + 2 + c * 2, Math.round(this.p[i * 3 + c] * 3000));
    }
    let s = '';
    const bytes = new Uint8Array(b.buffer);
    for (let i = 0; i < bytes.length; i += 4096) s += String.fromCharCode(...bytes.subarray(i, i + 4096));
    return btoa(s);
  }
  load(text: string) {
    if (!text) return;
    try {
      const s = atob(text);
      const b = new DataView(Uint8Array.from(s, (c) => c.charCodeAt(0)).buffer);
      const n = Math.min(this.max, Math.floor(b.byteLength / 8));
      const at = (i: number, c: number) => b.getInt16(i * 8 + 2 + c * 2) / 3000;
      this.reset();
      for (let i = 1; i < n; i++) {
        const q = b.getUint16(i * 8) - 1;
        if (q < 0 || q >= i) throw new Error('broken tree');
        const [x, y, z] = [at(i, 0), at(i, 1), at(i, 2)];
        const [dx, dy, dz] = [x - this.p[q * 3], y - this.p[q * 3 + 1], z - this.p[q * 3 + 2]];
        const l = Math.hypot(dx, dy, dz) || 1;
        this.push(q, x, y, z, dx / l, dy / l, dz / l, -99);
      }
      this.thicken(1);
    } catch {
      this.reset();
    }
  }
}
