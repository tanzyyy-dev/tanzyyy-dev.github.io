import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { Ground } from '../src/mimei/core/ground';
import { Player } from '../src/mimei/core/player';
import { LOOPS } from '../src/mimei/core/sound';
import { dressed, evening, load } from '../src/mimei/core/state';
import { EDGE, HALLS, PILLAR, TOP, bed, course, floors, stands, walls } from '../src/mimei/deep/place';
import { mould, pushed } from '../src/mimei/face/mould';
import { decode } from '../src/mimei/face/packed';
import { moment } from '../src/mimei/face/portrait';
import { EVERY, GATES, HALF, MOTES, OBSTACLES, ROUND, Run, TICK, follow, gateAt, paved, pilot, spot, trail, type Happening } from '../src/mimei/race/course';
import { APART, ENTER, HOURS as MOMENTS, PAPERS, SPEED, head, spot as wayOf, where } from '../src/mimei/parade/line';
import { BORN, DYES, LOOKS, MIXED, TRAITS, alike, changed, clothOf, looksOf } from '../src/mimei/beast/looks';
import { partOf } from '../src/mimei/beast/young';
import * as room from '../src/mimei/dress/place';
import { PATTERNS, SOLID } from '../src/mimei/wear/cut';
import * as me from '../src/mimei/wear/me';
import { Figure } from '../src/mimei/world/figure';
import { PLACES, earrings, pinned, specs, type Piece, type Rest } from '../src/mimei/wear/adorn';
import { comb, skull, type Tresses } from '../src/mimei/wear/tresses';
import { GATE, RING, SONGS, USUAL, lampAt, song, stoneAt } from '../src/mimei/song/songs';
import { text } from '../src/mimei/ui/text';
import { HIBIKI, IRODORI, ISLET, KOTO, MOE, NAGARE, buildWorld, gates, axisAngle, onAxis } from '../src/mimei/world/plan';

const world = buildWorld();

test('museum: every work can be reached on foot, and every place can be left, also by who jumps', () => {
  const ground = new Ground(world.kit.floors, world.kit.colliders);
  const S = 0.3;
  type Cell = { i: number; j: number; y: number };
  const key = (c: Cell) => `${c.i},${c.j},${Math.round(c.y * 5)}`;
  const free = (c: Cell, y = c.y) => {
    const [rx, rz] = ground.resolve(c.i * S, c.j * S, y, Player.radius);
    return Math.hypot(rx - c.i * S, rz - c.j * S) <= 0.06;
  };
  const from: Cell = { i: 0, j: Math.round(100 / S), y: ground.height(0, 100, 1, 3, 3)!.y };
  const seen = new Map([[key(from), from]]);
  const back = new Map<string, string[]>();
  /** A step or a leap from a to b; true if nobody had been there. */
  const go = (a: Cell, b: Cell) => {
    const k = key(b);
    back.set(k, [...(back.get(k) ?? []), key(a)]);
    if (seen.has(k)) return false;
    seen.set(k, b);
    return true;
  };
  const walk = (queue: Cell[]) => {
    while (queue.length) {
      const c = queue.pop()!;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const floor = ground.height((c.i + a) * S, (c.j + b) * S, c.y);
        if (!floor) continue;
        const n = { i: c.i + a, j: c.j + b, y: floor.y };
        if (free(n, c.y) && go(c, n)) queue.push(n);
      }
    }
  };
  const check = () => {
    const home = new Set([key(from)]);
    const queue = [...home];
    while (queue.length) {
      for (const k of back.get(queue.pop()!) ?? []) {
        if (home.has(k)) continue;
        home.add(k);
        queue.push(k);
      }
    }
    assert.equal(home.size, seen.size, 'somewhere a visitor gets stuck');
  };
  walk([from]);
  check();
  const cells = [...seen.values()];
  const near = (x: number, z: number, d: number) => cells.some((c) => Math.hypot(c.i * S - x, c.j * S - z) < d);
  const places: Record<string, readonly number[]> = {
    table: [0, 3.2],
    sand: onAxis(1, 0, HIBIKI.z - 5),
    glass: onAxis(2, 0, IRODORI.z),
    pendulums: onAxis(3, 0, 50),
    'end of the pendulums': onAxis(3, 0, 108),
    water: onAxis(4, 0, NAGARE.z),
    'poem stone': onAxis(5, 0, KOTO.z - 1.5),
    tree: onAxis(6, 0, MOE.z - 6),
  };
  for (const [name, [x, z]] of Object.entries(places)) assert.ok(near(x, z, 0.8), `${name} is out of reach`);
  assert.ok(near(ISLET.x, ISLET.z, 3), 'islet is out of reach');
  for (const g of gates()) assert.ok(near(g.x, g.z, 0.4), `gate ${g.ring}-${g.index} is blocked`);

  // Now with leaps from the edges: whoever falls short comes back, whoever lands must find a way home.
  const me = new Player(ground);
  const stands = (p: { x: number; y: number; z: number }) => ground.height(p.x, p.z, p.y) !== null;
  const leap = (c: Cell, a: number): Cell | null => {
    const [wx, wz] = [Math.sin(a), Math.cos(a)];
    me.place(c.i * S, c.j * S, a, c.y);
    const firm = stands(me);
    [me.vx, me.vz] = [wx * 9, wz * 9];
    me.jump();
    for (let t = 0; t < 2.4; t += 1 / 40) {
      me.update(1 / 40, wx, wz, true);
      // A page may be closed at any moment, and the next visit begins there.
      if (firm && (me.sunk || Math.round(t * 40) === 24)) assert.ok(stands(me.footing), 'a visit could go on over open water');
      if (me.sunk) return null;
      if (t > 0.1 && !me.air) return { i: Math.round(me.x / S), j: Math.round(me.z / S), y: me.y };
    }
    return null;
  };
  const edge = (c: Cell) => [0, 1, 2, 3].some((q) => !ground.height(c.i * S + Math.round(Math.sin(q * 1.571)) * 0.7, c.j * S + Math.round(Math.cos(q * 1.571)) * 0.7, c.y));
  let front = cells.filter((c) => c.i % 4 === 0 && c.j % 4 === 0);
  while (front.length) {
    const before = seen.size;
    const landed: Cell[] = [];
    for (const c of front) {
      if (!edge(c)) continue;
      for (let d = 0; d < 8; d++) {
        const n = leap(c, (d / 8) * Math.PI * 2);
        if (n && free(n) && go(c, n)) landed.push(n);
      }
    }
    walk([...landed]);
    front = [...seen.values()].slice(before);
  }
  check();
});

