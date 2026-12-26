/**
 * GLSL ES 3.00, read into a tree: enough of the language for everything the
 * museum and three.js write in it. Whatever is not understood is an error, so
 * that nothing slips through unread.
 */
export type Expr =
  | { k: 'num'; v: number; int: boolean; uint: boolean; text: string; at: number }
  | { k: 'bool'; v: boolean; at: number }
  | { k: 'id'; name: string; at: number }
  | { k: 'call'; name: string; array: number | null; args: Expr[]; at: number }
  | { k: 'dot'; of: Expr; name: string; at: number }
  | { k: 'index'; of: Expr; by: Expr; at: number }
  | { k: 'un'; op: string; of: Expr; post: boolean; at: number }
  | { k: 'bin'; op: string; a: Expr; b: Expr; at: number }
  | { k: 'if'; c: Expr; a: Expr; b: Expr; at: number }
  | { k: 'set'; op: string; to: Expr; v: Expr; at: number }
  | { k: 'seq'; list: Expr[]; at: number };
export interface Var { k: 'var'; type: string; name: string; size: Expr | null; init: Expr | null; quals: string[]; at: number }
export type Stmt =
  | Var
  | { k: 'expr'; e: Expr; at: number }
  | { k: 'block'; body: Stmt[]; at: number }
  | { k: 'cond'; c: Expr; a: Stmt; b: Stmt | null; at: number }
  | { k: 'for'; init: Stmt[]; c: Expr | null; step: Expr | null; body: Stmt; at: number }
  | { k: 'while'; c: Expr; body: Stmt; first: boolean; at: number }
  | { k: 'switch'; e: Expr; body: (Stmt | { k: 'case'; e: Expr | null; at: number })[]; at: number }
  | { k: 'return'; e: Expr | null; at: number }
  | { k: 'discard' | 'break' | 'continue'; at: number };
export interface Fn { k: 'fn'; ret: string; name: string; params: Var[]; body: Stmt[] | null; at: number }
export interface Struct { k: 'struct'; name: string; fields: Var[]; at: number }
export interface Precision { k: 'precision'; prec: string; type: string; at: number }
export type Decl = Var | Fn | Struct | Precision;
export interface Shader { decls: Decl[]; version: string; extensions: string[] }

interface Token { t: 'num' | 'id' | 'op' | 'end'; s: string; at: number }
interface Macro { params: string[] | null; body: Token[] }

const OPS = /^(?:<<=|>>=|\+\+|--|<=|>=|==|!=|&&|\|\||\^\^|\+=|-=|\*=|\/=|%=|&=|\|=|\^=|<<|>>|[-+*/%<>=!&|^~?:;,.(){}[\]])/;
const NUM = /^(?:0[xX][0-9a-fA-F]+[uU]?|(?:\d+\.\d*|\.\d+|\d+)(?:[eE][-+]?\d+)?[fFuU]?)/;

function tokens(line: string, at: number): Token[] {
  const out: Token[] = [];
  let s = line;
  for (;;) {
    s = s.trimStart();
    if (!s) return out;
    const m = NUM.exec(s) ?? /^[A-Za-z_]\w*/.exec(s) ?? OPS.exec(s);
    if (!m) throw new Error(`line ${at}: cannot read "${s.slice(0, 30)}"`);
    out.push({ t: /^[.\d]/.test(m[0]) && m[0] !== '.' ? 'num' : /^\w/.test(m[0]) ? 'id' : 'op', s: m[0], at });
    s = s.slice(m[0].length);
  }
}

