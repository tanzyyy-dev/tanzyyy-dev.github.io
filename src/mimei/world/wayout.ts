import { Color, Group } from 'three';
import { clamp, mix } from '../core/director';
import type { Ground } from '../core/ground';
import { HIBIKI, IRODORI, KOTO, MOE, NAGARE, TOKI, gateAngle, onAxis } from './plan';
import { Strand, thread } from './thread';

type P = [x: number, z: number];
const { hypot, atan2, sin, cos, acos, PI } = Math;

/** Local z of the place outside every work at which its way out ends. */
const END = [0, 49.5, 50.5, TOKI.z0 - 5, NAGARE.z - NAGARE.r - 4.5, KOTO.z - 23, 51.5];
/** Doorways seen from inside: local z of the frame, half width, height, floor. */
const DOORS: Record<number, [z: number, half: number, high: number, floor: number]> = {
  1: [HIBIKI.z - HIBIKI.inner + 0.62, 1.24, 3.26, HIBIKI.y],
  2: [IRODORI.z - IRODORI.hz + 0.04, 1.33, 4.36, IRODORI.y],
  6: [MOE.z - MOE.half + 0.04, 1.33, 4.16, MOE.y],
};

/** Shortest way from a to b that keeps out of a disc. */
function around(a: P, b: P, c: P, r: number): P[] {
  const [ax, az, bx, bz] = [a[0] - c[0], a[1] - c[1], b[0] - c[0], b[1] - c[1]];
  const [dx, dz] = [bx - ax, bz - az];
  const t = clamp(-(ax * dx + az * dz) / (dx * dx + dz * dz || 1));
  if (hypot(ax + dx * t, az + dz * t) >= r) return [a, b];
  const [ra, rb] = [Math.max(hypot(ax, az), r + 0.01), Math.max(hypot(bx, bz), r + 0.01)];
  const [ta, tb] = [atan2(ax, az), atan2(bx, bz)];
  let turn = atan2(sin(tb - ta), cos(tb - ta));
  const side = turn < 0 ? -1 : 1;
  turn = Math.abs(turn);
  const [from, to] = [acos(r / ra), turn - acos(r / rb)];
  const out: P[] = [a];
  for (let i = 0; i <= 10; i++) {
    const q = ta + side * mix(from, Math.max(from, to), i / 10);
    out.push([c[0] + sin(q) * r, c[1] + cos(q) * r]);
  }
  out.push(b);
  return out;
}

/** The way from (x, z) out of work k, in the coordinates of its axis. */
function route(k: number, x: number, z: number): P[] {
  const end: P = [0, END[k]];
  if (z < end[1] + 0.5) return [];
  if (k === 1) {
    const door: P = [0, HIBIKI.z - HIBIKI.inner];
    return z < door[1] ? [[x, z], end] : [...around([x, z], door, [0, HIBIKI.z], 3.72), end];
  }
  if (k === 6) {
    const door: P = [0, MOE.z - MOE.half];
    return z < door[1] ? [[x, z], end] : [...around([x, z], door, [0, MOE.z], MOE.bed + 1.1), end];
  }
  if (k === 2) {
    // Between the two pieces that stand on either side of the door.
    const gap: P = [-0.35, IRODORI.z - 5];
    const door: P = [0, IRODORI.z - IRODORI.hz];
    return z < door[1] ? [[x, z], end] : z < gap[1] ? [[x, z], door, end] : [[x, z], gap, door, end];
  }
  if (k === 4) {
    const steps: P = [0, NAGARE.z - NAGARE.r + 0.6];
    return z < steps[1] ? [[x, z], end] : [[x, z], steps, end];
  }
  if (k === 5) {
    const [dx, dz] = [x, z - KOTO.z];
    const r = hypot(dx, dz);
    let a = atan2(dx, -dz);
    const out: P[] = [[x, z]];
    // On every ring still ahead, the gate that lies nearest to the way home.
    for (let ring = 4; ring >= 0; ring--) {
      const R = KOTO.radii[ring];
      if (R < r) continue;
      let best = 9;
      for (let i = 0; i < 7; i++) {
        const g = gateAngle(ring, i) - PI;
        const d = atan2(sin(g), cos(g));
        if (Math.abs(d) + 0.4 * Math.abs(d + a) < Math.abs(best) + 0.4 * Math.abs(best + a)) best = d;
      }
      // Walk along the terrace first, then straight through the gate.
      const from = -a;
      const inner = Math.max(ring < 4 ? KOTO.radii[ring + 1] + 1.1 : 2.4, Math.min(r, R - 1.2));
      const n = Math.max(1, Math.ceil(Math.abs(best - from) / 0.2));
      for (let i = out.length > 1 ? 0 : 1; i <= n; i++) {
        const q = PI + mix(from, best, i / n);
        const rr = mix(Math.min(inner, R - 1.1), R - 1.1, i / n);
        out.push([sin(q) * rr, KOTO.z + cos(q) * rr]);
      }
      out.push([sin(PI + best) * (R + 0.7), KOTO.z + cos(PI + best) * (R + 0.7)]);
      a = -best;
    }
    out.push(end);
    return out;
  }
  return [[x, z], end];
}

