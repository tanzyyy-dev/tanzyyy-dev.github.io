import test from 'node:test';
import assert from 'node:assert/strict';
import { Watch, handheld, tablet } from '../src/mimei/core/device';
import { Figure } from '../src/mimei/world/figure';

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

test('museum: whoever has never changed anything has brows', () => {
  const { uBrowInk, uBrow, uPaint } = new Figure().moves;
  assert.equal((uBrowInk.value as { w: number }).w, 0);
  assert.deepEqual((uBrow.value as { w: number }[]).map((v) => v.w), [0, 0]);
  assert.equal((uPaint.value as { w: number }).w, 0);
});

test('museum: tablets play the finale with the gentle face, and what was too heavy once is not tried again', () => {
  assert.ok(tablet({ coarse: true, fingers: 5, agent: mac }));
  assert.ok(tablet({ coarse: true, fingers: 5, agent: 'Mozilla/5.0 (Linux; Android 16; SM-X710)' }));
  assert.ok(!tablet({ coarse: true, fingers: 5, agent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)' }));
  assert.ok(!tablet({ coarse: true, fingers: 5, agent: 'Mozilla/5.0 (Linux; Android 16; Pixel 9) Mobile Safari/537.36' }));
  assert.ok(!tablet({ coarse: false, fingers: 0, agent: mac }));

  const kept = new Map<string, string>();
  const shelf = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) };
  let now = 1e12;
  const visit = () => new Watch(shelf, () => now);
  const first = visit();
  first.seen(true);
  first.bearing(true);
  first.seen(false);
  assert.ok(!visit().tooHeavy, 'left in the middle of it, but in an orderly manner');
  const second = visit();
  second.seen(true);
  second.bearing(true);
  const third = visit();
  assert.ok(third.careful && third.tooHeavy, 'cut off with the portrait there');
  now += 30 * 24 * 3600e3;
  const later = visit();
  assert.ok(!later.careful && later.tooHeavy, 'a month later only the portrait is left out');
  later.chosen();
  assert.ok(visit().tooHeavy);
  later.chosen(true);
  assert.ok(!visit().tooHeavy, 'unless the visitor asks for the high quality');
});
