import test from 'node:test';
import assert from 'node:assert/strict';
import { BufferAttribute, BufferGeometry, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, SphereGeometry, Vector3 } from 'three';
import { qualityOf, share } from '../src/mimei/core/engine';
import { asked, commonFor, endingOf, everywhere, gpuOf, levelOf } from '../src/mimei/core/gpu';
import { asked as wanted, inspect, type Drawn } from '../src/mimei/debug/inspect';
import { altered, FORMS, Hunt, HUNT } from '../src/mimei/debug/hunt';
import { Journal, type Head } from '../src/mimei/debug/journal';
import { Glance } from '../src/mimei/face/glance';
import { Tail } from '../src/mimei/debug/tail';

const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
const devices = [
  { coarse: true, fingers: 5, agent: mac }, { coarse: true, fingers: 5, agent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)' },
  { coarse: true, fingers: 5, agent: 'Mozilla/5.0 (Linux; Android 16; Pixel 9) Mobile Safari/537.36' }, { coarse: false, fingers: 0, agent: mac },
];

test('museum: the common picture is the same for every device, after any fall and whatever was chosen', () => {
  for (const d of devices) for (const careful of [false, true]) {
    const level = levelOf(d, careful, null, true);
    assert.deepEqual(qualityOf(level), { mobile: false, megapixels: 2.9, maxRatio: 2, samples: 4, mirror: 0.5, dust: 3600, stars: 2400 });
    assert.ok(Object.values(gpuOf(level)).every(Boolean));
    for (const high of [false, true]) for (const fell of [0, 3]) assert.equal(endingOf(d, gpuOf(level), { high, careful, fell, wish: null, sure: false, common: true }), 'portrait');
    for (const q of ['auto', 'high', 'low'] as const) assert.equal(share(q, level, true), 1);
  }
});

test('museum: visitors get the common picture, and the switch alone decides it', () => {
  assert.ok(everywhere);
  for (const q of ['', '?current', '?gpu=full&on=half']) assert.equal(commonFor(asked(q), false), everywhere, 'nothing in an address changes it');
  assert.ok(commonFor(asked('?debug'), false));
  assert.ok(commonFor(asked(''), true) && !commonFor(asked('?current'), true), 'the development server shows both');
});

function shelf() {
  const kept = new Map<string, string>();
  return { kept, getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k), key: (i: number) => [...kept.keys()][i] ?? null, get length() { return kept.size; } };
}

test('museum: what a test had begun can be read after everything has stopped, and no other run writes over it', () => {
  const s = shelf();
  s.setItem('mimei', '{"v":1}');
  let now = 1e12;
  const a = new Journal(s, 'face', '?debug&test=face', 'abc', null, () => now);
  a.begin('compile');
  for (let i = 0; i < 70; i++) {
    now += 10;
    a.begin(`shader ${i}`);
    a.end(`shader ${i}`);
  }
  a.end('compile');
  a.begin('first picture');
  a.begin('draw face-hair', { faults: ['x'] });
  a.count({ frames: 31 });
  // The browser is gone. Another run begins without looking back.
  now += 60e3;
  const b = new Journal(s, 'birds', '', 'abc', null, () => now);
  b.begin('compile');
  b.close('done');
  b.begin('too late');
  const cut = Journal.recover(s);
  assert.deepEqual(cut.map((h) => [h.test, h.status]), [['face', 'cut']]);
  assert.deepEqual(Journal.recover(s), [], 'told once');
  const [last, first] = Journal.list(s);
  assert.deepEqual([last.test, last.status, last.begun], ['birds', 'done', 'compile']);
  assert.deepEqual([first.begun, first.ended, first.open, first.count.frames], ['draw face-hair', 'compile', ['first picture', 'draw face-hair'], 31]);
  const entries = Journal.entries(s, first.id);
  assert.equal(entries.length, 144);
  assert.deepEqual(entries.at(-1)!.slice(1), ['begin', 'draw face-hair', { faults: ['x'] }]);
  assert.match(Journal.text(first, entries), /last begun: draw face-hair[\s\S]*begun and not ended: first picture > draw face-hair/);
  Journal.drop(s, first.id);
  assert.equal(Journal.list(s).length, 1);
  assert.equal(s.getItem('mimei'), '{"v":1}', 'the visit itself is never touched');
});

