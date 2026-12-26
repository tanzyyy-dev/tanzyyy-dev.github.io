/**
 * What can the numbers in a shader be? The whole program is worked through
 * with ranges instead of numbers, and every operation that GLSL ES 3.00 leaves
 * undefined somewhere has to be shown never to be asked for that. What cannot
 * be shown is told, with the reason.
 */
import { constant, parse, print, type Expr, type Fn, type Shader, type Stmt, type Var } from './glsl';

export type Iv = readonly [lo: number, hi: number];
interface Vec { k: 'v'; c: Iv[]; /** Length of the whole. */ len: Iv; dyn: boolean; und: boolean[]; whole: boolean }
interface Mat { k: 'm'; cols: number; rows: number; el: Iv; dyn: boolean; und: boolean }
interface Arr { k: 'a'; of: Val; n: number }
interface Rec { k: 's'; f: Map<string, Val> }
interface Tex { k: 'x'; name: string; type: string }
export type Val = Vec | Mat | Arr | Rec | Tex;

export type Kind = 'pow' | 'smoothstep' | 'clamp' | 'sqrt' | 'inversesqrt' | 'log' | 'asin' | 'acos' | 'atan' | 'mod' | 'divide' | 'remainder' | 'normalize' | 'index' | 'unset' | 'derivative' | 'unwritten' | 'shift';
export interface Finding { kind: Kind; at: number; text: string; why: string }
/** Ranges that are promised for what comes from outside; a check in the browser holds the values to it. */
export interface Bounds { uniforms: Record<string, Iv | Iv[]>; samplers: Record<string, Iv | Iv[]>; attributes: Record<string, Iv | Iv[]>; /** Vectors that are never zero. */ solid?: Set<string> }
export interface Result { findings: Finding[]; checked: number; out: Map<string, Val> }

const { min, max, abs, sqrt, pow, exp, log, floor, ceil, PI } = Math;
const ANY: Iv = [-Infinity, Infinity];
const show = (i: Iv) => `[${i.map((x) => (Number.isInteger(x) ? x : +x.toPrecision(4))).join(', ')}]`;
const hull = (a: Iv, b: Iv): Iv => [min(a[0], b[0]), max(a[1], b[1])];
const ok = (x: number, or: number) => (Number.isNaN(x) ? or : x);
const add = (a: Iv, b: Iv): Iv => [ok(a[0] + b[0], -Infinity), ok(a[1] + b[1], Infinity)];
const neg = (a: Iv): Iv => [-a[1] + 0, -a[0] + 0];
const sub = (a: Iv, b: Iv) => add(a, neg(b));
const mul = (a: Iv, b: Iv): Iv => {
  const p = [a[0] * b[0], a[0] * b[1], a[1] * b[0], a[1] * b[1]].map((x) => ok(x, 0));
  return [min(...p) + 0, max(...p) + 0];
};
const nonzero = (a: Iv) => a[0] > 0 || a[1] < 0;
const div = (a: Iv, b: Iv): Iv => (nonzero(b) ? mul(a, [1 / b[1], 1 / b[0]]) : b[0] === 0 && a[0] >= 0 ? [0, Infinity] : ANY);
const square = (a: Iv): Iv => (a[0] >= 0 ? [a[0] * a[0], a[1] * a[1]] : a[1] <= 0 ? [a[1] * a[1], a[0] * a[0]] : [0, max(a[0] * a[0], a[1] * a[1])]);
const magnitude = (a: Iv): Iv => (a[0] >= 0 ? a : a[1] <= 0 ? neg(a) : [0, max(-a[0], a[1])]);
const root = (a: Iv): Iv => [sqrt(max(a[0], 0)), sqrt(max(a[1], 0))];
const lengthOf = (c: Iv[]): Iv => root(c.map(square).reduce(add, [0, 0]));
const powers = (x: Iv, y: Iv): Iv => {
  const a: Iv = [max(x[0], 0), max(x[1], 0)];
  const p = [pow(a[0], y[0]), pow(a[0], y[1]), pow(a[1], y[0]), pow(a[1], y[1])].map((v) => ok(v, Infinity));
  return [min(...p), max(...p)];
};

const num = (i: Iv, dyn = false, whole = false): Vec => ({ k: 'v', c: [i], len: magnitude(i), dyn, und: [false], whole });
const vec = (c: Iv[], dyn: boolean, len: Iv = lengthOf(c), whole = false): Vec => ({ k: 'v', c, len, dyn, und: c.map(() => false), whole });
const width = (t: string) => (/^[iub]?vec(\d)$/.exec(t) ? +t.at(-1)! : /^(float|int|uint|bool)$/.test(t) ? 1 : 0);
const isWhole = (t: string) => /^([iu]vec\d|int|uint)$/.test(t);
const COMP: Record<string, number> = { x: 0, y: 1, z: 2, w: 3, r: 0, g: 1, b: 2, a: 3, s: 0, t: 1, p: 2, q: 3 };
const joinAll = (list: Iv[]) => list.reduce(hull);

function join(a: Val, b: Val): Val {
  if (a === b) return a;
  if (a.k === 'v' && b.k === 'v') return { k: 'v', c: a.c.map((x, i) => hull(x, b.c[i])), len: hull(a.len, b.len), dyn: a.dyn || b.dyn, und: a.und.map((x, i) => x || b.und[i]), whole: a.whole };
  if (a.k === 'm' && b.k === 'm') return { ...a, el: hull(a.el, b.el), dyn: a.dyn || b.dyn, und: a.und || b.und };
  if (a.k === 'a' && b.k === 'a') return { ...a, of: join(a.of, b.of) };
  if (a.k === 's' && b.k === 's') return { k: 's', f: new Map([...a.f].map(([k, v]) => [k, join(v, b.f.get(k)!)])) };
  return a;
}
const same = (a: Val, b: Val): boolean => {
  if (a === b) return true;
  if (a.k === 'v' && b.k === 'v') return a.dyn === b.dyn && a.len[0] === b.len[0] && a.len[1] === b.len[1] && a.c.every((x, i) => x[0] === b.c[i][0] && x[1] === b.c[i][1] && a.und[i] === b.und[i]);
  if (a.k === 'm' && b.k === 'm') return a.dyn === b.dyn && a.und === b.und && a.el[0] === b.el[0] && a.el[1] === b.el[1];
  if (a.k === 'a' && b.k === 'a') return same(a.of, b.of);
  if (a.k === 's' && b.k === 's') return [...a.f].every(([k, v]) => same(v, b.f.get(k)!));
  return true;
};
const STEPS = [0, 1e-3, 1, 1e4];
const loosen = (a: Iv, b: Iv): Iv => [b[0] < a[0] ? -([...STEPS, Infinity].find((s) => -s <= b[0] || s === Infinity)!) + 0 : b[0], b[1] > a[1] ? [...STEPS, Infinity].find((s) => s >= b[1])! : b[1]];
/** Wherever a round of a loop has widened a range, it is taken to go on doing so. */
function widen(a: Val, b: Val): Val {
  if (a.k === 'v' && b.k === 'v') return { ...b, c: b.c.map((x, i) => loosen(a.c[i], x)), len: loosen(a.len, b.len) };
  if (a.k === 'm' && b.k === 'm') return { ...b, el: loosen(a.el, b.el) };
  if (a.k === 'a' && b.k === 'a') return { ...b, of: widen(a.of, b.of) };
  if (a.k === 's' && b.k === 's') return { k: 's', f: new Map([...b.f].map(([k, v]) => [k, widen(a.f.get(k)!, v)])) };
  return b;
}
const dynamic = (v: Val): boolean => (v.k === 'v' || v.k === 'm' ? v.dyn : v.k === 'a' ? dynamic(v.of) : v.k === 's' ? [...v.f.values()].some(dynamic) : false);
const tainted = (v: Val): Val => (v.k === 'v' || v.k === 'm' ? { ...v, dyn: true } : v.k === 'a' ? { ...v, of: tainted(v.of) } : v.k === 's' ? { k: 's', f: new Map([...v.f].map(([k, x]) => [k, tainted(x)])) } : v);
/**
 * What arrives between corners. With several samples to a pixel its middle may lie outside
 * the triangle, and then the value lies outside those of the corners: only what is the same at all of them keeps its range.
 */
