import assert from 'node:assert/strict';
import test from 'node:test';
import { Ground } from '../src/mimei/core/ground';
import { ARCH, HOME, LAND, LOGS, ROUND, SAND, SHADE, SLAB, SOFT, START, colliders, floors, land, slab, under } from '../src/mimei/romp/place';
import { Play, type Act, type News } from '../src/mimei/romp/play';
import { mulberry } from '../src/mimei/world/kit';

const DT = 1 / 60;
const ACTS: Act[] = ['zoom', 'tail', 'flies', 'splash', 'dig', 'roll', 'sniff', 'rest', 'visit'];
const loose = (seed: number, news: (w: News) => void = () => {}) => {
  const p = new Play({ x: START.x + 1, z: START.z + 1, heading: 0 }, mulberry(seed), news);
  p.visitor = { x: START.x, z: START.z };
  return p;
};
const sound = (p: Play, where: string) => {
  for (const v of [p.x, p.y, p.z, p.heading, p.speed, p.rise, p.turning]) assert.ok(Number.isFinite(v), where);
  assert.ok(Math.hypot(p.x, p.z) < LAND.r - 0.9, `${where}: out in the sea`);
  assert.ok(p.y > under(p.x, p.z) - 0.12, `${where}: ${under(p.x, p.z) - p.y} m under the ground`);
  for (const o of ROUND) assert.ok(Math.hypot(p.x - o.x, p.z - o.z) > o.r + 0.05, `${where}: inside something`);
  if (!p.air && p.y < slab - 0.15) for (const l of LOGS) {
    const v = (p.x - l.x) * Math.cos(l.a) - (p.z - l.z) * Math.sin(l.a);
    const u = (p.x - l.x) * Math.sin(l.a) + (p.z - l.z) * Math.cos(l.a);
    assert.ok(Math.abs(v) > l.r || Math.abs(u) > l.long, `${where}: inside a column`);
  }
};

test('meadow: the visitor can walk to every corner of it, and the places of the dog are free', () => {
  const ground = new Ground(floors, colliders);
  const S = 0.4;
  const seen = new Set<string>();
  const queue: [number, number, number][] = [[Math.round(START.x / S), Math.round(START.z / S), under(START.x, START.z)]];
  while (queue.length) {
    const [i, j, y] = queue.pop()!;
    if (seen.has(`${i},${j}`)) continue;
    seen.add(`${i},${j}`);
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const [x, z] = [(i + a) * S, (j + b) * S];
      const f = ground.height(x, z, y);
      const [rx, rz] = ground.resolve(x, z, y, 0.34);
      if (f && Math.hypot(rx - x, rz - z) < 0.06) queue.push([i + a, j + b, f.y]);
    }
  }
  const near = (p: { x: number; z: number }) => seen.has(`${Math.round(p.x / S)},${Math.round(p.z / S)}`);
  for (const p of [...SAND, ...SOFT, SHADE, SLAB, { x: ARCH.x, z: ARCH.z }, { x: HOME.x, z: HOME.z + 1.2 }]) assert.ok(near(p), JSON.stringify(p));
  assert.ok(seen.size * S * S > 700, `${seen.size * S * S} square metres`);
  for (const p of SAND) assert.ok(land(p.x, p.z) > 0.05 && land(p.x, p.z) < 0.55, `sand at ${land(p.x, p.z)}`);
  // Behind whoever arrives there is room for the eyes.
  for (let s = 0.6; s < 6; s += 0.2) assert.ok(!ground.solid(START.x - Math.sin(START.heading) * s, under(START.x, START.z) + 1.6, START.z - Math.cos(START.heading) * s, 0.22));
});

test('meadow: the dog plays by itself for a long time, on the ground and round everything', () => {
  for (const seed of [1, 2, 3, 4]) {
    const news: Partial<Record<News, number>> = {};
    const p = loose(seed, (w) => (news[w] = (news[w] ?? 0) + 1));
    const spent: Partial<Record<Act, number>> = {};
    let early = 0;
    for (let i = 0; i < 60 * 600; i++) {
      p.step(DT);
      if (i % 3 === 0) sound(p, `${seed} at ${(i / 60).toFixed(1)} ${p.act} ${p.hold}`);
      spent[p.act] = (spent[p.act] ?? 0) + DT;
      if (i === 60 * 170) early = ACTS.filter((a) => p.done[a]).length;
      for (const f of p.flies) assert.ok(Number.isFinite(f.x + f.y + f.z) && Math.hypot(f.x, f.z) < 18 && f.y - under(f.x, f.z) < 3.4, `${f.x} ${f.y} ${f.z}`);
    }
    assert.equal(early, ACTS.length, `seen after three minutes: ${Object.keys(p.done)}`);
    for (const a of ACTS) assert.ok(p.done[a]! > 2 && spent[a]! / p.done[a]! < 32, `${a}: ${p.done[a]} times, ${spent[a]} s`);
    for (const w of ['yap', 'leap', 'land', 'snap', 'scratch', 'star', 'shake', 'flop', 'nose'] as const) assert.ok(news[w], w);
    if (process.env.SHOW) console.log(seed, Object.fromEntries(ACTS.map((a) => [a, `${p.done[a]}x ${(spent[a]! / p.done[a]!).toFixed(1)}s`])), news);
  }
});

test('meadow: called, it comes from everywhere; thrown anywhere, the light is brought back', () => {
  const rnd = mulberry(9);
  let [late, slow] = [0, 0];
  for (let n = 0; n < 60; n++) {
    let here = false;
    let dropped = false;
    const p = loose(n + 20, (w) => {
      if (w === 'here') here = true;
      if (w === 'drop') dropped = true;
    });
    for (let i = 0; i < 60 * (3 + rnd() * 60); i++) p.step(DT);
    const [a, r] = [rnd() * 6.28, rnd() * 11];
    let [x, z] = [Math.sin(a) * r, Math.cos(a) * r];
    for (const o of [...ROUND, SLAB]) if (Math.hypot(x - o.x, z - o.z) < o.r + 0.7) [x, z] = [START.x, START.z];
    p.visitor = n % 3 ? { x, z, heading: rnd() * 6.28 } : { x, z };
    p.call();
    let t = 0;
    for (; t < 12 && !here; t += DT) p.step(DT);
    assert.ok(here, `${n}: does not come`);
    late = Math.max(late, t);
    assert.ok(Math.hypot(p.x - x, p.z - z) < 2.2, `${n}: ${Math.hypot(p.x - x, p.z - z)} m away`);
    const [b, q] = [rnd() * 6.28, rnd() * 17];
    p.toss({ x, y: under(x, z) + 1.4, z }, { x: Math.sin(b) * q, z: Math.cos(b) * q });
    for (t = 0; t < 20 && !dropped; t += DT) {
      p.step(DT);
      sound(p, `throw ${n}`);
    }
    assert.ok(dropped, `${n}: thrown to ${Math.sin(b) * q} ${Math.cos(b) * q}, ball ${JSON.stringify(p.ball)}, dog ${p.x} ${p.z} ${p.act}`);
    slow = Math.max(slow, t);
    for (t = 0; t < 8; t += DT) p.step(DT);
    assert.equal(p.ball, null);
  }
  if (process.env.SHOW) console.log({ late, slow });
});