test('museum: nothing narrow holds up who walks straight on, and nobody walks round it for ever', () => {
  const ground = new Ground(world.kit.floors, world.kit.colliders);
  const me = new Player(ground);
  const dt = 1 / 40;
  for (let k = 0; k < 7; k++) {
    const a = axisAngle(k);
    const along = () => me.x * Math.sin(a) + me.z * Math.cos(a);
    const beside = () => me.x * Math.cos(a) - me.z * Math.sin(a);
    for (const [from, to] of k ? [[34.5, 50], [50, 34.5]] : [[34, 96], [96, 34]]) {
      const way = Math.sign(to - from);
      for (let x = -1.2; x < 1.3; x += 0.2) {
        for (const lean of [-0.4, 0, 0.4]) {
          const [px, pz] = onAxis(k, x, from);
          if (!ground.height(px, pz, 1, 1, 1)) continue;
          me.place(px, pz, a, 1);
          let t = 0;
          for (; t < 40 && (to - along()) * way > 0; t += dt) {
            // Slanting towards one side, and straight on along its edge.
            const edge = Math.abs(beside()) > 1.05 && beside() * lean * way > 0;
            const h = a + (way < 0 ? Math.PI : 0) + (edge ? 0 : lean);
            me.update(dt, Math.sin(h), Math.cos(h), x > 0);
          }
          assert.ok(t < 40, `stuck on axis ${k} at ${beside().toFixed(1)}, ${along().toFixed(1)}`);
        }
      }
    }
  }
  for (const c of world.kit.colliders) {
    if (c.kind !== 'cyl' || c.r > 1) continue;
    const y = ground.height(c.x, c.z, c.y0 + 0.3, 1, 1)?.y;
    if (y === undefined) continue;
    for (let i = 0; i < 8; i++) {
      const [x, z] = [c.x + Math.sin(i * 0.8) * 3, c.z + Math.cos(i * 0.8) * 3];
      if (!ground.height(x, z, y)) continue;
      me.place(x, z, 0, y);
      me.goal = { x: c.x, z: c.z, since: 0 };
      for (let t = 0; t < 12 && me.goal; t += dt) me.update(dt, 0, 0, false);
      assert.equal(me.goal, null, `walks for ever round ${c.x.toFixed(1)}, ${c.z.toFixed(1)}`);
    }
  }
});

test('undersea: from the middle one walks to every hall, and up into the light again', () => {
  const ground = new Ground(floors(), walls(stands()));
  const player = new Player(ground);
  player.afloat = true;
  const dt = 1 / 30;
  const walk = (x: number, z: number, near: number) => {
    for (let t = 0; t < 40; t += dt) {
      const [dx, dz] = [x - player.x, z - player.z];
      const d = Math.hypot(dx, dz);
      if (d < near) return true;
      player.limit = 3.3;
      player.update(dt, dx / d, dz / d, false, false);
      assert.ok(player.y >= bed(player.x, player.z) - 0.6, `under the sand at ${player.x}, ${player.z}`);
    }
    return false;
  };
  for (const [i, h] of HALLS.entries()) {
    const [x, z] = [Math.sin(h.a) * 9, Math.cos(h.a) * 9];
    player.place(x, z, h.a, bed(x, z));
    assert.ok(walk(h.x, h.z, 1.5), `hall ${i} is barred`);
    assert.ok(walk(x, z, 1.5), `no way back from hall ${i}`);
  }
  player.jump();
  let t = 0;
  for (; player.y < TOP - 5 && t < 30; t += dt) player.update(dt, 0, 0, false, true);
  assert.ok(t > 5 && t < 20, `${t} seconds to swim up`);
  for (t = 0; player.air && t < 40; t += dt) player.update(dt, 0, 0, false, false);
  assert.ok(t > 5 && t < 25, `${t} seconds to sink`);
});

test('undersea: there is ground everywhere, and the whale touches nothing', () => {
  const ground = new Ground(floors(), walls(stands()));
  for (let x = -EDGE; x <= EDGE; x += 1) for (let z = -EDGE; z <= EDGE; z += 1) {
    if (Math.hypot(x, z) > EDGE) continue;
    assert.ok(ground.height(x, z, TOP, 1, 99), `no ground at ${x}, ${z}`);
    assert.ok(bed(x, z) < 12, 'the ground reaches the whale');
  }
  let low = 99;
  for (let t = 0; t < 80; t += 0.5) {
    const c = course(t);
    low = Math.min(low, c.y);
    for (let q = -13; q <= 13; q += 1) {
      const [x, z] = [c.x + Math.sin(c.heading) * q, c.z + Math.cos(c.heading) * q];
      const r = Math.hypot(x, z);
      assert.ok(r > PILLAR + 7.5 && r < EDGE, 'the whale is in the pillar or outside');
      // Its belly, 2.8 m below the middle.
      assert.ok(!ground.solid(x, c.y - 2.8, z, 0.3), `the whale hits a stone at ${x}, ${z}`);
    }
    assert.ok(c.y + 3 < TOP, 'the whale leaves the water');
  }
  assert.ok(low < 11, 'the whale never comes down to where one swims');
});

