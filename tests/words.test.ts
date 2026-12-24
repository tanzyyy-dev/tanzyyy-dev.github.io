import test from 'node:test';
import assert from 'node:assert/strict';
import { Ground } from '../src/mimei/core/ground';
import { Player } from '../src/mimei/core/player';
import { text } from '../src/mimei/ui/text';
import { pieces } from '../src/mimei/words/stones';
import { CAST, FIELD, FLAMES, LINES, LONG, MOST, ROW, SONG, Swarm, TICK, type Happening } from '../src/mimei/words/swarm';

const { hypot, sin, cos, abs } = Math;

/** How late one sees things, whether one runs, how often one throws, and whether one knows about the song. */
interface Skill { late: number; run: boolean; every: number; sings: boolean; moves: boolean }
const DEFT: Skill = { late: 0.15, run: true, every: CAST.every, sings: true, moves: true };
const CASUAL: Skill = { late: 0.42, run: true, every: 0.34, sings: true, moves: true };
const WALKER: Skill = { late: 0.35, run: false, every: 0.34, sings: true, moves: true };
/** Wanders about and dodges nothing. */
const SLOPPY: Skill = { late: 9, run: false, every: 0.4, sings: true, moves: true };
const STILL: Skill = { late: 9, run: false, every: 0.3, sings: false, moves: false };

/** The real visitor on the real water, moved by simple rules. */
function play(seed: number, skill: Skill, mercy = 0) {
  const me = new Player(new Ground([{ kind: 'disc', x: 0, z: 0, r0: 0, r1: FIELD + 3, y: 0, wet: true }], []));
  me.wade = 1;
  me.place(0, 4, Math.PI, 0);
  const s = new Swarm(seed, [5, 7, 5, 7, 7], mercy);
  me.onLand = () => s.land(me);
  const heard: Happening[] = [];
  let throwing = 0;
  let most = 0;
  let turn = 1;
  while (!s.over && s.time < 400) {
    let [wx, wz] = [0, 0];
    const flee = (x: number, z: number, much: number) => {
      const d = hypot(me.x - x, me.z - z) || 1;
      wx += ((me.x - x) / d) * much;
      wz += ((me.z - z) / d) * much;
    };
    if (skill.moves) {
      for (const f of s.foes) {
        const d = hypot(f.x - me.x, f.z - me.z);
        if (f.kind === 'great') {
          if (f.mood === 'aim' && f.t > skill.late) flee(f.tx, f.tz, d < 6 ? 3 : 0);
          else if (d < 5) flee(f.x, f.z, 1);
        } else if (f.mood === 'aim' && f.t > skill.late) {
          // Sideways out of its way.
          wx += (-(me.z - f.z) / d) * 1.6 * turn;
          wz += ((me.x - f.x) / d) * 1.6 * turn;
        } else if (d < 2.4 && f.mood === 'roam') flee(f.x, f.z, 0.5);
      }
      for (const r of s.rows) {
        const off = (me.x - r.x) * cos(r.a) - (me.z - r.z) * sin(r.a);
        if (r.t > -ROW.warn + skill.late && abs(off) < 2) {
          wx += cos(r.a) * (off < 0 ? -3 : 3);
          wz -= sin(r.a) * (off < 0 ? -3 : 3);
        }
      }
      for (const w of s.ripples) {
        const gap = hypot(me.x - w.x, me.z - w.z) - w.r;
        if (!w.passed && gap > 0 && gap < 2.4) me.jump();
      }
      if (skill.sings && s.held >= SONG) me.jump();
      const e = hypot(me.x, me.z);
      if (e > 13) flee(0, 0, (-3 * (e - 13)) / 6);
      if (Math.floor(s.time) % 9 === 0) turn = -1;
      else if (Math.floor(s.time) % 9 === 4) turn = 1;
    }
    const l = hypot(wx, wz);
    me.update(TICK, l > 0.25 ? wx / l : 0, l > 0.25 ? wz / l : 0, skill.run);
    const e = hypot(me.x, me.z);
    if (e > FIELD - 0.5) {
      me.x *= (FIELD - 0.5) / e;
      me.z *= (FIELD - 0.5) / e;
    }
    throwing -= TICK;
    if (throwing <= 0) {
      throwing = skill.every;
      s.cast(me);
    }
    s.step(TICK, me);
    most = Math.max(most, s.foes.length);
    heard.push(...s.news.splice(0));
  }
  return { s, heard, most, hurts: heard.flatMap((n) => (n.is === 'hurt' ? [n.by] : [])), won: heard.some((n) => n.is === 'over') };
}
const seeds = Array.from({ length: 10 }, (_, i) => i * 77 + 5);


