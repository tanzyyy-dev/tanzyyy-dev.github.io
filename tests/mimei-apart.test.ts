import assert from 'node:assert/strict';
import test from 'node:test';
import { apart, LONG, together } from '../src/mimei/core/apart';
import { GLSL } from '../src/mimei/core/shared';

const SMALL = `uniform float a; /* atmosphere( { */
vec3 atmosphere(vec3 d) { if (d.y > 0.0) { return d; } return -d; } // atmosphere(x) }
vec3 sky(vec3 n) { return atmosphere(n) + atmosphere(-n); }
vec3 never(vec3 n) { return atmosphere(n); }
vec3 other(vec3 n) { return n; }
void main() { c = sky(e) + sky(f) + atmosphere(e) + other(e) + other(f); }`;
/** How often each function is called, without its own beginning. */
const called = (s: string) => {
  const text = s.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
  return [...text.matchAll(/\bvec3 (\w+)\(vec3 \w+\) \{/g)].map(([, name]) => [name, [...text.matchAll(new RegExp(`\\b${name}\\(`, 'g'))].length - 1] as const);
};
test('museum: a long function has one copy for every place that calls it, and so has whoever calls it', () => {
  const s = apart(SMALL);
  const n = called(s);
  assert.equal(n.filter(([k]) => k.startsWith('atmosphere')).length, 5);
  assert.equal(n.filter(([k]) => k.startsWith('sky')).length, 2);
  for (const [k, times] of n) assert.equal(times, k === 'other' ? 2 : 1, k);
  assert.ok(!s.includes('never'), 'what nobody calls is left out');
  assert.equal(s.split('{').length, s.split('}').length);
  assert.ok(together(s).includes('void main() { c = sky(e) + sky(f) + atmosphere(e) + other(e) + other(f); }'));
});
test('museum: done twice, or without a long function, nothing changes; two of one name are refused', () => {
  assert.equal(apart(apart(SMALL)), apart(SMALL));
  const none = 'float f(float x) { return x; }\nvoid main() { o = f(1.0) + f(2.0); }';
  assert.equal(apart(none), none);
  assert.throws(() => apart(`vec3 atmosphere(float x) { return vec3(x); }\n${SMALL}`));
});
test('museum: the sky that all shaders share is among them', () => {
  assert.ok(LONG.includes('atmosphere'));
  const s = apart(`${GLSL}\nvoid main() { o = applyFog(atmosphere(a), b, c) + applyFog(d, b, c); }`);
  for (const [k, times] of called(s)) if (/^(atmosphere|fogColor|applyFog)/.test(k)) assert.equal(times, 1, k);
  assert.equal(called(s).filter(([k]) => k.startsWith('atmosphere')).length, 3);
});
