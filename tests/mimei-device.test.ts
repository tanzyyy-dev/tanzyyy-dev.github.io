import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { apple, handheld, tablet } from '../src/mimei/core/device';
import { share, qualityOf } from '../src/mimei/core/engine';
import { asked, bent, endingOf, gpuOf, levelOf } from '../src/mimei/core/gpu';
import { Watch } from '../src/mimei/core/watch';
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

test('museum: whoever has never changed anything has brows', () => {
  const { uBrowInk, uBrow, uPaint } = new Figure().moves;
  assert.equal((uBrowInk.value as { w: number }).w, 0);
  assert.deepEqual((uBrow.value as { w: number }[]).map((v) => v.w), [0, 0]);
  assert.equal((uPaint.value as { w: number }).w, 0);
});

const shelfOf = (kept: Map<string, string>) => ({ getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });

test('museum: a visit that was cut off is noticed, with the step it had come to, and makes the next ones careful for a day', () => {
  const kept = new Map<string, string>();
  let now = 1e12;
  const visit = () => new Watch(shelfOf(kept), 'b', false, () => now);
  const first = visit();
  assert.ok(!first.careful && !first.fallen);
  first.seen(true);
  first.step('walking');
  first.seen(false);
  const second = visit();
  assert.ok(!second.careful, 'left in an orderly manner');
  second.seen(true);
  second.step('walking');
  second.facts({ level: 'compat' });

  const third = visit();
  assert.ok(third.careful && third.fallen, 'cut off');
  assert.equal(third.falls[0].step, 'walking');
  assert.equal(third.before?.facts.level, 'compat', 'what was known then can still be read');
  assert.ok(!third.finaleFell);
  third.seen(true);
  third.seen(false);
  const fourth = visit();
  assert.ok(fourth.careful && !fourth.fallen, 'still careful an hour later');
  assert.ok(fourth.before);
  now += 25 * 3600e3;
  assert.ok(!visit().careful, 'forgotten after a day');

  const lost = visit();
  lost.seen(true);
  lost.step('walking');
  lost.fall();
  lost.seen(true);
  lost.step('more');
  const next = visit();
  assert.ok(next.careful && next.falls.at(-1)!.lost, 'the picture was taken away');
  assert.ok(next.before!.lost);
  assert.ok(next.halted && visit().halted, 'not drawn again by itself, however often it is opened');
  next.agree();
  assert.ok(!visit().halted, 'somebody has asked for it');
  const closed = visit();
  closed.hold();
  visit().left();
  assert.ok(visit().halted, 'a page the device closed waits just as long');
  visit().agree();
  now += 1000;
  next.chosen();
  assert.ok(!visit().careful, 'the visitor has chosen');
  assert.ok(!new Watch(null).careful);
  const broken = new Watch({ getItem: (k) => (/watch|log/.test(k) ? '[{' : null), setItem: () => { throw new Error('full'); }, removeItem: () => {} });
  broken.step('walking');
  assert.ok(!broken.careful);
});

test('museum: on a device that hangs without a word only the end of the finale counts as its end', () => {
  const kept = new Map<string, string>();
  const visit = (strict = true) => new Watch(shelfOf(kept), 'b', strict);
  const w = visit();
  w.seen(true);
  w.risk(true);
  w.step('finale:face:first');
  // Everything is black: the visitor goes away and closes the browser.
  w.seen(false);
  const next = visit();
  assert.ok(next.fallen && next.finaleFell && next.faceFell);
  assert.equal(next.falls[0].step, 'finale:face:first');
  assert.ok(visit().finaleFell && !visit().fallen, 'told once, remembered for good');
  next.wish = 'gentle';
  assert.ok(visit().finaleFell, 'what has happened stays written down, whatever is chosen');
  const tried = visit();
  tried.pass('face');
  assert.ok(!visit().finaleFell && !visit().faceFell, 'but once it was drawn without harm it no longer counts');

  const played = visit();
  played.seen(true);
  played.risk(true);
  played.step('finale:begin');
  played.risk(false);
  played.step('walking');
  played.seen(false);
  assert.ok(!visit().fallen);
  const away = visit();
  away.seen(true);
  away.risk(true);
  away.step('finale:begin');
  away.left();
  assert.ok(!visit().fallen, 'left through the door');
  const pc = visit(false);
  pc.seen(true);
  pc.risk(true);
  pc.step('finale:begin');
  pc.seen(false);
  assert.ok(!visit(false).fallen, 'a closed tab on a computer is no accident');
});