/** Comments, conditions and macros are worked off. */
export function preprocess(source: string) {
  const text = source.replace(/\/\*[\s\S]*?\*\//g, (c) => ' ' + '\n'.repeat(c.split('\n').length - 1)).replace(/\/\/[^\n]*/g, '').replace(/\\\r?\n/g, ' ');
  const macros = new Map<string, Macro>([['GL_ES', { params: null, body: tokens('1', 0) }], ['__VERSION__', { params: null, body: tokens('300', 0) }], ['GL_FRAGMENT_PRECISION_HIGH', { params: null, body: tokens('1', 0) }]]);
  const out: Token[] = [];
  const extensions: string[] = [];
  let version = '';
  /** Per open condition: is this part read, and has one of its parts been read already? */
  const open: { on: boolean; done: boolean }[] = [];
  const live = () => open.every((o) => o.on);
  const expand = (list: Token[], hidden: Set<string>): Token[] => {
    const res: Token[] = [];
    for (let i = 0; i < list.length; i++) {
      const t = list[i];
      const m = t.t === 'id' && !hidden.has(t.s) ? macros.get(t.s) : undefined;
      if (!m) {
        res.push(t);
        continue;
      }
      const inner = new Set(hidden).add(t.s);
      if (!m.params) {
        res.push(...expand(m.body.map((b) => ({ ...b, at: t.at })), inner));
        continue;
      }
      if (list[i + 1]?.s !== '(') {
        res.push(t);
        continue;
      }
      const args: Token[][] = [[]];
      let depth = 0;
      for (i++; i < list.length; i++) {
        const { s } = list[i];
        if (s === '(' && depth++ === 0) continue;
        if (s === ')' && --depth === 0) break;
        if (s === ',' && depth === 1) args.push([]);
        else args[args.length - 1].push(list[i]);
      }
      const full = args.map((a) => expand(a, hidden));
      res.push(...expand(m.body.flatMap((b) => {
        const p = m.params!.indexOf(b.s);
        return p < 0 ? [{ ...b, at: t.at }] : full[p] ?? [];
      }), inner));
    }
    return res;
  };
  const truth = (s: string, at: number) => {
    const ready = tokens(s, at);
    const plain: Token[] = [];
    for (let i = 0; i < ready.length; i++) {
      if (ready[i].s !== 'defined') {
        plain.push(ready[i]);
        continue;
      }
      const bare = ready[i + 1].s !== '(';
      plain.push({ t: 'num', s: macros.has(ready[bare ? i + 1 : i + 2].s) ? '1' : '0', at });
      i += bare ? 1 : 3;
    }
    const e = new Reader(expand(plain, new Set()).map((t) => (t.t === 'id' ? { ...t, t: 'num' as const, s: '0' } : t))).expression();
    return constant(e) !== 0;
  };
  // Macro calls may run over several lines, so the text between two directives is expanded as one.
  let run: Token[] = [];
  const flush = () => {
    out.push(...expand(run, new Set()));
    run = [];
  };
  text.split('\n').forEach((line, i) => {
    const at = i + 1;
    const d = /^\s*#\s*(\w*)\s*(.*)$/.exec(line);
    if (!d) {
      if (live()) run.push(...tokens(line, at));
      return;
    }
    flush();
    const [, what, rest] = d;
    if (what === 'ifdef' || what === 'ifndef' || what === 'if') {
      const on = live() && (what === 'if' ? truth(rest, at) : macros.has(rest.trim()) === (what === 'ifdef'));
      open.push({ on, done: on });
    } else if (what === 'elif') {
      const o = open.pop()!;
      const on = !o.done && live() && truth(rest, at);
      open.push({ on, done: o.done || on });
    } else if (what === 'else') {
      const o = open.pop()!;
      open.push({ on: !o.done, done: true });
    } else if (what === 'endif') open.pop();
    else if (!live()) return;
    else if (what === 'define') {
      const m = /^(\w+)(\(([^)]*)\))?\s*(.*)$/.exec(rest)!;
      macros.set(m[1], { params: m[2] ? m[3].split(',').map((p) => p.trim()) : null, body: tokens(m[4], at) });
    } else if (what === 'undef') macros.delete(rest.trim());
    else if (what === 'version') version = rest.trim();
    else if (what === 'extension') extensions.push(rest.trim());
    else if (what === 'error') throw new Error(`line ${at}: ${rest}`);
    else if (what && what !== 'pragma' && what !== 'line') throw new Error(`line ${at}: #${what}?`);
  });
  flush();
  if (open.length) throw new Error('a condition is never closed');
  return { tokens: out, version, extensions };
}

/** Whole numbers only: conditions, and sizes of arrays. */
export function constant(e: Expr, known: (name: string) => number | undefined = () => undefined): number {
  const go = (x: Expr): number => {
    if (x.k === 'num') return x.v;
    if (x.k === 'id') return known(x.name) ?? NaN;
    if (x.k === 'un') return x.op === '-' ? -go(x.of) : x.op === '!' ? +!go(x.of) : go(x.of);
    if (x.k === 'call' && x.name === 'int') return Math.trunc(go(x.args[0]));
    if (x.k !== 'bin') return NaN;
    const [a, b] = [go(x.a), go(x.b)];
    switch (x.op) {
      case '+': return a + b;
      case '-': return a - b;
      case '*': return a * b;
      case '/': return Math.trunc(a / b);
      case '%': return a % b;
      case '<': return +(a < b);
      case '>': return +(a > b);
      case '<=': return +(a <= b);
      case '>=': return +(a >= b);
      case '==': return +(a === b);
      case '!=': return +(a !== b);
      case '&&': return +(!!a && !!b);
      case '||': return +(!!a || !!b);
      default: return NaN;
    }
  };
  return go(e);
}