test('museum: old runs make room, and a shelf that refuses does not stop a test', () => {
  const s = shelf();
  let now = 1e12;
  for (let i = 0; i < 40; i++) {
    now += 1000;
    const j = new Journal(s, `t${i}`, '', '', null, () => now);
    j.begin('x');
    j.close('done');
  }
  assert.equal(Journal.list(s).length, 24);
  assert.equal(Journal.list(s)[0].test, 't39');
  const full = { ...shelf(), length: 0, setItem: () => { throw new Error('full'); } };
  new Journal(full, 'x', '', '').begin('y');
});

test('museum: data that a graphics card could stumble over is found before it is drawn', () => {
  const shader = 'in vec3 aWay, aOther; /* in vec2 aNever; */\nin highp vec4 aLock;\nout vec3 vC; void main() {}';
  assert.deepEqual(wanted(shader), ['aWay', 'aOther', 'aLock']);
  const material = () => new ShaderMaterial({ vertexShader: 'in vec2 aTone; void main() {}', uniforms: { uFar: { value: new Vector3(0, NaN, 0) } } });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(9), 3));
  g.setAttribute('aTone', new BufferAttribute(new Uint8Array(6), 2, true));
  g.setIndex([0, 1, 3]);
  const { faults } = inspect(new Mesh(g, material()) as unknown as Drawn);
  assert.equal(faults.length, 3, faults.join());
  assert.match(faults.join(), /aTone: stride 2.*index: 3 of 3.*uFar: not finite/);
  const many = new InstancedBufferGeometry();
  many.setAttribute('position', new BufferAttribute(new Float32Array([0, 0, Infinity]), 3));
  many.setAttribute('aLock', new InstancedBufferAttribute(new Uint8Array(8), 4, true, 3));
  many.instanceCount = 7;
  const more = inspect(new Mesh(many, new ShaderMaterial({ vertexShader: 'in vec4 aLock; in vec3 aNone; void main() {}' })) as unknown as Drawn).faults.join();
  assert.match(more, /position: not finite at 2/);
  assert.match(more, /instances: 7 of 6/);
  assert.match(more, /aNone: named by the shader, not given/);
  assert.equal(inspect(new Mesh(new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(9), 3)), new ShaderMaterial({ vertexShader: 'void main() {}' })) as unknown as Drawn).faults.length, 0);
});

test('museum: the last moments before a loss tell what moved, and even what is no number', () => {
  const uniforms = { uTime: { value: 0 }, uStill: { value: new Vector3(1, 2, 3) }, uBig: { value: new Float32Array(9) } };
  const mesh = new Mesh(new BufferGeometry(), new ShaderMaterial({ uniforms }));
  const tail = new Tail();
  tail.watch([mesh]);
  for (let i = 1; i <= 100; i++) {
    uniforms.uTime.value = i === 100 ? NaN : i;
    tail.add(i * 16, i === 50 ? 90 : 16);
  }
  const told = tail.tell();
  assert.deepEqual([told.pictures, told.slowestMs, told.at.length, told.at.at(-1)], [100, 90, 24, 1600]);
  assert.deepEqual(Object.keys(told.moved), ['uTime']);
  assert.deepEqual((told.moved.uTime as unknown[]).slice(-2), [[98], ['NaN']]);
  assert.deepEqual(told.still, { uStill: [1, 2, 3] });
  tail.begin();
  assert.deepEqual(tail.pace(), { pictures: 0, meanMs: 0, slowestMs: 0 });
});