test('museum: where the face has brought the browser down, nothing of the kind is drawn before a trial', () => {
  const kept = new Map<string, string>();
  const visit = () => Object.assign(new Watch(shelfOf(kept), 'b', true), { doubt: true });
  const w = visit();
  assert.ok(!w.trusts('face') && !w.trusts('birds'));
  assert.deepEqual(w.due, ['birds', 'face', 'looks', 'body']);
  assert.ok(new Watch(null).trusts('face'), 'other devices need no trial');
  w.seen(true);
  w.risk(true);
  w.step('trial:birds');
  w.pass('birds');
  w.step('trial-next');
  w.step('trial:face');
  w.step('title'); // Something else on the page comes to its end in the middle of it.
  w.fall();
  const next = visit();
  assert.deepEqual(next.tried, { birds: 'ok', face: 'bad' });
  assert.ok(next.trusts('birds') && !next.trusts('face') && !next.trusts('looks'));
  assert.ok(!next.careful && !next.finaleFell && !next.faceFell, 'a trial is no accident');
  assert.deepEqual(next.due, ['hood', 'mouth', 'lashes', 'eyes', 'hair', 'skin'], 'then in pieces');
  next.seen(true);
  next.risk(true);
  next.step('trial:hood');
  // Closed by the device without a word.
  const third = visit();
  assert.equal(third.tried.hood, 'bad');
  assert.deepEqual(third.due, ['mouth', 'lashes', 'eyes', 'hair', 'skin']);
  for (const k of third.due) third.pass(k);
  assert.deepEqual(third.due, []);
  third.anew();
  assert.deepEqual(visit().due, ['face', 'looks', 'body']);
  for (const wish of [null, 'gentle', 'still'] as const) assert.equal(endingOf(ipad, gpuOf('compat'), { high: true, careful: false, fell: 0, wish, sure: false }), 'still');
});

test('museum: the marks of earlier builds still count', () => {
  const kept = new Map([['mimei-open', '1'], ['mimei-heavy', '1'], ['mimei', '{"v":1}']]);
  const w = new Watch(shelfOf(kept), 'b', true);
  assert.ok(w.fallen && w.finaleFell && w.careful);
  assert.ok(!kept.has('mimei-open') && !kept.has('mimei-heavy'));
  assert.equal(kept.get('mimei'), '{"v":1}', 'the visit itself is never touched');
});

const ipad = { coarse: true, fingers: 5, agent: mac };
const iphone = { coarse: true, fingers: 5, agent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)' };
const galaxy = { coarse: true, fingers: 5, agent: 'Mozilla/5.0 (Linux; Android 16; SM-X710)' };
const pixel = { coarse: true, fingers: 5, agent: 'Mozilla/5.0 (Linux; Android 16; Pixel 9) Mobile Safari/537.36' };
const pc = { coarse: false, fingers: 0, agent: mac };