const QUALS = new Set(['const', 'uniform', 'in', 'out', 'inout', 'flat', 'smooth', 'centroid', 'highp', 'mediump', 'lowp', 'invariant']);
export const TYPE = /^(?:void|bool|int|uint|float|[biu]?vec[234]|mat[234](?:x[234])?|[iu]?sampler(?:2D|3D|Cube|2DArray)|sampler(?:2D|Cube|2DArray)Shadow)$/;
const LEVELS = [['||'], ['^^'], ['&&'], ['|'], ['^'], ['&'], ['==', '!='], ['<', '>', '<=', '>='], ['<<', '>>'], ['+', '-'], ['*', '/', '%']];
const SETS = new Set(['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=']);

class Reader {
  private i = 0;
  private structs = new Set<string>();
  private end: Token;
  constructor(private list: Token[]) {
    this.end = { t: 'end', s: '', at: list.at(-1)?.at ?? 0 };
  }
  private get now() {
    return this.list[this.i] ?? this.end;
  }
  private peek(n = 1) {
    return this.list[this.i + n] ?? this.end;
  }
  private take(s?: string) {
    const t = this.now;
    if (s !== undefined && t.s !== s) throw new Error(`line ${t.at}: "${s}" expected, "${t.s}" found (${this.list.slice(Math.max(0, this.i - 6), this.i + 4).map((x) => x.s).join(' ')})`);
    this.i++;
    return t;
  }
  private got(s: string) {
    if (this.now.s !== s) return false;
    this.i++;
    return true;
  }
  private isType(t: Token) {
    return t.t === 'id' && (TYPE.test(t.s) || this.structs.has(t.s));
  }

  expression(): Expr {
    const first = this.assign();
    if (this.now.s !== ',') return first;
    const list = [first];
    while (this.got(',')) list.push(this.assign());
    return { k: 'seq', list, at: first.at };
  }
  private assign(): Expr {
    const to = this.ternary();
    if (!SETS.has(this.now.s)) return to;
    const op = this.take().s;
    return { k: 'set', op, to, v: this.assign(), at: to.at };
  }
  private ternary(): Expr {
    const c = this.binary(0);
    if (!this.got('?')) return c;
    const a = this.expression();
    this.take(':');
    return { k: 'if', c, a, b: this.assign(), at: c.at };
  }
  private binary(level: number): Expr {
    if (level === LEVELS.length) return this.unary();
    let a = this.binary(level + 1);
    while (LEVELS[level].includes(this.now.s)) {
      const { s: op, at } = this.take();
      a = { k: 'bin', op, a, b: this.binary(level + 1), at };
    }
    return a;
  }
  private unary(): Expr {
    const { s, at } = this.now;
    if (['+', '-', '!', '~', '++', '--'].includes(s)) {
      this.i++;
      return { k: 'un', op: s, of: this.unary(), post: false, at };
    }
    let e = this.primary();
    for (;;) {
      const t = this.now;
      if (this.got('.')) {
        const name = this.take().s;
        if (name === 'length' && this.got('(')) {
          this.take(')');
          e = { k: 'call', name: 'length()', array: null, args: [e], at: t.at };
        } else e = { k: 'dot', of: e, name, at: t.at };
      } else if (this.got('[')) {
        const by = this.expression();
        this.take(']');
        e = { k: 'index', of: e, by, at: t.at };
      } else if (t.s === '++' || t.s === '--') {
        this.i++;
        e = { k: 'un', op: t.s, of: e, post: true, at: t.at };
      } else return e;
    }
  }
  private primary(): Expr {
    const t = this.take();
    if (t.t === 'num') {
      const hex = /^0[xX]/.test(t.s);
      const int = hex || /^\d+[uU]?$/.test(t.s);
      return { k: 'num', v: Number(hex ? t.s.replace(/[uU]$/, '') : t.s.replace(/[fFuU]$/, '')), int, uint: int && /[uU]$/.test(t.s), text: t.s, at: t.at };
    }
    if (t.s === '(') {
      const e = this.expression();
      this.take(')');
      return e;
    }
    if (t.s === 'true' || t.s === 'false') return { k: 'bool', v: t.s === 'true', at: t.at };
    if (t.t !== 'id') throw new Error(`line ${t.at}: unexpected "${t.s}"`);
    let array: number | null = null;
    if (this.isType(t) && this.got('[')) {
      array = this.now.s === ']' ? 0 : constant(this.expression());
      this.take(']');
    }
    if (!this.got('(')) return { k: 'id', name: t.s, at: t.at };
    const args: Expr[] = [];
    if (this.now.s === 'void' && this.peek().s === ')') this.i++;
    while (!this.got(')')) {
      args.push(this.assign());
      if (this.now.s !== ')') this.take(',');
    }
    return { k: 'call', name: t.s, array, args, at: t.at };
  }

