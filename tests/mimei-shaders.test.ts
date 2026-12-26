import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { analyse, type Bounds } from '../scripts/mimei/shaders/domain';
import { checked } from '../scripts/mimei/shaders/checked';
import { parse } from '../scripts/mimei/shaders/glsl';
import { broken } from '../scripts/mimei/shaders/judge';
import { SAFE } from '../src/mimei/core/safe';
import { buildHead } from '../src/mimei/face/head';

const root = 'src/mimei';
const files = (fs.readdirSync(root, { recursive: true }) as string[]).filter((f) => f.endsWith('.ts')).map((f) => path.join(root, f));
const none: Bounds = { uniforms: {}, samplers: { uNoise: [0, 1] }, attributes: {} };
const main = (body: string, head = '') => `${SAFE}\nprecision highp float; ${head} in vec2 vA; uniform float uK; uniform vec2 uEdge; uniform sampler2D uMap; out vec4 o;\nvoid main() { float x = vA.x; o = vec4(0.0); ${body} }`;
const found = (body: string, head = '', bounds = none) => analyse(main(body, head), 'fragment', bounds).findings.map((f) => f.kind);

/** Every place in the source where `what` is found, comments left out. */
const places = (what: RegExp, wrong: (m: RegExpMatchArray) => boolean, but: string[] = []) => files.filter((f) => !but.includes(path.basename(f))).flatMap((f) => {
  const text = fs.readFileSync(f, 'utf8');
  return [...text.matchAll(what)].filter(wrong).map((m) => `${f}:${text.slice(0, m.index).split('\n').length} ${m[0]}`);
});

test('museum: no shader has smoothstep with edges the wrong way round or equal, which GLSL leaves undefined', () => {
  assert.deepEqual(places(/\bsmoothstep\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*,/g, (m) => !(Number(m[1]) < Number(m[2]))), []);
});

