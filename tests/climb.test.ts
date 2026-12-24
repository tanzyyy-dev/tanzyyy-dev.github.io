import test from 'node:test';
import assert from 'node:assert/strict';
import { Ground } from '../src/mimei/core/ground';
import { Player } from '../src/mimei/core/player';
import { BUD, CATCH, Course, LEAF, PACE, Pilot, REINS, ROOT, TURNS, type Happening } from '../src/mimei/climb/course';
import { text } from '../src/mimei/ui/text';

const { hypot } = Math;
interface Hand { run?: boolean; late?: number; wild?: number; dt?: number }

function visitor(c: Course) {
  const me = new Player(new Ground(c.floors, c.colliders));
  me.reins = REINS;
  me.limit = PACE;
  return me;
}

/** The real visitor in the real tree, moved by a simple hand. */
function climb({ dt = 1 / 60, ...how }: Hand = {}) {
  const c = new Course();
  const me = visitor(c);
  me.place(Math.sin(ROOT.a) * ROOT.r, Math.cos(ROOT.a) * ROOT.r, 0, ROOT.y);
  const pilot = new Pilot(c, how);
  const heard: Happening[] = [];
  const where: number[] = [];
  c.grow(0);
  while (!c.over && c.time < 600) {
    const h = pilot.act(dt, me);
    if (h.jump) me.jump();
    me.update(dt, h.x, h.z, h.run, true);
    c.step(dt, me);
    for (const n of c.news.splice(0)) {
      heard.push(n);
      if (n.is !== 'fall') continue;
      where.push(n.pad.id);
      const k = c.again();
      me.place(k.x, k.z, 0, k.y);
    }
  }
  return { c, me, heard, where };
}

test('climb: one gets to the top on foot, without running, at any frame rate', () => {
  for (const dt of [1 / 60, 1 / 120, 1 / 30]) {
    const r = climb({ dt });
    assert.ok(r.c.over, `stuck at ${r.c.at} after falls from ${r.where}`);
    assert.ok(r.c.falls <= 4, `fell from ${r.where}`);
    assert.ok(r.c.time > 70 && r.c.time < 200, `${r.c.time} s`);
    assert.deepEqual(r.heard.flatMap((n) => (n.is === 'knot' ? [n.n] : [])), [1, 2, 3, 4, 5, 6]);
  }
});

test('climb: a runner is quicker, and whoever is slow or careless gets there too', () => {
  assert.ok(climb({ run: true, late: 0 }).c.time < climb().c.time);
  for (const how of [{ late: 0.5 }, { late: 0.8 }, { wild: 0.4 }, { wild: 0.6 }]) {
    const r = climb(how);
    assert.ok(r.c.over && r.c.falls <= 14, `${JSON.stringify(how)}: ${r.c.falls} falls, from ${r.where}`);
    // A fall never costs a knot.
    let last = 0;
    for (const n of r.heard) if (n.is === 'knot') assert.equal(n.n, ++last);
  }
});

/** The tree with this turn grown, and the visitor on its first knot. */
function at(turn: number) {
  const c = new Course();
  for (const p of c.pads) if (p.turn <= turn) Object.assign(p, { grown: 1, wait: 0 });
  c.knot = turn;
  const me = visitor(c);
  const k = c.again();
  me.place(k.x, k.z, 0, k.y);
  c.step(1 / 60, me);
  return { c, me };
}

test('climb: a leaf gives way with a warning and grows again, a bud throws high', () => {
  const { c, me } = at(1);
  const leaf = c.pads.find((p) => p.turn === 1 && p.kind === 'leaf')!;
  me.place(leaf.x, leaf.z, 0, leaf.y);
  const when: Record<string, number> = {};
  for (let i = 0; i < 60 * 7; i++) {
    me.update(1 / 60, 0, 0, false);
    c.step(1 / 60, me);
    for (const n of c.news.splice(0)) when[n.is] ??= c.time;
    if (c.caught) Object.assign(me, c.again(), { x: c.knots[1].x, y: c.knots[1].y, z: c.knots[1].z, air: false, sunk: false });
  }
  assert.ok(when.drop - when.shake > 0.5 && when.drop > LEAF.hold * 0.9, JSON.stringify(when));
  assert.ok(when.fall > when.drop && leaf.gone < 0 && leaf.grown === 1);

  const b = at(3);
  const bud = b.c.pads.find((p) => p.turn === 3 && p.kind === 'bud')!;
  b.me.place(bud.x, bud.z, 0, bud.y);
  b.me.jump();
  let high = 0;
  for (let i = 0; i < 180; i++) {
    b.me.update(1 / 60, 0, 0, false, false);
    b.c.step(1 / 60, b.me);
    high = Math.max(high, b.me.y - bud.rest);
  }
  assert.ok(Math.abs(high - BUD ** 2 / 17.2) < 0.4, String(high));
});