  private quals() {
    const out: string[] = [];
    for (;;) {
      const { s } = this.now;
      if (QUALS.has(s)) out.push(this.take().s);
      else if (s === 'layout') {
        this.take();
        this.take('(');
        let text = '';
        while (this.now.s !== ')') text += this.take().s;
        this.take(')');
        out.push(`layout(${text})`);
      } else return out;
    }
  }
  private size() {
    if (!this.got('[')) return null;
    const e: Expr = this.now.s === ']' ? { k: 'num', v: 0, int: true, uint: false, text: '', at: this.now.at } : this.expression();
    this.take(']');
    return e;
  }
  private vars(quals: string[], type: string, before: Expr | null): Var[] {
    const out: Var[] = [];
    do {
      const { s: name, at } = this.take();
      const size = this.size() ?? before;
      out.push({ k: 'var', type, name, size, init: this.got('=') ? this.assign() : null, quals, at });
    } while (this.got(','));
    this.take(';');
    return out;
  }
  private isDeclaration() {
    if (QUALS.has(this.now.s) || this.now.s === 'layout') return true;
    return this.isType(this.now) && (this.peek().t === 'id' || (this.peek().s === '[' && this.list.slice(this.i).findIndex((t) => t.s === ']') > 0 && this.list[this.i + this.list.slice(this.i).findIndex((t) => t.s === ']') + 1]?.t === 'id'));
  }
  private statements(until: string): Stmt[] {
    const out: Stmt[] = [];
    while (!this.got(until)) out.push(...this.statement());
    return out;
  }
  private one(): Stmt {
    const at = this.now.at;
    const s = this.statement();
    return s.length === 1 ? s[0] : { k: 'block', body: s, at };
  }
  private statement(): Stmt[] {
    const { s, at } = this.now;
    if (this.got(';')) return [];
    if (this.got('{')) return [{ k: 'block', body: this.statements('}'), at }];
    if (this.isDeclaration()) {
      const quals = this.quals();
      const type = this.take().s;
      return this.vars(quals, type, this.size());
    }
    switch (s) {
      case 'if': {
        this.take();
        this.take('(');
        const c = this.expression();
        this.take(')');
        const a = this.one();
        return [{ k: 'cond', c, a, b: this.got('else') ? this.one() : null, at }];
      }
      case 'for': {
        this.take();
        this.take('(');
        const init = this.statement();
        const c = this.now.s === ';' ? null : this.expression();
        this.take(';');
        const step = this.now.s === ')' ? null : this.expression();
        this.take(')');
        return [{ k: 'for', init, c, step, body: this.one(), at }];
      }
      case 'while': {
        this.take();
        this.take('(');
        const c = this.expression();
        this.take(')');
        return [{ k: 'while', c, body: this.one(), first: false, at }];
      }
      case 'do': {
        this.take();
        const body = this.one();
        this.take('while');
        this.take('(');
        const c = this.expression();
        this.take(')');
        this.take(';');
        return [{ k: 'while', c, body, first: true, at }];
      }
      case 'switch': {
        this.take();
        this.take('(');
        const e = this.expression();
        this.take(')');
        this.take('{');
        const body: Extract<Stmt, { k: 'switch' }>['body'] = [];
        while (!this.got('}')) {
          const { at: here } = this.now;
          if (this.got('case')) {
            body.push({ k: 'case', e: this.expression(), at: here });
            this.take(':');
          } else if (this.got('default')) {
            body.push({ k: 'case', e: null, at: here });
            this.take(':');
          } else body.push(...this.statement());
        }
        return [{ k: 'switch', e, body, at }];
      }
      case 'return': {
        this.take();
        const e = this.now.s === ';' ? null : this.expression();
        this.take(';');
        return [{ k: 'return', e, at }];
      }
      case 'discard':
      case 'break':
      case 'continue':
        this.take();
        this.take(';');
        return [{ k: s, at }];
      default: {
        const e = this.expression();
        this.take(';');
        return [{ k: 'expr', e, at }];
      }
    }
  }
  shader(): Decl[] {
    const out: Decl[] = [];
    while (this.now.t !== 'end') {
      const { at } = this.now;
      if (this.got(';')) continue;
      if (this.got('precision')) {
        out.push({ k: 'precision', prec: this.take().s, type: this.take().s, at });
        this.take(';');
        continue;
      }
      if (this.got('struct')) {
        const name = this.take().s;
        this.structs.add(name);
        this.take('{');
        const fields: Var[] = [];
        while (!this.got('}')) {
          const quals = this.quals();
          const type = this.take().s;
          fields.push(...this.vars(quals, type, this.size()));
        }
        out.push({ k: 'struct', name, fields, at });
        this.take(';');
        continue;
      }
      const quals = this.quals();
      if (!this.isType(this.now)) throw new Error(`line ${at}: a type expected, "${this.now.s}" found`);
      const type = this.take().s;
      const before = this.size();
      if (this.peek().s !== '(') {
        out.push(...this.vars(quals, type, before));
        continue;
      }
      const name = this.take().s;
      this.take('(');
      const params: Var[] = [];
      if (this.now.s === 'void') this.take();
      while (!this.got(')')) {
        const q = this.quals();
        const t = this.take();
        const b = this.size();
        const id = this.now.t === 'id' ? this.take().s : '';
        params.push({ k: 'var', type: t.s, name: id, size: this.size() ?? b, init: null, quals: q, at: t.at });
        if (this.now.s !== ')') this.take(',');
      }
      if (this.got(';')) out.push({ k: 'fn', ret: type, name, params, body: null, at });
      else {
        this.take('{');
        out.push({ k: 'fn', ret: type, name, params, body: this.statements('}'), at });
      }
    }
    return out;
  }
}