test('race: whoever knows the way gets round without a bump, and everybody gets round', () => {
  const heard: Happening[] = [];
  const good = new Run((e) => heard.push(e));
  while (!good.over && good.t < 120) good.step(TICK, pilot(good));
  assert.ok(good.over && good.hits === 0, `${good.hits} bumps in ${good.t} s`);
  assert.ok(good.t > 32 && good.t < 45, `${good.t} s`);
  assert.deepEqual(heard.flatMap((e) => (e.what === 'gate' ? [e.i] : [])), Array.from({ length: GATES }, (_, i) => i + 1));
  assert.equal(heard.filter((e) => e.what === 'clear').length, OBSTACLES.filter((o) => o.kind !== 'ring').length);
  assert.equal(heard.filter((e) => e.what === 'ring').length, OBSTACLES.filter((o) => o.kind === 'ring').length);
  // Hands off, hard left, hard right, and jumping all the time.
  for (const [x, hop] of [[0, 0], [-1, 0], [1, 0], [0.3, 1]]) {
    const r = new Run();
    while (!r.over && r.t < 120) {
      if (hop) r.jump();
      r.step(TICK, { x, slow: false, hold: true });
      assert.ok(Math.abs(r.u) <= HALF);
    }
    assert.ok(r.over && r.t < 80 && r.t > good.t, `${x}, ${hop}: ${r.t} s`);
  }
});

test('race: every hurdle leaves time for the next, and the way can be drawn', () => {
  for (const [i, o] of OBSTACLES.entries()) {
    const end = o.s + (o.kind === 'gap' ? o.long : 0);
    const next = OBSTACLES[i + 1];
    assert.ok(!next || next.s - end > 5.5, `${o.kind} and ${next?.kind} at ${o.s}`);
    for (let g = 0; g < GATES; g++) assert.ok(gateAt(g) < o.s - 3 || gateAt(g) > end + 1, `${o.kind} stands in gate ${g}`);
  }
  for (let s = 0; s < ROUND; s += 1) {
    const [a, b] = [spot(s), spot(s + 1)];
    const bend = Math.abs(Math.atan2(Math.sin(b.heading - a.heading), Math.cos(b.heading - a.heading)));
    assert.ok(bend < 1 / 7, `too sharp a bend at ${s}`);
    assert.ok(a.y > 1.1, 'under water');
    for (let q = s + 30; q < ROUND && q < s + ROUND - 30; q += 1) {
      const c = spot(q);
      assert.ok(Math.hypot(a.x - c.x, a.z - c.z) > 12, `the way meets itself at ${s} and ${q}`);
    }
  }
  assert.ok(paved(0) && paved(ROUND - 1));
  for (const m of MOTES) assert.ok(Math.abs(m.u) <= HALF && m.h < 1.6 && m.s < ROUND);
});

test('race: a run can be remembered and followed', () => {
  const { seconds, places } = trail(pilot);
  assert.ok(places.every(Number.isInteger) && places.length < 1500);
  let last = -1;
  for (let t = 0; t < seconds; t += 0.05) {
    const { s, h } = follow(places, t);
    assert.ok(s >= last && h >= 0);
    last = s;
  }
  assert.ok(last > ROUND - 12 * EVERY - 1);
});

test('songs: every stone has its piece, and there is room to walk between them', () => {
  assert.equal(new Set(SONGS.map((q) => q.id)).size, SONGS.length);
  assert.equal(song('gone').id, USUAL);
  for (const lang of ['ja', 'en'] as const) assert.equal(text[lang].song.songs.length, SONGS.length);
  for (const { files, once } of SONGS) for (const f of files) assert.ok(fs.existsSync(`public/mimei/audio/${f}.m4a`) && !!LOOPS[f] !== !!once, f);
  const all = SONGS.map((_, i) => stoneAt(i));
  const near = (p: { x: number; z: number }, q: { x: number; z: number }) => Math.hypot(p.x - q.x, p.z - q.z);
  all.forEach((p, i) => all.forEach((q, j) => assert.ok(i === j || near(p, q) > 4)));
  // Whoever arrives stands free, beside the way home and not beside a stone.
  const start = { x: 0, z: RING.start };
  assert.ok(near(start, GATE) < 2.5 && near(start, GATE) > 1.2 && all.every((p) => near(start, p) > 2.4));
  for (let i = 0; i < 6; i++) assert.ok(near(lampAt(i), { x: 0, z: 0 }) > 2.6 && all.every((p) => near(lampAt(i), p) > 2.4 + 0.7));
});

test('parade: the line comes in through the gate, keeps clear of the walls, and closes into a ring', () => {
  const ground = new Ground(world.kit.floors, world.kit.colliders);
  let last = head(0);
  for (let t = 0; t < MOMENTS.end; t += 0.1) {
    const s = head(t);
    assert.ok(s >= last - 1e-6 && s - last < SPEED * 0.1 + 0.01, `jump at ${t}`);
    last = s;
  }
  for (let s = ENTER; s < last; s += 0.5) {
    const p = wayOf(s);
    const [x, z] = ground.resolve(p.x, p.z, p.y, 2.2);
    assert.ok(Math.hypot(x - p.x, z - p.z) < 0.05, `something stands in the way at ${s}`);
  }
  // The great gate is wide enough for the widest of them.
  for (let s = ENTER - 25; s < ENTER; s += 0.5) assert.ok(Math.abs(wayOf(s).x) < 0.2 || wayOf(s).z < 24);
  const ring = PAPERS.slice(0, -1).map((_, i) => where(i, MOMENTS.middle));
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length];
    assert.ok(Math.abs(Math.hypot(p.x - q.x, p.z - q.z) - 13.8) < 0.8, `gap ${i}`);
  });
  assert.ok(APART > 10);
});

test('museum: the light fits its atlas', () => {
  for (const c of world.kit.charts) assert.ok(c.x >= 0 && c.y >= 0 && c.x + c.w <= 2048 && c.y + c.h <= 2048);
  for (const name of ['a', 'b']) {
    for (const size of ['', '-small']) assert.ok(fs.statSync(`public/mimei/light/${name}${size}.webp`).size > 20_000);
  }
});

