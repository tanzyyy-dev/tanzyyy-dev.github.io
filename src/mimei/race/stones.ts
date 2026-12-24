import { DynamicDrawUsage, Group, InstancedMesh, Matrix4, Quaternion, Vector3, Mesh } from 'three';
import { block, carve, geometry, hew, limb, open, type Field, type P } from '../world/carve';
import { mulberry } from '../world/kit';
import { Mason, weathered } from '../world/masonry';
import { BOB, GATES, HALF, HAND, OBSTACLES, RING, ROUND, gateAt, paved, spot, type Obstacle } from './course';

const { min, max, hypot, abs, sin, cos, PI } = Math;
/* --------------------------------------------------------------- the track */

const place = (s: number, u: number, h: number) => {
  const p = spot(s, u, h);
  return new Vector3(p.x, p.y, p.z);
};
/** Where the visitor stands and waits. */
export const TERRACE = { s: 5.5, u: 6.5, r: 3.7 };

function track() {
  const k = new Mason();
  const rnd = mulberry(1212);
  const wide = HALF + 0.42;
  // Stones end where the water begins.
  const ends = [0, ...OBSTACLES.flatMap((o) => (o.kind === 'gap' ? [o.s, o.s + o.long] : [])), ROUND];
  for (let e = 0; e < ends.length; e += 2) {
    const [from, to] = [ends[e], ends[e + 1]];
    const n = Math.round((to - from) / 2.5);
    for (let i = 0; i < n; i++) {
      const [a, b] = [from + ((to - from) * i) / n + 0.02, from + ((to - from) * (i + 1)) / n - 0.02];
      const tilt = [rnd(), rnd(), rnd()].map((v) => (v - 0.5) * 0.045);
      const side = (rnd() - 0.5) * 0.12;
      k.stone((q, w, y) => place(a + (b - a) * q, w * wide + side, y + tilt[0] + tilt[1] * w + tilt[2] * (q - 0.5)), 0, -0.55, [0.035, 0.022], 2);
      for (const w of [-1, 1]) {
        if (rnd() < 0.16) continue;
        const h = 0.17 + rnd() * 0.09;
        const [c, d] = [a + 0.05 + rnd() * 0.1, b - 0.05 - rnd() * 0.1];
        k.stone((q, v, y) => place(c + (d - c) * q, w * (HALF + 0.3) + v * 0.15, y), h, -0.02, [0.03, 0.2], 2);
      }
    }
  }
  // What carries it.
  for (let s = 4; s < ROUND; s += 8.2) {
    if (!paved(s) || !paved(s - 1.2) || !paved(s + 1.2)) continue;
    const p = spot(s);
    for (const w of [-1.45, 1.45]) k.stone((q, v, y) => place(s - 0.5 + q, w + v * 0.45, y), -0.5, -p.y - 1.5, [0.06, 0.1]);
  }
  // The terrace.
  const m = spot(TERRACE.s, TERRACE.u);
  const seg = 44;
  for (const [r0, r1] of [[0.02, 1.2], [1.24, 2.45], [2.49, TERRACE.r]]) for (let i = 0; i < seg; i++) {
    const [a, b] = [(i / seg) * PI * 2, ((i + 1) / seg) * PI * 2];
    const at = (r: number, q: number, y: number) => new Vector3(m.x + sin(q) * r, m.y + y, m.z + cos(q) * r);
    k.quad(at(r0, a, 0), at(r1, a, 0), at(r1, b, 0), at(r0, b, 0));
    if (r1 === TERRACE.r) k.quad(at(r1, a, -2.6), at(r1, b, -2.6), at(r1, b, 0), at(r1, a, 0), 0.4, 0.4, 1, 1);
  }
  return k.build();
}

/* ------------------------------------------------------ what stands on it */