export function parse(source: string): Shader {
  const { tokens: list, version, extensions } = preprocess(source);
  return { decls: new Reader(list).shader(), version, extensions };
}
/** A single expression, for tests and for pieces of source text. */
export const expression = (text: string) => new Reader(tokens(text, 1)).expression();

/** Called for every expression that is written; what it returns is written instead. */
export type Rewrite = (e: Expr, write: (e: Expr) => string) => string | null;
const number = (e: Extract<Expr, { k: 'num' }>) => e.text;

export function print(e: Expr, rewrite: Rewrite = () => null): string {
  const w = (x: Expr): string => rewrite(x, plain) ?? plain(x);
  const plain = (x: Expr): string => {
    switch (x.k) {
      case 'num': return number(x);
      case 'bool': return String(x.v);
      case 'id': return x.name;
      case 'call': return x.name === 'length()' ? `${w(x.args[0])}.length()` : `${x.name}${x.array === null ? '' : `[${x.array || ''}]`}(${x.args.map(w).join(', ')})`;
      case 'dot': return `${w(x.of)}.${x.name}`;
      case 'index': return `${w(x.of)}[${w(x.by)}]`;
      case 'un': return x.post ? `(${w(x.of)}${x.op})` : `(${x.op}${w(x.of)})`;
      case 'bin': return `(${w(x.a)} ${x.op} ${w(x.b)})`;
      case 'if': return `(${w(x.c)} ? ${w(x.a)} : ${w(x.b)})`;
      case 'set': return `(${w(x.to)} ${x.op} ${w(x.v)})`;
      case 'seq': return `(${x.list.map(w).join(', ')})`;
    }
  };
  return w(e);
}

/** Every expression below a statement or expression, outermost first. */
export function visit(e: Expr | null, see: (e: Expr) => void) {
  if (!e) return;
  see(e);
  switch (e.k) {
    case 'call': return e.args.forEach((a) => visit(a, see));
    case 'dot': case 'un': return visit(e.of, see);
    case 'index': visit(e.of, see); return visit(e.by, see);
    case 'bin': visit(e.a, see); return visit(e.b, see);
    case 'if': visit(e.c, see); visit(e.a, see); return visit(e.b, see);
    case 'set': visit(e.to, see); return visit(e.v, see);
    case 'seq': return e.list.forEach((x) => visit(x, see));
  }
}
