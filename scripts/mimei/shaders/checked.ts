/**
 * The same shader, watching itself: every operation whose result GLSL ES 3.00
 * leaves undefined for some input tests that input first. What it paints is
 * not its picture but the number of the place that was given such an input.
 */
import { constant, parse, print, type Decl, type Expr, type Rewrite, type Shader, type Stmt, type Var } from './glsl';

export interface Site { what: string; at: number; text: string }
export interface Checked { source: string; sites: Site[] }
/** Numbers beyond those of the places in the text. */
export const POSITION = 60001;
export const RESULT = 60002;

const T = ['float', 'vec2', 'vec3', 'vec4'];
const any = (t: string, op: string, a: string, b: string) => (t === 'float' ? `(${a} ${op} ${b})` : `any(${{ '<': 'lessThan', '<=': 'lessThanEqual', '>': 'greaterThan', '>=': 'greaterThanEqual', '==': 'equal' }[op]}(${a}, ${b}))`);
const each = (t: string, v: string) => (t === 'float' ? v : `${t}(${v})`);
const bad = (t: string, v: string) => (t === 'float' ? `(isnan(${v}) || isinf(${v}))` : `(any(isnan(${v})) || any(isinf(${v})))`);

function helpers() {
  const out = ['uint bad_ = 0u;', 'bool gone_ = false;', 'void chk_(bool wrong, uint id) { if (wrong && !gone_ && bad_ == 0u) bad_ = id; }'];
  const fn = (ret: string, name: string, params: string, wrong: string, value: string) => out.push(`${ret} ${name}(${params}, uint id) { chk_(${wrong}, id); return ${value}; }`);
  for (const t of T) {
    const zero = each(t, '0.0');
    const one = each(t, '1.0');
    fn(t, 'pow_', `${t} a, ${t} b`, t === 'float' ? '(a < 0.0 || (a == 0.0 && b <= 0.0))' : `(any(lessThan(a, ${zero})) || any(equal(vec4(greaterThan(${t === 'vec4' ? 'abs(a)' : t === 'vec3' ? 'vec4(abs(a), 1.0)' : 'vec4(abs(a), 1.0, 1.0)'}, vec4(0.0))) + vec4(greaterThan(${t === 'vec4' ? 'b' : t === 'vec3' ? 'vec4(b, 1.0)' : 'vec4(b, 1.0, 1.0)'}, vec4(0.0))), vec4(0.0))))`, 'pow(a, b)');
    fn(t, 'smoothstep_', `${t} a, ${t} b, ${t} x`, any(t, '>=', 'a', 'b'), 'smoothstep(a, b, x)');
    if (t !== 'float') fn(t, 'smoothstep_', `float a, float b, ${t} x`, 'a >= b', 'smoothstep(a, b, x)');
    fn(t, 'clamp_', `${t} x, ${t} a, ${t} b`, any(t, '>', 'a', 'b'), 'clamp(x, a, b)');
    if (t !== 'float') fn(t, 'clamp_', `${t} x, float a, float b`, 'a > b', 'clamp(x, a, b)');
    fn(t, 'normalize_', `${t} a`, 'dot(a, a) == 0.0', 'normalize(a)');
    fn(t, 'sqrt_', `${t} a`, any(t, '<', 'a', zero), 'sqrt(a)');
    fn(t, 'inversesqrt_', `${t} a`, any(t, '<=', 'a', zero), 'inversesqrt(a)');
    fn(t, 'log_', `${t} a`, any(t, '<=', 'a', zero), 'log(a)');
    fn(t, 'log2_', `${t} a`, any(t, '<=', 'a', zero), 'log2(a)');
    fn(t, 'asin_', `${t} a`, any(t, '>', 'abs(a)', one), 'asin(a)');
    fn(t, 'acos_', `${t} a`, any(t, '>', 'abs(a)', one), 'acos(a)');
    fn(t, 'atan_', `${t} a, ${t} b`, any(t, '==', 'abs(a) + abs(b)', zero), 'atan(a, b)');
    fn(t, 'mod_', `${t} a, ${t} b`, any(t, '==', 'b', zero), 'mod(a, b)');
    if (t !== 'float') fn(t, 'mod_', `${t} a, float b`, 'b == 0.0', 'mod(a, b)');
    fn(t, 'div_', `${t} a, ${t} b`, any(t, '==', 'b', zero), 'a / b');
    if (t !== 'float') {
      fn(t, 'div_', `${t} a, float b`, 'b == 0.0', 'a / b');
      fn(t, 'div_', `float a, ${t} b`, any(t, '==', 'b', zero), 'a / b');
    }
  }
  for (const m of ['mat2', 'mat3', 'mat4']) {
    fn(m, 'div_', `${m} a, float b`, 'b == 0.0', 'a / b');
    fn(m, 'inverse_', `${m} a`, 'determinant(a) == 0.0', 'inverse(a)');
  }
  fn('float', 'atan_', 'float a', 'false', 'atan(a)');
  for (const t of ['int', 'uint']) {
    const z = t === 'int' ? '0' : '0u';
    fn(t, 'div_', `${t} a, ${t} b`, `b == ${z}`, 'a / b');
    fn(t, 'rem_', `${t} a, ${t} b`, t === 'int' ? '(b == 0 || a < 0 || b < 0)' : 'b == 0u', 'a % b');
    fn(t, 'clamp_', `${t} x, ${t} a, ${t} b`, 'a > b', 'clamp(x, a, b)');
    fn(t, 'idx_', `${t} i, ${t} n`, t === 'int' ? '(i < 0 || i >= n)' : 'i >= n', t === 'int' ? 'clamp(i, 0, n - 1)' : 'min(i, n - 1u)');
  }
  fn('ivec2', 'div_', 'ivec2 a, int b', 'b == 0', 'a / b');
  fn('ivec2', 'rem_', 'ivec2 a, int b', '(b <= 0 || any(lessThan(a, ivec2(0))))', 'a % b');
  fn('ivec2', 'rem_', 'ivec2 a, ivec2 b', '(any(lessThanEqual(b, ivec2(0))) || any(lessThan(a, ivec2(0))))', 'a % b');
  for (const n of [2, 3, 4]) {
    fn(`ivec${n}`, 'clamp_', `ivec${n} x, ivec${n} a, ivec${n} b`, 'any(greaterThan(a, b))', 'clamp(x, a, b)');
    fn(`ivec${n}`, 'clamp_', `ivec${n} x, int a, int b`, 'a > b', 'clamp(x, a, b)');
  }
  // A number that does not fit has no defined whole number.
  fn('int', 'int_', 'float a', '!(abs(a) < 2147483648.0)', 'int(a)');
  fn('uint', 'uint_', 'float a', '!(a > -1.0 && a < 4294967296.0)', 'uint(a)');
  for (const t of ['int', 'uint', 'bool']) {
    fn('int', 'int_', `${t} a`, 'false', 'int(a)');
    fn('uint', 'uint_', `${t} a`, 'false', 'uint(a)');
  }
  for (const n of [2, 3, 4]) {
    fn(`ivec${n}`, `ivec${n}_`, `vec${n} a`, `!all(lessThan(abs(a), vec${n}(2147483648.0)))`, `ivec${n}(a)`);
    fn(`uvec${n}`, `uvec${n}_`, `vec${n} a`, `!all(greaterThan(a, vec${n}(-1.0)))`, `uvec${n}(a)`);
    for (const t of ['int', `ivec${n}`, `uvec${n}`]) fn(`ivec${n}`, `ivec${n}_`, `${t} a`, 'false', `ivec${n}(a)`);
    for (const t of [`ivec${n}`, `uvec${n}`, 'uint']) fn(`uvec${n}`, `uvec${n}_`, `${t} a`, 'false', `uvec${n}(a)`);
  }
  for (const [s, r] of [['sampler2D', 'vec4'], ['isampler2D', 'ivec4'], ['usampler2D', 'uvec4']]) {
    out.push(`${r} texelFetch_(highp ${s} s, ivec2 p, int l, uint id) { ivec2 z = textureSize(s, l); chk_(any(lessThan(p, ivec2(0))) || any(greaterThanEqual(p, z)), id); return texelFetch(s, p, l); }`);
  }
  return out.join('\n');
}
const HELPERS = helpers();
const WATCHED: Record<string, number[]> = {
  pow: [2], smoothstep: [3], clamp: [3], normalize: [1], sqrt: [1], inversesqrt: [1], log: [1], log2: [1], asin: [1], acos: [1], atan: [1, 2], mod: [2], inverse: [1], texelFetch: [3],
  int: [1], uint: [1], ivec2: [1], ivec3: [1], ivec4: [1], uvec2: [1], uvec3: [1], uvec4: [1],
};