test('museum: vectors are made unit, squares taken and angles measured with what is defined for every input', () => {
  // `normalize` of nothing, `pow` of something negative and `atan(0, 0)` are undefined: unit, sq and angle are not.
  assert.deepEqual(places(/(?<![.\w])normalize\(/g, () => true, ['safe.ts', 'kit.ts' /* cuts stone, draws nothing */]), []);
  assert.deepEqual(places(/\bpow\([^;\n]*?,\s*2\.0\)/g, (m) => !m[0].slice(4).includes('pow(') && !/Math/.test(m[0]), ['safe.ts']), []);
});

test('museum: the analysis finds everything that GLSL leaves undefined', () => {
  for (const [kind, body] of [
    ['smoothstep', 'o.x = smoothstep(3.0, 0.0, x);'], ['smoothstep', 'o.x = smoothstep(0.0, fwidth(x), x);'], ['smoothstep', 'o.x = smoothstep(uEdge.x, uEdge.y, x);'],
    ['pow', 'o.x = pow((x - 0.16) / 0.13, 2.0);'], ['pow', 'o.x = pow(0.5 + 0.5 * cos(x), 9.0);'], ['divide', 'o.x = 1.0 / x;'], ['divide', 'o.x = 1.0 / uK;'],
    ['normalize', 'o.xy = normalize(vA);'], ['sqrt', 'o.x = sqrt(x);'], ['inversesqrt', 'o.x = inversesqrt(abs(x));'], ['log', 'o.x = log(abs(x));'], ['asin', 'o.x = asin(x);'], ['acos', 'o.x = acos(x * 0.5);'],
    ['atan', 'o.x = atan(vA.y, vA.x);'], ['mod', 'o.x = mod(x, uK);'], ['clamp', 'o.x = clamp(x, uEdge.x, uEdge.y);'], ['index', 'float a[3] = float[3](0.0, 1.0, 2.0); o.x = a[int(x)];'],
    ['unset', 'float a; if (x > 0.0) a = 1.0; o.x = a;'], ['derivative', 'if (x > 0.5) discard; o.x = fwidth(x);'], ['derivative', 'if (x > 0.5) o = texture(uMap, vA);'], ['derivative', 'if (x > 0.5) return; o = texture(uMap, vA);'],
  ]) assert.ok(found(body).includes(kind as never), `${kind}: ${body}`);
  assert.equal(analyse('uniform sampler2D uMap; in vec2 aAt; void main() { gl_Position = texture(uMap, aAt); }', 'vertex', none).findings[0].kind, 'derivative');
});

test('museum: the analysis accepts what is defined', () => {
  for (const body of [
    'o.x = 1.0 - smoothstep(0.0, 3.0, x);', 'o.x = smoothstep(0.0, max(fwidth(x), 1e-6), x);', 'float d = (x - 0.16) / 0.13; o.x = exp(-(d * d));', 'o.x = pow(max(x, 0.0), 1.7);', 'o.x = 1.0 / max(x, 1e-4);',
    'o.xy = unit(vA);', 'o.x = angle(vA.y, vA.x);', 'o.x = sqrt(max(0.0, x));', 'o.x = asin(clamp(x, -1.0, 1.0));', 'float a[3] = float[3](0.0, 1.0, 2.0); o.x = a[clamp(int(x), 0, 2)];',
    'vec4 t = texture(uMap, vA); if (x > 0.5) discard; o = t;', 'if (x > 0.5) o = textureLod(uMap, vA, 0.0);', 'if (uK > 0.5) o = texture(uMap, vA);',
  ]) assert.deepEqual(found(body), [], body);
});

test('museum: what arrives between corners may lie beyond them, where a pixel has several samples', () => {
  const corners = analyse('in float aHigh; out float vHigh; flat out float vSame; void main() { vHigh = clamp(aHigh, 0.0, 1.0); vSame = vHigh; gl_Position = vec4(0.0); }', 'vertex', none).out;
  const seen = (body: string) => analyse(`precision highp float; in float vHigh; flat in float vSame; out vec4 o; void main() { o = vec4(${body}); }`, 'fragment', none, corners).findings.length;
  assert.equal(seen('pow(vHigh, 1.6)'), 1);
  assert.equal(seen('pow(vSame, 1.6)'), 0);
});

test('museum: a shader that watches itself is still a shader, and knows every place that can go wrong', () => {
  const { source, sites } = checked(main('o.x = pow(x, 2.5) / uK + smoothstep(uEdge.x, uEdge.y, x);'), 'fragment');
  assert.deepEqual(new Set(sites.map((s) => s.what)), new Set(['pow', '/', 'smoothstep', 'normalize', 'atan', 'result']));
  assert.ok(parse(source).decls.length > 10);
});

test('museum: numbers beyond what the program promises its shaders are noticed', () => {
  const told = (x: number) => [{ shaders: {}, faults: [], hits: [], notes: [], counts: {}, programs: [{ id: 0, v: '', f: '', draws: 1, watched: true, attribs: [], uniforms: [{ name: 'uReach', range: { min: [x], max: [x] } }] }] }];
  assert.equal(broken(told(9)).length, 0);
  assert.equal(broken(told(0)).length, 1);
});

test('museum: every number of the head begins on a word of four bytes', () => {
  const tri = new Uint32Array([0, 1, 2]);
  const field = (n: string) => (n === 'tri' ? tri : n === 'weld' ? new Uint32Array([0, 1, 2]) : n === 'uv' ? new Uint16Array(6) : n === 'part' ? new Uint8Array(12) : new Int8Array(27));
  const open = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]);
  const { geometry } = buildHead({ count: 3, welded: 3 } as never, open, new Float32Array(9), new Float32Array(9), field);
  for (const [name, a] of Object.entries(geometry.attributes)) {
    assert.equal((a.itemSize * a.array.BYTES_PER_ELEMENT) % 4, 0, name);
    assert.equal(a.count, 3, name);
  }
  assert.deepEqual([...geometry.attributes.normal.array].slice(0, 3), [0, 0, 32767]);
});
