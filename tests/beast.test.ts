import test from 'node:test';
import assert from 'node:assert/strict';
import { follow } from '../src/mimei/beast/acts';
import { REST, type Body } from '../src/mimei/beast/body';
import { ARENA, FLAMES, Fight, KNOTS, pulled, type Mark, type Trick } from '../src/mimei/beast/fight';
import { Ground } from '../src/mimei/core/ground';
import { Player } from '../src/mimei/core/player';

/** What a visitor can do: how late they see things, whether they run, how often they throw, how early they jump. */
interface Skill {
  late: number;
  run: boolean;
  every: number;
  early: number;
}
const DEFT: Skill = { late: 0.15, run: true, every: 0.36, early: 0.28 };
const CASUAL: Skill = { late: 0.5, run: true, every: 0.6, early: 0.18 };
const WALKER: Skill = { late: 0.35, run: false, every: 0.6, early: 0.24 };
const STILL: Skill = { late: 1e9, run: false, every: 0.6, early: 0 };

const { hypot, cos, sin, abs, min } = Math;

/** The real visitor on the real water, moved by simple rules: away from what glows, over what rolls. */
function play(seed: number, skill: Skill, { letters = 3, mercy = 0, stage = 0, only = null as Trick | null, seconds = 420 } = {}) {
  const ground = new Ground([{ kind: 'disc', x: ARENA.x, z: ARENA.z, r0: 0, r1: ARENA.r + 3, y: 0, wet: true }], []);
  const me = new Player(ground);
  me.wade = 1;
  me.place(ARENA.x, ARENA.z - 9, 0, 0);
  const f = new Fight(seed, letters, mercy, stage);
  // One trick by itself, again and again.
  if (only) Object.assign(f, { choose: () => only });
  const lights: number[] = [];
  const hurt: Trick[] = [];
  const seen = new Set<Trick>();
  const dt = 1 / 60;
  let throwing = 0;
  let paw: Mark | null = null;
  let side = 1;
  for (let t = 0; t < seconds; t += dt) {
    let [wx, wz] = [0, 0];
    const flee = (x: number, z: number, much: number) => {
      const d = hypot(me.x - x, me.z - z) || 1;
      wx += ((me.x - x) / d) * much;
      wz += ((me.z - z) / d) * much;
    };
    for (const m of f.marks) {
      if (m.t < skill.late || hypot(me.x - m.x, me.z - m.z) > m.r + 1.1) continue;
      if (m.kind !== 'paw') flee(m.x, m.z, 2.4);
      else {
        // Past the paw on the side with more room.
        const [dx, dz] = [me.x - f.x, me.z - f.z];
        const d = hypot(dx, dz) || 1;
        if (m !== paw) {
          paw = m;
          side = dz * (ARENA.x - me.x) - dx * (ARENA.z - me.z) > 0 ? 1 : -1;
        }
        wx += (dz / d) * side * 3;
        wz -= (dx / d) * side * 3;
      }
    }
    if (f.lane && f.t > 0.35 + skill.late) {
      const off = (me.x - f.lane.x) * cos(f.lane.a) - (me.z - f.lane.z) * sin(f.lane.a);
      if (abs(off) < 3.6) {
        wx += cos(f.lane.a) * (off < 0 ? -3 : 3);
        wz -= sin(f.lane.a) * (off < 0 ? -3 : 3);
      }
    }
    if (skill.late < 1e8) {
      const d = hypot(me.x - f.x, me.z - f.z);
      const spins = f.act === 'spin' && f.t > skill.late && f.open <= 0;
      if (spins) flee(f.x, f.z, 3);
      else if (d < 8) flee(f.x, f.z, 1);
      else if (d > 13) flee(f.x, f.z, -0.7);
      const e = hypot(me.x - ARENA.x, me.z - ARENA.z);
      if (e > ARENA.r - 5) {
        flee(ARENA.x, ARENA.z, (-3 * (e - ARENA.r + 5)) / 5);
        if (spins) {
          wx += ((me.z - ARENA.z) / e) * 2.2;
          wz -= ((me.x - ARENA.x) / e) * 2.2;
        }
      }
      for (const w of f.waves) {
        const gap = hypot(me.x - w.x, me.z - w.z) - w.r;
        if (!w.passed && gap > 0 && gap < w.speed * skill.early) me.jump();
      }
    }
    const l = hypot(wx, wz);
    const [px, pz] = pulled(f, me.x, me.z);
    me.x += px * dt;
    me.z += pz * dt;
    me.update(dt, l > 0.2 ? wx / l : 0, l > 0.2 ? wz / l : 0, skill.run);
    const e = hypot(me.x - ARENA.x, me.z - ARENA.z);
    if (e > ARENA.r - 0.5) {
      me.x = ARENA.x + ((me.x - ARENA.x) / e) * (ARENA.r - 0.5);
      me.z = ARENA.z + ((me.z - ARENA.z) / e) * (ARENA.r - 0.5);
    }
    throwing -= dt;
    if (throwing <= 0) {
      throwing = skill.every;
      lights.push(t + 0.36 + hypot(me.x - f.x, me.z - f.z) * 0.012);
    }
    // Whoever studies one trick only watches.
    while (lights.length && lights[0] <= t) if (lights.shift() !== undefined && !only) f.strike();
    f.update(dt, me);
    for (const n of f.news.splice(0)) {
      if (n.is === 'trick') seen.add(n.trick);
      else if (n.is === 'hurt') hurt.push(n.by);
      else if (n.is === 'out' || n.is === 'over') return { won: n.is === 'over', hurt, seen, t, stage: f.stage };
    }
  }
  return { won: false, hurt, seen, t: seconds, stage: f.stage };
}
const seeds = (n: number) => Array.from({ length: n }, (_, i) => i * 77 + 5);
const STAGE: Record<Trick, number> = { paw: 0, fetch: 1, speak: 2, paws: 3, spin: 4, shake: 4, howl: 5 };

