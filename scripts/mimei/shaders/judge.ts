/**
 * What was seen in the browser, judged: proof of every operation of every
 * shader that was drawn with, promised ranges against real ones, and which
 * shaders of the source never came up.
 */
import { BOUNDS } from './bounds';
import { analyse, type Finding } from './domain';

type Range = { min: number[]; max: number[] };
export interface Told {
  shaders: Record<string, { type: 'vertex' | 'fragment'; source: string }>;
  programs: { id: number; v: string; f: string; draws: number; watched: boolean; attribs: { name: string; range: Range }[]; uniforms: { name: string; range: Range | null }[] }[];
  faults: [string, number][];
  hits: { stage: string; what: string; text: string; pixels: number }[];
  notes: string[];
  counts: Record<string, number>;
}
export interface Unproven extends Finding { shader: string; stage: string; line: string }

/** Every pair of shaders once, drawn with or only made ready. */
export function prove(all: Told[]) {
  const unproven = new Map<string, Unproven>();
  const pairs = new Set<string>();
  let checks = 0;
  for (const { shaders, programs } of all) for (const p of programs) {
    if (pairs.has(p.v + p.f)) continue;
    pairs.add(p.v + p.f);
    let passed: ReturnType<typeof analyse>['out'] = new Map();
    for (const [id, stage] of [[p.v, 'vertex'], [p.f, 'fragment']] as const) {
      const { source } = shaders[id];
      const r = analyse(source, stage, BOUNDS, passed);
      passed = r.out;
      checks += r.checked;
      const lines = source.split('\n');
      for (const f of r.findings) unproven.set(`${f.kind} ${f.text} ${lines[f.at - 1]}`, { ...f, shader: id, stage, line: (lines[f.at - 1] ?? '').trim() });
    }
  }
  return { unproven: [...unproven.values()], pairs: pairs.size, checks };
}

/** Whatever arrived outside of what `bounds.ts` promises. */
export function broken(all: Told[]): string[] {
  const out = new Set<string>();
  const hold = (what: string, name: string, table: Record<string, unknown>, r: Range | null) => {
    const plain = name.replace(/\[0\]$/, '');
    if (!r || !Object.hasOwn(table, plain)) return;
    const b = table[plain] as number[] | number[][];
    // The same name for something else.
    if (r.min.length > 4 || (typeof b[0] !== 'number' && b.length !== r.min.length)) return;
    r.min.forEach((lo, i) => {
      const [least, most] = typeof b[0] === 'number' ? (b as number[]) : (b as number[][])[i];
      if (lo < least || r.max[i] > most) out.add(`${what} ${name}[${i}] was ${lo} to ${r.max[i]}, promised are ${least} to ${most}`);
    });
  };
  for (const { programs } of all) for (const p of programs) {
    if (!p.draws) continue;
    for (const u of p.uniforms) hold('uniform', u.name, BOUNDS.uniforms, u.range);
    for (const a of p.attribs) hold('attribute', a.name, BOUNDS.attributes, a.range);
  }
  return [...out];
}

/** The longest piece of text of every shader in a source file: by that it is known again. */
export function written(text: string): { line: number; piece: string }[] {
  const out: { line: number; piece: string }[] = [];
  for (const m of text.matchAll(/\bvoid main\(\) \{/g)) {
    let end = text.indexOf('`', m.index);
    const dollar = text.indexOf('${', m.index);
    const quote = text.slice(0, m.index).split('\n').at(-1)!.match(/'[^']*$/) ? text.indexOf("'", m.index) : -1;
    if (quote > 0) end = Math.min(end < 0 ? Infinity : end, quote);
    if (dollar > 0 && dollar < end) end = dollar;
    if (end < 0) continue;
    out.push({ line: text.slice(0, m.index).split('\n').length, piece: text.slice(m.index, end).trimEnd() });
  }
  return out;
}