test('words: who sees what is coming brings the poem to its end, and undoes a great many letters', () => {
  const runs = seeds.map((seed) => play(seed, DEFT));
  for (const r of runs) {
    assert.ok(r.won, `lost in line ${r.s.line + 1} by ${r.hurts}`);
    assert.ok(r.s.freed > 1000 && r.most <= MOST, `${r.s.freed} undone, ${r.most} at once`);
    assert.deepEqual(r.heard.flatMap((n) => (n.is === 'line' ? [n.n] : [])), [0, 1, 2, 3, 4]);
    assert.deepEqual(r.heard.flatMap((n) => (n.is === 'written' ? [n.n] : [])), [0, 1, 2, 3, 4]);
    // Everything that was left belongs to the poem.
    assert.equal(r.s.foes.length, 0);
    assert.equal(r.heard.filter((n) => n.is === 'freed').length, r.s.freed);
    assert.ok(r.heard.filter((n) => n.is === 'song').length > 6);
    assert.ok(r.s.time > LINES * LONG && r.s.time < LINES * (LONG + 4));
  }
  assert.ok(runs.reduce((n, r) => n + r.hurts.length, 0) / runs.length < 4);
});

test('words: one needs neither quick eyes nor quick feet, and every defeat makes it milder', () => {
  for (const skill of [CASUAL, WALKER]) {
    assert.ok(seeds.filter((seed) => play(seed, skill, 2).won).length >= 9);
  }
  // Whoever only wanders about gets well into the poem all the same.
  const far = seeds.map((seed) => play(seed, SLOPPY, 3).s.line);
  assert.ok(far.reduce((a, b) => a + b, 0) / far.length >= 2, String(far));
});

test('words: standing still is not enough', () => {
  for (const seed of seeds) {
    const r = play(seed, STILL);
    assert.ok(!r.won && r.hurts.length >= FLAMES);
    assert.ok(r.s.time > 25, `over after ${r.s.time} s`);
  }
});

test('words: nothing hurts without having been announced, and thirty-one letters are a song', () => {
  const me = { x: 0, y: 0, z: 0, vx: 0, vz: 0, heading: 0 };
  const s = new Swarm(3, [5, 7, 5, 7, 7]);
  const warned = new Map<number, number>();
  while (!s.over) {
    s.step(TICK, me);
    for (const n of s.news.splice(0)) {
      if (n.is === 'aim') warned.set(n.foe.id, s.time);
      if (n.is === 'leap') assert.ok(s.time - warned.get(n.foe.id)! > 0.5);
      if (n.is === 'row') warned.set(-1, s.time);
      if (n.is === 'dash') assert.ok(s.time - warned.get(-1)! > 1);
    }
  }
  const t = new Swarm(3, [5, 7, 5, 7, 7]);
  for (let i = 0; t.held < SONG && i < 60 * 60; i++) {
    if (i % 20 === 0) t.cast(me);
    t.guard = 1;
    t.step(TICK, me);
  }
  assert.equal(t.held, SONG);
  t.news.length = 0;
  t.land(me);
  assert.equal(Number(t.held), 0);
  assert.ok(t.news.some((n) => n.is === 'song'));
  const before = t.foes.filter((f) => hypot(f.x, f.z) < 9 && f.kind === 'kana').length;
  for (let i = 0; i < 60; i++) t.step(TICK, me);
  assert.ok(before > 5 && t.foes.filter((f) => hypot(f.x, f.z) < 9 && f.mood !== 'rise').length < before);
});

test('words: every line of every poem fits its stone, in both languages', () => {
  for (const lang of ['ja', 'en'] as const) {
    for (const ring of text[lang].tanka) for (const line of ring) {
      const all = pieces(line, lang);
      assert.ok(all.length <= (lang === 'ja' ? 8 : 4) && all.every((p) => lang === 'ja' || p.length <= 12), line);
      assert.equal(all.join(lang === 'ja' ? '' : ' '), line);
    }
    assert.equal(text[lang].words.lines.length, LINES);
    // A whole poem at its longest still has room on the sheet of letters and on the stones.
    assert.ok(text[lang].tanka.reduce((n, ring) => n + Math.max(...ring.map((l) => pieces(l, lang).length)), 0) <= 35);
  }
});