test('museum: no tablet or phone of Apple ever gets the fine portrait or more than its share, whatever is asked for', () => {
  assert.ok(tablet(ipad) && tablet(galaxy) && !tablet(iphone) && !tablet(pixel) && !tablet(pc));
  assert.ok(apple(ipad) && apple(iphone) && !apple(galaxy) && !apple(pc));
  for (const d of [ipad, iphone]) for (const careful of [false, true]) for (const wish of [null, 'full', 'light', 'compat', 'safe'] as const) {
    const level = levelOf(d, careful, wish);
    assert.ok(level === 'compat' || level === 'safe');
    const has = gpuOf(level);
    assert.ok(Object.values(has).every((v) => !v), 'everything that is known to do harm is left out');
    for (const high of [false, true]) for (const fell of [0, 1, 2]) for (const w of [null, 'gentle', 'still'] as const) {
      assert.notEqual(endingOf(d, { ...gpuOf('full') }, { high, careful, fell, wish: w }), 'portrait');
    }
    assert.equal(endingOf(d, has, { high: true, careful: false, fell: 1, wish: null }), 'still', 'not tried twice');
    for (const q of ['auto', 'high', 'low'] as const) assert.ok(qualityOf(level).megapixels * share(q, level) <= 0.7);
  }
  assert.equal(endingOf(ipad, gpuOf('compat'), { high: false, careful: false, fell: 0, wish: null }), 'gentle');
  assert.deepEqual(qualityOf(levelOf(ipad, false)), { mobile: true, megapixels: 0.7, maxRatio: 1.25, samples: 0, mirror: 0.25, dust: 800, stars: 600 });
  const [safe, usual] = [qualityOf('safe'), qualityOf('compat')];
  assert.ok(safe.megapixels < usual.megapixels && safe.dust < usual.dust && safe.stars < usual.stars);
});

test('museum: computers keep their picture', () => {
  assert.equal(levelOf(pc, false), 'full');
  assert.ok(Object.values(gpuOf('full')).every(Boolean));
  assert.deepEqual(qualityOf('full'), { mobile: false, megapixels: 2.9, maxRatio: 2, samples: 4, mirror: 0.5, dust: 3600, stars: 2400 });
  const o = { high: false, careful: false, fell: 0, wish: null };
  assert.equal(endingOf(pc, gpuOf('full'), o), 'portrait');
  assert.equal(endingOf(pc, gpuOf('full'), { ...o, fell: 1 }), 'gentle');
  assert.equal(endingOf(pc, gpuOf('full'), { ...o, fell: 2 }), 'still');
  assert.equal(endingOf(galaxy, gpuOf('light'), o), 'gentle');
  assert.equal(endingOf(pixel, gpuOf('light'), o), 'portrait');
});

test('museum: every part can be left out by itself', () => {
  const a = asked('?off=bloom,birds&on=mirror&finale=still&gpu=compat&diag');
  assert.deepEqual([[...a.off], [...a.on], a.finale, a.level, a.open], [['bloom', 'birds'], ['mirror'], 'still', 'compat', true]);
  assert.equal(asked('?gpu=evil&finale=portrait').level, null);
  assert.equal(asked('?gpu=evil&finale=portrait').finale, null);
});

test('museum: no shader of what a tablet draws uses the word flat, and every shader of the world can be bent for eight bits', () => {
  const files = fs.readdirSync('src/mimei', { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts'));
  // Only the fine portrait, which no tablet of Apple gets, may use it, and the test that looks for its fault.
  for (const f of files.filter((f) => !['face/hair.ts', 'face/hood.ts', 'debug/basics.ts'].includes(f))) assert.doesNotMatch(fs.readFileSync(`src/mimei/${f}`, 'utf8'), /\bflat\s+(in|out)\b/, f);
  const shader = 'in vec3 a; out vec4 outColor;\nvoid main() { outColor = vec4(a, 1.0); }';
  for (const blending of [1, 2, 5]) {
    const s = bent(shader, blending);
    assert.match(s, /void drawn_\(\)/);
    assert.equal(s.match(/void main\(/g)?.length, 1);
  }
});

test('museum: what a tablet is given is aligned as graphics cards want it', () => {
  // Two bytes at a time have to be converted on the way, and tablets do that otherwise than computers.
  for (const f of ['src/mimei/face/small.ts', 'src/mimei/face/glance.ts', 'src/mimei/face/cowl.ts', 'src/mimei/body/hands.ts']) {
    assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /as U?[Ii]nt8Array, [123]\b/, f);
  }
});