test('museum: every sound it asks for exists, and none is left over', () => {
  const files = new Set(fs.readdirSync('public/mimei/audio').filter((f) => f.endsWith('.m4a')).map((f) => f.slice(0, -4)));
  const code = fs.readdirSync('src/mimei', { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.ts') && !f.startsWith('debug')) // no sound is played there
    .map((f) => fs.readFileSync(`src/mimei/${f}`, 'utf8'))
    .join('\n');
  const asked = new Set(Object.keys(LOOPS));
  const patterns: RegExp[] = [];
  for (const [, args] of code.matchAll(/\.(?:play|cue|preload|load)\(([^;]*)/g)) {
    const first = args.split('{ ')[0];
    for (const [, name] of first.matchAll(/'([a-z]+\d*)'/g)) asked.add(name);
    for (const [, name] of first.matchAll(/`([^`]*)`/g)) patterns.push(new RegExp(`^${name.replace(/\$\{[^}]*\}/g, '\\d+')}$`));
  }
  const table = code.match(/const INSTRUMENTS[^{]*\{([^}]*)\}/)![1];
  for (const [, name, notes] of table.matchAll(/(\w+): \[([^\]]*)\]/g)) for (const n of notes.split(',')) asked.add(name + n.trim());
  const words = ['sfx', 'voice', 'music', 'day', 'finale'];
  for (const name of asked) assert.ok(files.has(name) || words.includes(name), `${name}.m4a is missing`);
  for (const name of files) assert.ok(asked.has(name) || patterns.some((p) => p.test(name)), `${name}.m4a is never played`);
  for (let ring = 0; ring < 5; ring++) for (let i = 0; i < 7; i++) assert.ok(files.has(`v${ring}${i}`));
});

test('museum: the face asks for the files that exist, and none is left over', () => {
  const code = ['parts', 'small', 'cowl'].map((f) => fs.readFileSync(`src/mimei/face/${f}.ts`, 'utf8')).join('\n');
  const asked = new Set([...code.matchAll(/'(?:\/mimei\/face\/)?([a-z]+\.(?:bin|webp|json))'/g)].map(([, name]) => name));
  assert.deepEqual([...asked].sort(), fs.readdirSync('public/mimei/face').sort());
});

test('museum: the face returns out of the dark, without a jump, and smiles in the end', () => {
  for (const calm of [false, true]) {
    const numbers = (v: unknown): number[] => (typeof v === 'number' ? [v] : Object.values(v as object).flatMap(numbers));
    const { length } = Array.from({ length: 433 });
    for (let i = 0; i < length; i++) {
      const t = i / 30;
      const m = moment(t, calm);
      const next = moment(t + 1 / 30, calm);
      assert.ok(numbers(m).every(Number.isFinite));
      assert.ok(Math.abs(next.turn - m.turn) < 0.35 && Math.abs(next.camera.round - m.camera.round) < 0.35 && Math.abs(next.camera.far - m.camera.far) < 0.012);
      if (calm) assert.deepEqual([m.turn, m.nod, m.camera], [next.turn, next.nod, next.camera]);
    }
    assert.equal(moment(0, calm).fade, 0);
    assert.equal(moment(14.4, calm).fade, 0);
    assert.equal(moment(5, calm).open, 0);
    assert.ok(moment(8.5, calm).open > 0.85 && moment(8.5, calm).smile === 0);
    assert.ok(moment(13, calm).smile > 0.9 && moment(13, calm).veil < -200);
  }
});

test('museum: the last minutes of the night can be opened again without a visit', () => {
  const fresh = evening(null);
  assert.equal(fresh.awake.length, 6);
  assert.ok(!fresh.done && fresh.path.length > 300 && fresh.path.every(Number.isFinite));
  const real = { ...fresh, done: true, steps: 5, pup: 2 };
  assert.deepEqual([evening(real).steps, evening(real).pup, evening(real).done, real.done], [5, 2, false, true]);
  const morning = evening(null, true);
  assert.ok(morning.done && morning.pup && morning.awake.length === 6);
  assert.equal(evening({ ...morning, sea: 5 }, true).sea, 5);
  // From the dressing room only the looks come back, and only to a visit that has seen the morning.
  const mine = { ...me.FIRST, lens: 'violet' as const };
  assert.deepEqual(dressed(real, { ...morning, me: mine, steps: 99 }), { ...real, me: mine, dog: undefined });
  assert.equal(dressed(fresh, { ...morning, me: mine }), null);
  assert.equal(dressed(null, { ...morning, me: mine }), null);
});

test('museum: both languages say the same things', () => {
  const shape = (v: unknown): unknown =>
    Array.isArray(v) ? v.map(shape) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)])) : typeof v;
  const loose = (t: typeof text.ja) => shape({ ...t, aboutText: 0, stele: 0 });
  assert.deepEqual(loose(text.en), loose(text.ja));
  for (const t of [text.ja, text.en]) assert.deepEqual(t.tanka.map((ring) => ring.length), [7, 7, 7, 7, 7]);
});

/** Characters a WOFF2 file can draw. */
function characters(file: string) {
  const b = fs.readFileSync(file);
  assert.equal(b.toString('latin1', 0, 4), 'wOF2');
  let at = 48;
  const base128 = () => {
    let v = 0;
    for (;;) {
      const c = b[at++];
      v = v * 128 + (c & 127);
      if (c < 128) return v;
    }
  };
  let offset = 0;
  let cmap = -1;
  for (let i = 0; i < b.readUInt16BE(12); i++) {
    const flags = b[at++];
    const tag = flags & 63;
    if (tag === 63) at += 4;
    let length = base128();
    // glyf and loca are stored transformed unless they say otherwise.
    if (tag === 10 || tag === 11 ? flags >> 6 !== 3 : flags >> 6 !== 0) length = base128();
    if (tag === 0) cmap = offset;
    offset += length;
  }
  const t = zlib.brotliDecompressSync(b.subarray(at, at + b.readUInt32BE(20))).subarray(cmap);
  const found = new Set<number>();
  for (let i = 0; i < t.readUInt16BE(2); i++) {
    const s = t.subarray(t.readUInt32BE(8 + i * 8));
    if (s.readUInt16BE(0) === 4) {
      const n = s.readUInt16BE(6);
      for (let k = 0; k < n; k += 2) {
        const [last, first] = [s.readUInt16BE(14 + k), s.readUInt16BE(16 + n + k)];
        for (let c = first; c <= last && c < 0xffff; c++) found.add(c);
      }
    } else if (s.readUInt16BE(0) === 12) {
      for (let k = 0; k < s.readUInt32BE(12); k++) {
        for (let c = s.readUInt32BE(16 + k * 12); c <= s.readUInt32BE(20 + k * 12); c++) found.add(c);
      }
    }
  }
  return found;
}

test('museum: its typeface can draw every word', () => {
  const has = characters('public/mimei/type/mincho.woff2');
  const words = JSON.stringify(text) + [1, 9].map((n) => text.ja.figures(n) + text.en.figures(n)).join('')
    + text.ja.record(1234567890, 1234567890, 60) + text.en.record(1234567890, 1234567890, 60)
    + [text.ja, text.en].flatMap((t) => [t.opening([], false), t.opening([3], false), t.opening([1, 2, 4], true)].flat()).join('')
    + '〇一二三四五六七八九十年月日';
  const missing = [...new Set(words)].filter((c) => c.codePointAt(0)! >= 32 && !has.has(c.codePointAt(0)!));
  assert.deepEqual(missing, []);
});

test('museum: a damaged memory of a visit is ignored', () => {
  let stored: string | null = null;
  Object.assign(globalThis, { localStorage: { getItem: () => stored } });
  assert.equal(load(), null);
  for (const broken of ['{', '[]', '{"v":2}', '{"v":1,"awake":3,"path":[]}', '{"v":1,"awake":[],"path":[1,null,3]}']) {
    stored = broken;
    assert.equal(load(), null, broken);
  }
  stored = JSON.stringify({ v: 1, awake: [2, 2, 9, 4], path: [0, 100, 0] });
  assert.deepEqual(load()!.awake, [2, 4]);
  assert.equal(load()!.sea, undefined);
  stored = JSON.stringify({ v: 1, awake: [], path: [], sea: 5 });
  assert.equal(load()!.sea, 5);
  const race = { best: 41.2, runs: 2, way: [0, 0, 0, 90, 0, 0] };
  stored = JSON.stringify({ v: 1, awake: [], path: [], race });
  assert.deepEqual(load()!.race, race);
  stored = JSON.stringify({ v: 1, awake: [], path: [], race: { best: 41.2, runs: 2, way: [0, null] } });
  assert.equal(load()!.race, undefined);
});

test('dressing room: the dog and the visitor find their places, and every way there is free', () => {
  const ground = new Ground(room.floors, room.colliders);
  const free = (x: number, z: number, r: number) => {
    const [a, b] = ground.resolve(x, z, room.FLOOR.y, r);
    return Math.hypot(a - x, b - z) < 0.01 && !!ground.height(x, z, room.FLOOR.y);
  };
  for (const p of [room.START, room.ASIDE, room.BESIDE]) assert.ok(free(p.x, p.z, 0.4));
  // From everywhere near the stone it can walk onto it.
  for (let a = 0; a < 6.28; a += 0.2) for (let r = 0; r < 3.2; r += 0.2) assert.ok(free(Math.sin(a) * r, Math.cos(a) * r, 0.3), `${a} ${r}`);
  // The eyes of whoever arrives have room behind them.
  const back = room.START.heading + Math.PI;
  for (let s = 0.6; s < 5.4; s += 0.2) assert.ok(!ground.solid(room.START.x + Math.sin(back) * s, room.FLOOR.y + 1.55 + 0.1 * s, room.START.z + Math.cos(back) * s, 0.22), `eyes at ${s}`);
  assert.ok(Math.hypot(room.START.x - room.HOME.x, room.START.z - room.HOME.z) > 1.9);
  assert.equal(room.CLOTHS.length, LOOKS.dye.length - 1);
});

test('looks: whatever was remembered becomes something that can be worn, and has a name', () => {
  assert.deepEqual(looksOf(null), BORN);
  assert.deepEqual(looksOf({ ears: 'prick', cut: 'mohawk', coat: 3, wear: 'cape' }), { ...BORN, ears: 'prick', wear: 'cape' });
  for (const lang of ['ja', 'en'] as const) {
    const { kinds, traits, now } = text[lang].dress;
    for (const k of TRAITS) {
      assert.ok(traits[k]);
      assert.deepEqual(Object.keys(kinds[k]), [...LOOKS[k]]);
    }
    assert.ok(now(BORN).length > 2);
  }
});

test('visitor: whatever was remembered can be worn, has a name, and hair is never chosen under the hood', () => {
  assert.deepEqual(me.looksOf('x'), me.FIRST);
  assert.deepEqual(me.looksOf({ wear: 'dress', dye: 'red', hair: 'bob' }), { ...me.FIRST, wear: 'dress', hair: 'bob' });
  assert.equal(me.changed(me.FIRST, 'hair', 'bob').wear, 'down');
  assert.equal(me.changed(me.FIRST, 'dye', 'pine').wear, 'cloak');
  assert.equal(me.changed({ ...me.FIRST, wear: 'robe' }, 'tint', 'ash').wear, 'robe');
  for (const lang of ['ja', 'en'] as const) {
    const { my, worn } = text[lang].dress;
    for (const k of me.TRAITS) {
      assert.ok(my.traits[k]);
      assert.deepEqual(Object.keys(my.kinds[k]), [...me.LOOKS[k]]);
    }
    assert.ok(worn(me.FIRST).length > 4);
  }
  for (const dye of me.LOOKS.dye) assert.ok(me.clothOf(me.changed(me.FIRST, 'dye', dye)).flat().every((v) => v > 0));
  // Every look is chosen in one of the panels; paint does not take the hood down, and the first face is bare.
  assert.deepEqual([...me.WORN, ...me.PAINTED, ...me.FELT, ...me.DECKED].sort(), [...me.TRAITS].sort());
  assert.equal(me.changed(me.FIRST, 'lips', 'red').wear, 'cloak');
  assert.deepEqual(me.painted(me.FIRST), [0, 0, 0, 0]);
  assert.deepEqual(new Figure().moves.uPaint.value.toArray(), [0, 0, 0, 0]);
  assert.deepEqual(me.painted(me.looksOf({ lips: 'beetle', eyes: 'gold', mark: 'moon' })), [4, 3, 0, 2]);
});

test('dog: a mixed dye begins with the one there is, is kept, and is put right when it was spoilt', () => {
  const own = changed({ ...BORN, wear: 'cape', dye: 'pine' }, 'dye', MIXED);
  assert.equal(own.mix, me.seen(DYES.pine[0]));
  assert.equal(changed(changed(own, 'dye', 'ink'), 'dye', MIXED).mix, own.mix);
  assert.equal(changed(own, 'ears', 'prick').mix, own.mix);
  assert.deepEqual(looksOf({ dye: MIXED, mix: 'pine' }), BORN);
  assert.ok(!alike(own, { ...own, mix: '#123456' }));
  for (const mix of ['#000000', '#ffffff', '#ff0000']) for (const v of clothOf({ ...own, mix }).flat()) assert.ok(v > 0 && v < 1);
});

test('visitor: a mixed colour begins with the one there is, is kept, and is put right when it was spoilt', () => {
  const red = me.changed(me.changed(me.FIRST, 'lips', 'red'), 'lips', me.MIXED);
  assert.equal(red.mix?.lips, me.seen(me.HUES.lips!.red));
  // Another choice lays it aside, and coming back finds it again.
  assert.equal(me.changed(me.changed(red, 'lips', 'rose'), 'lips', me.MIXED).mix?.lips, red.mix?.lips);
  assert.equal(me.changed(me.FIRST, 'tint', me.MIXED).wear, 'down');
  for (const t of me.HUED) {
    assert.ok(!me.hued('wear') && me.hued(t));
    assert.equal(me.LOOKS[t].at(-1), me.MIXED);
    assert.match(me.changed(me.FIRST, t, me.MIXED).mix![t]!, /^#[0-9a-f]{6}$/);
    assert.equal(me.looksOf({ [t]: me.MIXED, mix: { [t]: 'red' } })[t], me.FIRST[t]);
    assert.equal(me.looksOf({ [t]: me.MIXED })[t], me.FIRST[t]);
  }
  for (const hex of ['#000000', '#ffffff', '#12ab9f']) {
    assert.equal(me.seen(me.meant(hex)), hex);
    const l = me.looksOf({ dye: me.MIXED, tint: me.MIXED, base: me.MIXED, mix: { dye: hex, tint: hex, base: hex } });
    for (const v of [...me.clothOf(l).flat(), ...me.tintOf(l), ...me.baseOf(l).tone]) assert.ok(v > 0 && v < 4);
  }
  assert.ok(!me.alike({ ...red, mix: { lips: '#112233' } }, red));
  assert.ok(me.alike({ ...me.FIRST, mix: { lips: '#112233' } }, me.FIRST));
  assert.deepEqual(me.painted(red), [me.LOOKS.lips.length - 1, 0, 0, 0]);
});

test('dress: the face can be shaped as far as one likes, and stays a face', () => {
  assert.equal(me.FIRST.form, undefined);
  assert.equal(mould(undefined), null);
  assert.equal(me.formOf({ wide: 0, nose: 5, jaw: 'x', chin: NaN }), undefined);
  assert.deepEqual(me.looksOf({ form: { wide: 400, chin: -12.4, other: 3 } }).form, { wide: 100, chin: -12 });
  assert.deepEqual(me.changed(me.looksOf({ form: { chin: 9 } }), 'lips', 'red').form, { chin: 9 });
  const b = zlib.gunzipSync(fs.readFileSync('public/mimei/face/whole.bin'));
  const { meta, f } = decode<{ balls: number[][] }>(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer);
  const all = Object.values(me.MEASURES).flat();
  const side = (at: ArrayLike<number>, i: number) => {
    const [p, q, r] = [0, 1, 2].map((k) => f.tri[i + k] * 3);
    const [u, v] = [[0, 1, 2].map((c) => at[q + c] - at[p + c]), [0, 1, 2].map((c) => at[r + c] - at[p + c])];
    return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  };
  // One measure at a time, everything at once, and chance: the skin is never folded over.
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const forms: me.Form[] = all.flatMap((k) => [{ [k]: 100 }, { [k]: -100 }]);
  for (let i = 0; i < 40; i++) forms.push(Object.fromEntries(all.map((k) => [k, random() < 0.5 ? -100 : 100])));
  for (const form of forms) {
    const m = mould(form)!;
    const at = pushed(f.at, m.push);
    let folded = 0;
    for (let i = 0; i < f.tri.length; i += 3) {
      const [n, o] = [side(at, i), side(f.at, i)];
      const [ln, lo] = [Math.hypot(...n), Math.hypot(...o)];
      if (lo > 1e-7 && (n[0] * o[0] + n[1] * o[1] + n[2] * o[2]) / (ln * lo || 1) < 0.1) folded++;
    }
    assert.ok(folded <= (Object.keys(form).length > 1 ? 24 : 0), `${JSON.stringify(form)}: ${folded}`);
    // The lids keep their distance from the ball, or it would come out through them.
    m.push(meta.balls[0][0], meta.balls[0][1], meta.balls[0][2], []);
    const ball = pushed(meta.balls[0], m.push);
    for (let i = 0; i < f.at.length; i += 3) {
      const d = Math.hypot(...[0, 1, 2].map((c) => f.at[i + c] - meta.balls[0][c]));
      if (d >= 0.018) continue;
      // As the eye was before it was set aslant and made longer.
      const [x, y, z] = [0, 1, 2].map((c) => at[i + c] - ball[c]);
      const [c, n] = [Math.cos(m.eye.slant), Math.sin(m.eye.slant)];
      assert.ok(Math.abs(Math.hypot((x * c + y * n) / m.eye.wide, y * c - x * n, z) - d * m.eye.size) < 2e-5, JSON.stringify(form));
    }
    // Nothing happens to the collar and the crown.
    for (let i = 0; i < at.length; i += 3) if (f.at[i + 1] < -0.171 || f.at[i + 1] > 0.0605) assert.ok(Math.abs(at[i] - f.at[i]) < 1e-6);
  }
  // Every measure belongs to one square or slider, and one part can go back alone.
  for (const k of me.PARTS) for (const [, x, y] of me.PADS[k]) assert.ok([x, y].every((id) => (me.MEASURES[k] as readonly string[]).includes(id)));
  assert.equal(new Set(all).size, all.length);
  assert.deepEqual(me.without({ eyeX: 5, noseX: 7, long: 9 }, 'nose'), { eyeX: 5, long: 9 });
  assert.equal(me.without({ eyeX: 5 }, 'eye'), undefined);
  for (let i = 0; i < 20; i++) assert.ok(Object.values(me.anyForm(random) ?? {}).every((v) => Math.abs(v!) <= 75));
});

test('dress: brows follow the hair and are never lost on the skin, lashes are not', () => {
  // As she came: not touched at all.
  assert.equal(me.browsOf(me.FIRST).on, 0);
  assert.equal(me.LASHES[me.FIRST.lashes], null);
  assert.equal(me.changed(me.FIRST, 'brows', 'arch').wear, 'cloak');
  const light = (c: readonly number[]) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
  for (const tint of me.LOOKS.tint) {
    const l = me.changed(me.FIRST, 'tint', tint);
    if (tint !== 'black') assert.equal(me.browsOf(l).on, 1);
    for (const base of me.LOOKS.base) {
      const { tone } = me.browsOf(me.changed(l, 'base', base));
      assert.ok(tone.every((v) => v > 0 && v < 1.2), `${tint} on ${base}`);
    }
  }
  // Pale hair on pale skin, and white hair, can both be seen.
  const skin = light(me.HUES.base!.bare);
  assert.ok(light(me.browOf(me.looksOf({ tint: 'flax' }))) < 0.75 * skin);
  assert.ok(light(me.browOf(me.looksOf({ tint: me.MIXED, mix: { tint: '#ffffff' } }))) > 1.4 * skin);
  // Every shape stays between the lid and the hair, and clear of the mark between the brows.
  for (const [name, [from, to, begins, peaks, ends, at, half]] of Object.entries(me.BROWS)) {
    assert.ok(from >= 30 && to <= 180 && from < to && at > 0 && at < 1, name);
    for (const y of [begins, peaks, ends]) assert.ok(y - half >= 204 && y + half < 306, name);
  }
});

test('visitor: every piece of cloth is whole inside its box, and every garment reaches the ground', () => {
  for (const [wear, pieces] of Object.entries(PATTERNS)) {
    let low = 9;
    for (const { f, from, to, stuff, tucked } of pieces) {
      let inside = 0;
      const n = 26;
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) for (let k = 0; k <= n; k++) {
        const [x, y, z] = [i, j, k].map((q, c) => from[c] + ((to[c] - from[c]) * q) / n);
        const d = f(x, y, z);
        assert.ok(Number.isFinite(d), `${wear} ${stuff}`);
        if (d > 0) continue;
        inside++;
        low = Math.min(low, y);
        // What touches the box would be cut open there.
        assert.ok(tucked || [i, j, k].every((q) => q > 0 && q < n), `${wear} ${stuff} at ${[x, y, z].map((v) => v.toFixed(2))}`);
      }
      assert.ok(inside > 3, `${wear} ${stuff} is empty`);
    }
    if (wear !== 'down') assert.ok(low < 0.1, `${wear} shows feet`);
  }
});

test('visitor: every hairstyle can be combed over every garment', () => {
  // A round head with roots on its upper and hinder half.
  const [at, tri, knot]: number[][] = [[], [], []];
  const p = (a: number, b: number, r: number) => [Math.sin(a) * Math.cos(b) * r, Math.sin(b) * r, Math.cos(a) * Math.cos(b) * r - 0.085];
  for (let j = 0; j <= 12; j++) for (let i = 0; i <= 24; i++) {
    at.push(...p((i / 24) * 6.2832, (j / 12 - 0.5) * 3.1416, 0.078));
    if (i < 24 && j < 12) tri.push(i + 25 * j, i + 1 + 25 * j, i + 26 + 25 * j);
  }
  for (let i = 0; i < 300; i++) for (let k = 0; k < 12; k++) {
    const a = i * 2.4;
    const b = 0.1 + (i / 300) * 1.3;
    if (Math.cos(a) * Math.cos(b) > 0.75) knot.push(0, 0.08 + k * 0.001, -0.085);
    else knot.push(...p(a, b, 0.078 + k * 0.001));
  }
  const own: Tresses = { knot: new Float32Array(knot), glow: new Uint8Array(3600).fill(200), knots: 12, wide: 0.002 };
  const { far } = skull(at, tri, own);
  for (const hair of me.LOOKS.hair) for (const wear of me.LOOKS.wear) {
    const t = comb(hair, own, far, ([x, y, z]) => SOLID[wear](x * 1.06, 1.538 + y * 1.06, 0.066 + z * 1.06) / 1.06, 2);
    assert.ok(t.knot.length >= 100 * t.knots * 3 && t.glow.length * 3 === t.knot.length, `${hair} ${wear}`);
    for (const v of t.knot) assert.ok(Math.abs(v) < 0.6, `${hair} ${wear} ${v}`);
  }
});

test('visitor: no hairstyle shows the skin of the head, and earrings are in the ears', () => {
  const b = zlib.gunzipSync(fs.readFileSync('public/mimei/face/whole.bin'));
  const { meta, f } = decode<{ knots: number }>(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer);
  const [x, y, z] = PLACES.lobe;
  let near = Infinity;
  for (let i = 0; i < f.at.length; i += 3) near = Math.min(near, Math.hypot(f.at[i] - x, f.at[i + 1] - y, f.at[i + 2] - z));
  assert.ok(near < 0.002, `${near} from the lobe`);
  const own: Tresses = { knot: f.knot as Float32Array, glow: f.glow as Uint8Array, knots: meta.knots, wide: 0.0026 };
  const { far } = skull(f.at, f.tri, own);
  for (const hair of me.LOOKS.hair) {
    const t = comb(hair, own, far, () => 1);
    // Down the middle from the brow to the back of the head, and over both temples.
    for (const d of [[0, 1, 0.3], [0, 1, 0], [0, 1, -0.4], [0, 0.8, -0.8], [0.5, 0.75, 0.3], [-0.5, 0.75, 0.3]]) {
      const l = Math.hypot(...d);
      const r = far([d[0] / l, d[1] / l, d[2] / l - 0.085]);
      const p = [(d[0] / l) * r, (d[1] / l) * r, (d[2] / l) * r - 0.085];
      const locks = new Set<number>();
      for (let i = 0; i < t.knot.length; i += 3) if (Math.hypot(t.knot[i] - p[0], t.knot[i + 1] - p[1], t.knot[i + 2] - p[2]) < 0.016) locks.add(Math.floor(i / 3 / t.knots));
      assert.ok(locks.size >= 25, `${hair}: ${locks.size} locks at ${d}`);
    }
  }
});

test('visitor: glasses, earrings and what is worn in the hair fit every face', () => {
  // Whoever chooses a colour or something that a hood hides gets to see it; glasses are worn under the hood.
  assert.equal(me.changed(me.FIRST, 'specs', 'cat').wear, 'cloak');
  assert.equal(me.changed(me.FIRST, 'ring', 'pearl').wear, 'down');
  assert.equal(me.changed({ ...me.FIRST, ring: 'pearl' }, 'ring', 'none').wear, 'cloak');
  assert.equal(me.changed(me.FIRST, 'glass', 'smoke').specs, 'drop');
  assert.equal(me.changed(me.FIRST, 'rim', 'red').specs, 'round');
  assert.equal(me.changed({ ...me.FIRST, pin: 'comb' }, 'gem', 'jade').ring, 'none');
  assert.equal(me.shown({ ...me.FIRST, pin: 'comb' }).wear, 'down');
  assert.equal(me.lensOf(me.FIRST).cover, 0);
  for (const lens of me.LOOKS.lens) assert.ok(me.lensOf(me.changed(me.FIRST, 'lens', lens)).size >= 1);
  const forms: (me.Form | undefined)[] = [undefined, { wide: 100, noseZ: 100, eyeX: 100, eyeSize: 100 }, { wide: -100, noseZ: -100, eyeX: -100, eyeY: -100, long: 100 }];
  for (const form of forms) {
    const push = mould(form)?.push;
    const at = (p: readonly number[]) => [...pushed(p, push)] as [number, number, number];
    const rest: Rest = { eyes: [at([0.0297, 0, 0]), at([-0.0297, 0, 0])], nose: at(PLACES.nose), temple: at(PLACES.temple), ear: at(PLACES.ear), behind: at(PLACES.behind), lobe: at(PLACES.lobe), hair: () => 0.1, tied: null };
    const sound = (p: Piece, name: string) => {
      const n = p.at.length / 3;
      assert.ok(n > 20 && p.normal.length === n * 3 && p.info.length === n * 2, name);
      for (const v of [...p.at, ...p.info]) assert.ok(Number.isFinite(v), name);
      for (let i = 0; i < n; i++) {
        assert.ok(Math.abs(Math.hypot(p.normal[i * 3], p.normal[i * 3 + 1], p.normal[i * 3 + 2]) - 1) < 1e-3, `${name}: normal`);
        assert.ok(Math.hypot(p.at[i * 3], p.at[i * 3 + 1], p.at[i * 3 + 2]) < 0.24, `${name}: far away`);
      }
      for (const i of p.tri) assert.ok(i >= 0 && i < n, name);
    };
    for (const kind of me.LOOKS.specs) {
      if (kind === 'none') continue;
      const { frame, glass } = specs(kind, rest);
      sound(frame, kind);
      sound(glass, kind);
      // No glass touches an eye, however large it is and wherever it lies.
      for (let i = 0; i < glass.at.length; i += 3) for (const e of rest.eyes) assert.ok(Math.hypot(glass.at[i] - e[0], glass.at[i + 1] - e[1], glass.at[i + 2] - e[2]) > 0.0143 * (form?.eyeSize ? 1.21 : 1) + 0.003, kind);
    }
    for (const kind of me.LOOKS.ring) if (kind !== 'none') sound(earrings(kind, rest), kind);
    for (const kind of me.LOOKS.pin) if (kind !== 'none') sound(pinned(kind, rest), kind);
  }
});

test('looks: every cut and every ear closes to a dog that stands on the ground', () => {
  const names = ['chest', 'hips', 'neck', 'skull', 'jaw', 'ear', 'arm', 'fore', 'paw', 'thigh', 'shank', 'foot', 'tail'] as const;
  for (const cut of LOOKS.cut) for (const ears of LOOKS.ears) for (const name of names) {
    const part = partOf(name, false, { cut, ears })!;
    let inside = 0;
    for (let x = -3; x <= 3; x += 0.2) for (let y = -4; y <= 3; y += 0.2) for (let z = -3; z <= 5; z += 0.2) {
      const d = part.f(x, y, z);
      assert.ok(Number.isFinite(d) && Number.isFinite(part.tone(x, y, z)) && part.hair(x, y, z) >= 0, `${cut} ${name}`);
      if (d > 0) continue;
      inside++;
      // Whatever lies outside its reach would be cut off by its neighbours.
      assert.ok(Math.hypot(x - part.c[0], y - part.c[1], z - part.c[2]) < part.r + 0.3, `${cut} ${ears} ${name} at ${[x, y, z].map((v) => v.toFixed(1))}`);
    }
    assert.ok(inside > 8, `${cut} ${name} is empty`);
  }
});
