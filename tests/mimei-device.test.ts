import test from 'node:test';
import assert from 'node:assert/strict';
import { Watch, handheld } from '../src/mimei/core/device';

const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
const windows = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';

test('museum: phones and tablets of every size get the light picture, computers the full one', () => {
  assert.ok(handheld({ coarse: true, fingers: 5, agent: mac }), 'iPad');
  assert.ok(handheld({ coarse: false, fingers: 5, agent: mac }), 'iPad with a trackpad');
  assert.ok(handheld({ coarse: true, fingers: 5, agent: 'Mozilla/5.0 (Linux; Android 16; Tablet)' }), 'Android tablet');
  assert.ok(!handheld({ coarse: false, fingers: 0, agent: mac }), 'Mac');
  assert.ok(!handheld({ coarse: false, fingers: 10, agent: windows }), 'laptop with a touch screen');
});

test('museum: after a visit that was cut off the next one opens carefully, for a day or until a quality is chosen', () => {
  const kept = new Map<string, string>();
  const shelf = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
  let now = 1e12;
  const visit = () => new Watch(shelf, () => now);

  const first = visit();
  assert.ok(!first.careful);
  first.seen(true);
  first.seen(false);
  const second = visit();
  assert.ok(!second.careful, 'left in an orderly manner');
  second.seen(true);

  const third = visit();
  assert.ok(third.careful, 'cut off');
  third.seen(true);
  assert.ok(kept.has('mimei-open'), 'a careful visit is watched as well');
  third.seen(false);
  assert.ok(visit().careful, 'still careful an hour later');
  now += 25 * 3600e3;
  assert.ok(!visit().careful, 'forgotten after a day');

  const lost = visit();
  lost.seen(true);
  lost.fall();
  lost.seen(false);
  const next = visit();
  assert.ok(next.careful, 'the picture was taken away');
  next.chosen();
  assert.ok(!visit().careful, 'the visitor has chosen');
  assert.ok(!new Watch(null).careful);
});