test('museum: a hunt goes on where it was, makes no try twice, and does not count one that drew nothing', () => {
  const s = shelf();
  const heads: Head[] = [];
  const open = () => new Hunt(s, () => heads);
  const head = (i: number, status: Head['status']): Head => ({ id: `r${i}`, test: 'face', query: '', build: '', started: 0, at: 2900, status, begun: 'go on near', ended: '', open: ['go on near'], facts: {}, count: { frames: 121 }, entries: 0, dropped: 0 });
  const lost = (i: number) => head(i, 'lost');
  const came = (i: number, status: Head['status']) => heads.push(head(i, status));
  const a = open();
  assert.equal(a.next, 0);
  a.begin(0, 'r0');
  came(0, 'lost');
  // The browser is gone, and with it the page.
  const b = open();
  assert.equal(b.next, 1);
  b.begin(1, 'r1');
  b.undo(1);
  assert.equal(open().next, 1);
  /** Which tries are made if these fall and all others are drawn. */
  const made = (fall: number[]) => {
    const h = open();
    h.again();
    heads.length = 0;
    const all: number[] = [];
    for (let i = h.next; i !== null; i = h.next) {
      h.begin(i, `r${i}`);
      came(i, fall.includes(i) ? 'lost' : 'done');
      all.push(i);
    }
    return all;
  };
  assert.deepEqual(made([]), [0, 1, 11, 12], 'the small pair is well: the larger ones instead');
  assert.deepEqual(made([1]), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 'the small pair falls: what of it');
  // The records make room for newer ones; what came of a try stays.
  heads.length = 0;
  assert.match(open().text(), /\n2\. [^\n]+\n   LOST after 2\.9s \| pictures \? \| last begun: go on near/);
  // Somebody asks for an earlier one once more: both are kept, and the hunt does not go back.
  const c = open();
  c.begin(4, 'more');
  heads.push({ ...lost(4), id: 'more' });
  assert.equal(c.next, null);
  assert.match(c.text(), /\n5\. [^\n]+\n   DONE[^\n]+\n   LOST/);
  c.begin(4, 'dead');
  c.undo(4);
  assert.equal(open().next, null);
  open().again();
  assert.equal(open().next, 0);
});

test('museum: a changed shader is really changed, and only where it is meant to be', () => {
  const at = Array.from({ length: 64 }, () => 0);
  const lids = { open: [at, at], closed: [at, at], smile: [at, at] };
  const pair = [[0, 0], [0, 0], [0, 0]];
  const g = new Glance({ balls: [[0.03, 0, 0], [-0.03, 0, 0]], strand: 2, lids, ends: [pair, pair] });
  const { fragmentShader } = g.eyes({}).material as ShaderMaterial;
  const index = altered(fragmentShader, 'index');
  assert.match(fragmentShader, /\w+\[(?:i|vEye)\b/);
  assert.doesNotMatch(index, /\w+\[[^\]\d]/, 'every number in brackets is known');
  for (let i = 0; i < 64; i++) assert.ok(index.includes(`uLid[${i}]`));
  assert.doesNotMatch(altered(fragmentShader, 'discard'), /discard|dissolve/);
  assert.doesNotMatch(altered(fragmentShader, 'fwidth'), /fwidth/);
  assert.doesNotMatch(altered(fragmentShader, 'noise'), /texture\(/);
  assert.throws(() => altered('void main() {}', 'fwidth'));
  assert.throws(() => altered(fragmentShader, 'nothing'));
});

test('museum: a piece made from other data keeps its triangles', () => {
  const g = new SphereGeometry(1, 7, 5);
  const n = g.index!.count;
  assert.equal(FORMS.wide(g).index!.array.constructor, Uint32Array);
  assert.deepEqual([...FORMS.wide(g).index!.array], [...g.index!.array]);
  assert.equal(FORMS.bare(g).index, null);
  assert.equal(FORMS.bare(g).getAttribute('position').count, n);
  const [a, b] = [FORMS.first(g).index!, FORMS.second(g).index!];
  assert.equal(a.count % 3, 0);
  assert.deepEqual([...a.array, ...b.array], [...g.index!.array]);
  // About as many as the hood has.
  assert.ok(Math.abs(FORMS.ball(g).index!.count / 55542 - 1) < 0.02);
});
