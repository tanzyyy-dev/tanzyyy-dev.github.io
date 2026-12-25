import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { Matrix4, Vector3 } from 'three';
import { Sheet, ring, type P } from '../src/mimei/body/drape';
import { Limbs } from '../src/mimei/body/limbs';
import { START } from '../src/mimei/romp/place';
import { Play } from '../src/mimei/romp/play';
import { ARM, SKIRTS } from '../src/mimei/wear/cut';
import { mulberry } from '../src/mimei/world/kit';

const DT = 1 / 60;
const numbers = (m: Matrix4) => m.elements.every(Number.isFinite);

test('body: standing, the bones leave the clothes where they were cut', () => {
  const l = new Limbs();
  l.update(DT);
  const p = new Vector3(0.2, 1.1, 0.05);
  for (const m of [l.hips, l.chest]) assert.ok(p.clone().applyMatrix4(m).distanceTo(p) < 1e-6);
  l.arms.forEach((m, i) => {
    for (const [x, y, z] of ARM.slice(i % 2, (i % 2) + 2)) {
      const q = new Vector3(i < 2 ? x : -x, y, z);
      assert.ok(q.clone().applyMatrix4(m).distanceTo(q) < 0.003, 'a sleeve jumps');
    }
  });
});

test('body: down and up again without a jump, and the hands reach what they are asked for', () => {
  const l = new Limbs();
  l.ground = [0.02, 0.05, -0.05];
  l.down = true;
  const was = new Vector3();
  for (let i = 0; i < 400; i++) {
    if (i === 150) l.hands[0].wish = { at: new Vector3(0.075, 0.235, 0.425), fingers: new Vector3(0, 0, 1), back: new Vector3(0, -1, 0), curl: [0, 0, 0, 0, 0], spread: 0 };
    if (i === 260) {
      // This is as far as she can lean; the paw comes the last few centimetres.
      assert.ok(l.hands[0].palm(new Vector3()).distanceTo(l.hands[0].wish!.at) < 0.06, 'the hand does not get there');
      l.hands[0].wish = null;
      l.down = false;
    }
    l.update(DT);
    for (const m of [l.hips, l.chest, ...l.arms]) assert.ok(numbers(m), `step ${i}`);
    const now = new Vector3(0, 1, 0).applyMatrix4(l.chest);
    if (i) assert.ok(now.distanceTo(was) < 0.05, `the trunk jumps at step ${i}`);
    was.copy(now);
  }
  assert.equal(l.k, 0);
});

test('body: a skirt falls over her knees, stays above the ground and comes to rest', () => {
  const l = new Limbs();
  l.down = true;
  const columns = 40;
  const sheet = new Sheet(ring(SKIRTS.dress), 0.95, 0.03, false, columns, 20);
  const p = new Vector3();
  const hold = (q: P): P => { p.set(...q).applyMatrix4(l.hips); return [p.x, p.y, p.z]; };
  const data = sheet.texture.image.data as Float32Array;
  const points = (columns + 1) * 21;
  for (let i = 0; i < 300; i++) {
    l.update(DT);
    sheet.update(DT, hold, l.legs, l.ground, 1, 0.3, i < 180);
    for (let k = 0; k < points; k++) {
      assert.ok(Number.isFinite(data[k * 4]) && Math.abs(data[k * 4]) < 1.5, `torn at step ${i}`);
      assert.ok(data[k * 4 + 1] > -0.01, `under the ground at step ${i}`);
    }
  }
  const before = data.slice();
  sheet.update(DT, hold, l.legs, l.ground, 1, 0.3, false);
  assert.deepEqual(data, before, 'it never sleeps');
});

test('meadow: called to her knees the dog sits down in front of her, and is free again afterwards', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const p = new Play({ x: START.x + 1, z: START.z + 1, heading: 0 }, mulberry(seed));
    p.visitor = { x: 0, z: 0 };
    const seat = { x: 0, z: 0.66 };
    p.attend(seat, Math.PI);
    let t = 0;
    while (!p.seated && t < 12) { p.step(DT); t += DT; }
    assert.ok(p.seated, `seed ${seed}: not there after ${t} s`);
    for (let i = 0; i < 1200; i++) p.step(DT);
    assert.ok(p.act === 'near' && Math.hypot(p.x - seat.x, p.z - seat.z) < 0.05, `seed ${seed}: it wandered off`);
    p.dismiss();
    for (let i = 0; i < 240; i++) p.step(DT);
    assert.ok(p.act !== 'near' && !p.seated, `seed ${seed}: it stays`);
  }
});

test('body: the hand is whole and light', () => {
  const size = fs.statSync('public/mimei/body/hand.bin').size;
  assert.ok(size > 30_000 && size < 80_000);
});