export const ARCH = { half: 2.95, top: 4.35 };
const ROCK: Field = (x, y, z) => hypot(x, y * 0.8, z * 1.2) - 1;
interface Shape { f: Field; from: P; to: P; h: number; cuts: [number, number] }
const SHAPES: Record<string, Shape> = {
  gate: {
    f: (x, y, z) => {
      const p: P = [abs(x), y, z];
      const lean = 0.05 * y;
      return min(
        block([p[0] + lean, y, z], [ARCH.half + 0.18, 1.9, 0], [0.34, 2.4, 0.4], 0.07),
        block(p, [0, ARCH.top, 0], [3.7, 0.3, 0.44], 0.07), block(p, [0, ARCH.top - 0.72, 0], [2.95, 0.13, 0.24], 0.04),
      );
    },
    from: [-3.9, -0.6, -0.6], to: [3.9, 4.8, 0.6], h: 0.12, cuts: [7, 0.06],
  },
  frame: {
    f: (x, y, z) => min(
      limb([abs(x), y, abs(z)], [3.75, -0.5, 0.95], [2.9, BOB.hook + 0.3, 0.1], 0.2, 0.15),
      block([x, y, z], [0, BOB.hook + 0.25, 0], [3.5, 0.2, 0.24], 0.06),
    ),
    from: [-4.1, -0.7, -1.3], to: [4.1, 5.95, 1.3], h: 0.13, cuts: [4, 0.04],
  },
  bob: { f: (x, y, z) => min(hypot(x, y * 1.02, z * 1.3) - BOB.r, limb([x, y, z], [0, 0.4, 0], [0, BOB.rope, 0], 0.045)), from: [-0.75, -0.75, -0.6], to: [0.75, BOB.rope + 0.1, 0.6], h: 0.07, cuts: [18, 0.07] },
  bar: {
    f: (x, y, z) => min(block([x, y, z], [0, -0.14, 0], [2.42, 0.14, 0.15], 0.05), block([abs(x), y, z], [2.42, -0.16, 0], [0.2, 0.42, 0.24], 0.05)),
    from: [-2.75, -0.7, -0.35], to: [2.75, 0.36, 0.35], h: 0.07, cuts: [6, 0.03],
  },
  post: { f: (x, y, z) => max(hypot(x, z) - 0.42 + 0.03 * y, abs(y - 0.9) - 1.4), from: [-0.55, -0.6, -0.55], to: [0.55, 2.4, 0.55], h: 0.08, cuts: [9, 0.07] },
  wall: { f: (x, y, z) => block([x, y, z], [0, 0.7, 0], [1.33, 1.25, 0.26], 0.06), from: [-1.45, -0.65, -0.4], to: [1.45, 2.05, 0.4], h: 0.085, cuts: [9, 0.09] },
  hand: {
    f: (x, y, z) => min(block([x, y, z], [0, HAND.h - 0.15, 0], [0.13 + 0.03 * abs(z), 0.12, HAND.r], 0.05), max(hypot(x, z) - 0.24, abs(y - 0.35) - 0.72)),
    from: [-0.4, -0.5, -2.1], to: [0.4, 1.2, 2.1], h: 0.06, cuts: [4, 0.03],
  },
  ring: { f: (x, y, z) => hypot(hypot(x, y) - RING - 0.1, z * 0.9) - 0.12, from: [-1.3, -1.3, -0.25], to: [1.3, 1.3, 0.25], h: 0.06, cuts: [10, 0.02] },
  rock: { f: ROCK, from: [-1.15, -1.4, -1], to: [1.15, 1.4, 1], h: 0.13, cuts: [18, 0.2] },
  /** What tells the hour when the sun is up. */
  needle: { f: (x, y, z) => block([x, y, z], [0, 12, 0], [1.9 - 0.066 * y, 14, 1.15 - 0.04 * y], 0.12), from: [-2.3, -2.2, -1.5], to: [2.3, 26.4, 1.5], h: 0.3, cuts: [8, 0.12] },
};

export interface Moving { o: Extract<Obstacle, { kind: 'bob' | 'hand' }>; i: number }

export async function build(coarse: boolean, wait: () => Promise<unknown>) {
  const group = new Group();
  const { material, fires } = weathered();
  const path = new Mesh(track(), material);
  path.frustumCulled = false;
  group.add(path);
  await wait();
  const [m, q, one, size] = [new Matrix4(), new Quaternion(), new Vector3(0, 1, 0), new Vector3()];
  const list: Record<string, Matrix4[]> = {};
  const put = (name: string, x: number, y: number, z: number, yaw: number, sx = 1, sy = sx, sz = sx) =>
    (list[name] ??= []).push(m.compose(new Vector3(x, y, z), q.setFromAxisAngle(one, yaw), size.set(sx, sy, sz)).clone());
  const on = (name: string, s: number, u: number, h: number, scale = 1) => {
    const p = spot(s, u, h);
    put(name, p.x, p.y, p.z, p.heading, scale);
  };
  for (let i = 0; i < GATES; i++) on('gate', gateAt(i), 0, 0);
  const moving: Moving[] = [];
  const count = { bob: 0, hand: 0 };
  for (const o of OBSTACLES) {
    if (o.kind === 'bar') on('bar', o.s, 0, o.top);
    else if (o.kind === 'post') on('post', o.s, o.u, 0);
    else if (o.kind === 'wall') on('wall', o.s, (o.a + o.b) / 2, 0);
    else if (o.kind === 'ring') on('ring', o.s, o.u, o.h);
    else if (o.kind === 'bob' || o.kind === 'hand') {
      if (o.kind === 'bob') on('frame', o.s, 0, 0);
      on(o.kind, o.s, 0, 0);
      moving.push({ o, i: count[o.kind]++ });
    }
  }
  const rnd = mulberry(88);
  put('needle', 15, 0, 8, 0.5);
  for (let i = 0; i < 46; i++) {
    const a = rnd() * PI * 2;
    const r = 12 + rnd() * 130;
    const [x, z] = [sin(a) * r - 6, cos(a) * r];
    let near = 99;
    for (let s = 0; s < ROUND; s += 3) {
      const p = spot(s);
      near = min(near, hypot(p.x - x, p.z - z));
    }
    const k = 0.6 + rnd() ** 2 * 3;
    if (near < 5 + k * 1.3 || hypot(x - 15, z - 8) < 6) continue;
    put('rock', x, -0.2 * k, z, rnd() * 6, k * (0.8 + rnd() * 0.5), k * (0.5 + rnd() * 0.9), k);
  }
  const meshes: Record<string, InstancedMesh> = {};
  let seed = 31;
  for (const [name, { f, from, to, h, cuts }] of Object.entries(SHAPES)) {
    const g = cuts[0] ? hew(f, from, to, cuts[0], cuts[1], seed++) : f;
    const { pos, idx } = carve(g, from, to, h * (coarse ? 1.35 : 1));
    const body = geometry(pos, idx, { aShade: { size: 2, of: (x, y, z, n) => [0.3 + 0.7 * open(g, x, y, z, n, [0.12, 0.35, 0.8]), 0] } }, g, 0.03);
    const mesh = (meshes[name] = new InstancedMesh(body, material, list[name].length));
    list[name].forEach((v, i) => mesh.setMatrixAt(i, v));
    mesh.frustumCulled = false;
    if (name === 'bob' || name === 'hand') mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    group.add(mesh);
    await wait();
  }
  return { group, fires, moving, meshes };
}

