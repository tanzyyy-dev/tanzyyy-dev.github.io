import test from 'node:test';
import assert from 'node:assert/strict';
import { differ, judge, LAB, type Condition, type Draw } from '../scripts/mimei/shaders/compared';
import { altered, FORMS, HUNT, WAYS } from '../src/mimei/debug/hunt';

const draw = (name: string, more: Draw = {}): Draw => ({ name, target: 'target', viewport: '0,0,8,8', samples: '4', vertex: 'v', fragment: 'f', count: '6', ...more });
const picture = () => [draw('face-hood'), draw('face-mouth'), draw('Mesh1', { target: 'screen' })];
const named = (n: string) => LAB.find((c) => c.name === n) as Condition;

test('museum: the check of the laboratory finds what is the same, what differs, and in which draw', () => {
  assert.deepEqual(differ(picture(), picture()).lines, []);
  const b = picture();
  b[0].fragment = 'other';
  assert.deepEqual(differ(picture(), b).changed, [['face-hood into target 8x8', 'fragment']]);
  assert.deepEqual(differ(picture(), b.slice(1)).gone, ['face-hood into target 8x8']);
  assert.ok(differ(picture(), [picture()[1], picture()[0], picture()[2]]).order);
});

test('museum: a condition that does nothing, too much, or something else is not let through', () => {
  const change = (f: (d: Draw[]) => void) => { const b = picture(); f(b); return b; };
  const wide = named('wide');
  assert.deepEqual(judge(wide, picture(), change((d) => (d[0].indexType = '5125'))).faults, []);
  assert.equal(judge(wide, picture(), picture()).faults.length, 1, 'nothing changed');
  assert.equal(judge(wide, picture(), change((d) => { d[0].indexType = '5125'; d[1].samples = '0'; })).faults.length, 1, 'something else as well');
  assert.equal(judge(wide, picture(), change((d) => (d[1].indexType = '5125'))).faults.length, 2, 'the wrong piece');
  assert.equal(judge(wide, picture(), change((d) => { d[0].indexType = '5125'; d.pop(); })).faults.length, 1, 'a pass is missing');
  assert.equal(judge(named('last'), picture(), picture()).faults.length, 1, 'the order stayed');
});

test('museum: every condition of the hunt is among those that are checked', () => {
  const checked = LAB.map((c) => c.query).join('&');
  for (const { query } of HUNT.tries) for (const [k, v] of Object.entries(query)) if (!['time', 'show'].includes(k)) assert.ok(checked.includes(`${k}=${v}`), `${k}=${v} is not checked`);
  for (const f of Object.keys(FORMS)) assert.ok(checked.includes(`form=hood:${f}`), f);
  // These three were only used by hunts that are over.
  for (const w of Object.keys(WAYS)) assert.ok(checked.includes(`:${w}`) || ['index', 'fwidth', 'noise'].includes(w), w);
});

test('museum: `own` gives every call its own copy, also of what calls it in turn, and changes nothing else', () => {
  const s = altered(`vec3 atmosphere(vec3 d) { if (d.y > 0.0) { return d; } return -d; }
vec3 sky(vec3 n) { return atmosphere(n) + atmosphere(-n); }
void main() { c = sky(a) + sky(b) + atmosphere(e); }`, 'own');
  assert.equal(s.match(/vec3 atmosphere_\d\(vec3 d\) \{ if \(d\.y > 0\.0\) \{ return d; \} return -d; \}/g)?.length, 5);
  const calls = [...s.matchAll(/(?<!vec3 )\b(atmosphere|sky)_\d\(/g)].map((m) => m[0]);
  assert.equal(calls.length, 7);
  assert.equal(new Set(calls).size, 7, 'nobody shares one');
  assert.ok(!/\b(atmosphere|sky)\(/.test(s));
  assert.throws(() => altered('void main() {}', 'own'));
});