test('climb: every fall makes the turn a little easier, and nobody falls far', () => {
  const { c, me } = at(2);
  const wide = () => c.pads.filter((p) => p.turn === 2 && p.kind !== 'knot').reduce((n, p) => n + p.wide / p.size, 0);
  const before = wide();
  for (let n = 0; n < 4; n++) {
    me.x *= 1.8;
    me.z *= 1.8;
    me.drop();
    const from = me.y;
    for (let i = 0; !c.caught && i < 300; i++) {
      me.update(1 / 60, 0, 0, false);
      c.step(1 / 60, me);
    }
    assert.ok(c.caught && from - me.y < CATCH + 0.5);
    const k = c.again();
    me.place(k.x, k.z, 0, k.y);
  }
  for (let i = 0; i < 200; i++) c.step(1 / 60, me);
  assert.ok(wide() > before * 1.3);
});

test('climb: every drop of dew can be had by somebody who then still finds a footing', () => {
  const all = new Course().drops;
  for (const d of all) {
    const found = [0, 1].some((back) => {
      for (let i = 0; i < 8; i++) for (const r of [0, 0.75]) for (const run of [false, true]) for (const wait of [0, 0.3, 0.6, 1, 2.6]) {
        const { c, me } = at(d.turn);
        const drop = c.drops[d.id];
const next = c.pads.indexOf(c.pads.filter((p) => p.dew)[d.id]);
        const from = c.pads[next - back];
        const to = c.pads[next];
        for (let t = 0; t < wait; t += 1 / 60) c.step(1 / 60, me);
        const a = (i / 8) * Math.PI * 2;
        const off = from.kind === 'bough' ? 0.3 : r * from.size;
        me.place(from.x + Math.sin(a) * off, from.z + Math.cos(a) * off, 0, from.y);
        c.touched = c.at = from.id;
        if (from.kind === 'bud') me.jump();
        let jumped = from.kind === 'bud';
        let high = !jumped;
        for (let t = 0; t < 4.5; t += 1 / 60) {
          high ||= c.news.some((n) => n.is === 'bounce');
          const goal = !high ? { x: from.x + Math.sin(a) * r * 0.6, z: from.z + Math.cos(a) * r * 0.6 } : drop.taken ? to : drop;
          const far = hypot(goal.x - me.x, goal.z - me.z);
          const k = Math.min(1, far / 0.6) / (far || 1);
          if (!me.air && !jumped && t > 0.3) {
            me.jump();
            jumped = true;
          }
          me.update(1 / 60, (goal.x - me.x) * k, (goal.z - me.z) * k, run, true);
          c.step(1 / 60, me);
          if (c.caught) break;
          if (drop.taken && (c.news.some((n) => n.is === 'bounce' && n.pad === to) || (!me.air && c.under(me)))) return true;
        }
      }
      return false;
    });
    assert.ok(found, `drop ${d.id} in turn ${d.turn + 1}`);
  }
});

test('climb: turns wind upwards with room to stand between them', () => {
  const { pads } = new Course();
  for (const p of pads) for (const q of pads) {
    if (q.id <= p.id + 1) continue;
    const near = hypot(p.x - q.x, p.z - q.z) - p.size - q.size;
    // Whatever hangs over something else leaves the height of a visitor who jumps.
    if (near < 0.2) assert.ok(q.rest - p.rest > 4, `${p.id} under ${q.id}: ${(q.rest - p.rest).toFixed(1)} m`);
  }
  for (const lang of ['ja', 'en'] as const) assert.equal(text[lang].climb.turns.length, TURNS.length);
});