const beyond = (v: Val): Val => (v.k === 'v' ? (v.dyn ? { ...v, c: v.c.map(() => ANY), len: [0, Infinity] as Iv } : v) : v.k === 'm' ? (v.dyn ? { ...v, el: ANY } : v) : v.k === 'a' ? { ...v, of: beyond(v.of) } : v);
const keyOf = (v: Val): string => (v.k === 'v' ? `${v.c.join('|')};${v.len};${+v.dyn}${v.und.some(Boolean) ? 'u' + v.und : ''}` : v.k === 'm' ? `m${v.el}${+v.dyn}` : v.k === 'a' ? `a${keyOf(v.of)}` : v.k === 's' ? [...v.f.values()].map(keyOf).join('/') : v.name);

type Env = Map<string, Val>;
interface Flow { env: Env; /** Not every neighbour is here. */ apart: string; /** Nobody comes here any more. */ dead: boolean }
interface Frame { fn: Fn; back: Val | null; ends: Env | null; apart: string; broke: { envs: Env[]; next: Env[]; apart: string } | null }

const INT_FN = /^(int|uint|[iu]vec\d)$/;
const DERIVED = new Set(['dFdx', 'dFdy', 'fwidth', 'texture', 'textureProj', 'textureOffset']);

export function analyse(source: string | Shader, stage: 'vertex' | 'fragment', bounds: Bounds, incoming: Map<string, Val> = new Map()): Result {
  const shader = typeof source === 'string' ? parse(source) : source;
  const found = new Map<string, Finding>();
  const seen = new Set<string>();
  const structs = new Map(shader.decls.flatMap((d) => (d.k === 'struct' ? [[d.name, d] as const] : [])));
  const fns = new Map<string, Fn[]>();
  for (const d of shader.decls) if (d.k === 'fn' && d.body) fns.set(d.name, [...(fns.get(d.name) ?? []), d]);
  const consts = new Map<string, number>();
  const known = (n: string) => consts.get(n);
  const outs: Var[] = [];
  const ins = new Set<string>();
  const globals = new Set<string>();
  /** Uniforms: whatever is learnt about them, all pixels see the same. */
  const fixed = new Set<string>();
  const memo = new Map<string, { back: Val | null; env: Map<string, Val>; apart: boolean }>();
  let quiet = 0;
  let depth = 0;

  const demand = (kind: Kind, e: Expr, fine: boolean, why: () => string) => {
    if (quiet) return;
    const key = `${kind} ${e.at} ${print(e)}`;
    seen.add(key);
    if (!fine && !found.has(key)) found.set(key, { kind, at: e.at, text: print(e), why: why() });
  };
  const blank = (type: string, size: Expr | null, make: (n: number, whole: boolean) => Vec, el: Iv, dyn: boolean, und: boolean): Val => {
    if (size) {
      return { k: 'a', of: blank(type, null, make, el, dyn, und), n: constant(size, known) };
    }
    const n = width(type);
    if (n) return make(n, isWhole(type));
    const m = /^mat(\d)(?:x(\d))?$/.exec(type);
    if (m) return { k: 'm', cols: +m[1], rows: +(m[2] ?? m[1]), el, dyn, und };
    const s = structs.get(type);
    if (s) return { k: 's', f: new Map(s.fields.map((f) => [f.name, blank(f.type, f.size, make, el, dyn, und)])) };
    return { k: 'x', name: '', type };
  };
  const given = (v: Var, table: Record<string, Iv | Iv[]>, dyn: boolean): Val => {
    const b = table[v.name];
    const of = (i: number, n: number): Iv => (!b ? ANY : typeof b[0] === 'number' ? (b as Iv) : (b as Iv[])[n === 1 ? 0 : i] ?? ANY);
    return blank(v.type, v.size, (n, whole) => {
      const x = vec(Array.from({ length: n }, (_, i) => (v.type.startsWith('b') ? [0, 1] as Iv : of(i, n))), dyn, undefined, whole);
      return bounds.solid?.has(v.name) ? { ...x, len: [max(x.len[0], 1e-6), x.len[1]] } : x;
    }, ANY, dyn, false);
  };
  const unset = (type: string, size: Expr | null): Val => blank(type, size, (n, whole) => ({ k: 'v', c: Array.from({ length: n }, () => ANY), len: [0, Infinity], dyn: false, und: Array.from({ length: n }, () => true), whole }), ANY, false, true);

  /* --------------------------------------------------------------- terms */
  type Terms = { c: number; t: Map<string, { k: number; e: Expr }> };
  /** A sum of terms, so that what stands on both sides of a difference falls out of it. */
  const terms = (e: Expr): Terms => {
    const none = (c: number): Terms => ({ c, t: new Map() });
    const plus = (a: Terms, b: Terms, k: number): Terms => {
      const t = new Map(a.t);
      for (const [n, x] of b.t) {
        const v = (t.get(n)?.k ?? 0) + k * x.k;
        if (abs(v) < 1e-12) t.delete(n);
        else t.set(n, { k: v, e: x.e });
      }
      return { c: a.c + k * b.c, t };
    };
    if (e.k === 'num') return none(e.v);
    if (e.k === 'un' && e.op === '-') return plus(none(0), terms(e.of), -1);
    if (e.k === 'bin' && (e.op === '+' || e.op === '-')) return plus(terms(e.a), terms(e.b), e.op === '+' ? 1 : -1);
    if (e.k === 'bin' && (e.op === '*' || e.op === '/')) {
      const [a, b] = [terms(e.a), terms(e.b)];
      if (!b.t.size && (e.op === '*' || b.c)) return plus(none(0), a, e.op === '*' ? b.c : 1 / b.c);
      if (e.op === '*' && !a.t.size) return plus(none(0), b, a.c);
    }
    return { c: 0, t: new Map([[print(e), { k: 1, e }]]) };
  };
  /** Range of b - a. */
  const between = (a: Expr, b: Expr, f: Flow, fr: Frame): Iv => {
    const [x, y] = [terms(a), terms(b)];
    let r: Iv = [y.c - x.c, y.c - x.c];
    quiet++;
    const keys = new Set([...x.t.keys(), ...y.t.keys()]);
    for (const k of keys) {
      const n = (y.t.get(k)?.k ?? 0) - (x.t.get(k)?.k ?? 0);
      if (abs(n) < 1e-12) continue;
      const v = ev((y.t.get(k) ?? x.t.get(k))!.e, f, fr);
      r = add(r, mul([n, n], v.k === 'v' ? joinAll(v.c) : ANY));
    }
    quiet--;
    return r;
  };

  /* --------------------------------------------------------- expressions */
  const asVec = (v: Val): Vec => (v.k === 'v' ? v : vec([ANY], dynamic(v)));
  const spread = (v: Vec, n: number): Vec => (v.c.length === n ? v : vec(Array.from({ length: n }, () => v.c[0]), v.dyn, undefined, v.whole));
  const zip = (a: Vec, b: Vec, fn: (x: Iv, y: Iv, i: number) => Iv, whole = a.whole && b.whole): Vec => {
    const n = max(a.c.length, b.c.length);
    const [x, y] = [spread(a, n), spread(b, n)];
    return vec(x.c.map((v, i) => fn(v, y.c[i], i)), a.dyn || b.dyn, undefined, whole);
  };
  const each = (a: Vec, fn: (x: Iv) => Iv): Vec => vec(a.c.map(fn), a.dyn, undefined, a.whole);
  const checkSet = (v: Val, e: Expr) => {
    const und = v.k === 'v' ? v.und.some(Boolean) : v.k === 'm' ? v.und : false;
    if (e.k === 'id' || e.k === 'dot' || e.k === 'index') demand('unset', e, !und, () => 'read before it has been written on every way to here');
  };
  const read = (e: Expr, f: Flow, fr: Frame): Val => {
    if (e.k === 'id') return f.env.get(e.name) ?? builtin(e);
    if (e.k === 'dot') {
      const of = read(e.of, f, fr);
      if (of.k === 's') return of.f.get(e.name) ?? vec([ANY], true);
      const v = asVec(of);
      const at = [...e.name].map((c) => COMP[c]);
      return { ...vec(at.map((i) => v.c[i] ?? ANY), v.dyn, at.length === v.c.length && new Set(at).size === at.length ? v.len : undefined, v.whole), und: at.map((i) => v.und[i] ?? false) };
    }
    if (e.k === 'index') {
      const of = read(e.of, f, fr);
      const by = asVec(ev(e.by, f, fr));
      const n = of.k === 'a' ? of.n : of.k === 'm' ? of.cols : of.k === 'v' ? of.c.length : 0;
      demand('index', e, by.c[0][0] >= 0 && by.c[0][1] <= n - 1, () => `${show(by.c[0])} of ${n}`);
      if (of.k === 'a') return by.dyn ? tainted(of.of) : of.of;
      if (of.k === 'm') return { ...vec(Array.from({ length: of.rows }, () => of.el), of.dyn || by.dyn), und: Array.from({ length: of.rows }, () => of.und) };
      const v = asVec(of);
      const [lo, hi] = [max(0, by.c[0][0]), min(n - 1, by.c[0][1])];
      return { ...num(joinAll(v.c.filter((_, i) => i >= lo && i <= hi).concat(lo > hi ? [ANY] : [])), v.dyn || by.dyn, v.whole), und: [v.und.some(Boolean)] };
    }
    return ev(e, f, fr);
  };
  const builtin = (e: Extract<Expr, { k: 'id' }>): Val => {
    switch (e.name) {
      case 'gl_FragCoord': return vec([[0.5, 16384], [0.5, 16384], [0, 1], ANY], true);
      case 'gl_PointCoord': return vec([[0, 1], [0, 1]], true);
      case 'gl_FrontFacing': return num([0, 1], true);
      case 'gl_VertexID': case 'gl_InstanceID': return num([0, 2 ** 31], true, true);
      default:
        if (e.name.startsWith('gl_')) return vec([ANY, ANY, ANY, ANY], true);
        throw new Error(`line ${e.at}: ${e.name} is not known`);
    }
  };
  const texel = (s: Val, dyn: boolean): Vec => {
    const b = s.k === 'x' ? bounds.samplers[s.name] : undefined;
    if (s.k === 'x' && /Shadow/.test(s.type)) return num([0, 1], dyn);
    return vec(Array.from({ length: 4 }, (_, i) => (!b ? ANY : typeof b[0] === 'number' ? (b as Iv) : (b as Iv[])[i] ?? ANY)), dyn, undefined, s.k === 'x' && /^[iu]/.test(s.type));
  };
  const assign = (to: Expr, v: Val, f: Flow, fr: Frame): void => {
    if (to.k === 'id') {
      f.env.set(to.name, v);
      return;
    }
    if (to.k !== 'dot' && to.k !== 'index') throw new Error(`line ${to.at}: cannot write into ${print(to)}`);
    const of = read(to.of, f, fr);
    if (to.k === 'dot') {
      if (of.k === 's') return assign(to.of, { k: 's', f: new Map(of.f).set(to.name, v) }, f, fr);
      const [o, x] = [asVec(of), asVec(v)];
      const [c, und] = [[...o.c], [...o.und]];
      [...to.name].forEach((n, i) => {
        c[COMP[n]] = x.c[x.c.length === 1 ? 0 : i];
        und[COMP[n]] = false;
      });
      return assign(to.of, { ...vec(c, o.dyn || x.dyn, undefined, o.whole), und }, f, fr);
    }
    read(to, f, fr);
    const known1 = to.by.k === 'num' ? to.by.v : -1;
    // An array that is filled in a loop counts as filled from its first element on; the browser check looks at the rest.
    if (of.k === 'a') return assign(to.of, { ...of, of: of.of.k === 'v' && of.of.und.some(Boolean) ? v : join(of.of, v) }, f, fr);
    if (of.k === 'm') return assign(to.of, { ...of, el: hull(of.el, joinAll(asVec(v).c)), dyn: of.dyn || dynamic(v), und: false }, f, fr);
    const o = asVec(of);
    const x = asVec(v).c[0];
    return assign(to.of, { ...vec(o.c.map((c, i) => (i === known1 ? x : known1 < 0 ? hull(c, x) : c)), o.dyn || dynamic(v), undefined, o.whole), und: o.und.map((u, i) => (i === known1 ? false : u)) }, f, fr);
  };

  const ev = (e: Expr, f: Flow, fr: Frame): Val => {
    switch (e.k) {
      case 'num': return num([e.v, e.v], false, e.int);
      case 'bool': return num([+e.v, +e.v]);
      case 'id': case 'dot': case 'index': {
        if (e.k === 'dot' && e.of.k !== 'id' && e.of.k !== 'dot' && e.of.k !== 'index') {
          const inner = ev(e.of, f, fr);
          const v = asVec(inner);
          if (inner.k === 's') return inner.f.get(e.name)!;
          const at = [...e.name].map((c) => COMP[c]);
          return vec(at.map((i) => v.c[i] ?? ANY), v.dyn, at.length === v.c.length && new Set(at).size === at.length ? v.len : undefined, v.whole);
        }
        const v = read(e, f, fr);
        checkSet(v, e);
        return v;
      }
      case 'seq': return e.list.map((x) => ev(x, f, fr)).at(-1)!;
      case 'un': {
        const v = ev(e.of, f, fr);
        if (e.op === '++' || e.op === '--') {
          const x = asVec(v);
          const n = each(x, (i) => add(i, e.op === '++' ? [1, 1] : [-1, -1]));
          assign(e.of, { ...n, whole: x.whole }, f, fr);
          return e.post ? v : n;
        }
        if (e.op === '-') return v.k === 'm' ? { ...v, el: neg(v.el) } : { ...each(asVec(v), neg), len: asVec(v).len };
        if (e.op === '!') return num([0, 1], dynamic(v));
        return v;
      }
      case 'if': {
        const c = ev(e.c, f, fr);
        const [a, b] = [branch(f, e.c, true, dynamic(c), fr), branch(f, e.c, false, dynamic(c), fr)];
        const [x, y] = [ev(e.a, a, fr), ev(e.b, b, fr)];
        const r = asVec(c).c[0];
        const v = r[0] > 0 ? x : r[1] <= 0 && r[0] >= 0 && r[1] === 0 ? y : join(x, y);
        return dynamic(c) ? tainted(v) : v;
      }
      case 'set': {
        const v = ev(e.v, f, fr);
        const val = e.op === '=' ? v : binary(e.op.slice(0, -1), e.to, e.v, ev(e.to, f, fr), v, e, f, fr);
        const was = e.op === '=' && e.to.k === 'id' ? f.env.get(e.to.name) : undefined;
        assign(e.to, was?.k === 'v' && val.k === 'v' && val.whole !== was.whole ? { ...val, whole: was.whole } : val, f, fr);
        return val;
      }
      case 'bin': {
        const a = ev(e.a, f, fr);
        if (e.op === '&&' || e.op === '||') {
          const b = ev(e.b, branch(f, e.a, e.op === '&&', dynamic(a), fr), fr);
          return num([0, 1], dynamic(a) || dynamic(b));
        }
        return binary(e.op, e.a, e.b, a, ev(e.b, f, fr), e, f, fr);
      }
      case 'call': return call(e, f, fr);
    }
  };
  const binary = (op: string, ea: Expr, eb: Expr, a: Val, b: Val, e: Expr, f: Flow, fr: Frame): Val => {
    const dyn = dynamic(a) || dynamic(b);
    if (op === '/') {
      const by = asVec(b);
      if (b.k === 'v') demand('divide', e, by.c.every(nonzero), () => `divided by ${by.c.map(show).join(' ')}`);
    }
    if (a.k === 'm' || b.k === 'm') {
      if (op === '*' && a.k === 'm' && b.k === 'v' && b.c.length > 1) return vec(Array.from({ length: a.rows }, (_, i) => Array.from({ length: a.cols }, (_, j) => mul(a.el, b.c[j] ?? ANY)).reduce(add, i < 0 ? ANY : [0, 0])), dyn);
      if (op === '*' && b.k === 'm' && a.k === 'v' && a.c.length > 1) return vec(Array.from({ length: b.cols }, () => a.c.map((x) => mul(x, b.el)).reduce(add, [0, 0] as Iv)), dyn);
      const m = (a.k === 'm' ? a : b) as Mat;
      return { ...m, cols: b.k === 'm' ? b.cols : m.cols, rows: a.k === 'm' ? a.rows : m.rows, el: ANY, dyn, und: false };
    }
    const [x, y] = [asVec(a), asVec(b)];
    const whole = x.whole && y.whole;
    switch (op) {
      case '+': return zip(x, y, add);
      case '-': {
        const r = zip(x, y, sub);
        // What stands on both sides falls out.
        if (r.c.length === 1 && !whole) {
          const t = between(eb, ea, f, fr);
          const c: Iv = [max(r.c[0][0], t[0]), min(r.c[0][1], t[1])];
          if (c[0] <= c[1]) return num(c, dyn);
        }
        return r;
      }
      case '*': {
        const twice = print(ea) === print(eb);
        const r = zip(x, y, (p, q) => (twice ? square(p) : mul(p, q)));
        const s = x.c.length === 1 ? x : y.c.length === 1 ? y : null;
        const v = s === x ? y : x;
        return s && v.c.length > 1 ? { ...r, len: mul(magnitude(s.c[0]), v.len) } : r;
      }
      case '/': {
        const r = zip(x, y, whole ? (p, q) => { const d = div(p, q); return [Math.trunc(d[0]), Math.trunc(d[1])]; } : div);
        return y.c.length === 1 && x.c.length > 1 ? { ...r, len: div(x.len, magnitude(y.c[0])) } : r;
      }
      case '%': {
        demand('remainder', e, y.c.every((q) => q[0] > 0) && x.c.every((p) => p[0] >= 0), () => `${x.c.map(show).join(' ')} % ${y.c.map(show).join(' ')}`);
        return zip(x, y, (p, q) => [0, max(0, min(p[1], q[1] - 1))]);
      }
      case '<<': case '>>':
        demand('shift', e, y.c.every((q) => q[0] >= 0 && q[1] < 32), () => `by ${y.c.map(show).join(' ')}`);
        return op === '>>' && x.c[0][0] >= 0 ? zip(x, y, (p, q) => [0, p[1] / 2 ** max(0, q[0])]) : zip(x, y, () => ANY);
      case '&': return zip(x, y, (p, q) => (q[0] >= 0 ? [0, q[1]] : p[0] >= 0 ? [0, p[1]] : ANY));
      case '|': case '^': return zip(x, y, (p, q) => (p[0] >= 0 && q[0] >= 0 ? [0, Infinity] : ANY));
      case '<': return num(x.c[0][1] < y.c[0][0] ? [1, 1] : x.c[0][0] >= y.c[0][1] ? [0, 0] : [0, 1], dyn);
      case '>': return num(x.c[0][0] > y.c[0][1] ? [1, 1] : x.c[0][1] <= y.c[0][0] ? [0, 0] : [0, 1], dyn);
      default: return num([0, 1], dyn);
    }
  };

  /** What follows from a condition for the names in it. */
  const branch = (f: Flow, c: Expr, on: boolean, dyn: boolean, fr: Frame): Flow => {
    const n: Flow = { env: new Map(f.env), apart: f.apart || (dyn ? `depends on ${print(c)}` : ''), dead: f.dead };
    refine(n, c, on, fr);
    return n;
  };
  const refine = (f: Flow, c: Expr, on: boolean, fr: Frame): void => {
    if (c.k === 'un' && c.op === '!') return refine(f, c.of, !on, fr);
    if (c.k !== 'bin') return;
    if (c.op === '&&' && on || c.op === '||' && !on) {
      refine(f, c.a, on, fr);
      return refine(f, c.b, on, fr);
    }
    const flip: Record<string, string> = { '<': '>=', '>': '<=', '<=': '>', '>=': '<', '==': '!=', '!=': '==' };
    const op = on ? c.op : flip[c.op];
    if (!op || !flip[op]) return;
    const cut = (to: Expr, how: string, other: Expr) => {
      if (to.k === 'call' && (to.name === 'length' || to.name === 'abs' || to.name === 'dot') && to.args[0].k === 'id') {
        // Something is known about the length of a vector.
        const v = f.env.get(to.args[0].name);
        quiet++;
        const o = asVec(ev(other, f, fr)).c[0];
        quiet--;
        if (v?.k !== 'v' || !(how === '>' || how === '>=') || (to.name === 'dot' && print(to.args[0]) !== print(to.args[1]))) return;
        const least = to.name === 'dot' ? sqrt(max(0, o[0])) : o[0];
        if (least > 0 || (least === 0 && how === '>')) f.env.set(to.args[0].name, { ...v, len: [max(v.len[0], least, 1e-30), v.len[1]] });
        return;
      }
      if (to.k !== 'id' && !(to.k === 'dot' && to.name.length === 1)) return;
      quiet++;
      const [v, o] = [asVec(read(to, f, fr)), asVec(ev(other, f, fr))];
      quiet--;
      if (v.c.length !== 1 || v.und[0]) return;
      const eps = v.whole ? 1 : 0;
      const [lo, hi] = v.c[0];
      // More than zero is not zero.
      const above = (x: number) => (eps ? x + 1 : x === 0 ? 1e-30 : x);
      const below = (x: number) => (eps ? x - 1 : x === 0 ? -1e-30 : x);
      const r: Iv | null = how === '<' ? [lo, min(hi, below(o.c[0][1]))] : how === '<=' ? [lo, min(hi, o.c[0][1])] : how === '>' ? [max(lo, above(o.c[0][0])), hi] : how === '>=' ? [max(lo, o.c[0][0]), hi] : how === '==' ? [max(lo, o.c[0][0]), min(hi, o.c[0][1])] : null;
      if (!r) return;
      if (r[0] > r[1]) return;
      assign(to, num(r, v.dyn, v.whole), f, fr);
      const root = to.k === 'dot' && to.of.k === 'id' ? to.of.name : to.k === 'id' ? to.name : '';
      const now = f.env.get(root);
      if (fixed.has(root) && now?.k === 'v') f.env.set(root, { ...now, dyn: false });
    };
    const turn: Record<string, string> = { '<': '>', '>': '<', '<=': '>=', '>=': '<=', '==': '==', '!=': '!=' };
    cut(c.a, op, c.b);
    cut(c.b, turn[op], c.a);
  };

  const call = (e: Extract<Expr, { k: 'call' }>, f: Flow, fr: Frame): Val => {
    const { name, args } = e;
    const own = fns.get(name);
    if (own) return inline(e, own, f, fr);
    if (name === 'length()') return num([constant(e, known) || 1, constant(e, known) || 1e4], false, true);
    const vals = args.map((a) => ev(a, f, fr));
    const dyn = vals.some(dynamic);
    if (e.array !== null) return { k: 'a', of: vals.reduce(join), n: e.array || vals.length };
    const st = structs.get(name);
    if (st) return { k: 's', f: new Map(st.fields.map((x, i) => [x.name, vals[i]])) };
    const n = width(name);
    if (n) {
      const parts = vals.flatMap((v) => (v.k === 'v' ? v.c : v.k === 'm' ? Array.from({ length: v.cols * v.rows }, () => v.el) : [ANY]));
      const whole = INT_FN.test(name);
      const cast = (i: Iv): Iv => (whole ? [Math.trunc(i[0]), Math.trunc(i[1])] : name[0] === 'b' ? [0, 1] : i);
      if (parts.length === 1 && n > 1) return vec(Array.from({ length: n }, () => cast(parts[0])), dyn, undefined, whole);
      const c = parts.slice(0, n).map(cast);
      const v0 = vals[0];
      return vec(c, dyn, vals.length === 1 && v0.k === 'v' && v0.c.length === n ? v0.len : undefined, whole);
    }
    const m = /^mat(\d)(?:x(\d))?$/.exec(name);
    if (m) {
      const el = joinAll(vals.flatMap((v) => (v.k === 'v' ? v.c : v.k === 'm' ? [v.el] : [ANY])));
      return { k: 'm', cols: +m[1], rows: +(m[2] ?? m[1]), el: args.length === 1 ? hull(el, [0, 0]) : el, dyn, und: false };
    }
    if (stage === 'vertex' && /^texture(Proj)?(Offset)?$/.test(name)) demand('derivative', e, false, () => 'corners have no neighbours: textureLod says which level is meant');
    if (stage === 'fragment' && DERIVED.has(name)) demand('derivative', e, !f.apart, () => f.apart);
    const v = vals.map(asVec);
    const [a, b, c] = v;
    const wide = max(...v.map((x) => x.c.length));
    const list = (x: Vec) => x.c.map(show).join(' ');
    switch (name) {
      case 'texture': case 'textureLod': case 'texelFetch': case 'textureGrad': case 'textureProj': case 'textureOffset': case 'textureLodOffset': case 'texelFetchOffset':
        return texel(vals[0], stage === 'fragment' || dyn);
      case 'textureSize': return vec([[1, 16384], [1, 16384]], false, undefined, true);
      case 'pow': {
        demand('pow', e, a.c.every((x, i) => x[0] > 0 || (x[0] >= 0 && (b.c[i] ?? b.c[0])[0] > 0)), () => `${list(a)} to the power of ${list(b)}`);
        return zip(a, b, powers);
      }
      case 'smoothstep': {
        const d = a.c.length === 1 ? between(args[0], args[1], f, fr) : joinAll(a.c.map((x, i) => sub(b.c[i], x)));
        demand('smoothstep', e, d[0] > 0, () => `the second edge lies ${show(d)} above the first`);
        const at = (x: number, lo: number, hi: number) => { const t = min(1, max(0, (x - lo) / (hi - lo))); return t * t * (3 - 2 * t); };
        const r = c.c.map((x, i): Iv => {
          const [p, q] = [a.c[i] ?? a.c[0], b.c[i] ?? b.c[0]];
          return p[0] === p[1] && q[0] === q[1] && p[0] < q[0] ? [at(x[0], p[0], q[0]), at(x[1], p[0], q[0])] : [0, 1];
        });
        return vec(r, dyn);
      }
      case 'clamp': {
        const d = a === b ? [0, 0] as Iv : b.c.length === 1 ? between(args[1], args[2], f, fr) : joinAll(b.c.map((x, i) => sub(c.c[i], x)));
        demand('clamp', e, d[0] >= 0, () => `the upper end lies ${show(d)} above the lower`);
        return vec(a.c.map((x, i): Iv => {
          const [p, q] = [b.c[i] ?? b.c[0], c.c[i] ?? c.c[0]];
          return [min(max(x[0], p[0]), q[0]), min(max(x[1], p[1]), q[1])];
        }), dyn, undefined, a.whole);
      }
      case 'max': return zip(a, b, (x, y) => [max(x[0], y[0]), max(x[1], y[1])]);
      case 'min': return zip(a, b, (x, y) => [min(x[0], y[0]), min(x[1], y[1])]);
      case 'abs': return { ...each(a, magnitude), len: a.len };
      case 'sign': return each(a, (x) => [x[0] > 0 ? 1 : x[0] >= 0 ? 0 : -1, x[1] < 0 ? -1 : x[1] <= 0 ? 0 : 1]);
      case 'floor': return each(a, (x) => [floor(x[0]), floor(x[1])]);
      case 'ceil': return each(a, (x) => [ceil(x[0]), ceil(x[1])]);
      case 'round': case 'trunc': return each(a, (x) => [floor(x[0]), ceil(x[1])]);
      case 'fract': return each(a, (x) => (floor(x[0]) === floor(x[1]) && Number.isFinite(x[0]) ? [x[0] - floor(x[0]), x[1] - floor(x[1])] : [0, 1]));
      case 'step': return zip(a, b, (x, y) => (y[0] >= x[1] ? [1, 1] : y[1] < x[0] ? [0, 0] : [0, 1]));
      case 'mod': {
        demand('mod', e, b.c.every(nonzero), () => `divided by ${list(b)}`);
        return zip(a, b, (_, y) => (y[0] >= 0 ? [0, y[1]] : ANY));
      }
      case 'mix': {
        if (c.c.length === 1 && /bool/.test(name)) return vec(a.c, dyn);
        const r = vec(Array.from({ length: wide }, (_, i): Iv => {
          const [x, y, t] = [a.c[i] ?? a.c[0], b.c[i] ?? b.c[0], c.c[i] ?? c.c[0]];
          if (t[0] >= 0 && t[1] <= 1) {
            // The weights are what is known best: both ends count.
            const at = (p: number, q: number, s: number) => (s === 0 ? p : s === 1 ? q : p + (q - p) * s);
            const lo = min(at(x[0], y[0], t[0]), at(x[0], y[0], t[1]));
            const hi = max(at(x[1], y[1], t[0]), at(x[1], y[1], t[1]));
            return [ok(lo, -Infinity), ok(hi, Infinity)];
          }
          return add(mul(x, sub([1, 1], t)), mul(y, t));
        }), dyn);
        return r;
      }
      // Seen in a real browser: half of one plus the cosine was a little less than nothing.
      case 'sin': case 'cos': return each(a, (x) => (name === 'cos' && x[0] >= -PI / 2 && x[1] <= PI / 2 ? [-1e-6, 1 + 1e-6] : [-1 - 1e-6, 1 + 1e-6]));
      case 'radians': return each(a, (x) => mul(x, [PI / 180, PI / 180]));
      case 'degrees': return each(a, (x) => mul(x, [180 / PI, 180 / PI]));
      case 'tan': return each(a, () => ANY);
      case 'sinh': return each(a, () => ANY);
      case 'tanh': return each(a, () => [-1, 1]);
      case 'cosh': return each(a, () => [1, Infinity]);
      case 'exp': return each(a, (x) => [exp(x[0]), exp(x[1])]);
      case 'exp2': return each(a, (x) => [2 ** x[0], 2 ** x[1]]);
      case 'log': case 'log2':
        demand('log', e, a.c.every((x) => x[0] > 0), () => list(a));
        return each(a, (x) => [log(max(x[0], 0)) / (name === 'log2' ? Math.LN2 : 1), log(max(x[1], 0)) / (name === 'log2' ? Math.LN2 : 1)]);
      case 'sqrt':
        demand('sqrt', e, a.c.every((x) => x[0] >= 0), () => list(a));
        return each(a, root);
      case 'inversesqrt':
        demand('inversesqrt', e, a.c.every((x) => x[0] > 0), () => list(a));
        return each(a, (x) => div([1, 1], root(x)));
      case 'asin': case 'acos':
        demand(name, e, a.c.every((x) => x[0] >= -1 && x[1] <= 1), () => list(a));
        return each(a, () => (name === 'asin' ? [-PI / 2, PI / 2] : [0, PI]));
      case 'atan':
        if (args.length === 2) {
          const [y, x] = [args[0], args[1]];
          const both = y.k === 'dot' && x.k === 'dot' && y.of.k === 'id' && print(y.of) === print(x.of) && y.name + x.name === 'yx' ? f.env.get(y.of.name) : undefined;
          demand('atan', e, (both?.k === 'v' && both.c.length === 2 && both.len[0] > 0) || a.c.every((x, i) => nonzero(x) || nonzero(b.c[i])), () => `${list(a)} and ${list(b)} can both be zero`);
          return zip(a, b, () => [-PI, PI]);
        }
        return each(a, () => [-PI / 2, PI / 2]);
      case 'length': return num(a.len, dyn);
      case 'distance': return num([0, Infinity], dyn);
      case 'dot': {
        if (print(args[0]) === print(args[1])) return num(square(a.len), dyn);
        const most = a.len[1] * b.len[1];
        const r = a.c.map((x, i) => mul(x, b.c[i])).reduce(add);
        // Rounding may carry the product of two unit vectors a little beyond one.
        return num(Number.isFinite(most) ? [max(r[0], -most * 1.000001), min(r[1], most * 1.000001)] : r, dyn);
      }
      case 'cross': return vec([ANY, ANY, ANY], dyn);
      case 'normalize':
        demand('normalize', e, a.len[0] > 0, () => `the length is ${show(a.len)}`);
        return vec(a.c.map((x): Iv => [x[0] >= 0 ? 0 : -1, x[1] <= 0 ? 0 : 1]), dyn, [1, 1]);
      case 'reflect': return vec(a.c.map((): Iv => (a.len[1] <= 1 && b.len[1] <= 1 ? [-1, 1] : ANY)), dyn, a.len);
      case 'refract': return vec(a.c.map((): Iv => [-1, 1]), dyn, [0, 1]);
      case 'faceforward': return vec(a.c.map((x) => hull(x, neg(x))), dyn, a.len);
      case 'dFdx': case 'dFdy': return each(a, () => ANY);
      case 'fwidth': return each(a, () => [0, Infinity]);
      case 'isnan': case 'isinf': case 'lessThan': case 'greaterThan': case 'lessThanEqual': case 'greaterThanEqual': case 'equal': case 'notEqual': case 'not':
        return vec(a.c.map((): Iv => [0, 1]), dyn);
      case 'any': case 'all': return num([0, 1], dyn);
      case 'transpose': case 'inverse': case 'matrixCompMult': case 'outerProduct': {
        const x = vals[0];
        return x.k === 'm' ? { ...x, el: ANY, dyn } : { k: 'm', cols: b.c.length, rows: a.c.length, el: ANY, dyn, und: false };
      }
      case 'determinant': return num(ANY, dyn);
      case 'floatBitsToInt': case 'floatBitsToUint': case 'intBitsToFloat': case 'uintBitsToFloat': return each(a, () => ANY);
      case 'packHalf2x16': return num([0, 2 ** 32], dyn, true);
      case 'unpackHalf2x16': return vec([ANY, ANY], dyn);
      case 'unpackUnorm4x8': return vec([[0, 1], [0, 1], [0, 1], [0, 1]], dyn);
      default: throw new Error(`line ${e.at}: ${name}() is not known`);
    }
  };

  const inline = (e: Extract<Expr, { k: 'call' }>, own: Fn[], f: Flow, fr: Frame): Val => {
    const vals = e.args.map((a, i) => (own.some((o) => o.params[i]?.quals.includes('out')) ? read(a, f, fr) : ev(a, f, fr)));
    const fits = (fn: Fn) => fn.params.length === vals.length && fn.params.every((p, i) => {
      const v = vals[i];
      return v.k !== 'v' || (width(p.type) === v.c.length && (isWhole(p.type) === v.whole || own.length === 1));
    });
    const fn = own.find(fits) ?? own.find((o) => o.params.length === vals.length && o.params.every((p, i) => vals[i].k !== 'v' || width(p.type) === (vals[i] as Vec).c.length)) ?? own[0];
    if (++depth > 40) throw new Error(`line ${e.at}: ${e.name} never ends`);
    // The names of the caller are not known in there.
    const env: Env = new Map([...f.env].filter(([n]) => globals.has(n)));
    const key = `${fn.name}@${fn.at}(${vals.map(keyOf)})${f.apart ? '!' : ''}${[...env].filter(([n]) => changes.has(n)).map(([, v]) => keyOf(v))}`;
    let r = quiet ? memo.get(key) ?? memo.get('q' + key) : memo.get(key);
    if (!r) {
      fn.params.forEach((p, i) => env.set(p.name, p.quals.includes('out') ? unset(p.type, p.size) : vals[i]));
      const inner: Flow = { env, apart: f.apart, dead: false };
      const frame: Frame = { fn, back: null, ends: null, apart: '', broke: null };
      block(fn.body!, inner, frame);
      const end = inner.dead ? frame.ends! : frame.ends ? merge(inner.env, frame.ends) : inner.env;
      r = { back: frame.back, env: end ?? env, apart: !!gone };
      memo.set((quiet ? 'q' : '') + key, r);
    }
    depth--;
    for (const [n, v] of r.env) if (globals.has(n)) f.env.set(n, v);
    fn.params.forEach((p, i) => {
      if (p.quals.includes('out') || p.quals.includes('inout')) assign(e.args[i], r!.env.get(p.name)!, f, fr);
    });
    if (gone && !f.apart) f.apart = gone;
    return r.back ?? num(ANY);
  };

  /* ---------------------------------------------------------- statements */
  /** Some fragments are no longer there: what is left has lost its neighbours. */
  let gone = '';
  const merge = (a: Env, b: Env): Env => {
    const out: Env = new Map();
    for (const [n, v] of a) {
      const w = b.get(n);
      if (w) out.set(n, join(v, w));
    }
    return out;
  };
  const taint = (before: Env, after: Env) => {
    for (const [n, v] of after) if (before.get(n) !== v && !fixed.has(n)) after.set(n, tainted(v));
  };
  const block = (body: Stmt[], f: Flow, fr: Frame) => {
    for (const s of body) {
      if (f.dead) return;
      st(s, f, fr);
    }
  };
  const settle = (f: Flow, parts: Flow[], dyn: boolean, before: Env, why: string) => {
    const live = parts.filter((p) => !p.dead);
    if (!live.length) {
      f.dead = true;
      return;
    }
    const env = live.map((p) => p.env).reduce(merge);
    if (dyn) taint(before, env);
    f.env = env;
    // Whoever has left on the way is missing from now on.
    if (dyn && live.length < parts.length && !f.apart) f.apart = why;
    for (const p of live) if (!f.apart && p.apart && !dyn) f.apart = p.apart;
    if (gone && !f.apart) f.apart = gone;
  };
  const st = (s: Stmt, f: Flow, fr: Frame): void => {
    switch (s.k) {
      case 'var': {
        if (s.quals.includes('const') && s.init && isWhole(s.type)) {
          const n = constant(s.init, known);
          if (!Number.isNaN(n)) consts.set(s.name, n);
        }
        let v = s.init ? ev(s.init, f, fr) : unset(s.type, s.size);
        if (v.k === 'v' && s.init) v = { ...v, whole: isWhole(s.type) };
        f.env.set(s.name, v);
        return;
      }
      case 'expr': ev(s.e, f, fr); return;
      case 'block': {
        const names = new Set(f.env.keys());
        const hidden = new Map(s.body.flatMap((x) => (x.k === 'var' && f.env.has(x.name) ? [[x.name, f.env.get(x.name)!] as const] : [])));
        block(s.body, f, fr);
        for (const n of f.env.keys()) if (!names.has(n)) f.env.delete(n);
        for (const [n, v] of hidden) f.env.set(n, v);
        return;
      }
      case 'cond': {
        const c = ev(s.c, f, fr);
        const dyn = dynamic(c);
        const r = asVec(c).c[0];
        const [a, b] = [branch(f, s.c, true, dyn, fr), branch(f, s.c, false, dyn, fr)];
        const before = f.env;
        if (r[1] === 0) a.dead = true;
        else st(s.a.k === 'block' ? s.a : { k: 'block', body: [s.a], at: s.at }, a, fr);
        if (r[0] === 1) b.dead = true;
        else if (s.b) st(s.b.k === 'block' ? s.b : { k: 'block', body: [s.b], at: s.at }, b, fr);
        if (r[1] === 0) settle(f, [b], false, before, '');
        else if (r[0] === 1) settle(f, [a], false, before, '');
        else settle(f, [a, b], dyn, before, `after some have left at "if (${print(s.c)})", line ${s.at}`);
        return;
      }
      case 'for': case 'while': {
        const names = new Set(f.env.keys());
        if (s.k === 'for') s.init.forEach((x) => st(x, f, fr));
        const outer = fr.broke;
        const c = s.c;
        const round = (from: Env): { next: Env | null; left: Env[]; apart: string } => {
          fr.broke = { envs: [], next: [], apart: '' };
          const g: Flow = { env: new Map(from), apart: f.apart, dead: false };
          const test = c ? ev(c, g, fr) : null;
          const dyn = !!test && dynamic(test);
          const inn = c && !(s.k === 'while' && s.first) ? branch(g, c, true, dyn, fr) : g;
          const out = c ? branch(g, c, false, false, fr) : null;
          st(s.body.k === 'block' ? s.body : { k: 'block', body: [s.body], at: s.at }, inn, fr);
          const broke = fr.broke;
          const ends = [...(inn.dead ? [] : [inn.env]), ...broke.next];
          let next: Env | null = null;
          if (ends.length) {
            const h: Flow = { env: ends.reduce(merge), apart: inn.apart, dead: false };
            if (s.k === 'for' && s.step) ev(s.step, h, fr);
            next = h.env;
          }
          return { next, left: [...(out ? [out.env] : []), ...broke.envs], apart: (dyn ? `depends on ${print(c!)}` : '') || broke.apart };
        };
        let env = f.env;
        let apart = '';
        quiet++;
        for (let i = 0; i < 12; i++) {
          const r = round(env);
          apart ||= r.apart;
          if (!r.next) break;
          const j = merge(env, r.next);
          if ([...j].every(([n, v]) => same(v, env.get(n)!))) break;
          env = i < 2 ? j : new Map([...j].map(([n, v]) => [n, widen(env.get(n)!, v)]));
        }
        quiet--;
        const was = f.apart;
        if (apart && !f.apart) f.apart = apart;
        const last = round(env);
        f.apart = was;
        fr.broke = outer;
        const all = last.left.length ? last.left.reduce(merge) : env;
        if (apart) taint(f.env, all);
        f.env = new Map([...all].filter(([n]) => names.has(n)));
        if (gone && !f.apart) f.apart = gone;
        return;
      }
      case 'switch': {
        const c = ev(s.e, f, fr);
        const dyn = dynamic(c);
        const outer = fr.broke;
        const before = f.env;
        const groups: Stmt[][] = [];
        for (const x of s.body) {
          if (x.k === 'case') groups.push([]);
          else groups.forEach((g) => g.push(x));
        }
        const some = s.body.some((x) => x.k === 'case' && !x.e);
        const parts: Flow[] = some ? [] : [{ env: new Map(f.env), apart: f.apart, dead: false }];
        for (const g of groups) {
          fr.broke = { envs: [], next: [], apart: '' };
          const p: Flow = { env: new Map(f.env), apart: f.apart || (dyn ? `depends on ${print(s.e)}` : ''), dead: false };
          st({ k: 'block', body: g, at: s.at }, p, fr);
          for (const e of fr.broke.envs) parts.push({ env: e, apart: p.apart, dead: false });
          parts.push(p);
        }
        fr.broke = outer;
        settle(f, parts.filter((p) => !p.dead).length ? parts.filter((p) => !p.dead) : parts, dyn, before, '');
        return;
      }
      case 'return': {
        const v = s.e ? ev(s.e, f, fr) : null;
        if (v) {
          const w = f.apart ? tainted(v) : v;
          fr.back = fr.back ? join(fr.back, w) : w;
        }
        fr.ends = fr.ends ? merge(fr.ends, f.env) : new Map(f.env);
        f.dead = true;
        return;
      }
      case 'discard':
        gone ||= `after discard in line ${s.at}`;
        f.dead = true;
        return;
      case 'break': case 'continue':
        if (fr.broke) {
          fr.broke[s.k === 'break' ? 'envs' : 'next'].push(new Map(f.env));
          if (f.apart) fr.broke.apart ||= f.apart;
        }
        f.dead = true;
        return;
    }
  };

  /* ------------------------------------------------------------ all of it */
  const env: Env = new Map();
  const top: Flow = { env, apart: '', dead: false };
  const frame: Frame = { fn: { k: 'fn', ret: 'void', name: '', params: [], body: null, at: 0 }, back: null, ends: null, apart: '', broke: null };
  /** Names outside of functions that are written by some of them. */
  const changes = new Set<string>();
  for (const d of shader.decls) {
    if (d.k !== 'var') continue;
    globals.add(d.name);
    if (d.quals.includes('uniform')) {
      fixed.add(d.name);
      env.set(d.name, /sampler/.test(d.type) ? { k: 'x', name: d.name, type: d.type } : given(d, bounds.uniforms, false));
    } else if (d.quals.includes('in')) {
      ins.add(d.name);
      env.set(d.name, stage === 'vertex' ? given(d, bounds.attributes, true) : tainted(d.quals.some((q) => q === 'flat' || q === 'centroid') ? incoming.get(d.name) ?? given(d, {}, true) : beyond(incoming.get(d.name) ?? given(d, {}, true))));
    } else if (d.quals.includes('out')) {
      outs.push(d);
      changes.add(d.name);
      env.set(d.name, unset(d.type, d.size));
    } else {
      st(d, top, frame);
      if (!d.quals.includes('const')) changes.add(d.name);
    }
  }
  if (stage === 'vertex') {
    for (const [n, t] of [['gl_Position', 'vec4'], ['gl_PointSize', 'float']]) {
      env.set(n, unset(t, null));
      globals.add(n);
      changes.add(n);
    }
  }
  const main = fns.get('main')![0];
  const mf: Frame = { ...frame, fn: main };
  block(main.body!, top, mf);
  const end = top.dead ? mf.ends ?? top.env : mf.ends ? merge(top.env, mf.ends) : top.env;
  const result = new Map<string, Val>();
  for (const o of outs) {
    const v = end.get(o.name)!;
    const flat = o.quals.includes('flat');
    // Between the corners a vector may become shorter than at any of them.
    result.set(o.name, v.k === 'v' && !flat ? { ...v, len: lengthOf(v.c) } : v);
    const id: Expr = { k: 'id', name: o.name, at: o.at };
    const und = v.k === 'v' ? v.und.some(Boolean) : v.k === 'm' && v.und;
    demand('unwritten', id, !und, () => 'is not written on every way through main()');
  }
  if (stage === 'vertex') demand('unwritten', { k: 'id', name: 'gl_Position', at: 0 }, !(end.get('gl_Position') as Vec).und.some(Boolean), () => 'is not written');
  return { findings: [...found.values()], checked: seen.size, out: result };
}