/** Round the corners off and walk along the result in even steps. */
function even(path: P[], step: number, most: number): P[] {
  let p = path;
  for (let pass = 0; pass < 2 && p.length > 2; pass++) {
    const q: P[] = [p[0]];
    for (let i = 0; i < p.length - 1; i++) {
      const [a, b] = [p[i], p[i + 1]];
      if (i) q.push([mix(a[0], b[0], 0.25), mix(a[1], b[1], 0.25)]);
      if (i < p.length - 2) q.push([mix(a[0], b[0], 0.75), mix(a[1], b[1], 0.75)]);
    }
    q.push(p[p.length - 1]);
    p = q;
  }
  const out: P[] = [];
  let left = 0.55;
  for (let i = 1; i < p.length && out.length < most; i++) {
    const [a, b] = [p[i - 1], p[i]];
    const l = hypot(b[0] - a[0], b[1] - a[1]);
    for (; left <= l && out.length < most; left += step) out.push([mix(a[0], b[0], left / l), mix(a[1], b[1], left / l)]);
    left -= l;
  }
  return out;
}

const MOST = 300;
const STEP = 0.34;

/**
 * The way out of a work: a thread of light from the visitor's feet to the door,
 * and a line of light around the door itself.
 */
export class WayOut {
  group = new Group();
  private path = new Strand(MOST);
  private line = thread(this.path);
  private frame = new Strand(3);
  private door = thread(this.frame);
  private k = 0;
  /** Direction in the world in which it sets out. */
  first: [number, number] = [0, 0];
  /** How much of it can be seen, and how far it has unrolled. */
  private amount = 0;
  private far = 0;

  constructor(private ground: Ground) {
    this.line.uniforms.uWidth.value = 0.05;
    this.line.uniforms.uLeast.value = 1.4;
    this.line.uniforms.uStream.value = 1;
    this.door.uniforms.uWidth.value = 0.045;
    this.door.uniforms.uLeast.value = 1.6;
    for (const t of [this.line, this.door]) {
      t.uniforms.uInk.value = new Color(1, 0.84, 0.62);
      t.uniforms.uFit.value.set(1, 1, 0, 0);
      this.group.add(t.mesh);
    }
    this.line.uniforms.uFit.value.w = 0.045;
    this.group.visible = false;
  }

  /** Point of the way out to look at from inside work k. */
  static goal(k: number): P {
    const door = DOORS[k];
    return onAxis(k, 0, door ? door[0] : END[k]);
  }

  /** `k` is the work whose way out is wanted, or 0; (lx, lz) is the visitor on its axis. */
  update(dt: number, k: number, lx: number, lz: number, y: number) {
    if (k && k !== this.k && this.amount < 0.02) {
      this.k = k;
      this.far = 0;
      this.hang(k);
    }
    const on = k > 0 && k === this.k;
    this.amount += ((on ? 1 : 0) - this.amount) * (1 - Math.exp(-dt * (on ? 2.2 : 3)));
    if (!on && this.amount < 0.02) this.amount = this.far = 0;
    this.group.visible = this.amount > 0;
    if (!this.group.visible) return;
    this.far += dt * (7 + this.far * 0.9);
    this.line.uniforms.uHead.value = this.far;
    this.line.uniforms.uGlow.value = 0.8 * this.amount;
    this.door.uniforms.uGlow.value = 1.5 * this.amount * clamp(this.far / 9 - 0.3);
    if (!on) return;
    const way = even(route(k, lx, lz), STEP, 261);
    if (way.length > 4) {
      const [a, b] = [onAxis(k, ...way[0]), onAxis(k, ...way[4])];
      const l = hypot(b[0] - a[0], b[1] - a[1]) || 1;
      this.first = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    }
    this.path.clear();
    let before: number[] | null = null;
    const height = (x: number, z: number, from: number) => {
      const f = this.ground.height(x, z, from, 0.9, 1.6);
      return f ? (f.wet ? Math.max(f.y, NAGARE.water) : f.y) : from;
    };
    way.forEach(([a, b], i) => {
      const [x, z] = onAxis(k, a, b);
      const h = height(x, z, before ? before[1] : y);
      const now = [x, h, z, i * STEP];
      if (before && Math.abs(h - before[1]) > 0.04) {
        // A step: along to its edge, up or down its face, and on.
        let [near, far] = [0, 1];
        for (let n = 0; n < 5; n++) {
          const q = (near + far) / 2;
          if (Math.abs(height(mix(before[0], x, q), mix(before[2], z, q), before[1]) - h) < 0.02) far = q;
          else near = q;
        }
        // On the open side of the edge, so that the stone does not swallow it.
        const q = h > before[1] ? near - 0.04 : far + 0.04;
        const [ex, ez, t] = [mix(before[0], x, q), mix(before[2], z, q), before[3] + STEP * q];
        const foot = [ex, before[1], ez, t];
        this.path.add(before, foot);
        this.path.add(foot, (before = [ex, h, ez, t]));
      }
      if (before) this.path.add(before, now);
      before = now;
    });
  }

  /** The line around the door of work k. */
  private hang(k: number) {
    this.frame.clear();
    const door = DOORS[k];
    if (!door) return;
    const [z, half, high, floor] = door;
    const at = (x: number, y: number) => {
      const [wx, wz] = onAxis(k, x, z);
      return [wx, floor + y, wz, 0];
    };
    this.frame.add(at(-half, 0.03), at(-half, high));
    this.frame.add(at(-half, high), at(half, high));
    this.frame.add(at(half, high), at(half, 0.03));
  }
}