test('beast: who watches and moves wins, almost unhurt, and gets to see every trick', () => {
  const seen = new Set<Trick>();
  let blows = 0;
  for (const letters of [3, 4]) for (const seed of seeds(12)) {
    const r = play(seed, DEFT, { letters });
    assert.ok(r.won, `lost with seed ${seed}, ${letters} letters, by ${r.hurt}`);
    blows += r.hurt.length;
    r.seen.forEach((t) => seen.add(t));
  }
  assert.ok(blows / 24 < 1.5, `${blows / 24} blows in one fight`);
  assert.equal(seen.size, Object.keys(STAGE).length);
});

test('beast: one needs neither quick eyes nor quick feet', () => {
  for (const skill of [CASUAL, WALKER]) {
    // Every defeat begins again at the same knot and makes the beast milder.
    const falls = seeds(16).map((seed) => {
      let stage = 0;
      for (let mercy = 0; mercy < 8; mercy++) {
        const r = play(seed + mercy * 7, skill, { mercy, stage });
        if (r.won) return mercy;
        stage = min(KNOTS - 1, r.stage);
      }
      return 8;
    });
    assert.ok(Math.max(...falls) <= 3, `defeats before the end: ${falls}`);
  }
});

test('beast: every trick touches who does nothing, and none touches who does what it asks', () => {
  for (const [trick, stage] of Object.entries(STAGE) as [Trick, number][]) {
    const still = play(3, STILL, { only: trick, stage, seconds: 90 });
    assert.ok(!still.won && still.hurt.length === FLAMES && still.hurt.every((t) => t === trick), `${trick} is harmless`);
    const blows = seeds(6).reduce((a, seed) => a + play(seed, DEFT, { only: trick, stage, seconds: 60 }).hurt.length, 0);
    assert.ok(blows <= 1, `${trick} hit ${blows} times in six minutes`);
  }
});

test('beast: defeat makes it milder, and the same seed gives the same fight', () => {
  const strength = [0, 1, 2, 3, 4].map((mercy) => new Fight(1, 3, mercy).strength);
  for (let i = 1; i < 4; i++) assert.ok(strength[i] < strength[i - 1]);
  assert.equal(strength[4], strength[3]);
  const [a, b] = [play(11, CASUAL), play(11, CASUAL)];
  assert.deepEqual([a.t, a.hurt], [b.t, b.hurt]);
});

test('beast: after a defeat at any knot its body is whole from the first moment of every trick', () => {
  const seen = new Set<string>();
  for (const letters of [3, 4]) for (const mercy of [0, 1, 3]) for (let stage = 0; stage < KNOTS; stage++) {
    const f = new Fight(stage * 31 + mercy, letters, mercy, stage);
    // As much of the body as a pose moves, and somebody who circles it far above everything that hurts.
    const feet = [0, 1, 2, 3].map(() => ({ x: 0, y: 0, z: 0, w: 0 }));
    const b = { x: 0, y: 0, z: 0, heading: 0, size: 1, quick: 9, pose: { ...REST }, feet };
    const [dt, me] = [1 / 60, { x: 0, y: 9, z: 0, vx: 0, vz: 0 }];
    for (let n = 0; f.act !== 'over' && n < 7200; n++) {
      const [t, a] = [n * dt, n * dt * 0.7];
      Object.assign(me, { x: ARENA.x + sin(a) * 12, z: ARENA.z + cos(a) * 12 });
      // First every trick is seen to its end, then light comes at any moment of it.
      if (t > 45 && n % 13 === 0) f.strike();
      f.update(dt, me);
      Object.assign(b, { x: f.x, z: f.z, heading: f.heading });
      follow(b as unknown as Body, f, t, 0.5, 1, me);
      const where = `${f.act} at ${f.t.toFixed(2)} s, knot ${f.stage + 1} after a defeat at knot ${stage + 1}`;
      const numbers = [b.quick, ...Object.values(b.pose), ...feet.flatMap((o) => [o.x, o.y, o.z, o.w])];
      assert.ok(numbers.every(Number.isFinite), `no pose for ${where}`);
      if (f.t || f.step) continue;
      seen.add(f.act);
      const { lift, surge, sway, pitch, roll, squat } = b.pose;
      assert.ok([lift, surge, sway, pitch, roll, squat, ...feet.map((o) => o.w)].every((k) => abs(k) < 0.06), `starts with a jerk: ${where}`);
    }
    assert.equal(f.act, 'over');
  }
  for (const trick of Object.keys(STAGE)) assert.ok(seen.has(trick), `${trick} was never seen`);
});
