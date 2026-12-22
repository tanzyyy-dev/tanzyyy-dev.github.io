import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { Ground } from '../src/mimei/core/ground';
import { LOOPS } from '../src/mimei/core/sound';
import { load } from '../src/mimei/core/state';
import { text } from '../src/mimei/ui/text';
import { HIBIKI, IRODORI, ISLET, KOTO, MOE, NAGARE, buildWorld, gates, onAxis } from '../src/mimei/world/plan';

const world = buildWorld();

test('museum: every work can be reached on foot, and every place can be left', () => {
  const ground = new Ground(world.kit.floors, world.kit.colliders);
  const S = 0.3;
  const key = (i: number, j: number, y: number) => `${i},${j},${Math.round(y * 5)}`;
  type Cell = { i: number; j: number; y: number };
  const from = { i: 0, j: Math.round(100 / S), y: ground.height(0, 100, 1, 3, 3)!.y };
  const seen = new Map<string, Cell>([[key(from.i, from.j, from.y), from]]);
  const back = new Map<string, string[]>();
  const queue: Cell[] = [from];
  while (queue.length) {
    const c = queue.pop()!;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const [i, j] = [c.i + a, c.j + b];
      const [x, z] = [i * S, j * S];
      const floor = ground.height(x, z, c.y);
      if (!floor) continue;
      const [rx, rz] = ground.resolve(x, z, c.y, 0.34);
      if (Math.hypot(rx - x, rz - z) > 0.06) continue;
      const k = key(i, j, floor.y);
      back.set(k, [...(back.get(k) ?? []), key(c.i, c.j, c.y)]);
      if (seen.has(k)) continue;
      const cell = { i, j, y: floor.y };
      seen.set(k, cell);
      queue.push(cell);
    }
  }
  const home = new Set([key(from.i, from.j, from.y)]);
  const walk = [...home];
  while (walk.length) {
    for (const k of back.get(walk.pop()!) ?? []) {
      if (home.has(k)) continue;
      home.add(k);
      walk.push(k);
    }
  }
  assert.equal(home.size, seen.size, 'somewhere a visitor gets stuck');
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
    .filter((f) => f.endsWith('.ts'))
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
});