type Sizes = Map<string, number[]>;
/** How many parts can be asked for, from the outside in. */
function sizes(v: Var, known: (n: string) => number | undefined): number[] {
  const out: number[] = [];
  if (v.size) out.push(constant(v.size, known) || (v.init?.k === 'call' ? v.init.args.length : 0));
  const m = /^mat(\d)(?:x(\d))?$/.exec(v.type);
  if (m) out.push(+m[1], +(m[2] ?? m[1]));
  const w = /^[iub]?vec(\d)$/.exec(v.type);
  if (w) out.push(+w[1]);
  return out;
}

export function checked(source: string | Shader, stage: 'vertex' | 'fragment'): Checked {
  const shader = typeof source === 'string' ? parse(source) : source;
  const sites: Site[] = [];
  const site = (what: string, e: Expr) => {
    sites.push({ what, at: e.at, text: print(e) });
    return `${sites.length}u`;
  };
  const consts = new Map<string, number>();
  const known = (n: string) => consts.get(n);
  const global: Sizes = new Map();
  const mine = new Set(shader.decls.flatMap((d) => (d.k === 'fn' ? [d.name] : [])));
  let local: Sizes = new Map();
  const note = (v: Var, to: Sizes) => {
    if (v.quals.includes('const') && v.init) {
      const n = constant(v.init, known);
      if (Number.isInteger(n)) consts.set(v.name, n);
    }
    to.set(v.name, sizes(v, known));
  };
  const left = (e: Expr): number[] | null => {
    if (e.k === 'id') return local.get(e.name) ?? global.get(e.name) ?? null;
    if (e.k === 'index') return left(e.of)?.slice(1) ?? null;
    return null;
  };
  const rewrite: Rewrite = (e, plain) => {
    const w = (x: Expr) => rewrite(x, plain) ?? plain(x);
    if (e.k === 'call' && !mine.has(e.name) && e.array === null && WATCHED[e.name]?.includes(e.args.length)) return `${e.name}_(${e.args.map(w).join(', ')}, ${site(e.name, e)})`;
    if (e.k === 'bin' && (e.op === '/' || e.op === '%') && !(e.b.k === 'num' && e.b.v !== 0)) return `${e.op === '/' ? 'div_' : 'rem_'}(${w(e.a)}, ${w(e.b)}, ${site(e.op, e)})`;
    if (e.k === 'set' && (e.op === '/=' || e.op === '%=')) return `(${w(e.to)} = ${e.op === '/=' ? 'div_' : 'rem_'}(${w(e.to)}, ${w(e.v)}, ${site(e.op, e)}))`;
    if (e.k === 'index' && !(e.by.k === 'num')) {
      const n = left(e.of)?.[0];
      if (!n) throw new Error(`line ${e.at}: how long is ${print(e.of)}?`);
      return `${w(e.of)}[idx_(${w(e.by)}, ${n}, ${site('[]', e)})]`;
    }
    return null;
  };
  const ex = (e: Expr) => print(e, rewrite);
  const quals = (v: Var) => v.quals.map((q) => q + ' ').join('');
  const size = (v: Var) => (v.size ? `[${v.size.k === 'num' && !v.size.text ? '' : print(v.size)}]` : '');
  const variable = (v: Var, fixed: boolean) => `${quals(v)}${v.type} ${v.name}${size(v)}${v.init ? ` = ${fixed || v.quals.includes('const') ? print(v.init) : ex(v.init)}` : ''};`;
  const st = (s: Stmt, main: boolean): string => {
    switch (s.k) {
      case 'var': note(s, local); return variable(s, false);
      case 'expr': return `${ex(s.e)};`;
      case 'block': return `{ ${s.body.map((x) => st(x, main)).join('\n')} }`;
      case 'cond': return `if (${ex(s.c)}) { ${st(s.a, main)} }${s.b ? ` else { ${st(s.b, main)} }` : ''}`;
      case 'for': {
        const init = s.init.map((x) => st(x, main)).join(' ');
        const one = s.init.length < 2 ? init || ';' : null;
        const loop = `for (${one ?? ';'} ${s.c ? ex(s.c) : ''}; ${s.step ? ex(s.step) : ''}) { ${st(s.body, main)} }`;
        return one ? loop : `{ ${init} ${loop} }`;
      }
      case 'while': return s.first ? `do { ${st(s.body, main)} } while (${ex(s.c)});` : `while (${ex(s.c)}) { ${st(s.body, main)} }`;
      case 'switch': return `switch (${ex(s.e)}) { ${s.body.map((x) => (x.k === 'case' ? (x.e ? `case ${ex(x.e)}:` : 'default:') : st(x, main))).join('\n')} }`;
      case 'return': return s.e ? `return ${ex(s.e)};` : 'return;';
      case 'discard': return main ? '{ gone_ = true; return; }' : 'gone_ = true;';
      default: return `${s.k};`;
    }
  };
  const results: Var[] = [];
  const decl = (d: Decl): string => {
    if (d.k === 'precision') return `precision ${d.prec} ${d.type};`;
    if (d.k === 'struct') return `struct ${d.name} { ${d.fields.map((f) => variable(f, true)).join(' ')} };`;
    if (d.k === 'var') {
      note(d, global);
      if (stage === 'fragment' && d.quals.includes('out')) {
        results.push(d);
        return `highp ${d.type} ${d.name}${size(d)};`;
      }
      if (stage === 'vertex' && d.quals.includes('out')) results.push(d);
      return variable(d, true);
    }
    local = new Map(d.params.map((p) => [p.name, sizes(p, known)]));
    const head = `${d.ret} ${d.name === 'main' ? 'main_' : d.name}(${d.params.map((p) => `${quals(p)}${p.type} ${p.name}${size(p)}`).join(', ')})`;
    return d.body ? `${head} {\n${d.body.map((s) => st(s, d.name === 'main')).join('\n')}\n}` : `${head};`;
  };
  const body = shader.decls.map(decl).join('\n');
  const finite = results.filter((v) => !v.size && T.includes(v.type)).map((v) => `chk_(${bad(v.type, v.name)}, ${site('result', { k: 'id', name: v.name, at: v.at })});`).join(' ');
  const head = `#version 300 es\n${shader.extensions.map((x) => `#extension ${x}`).join('\n')}\nprecision highp float;\nprecision highp int;\n`;
  const end = stage === 'vertex'
    ? `flat out highp uint fault_;\nvoid main() { main_(); ${finite} chk_(${bad('vec4', 'gl_Position')}, ${POSITION}u); fault_ = bad_; }`
    : `flat in highp uint fault_;\nlayout(location = 0) out highp vec4 told_;\nvoid main() { main_(); if (!gone_) { ${finite} } uint n = bad_ != 0u ? bad_ : fault_; if (n == 0u) discard; told_ = vec4(float(n & 255u) / 255.0, float(n >> 8) / 255.0, bad_ != 0u ? 1.0 : 0.0, 1.0); }`;
  return { source: `${head}${HELPERS}\n${body}\n${end}\n`, sites };
}
