/** Two pictures of the laboratory, compared draw by draw, and what each of its conditions may change. */
export type Draw = Record<string, string>;
const keyed = (list: Draw[]) => {
  const seen = new Map<string, number>();
  return list.map((d) => {
    const k = `${d.name} into ${d.target} ${d.viewport.split(',').slice(2).join('x')}`;
    const n = seen.get(k) ?? 0;
    seen.set(k, n + 1);
    return [n ? `${k} #${n + 1}` : k, d] as const;
  });
};
export function differ(a: Draw[], b: Draw[]) {
  const [x, y] = [keyed(a), keyed(b)];
  const [mx, my] = [new Map(x), new Map(y)];
  const gone = [...mx.keys()].filter((k) => !my.has(k)), come = [...my.keys()].filter((k) => !mx.has(k));
  const changed: [draw: string, field: string][] = [];
  for (const [k, d] of mx) {
    const e = my.get(k);
    if (e) for (const f of new Set([...Object.keys(d), ...Object.keys(e)])) if (d[f] !== e[f]) changed.push([k, f]);
  }
  const both = (l: typeof x, m: typeof mx) => l.map(([k]) => k).filter((k) => m.has(k)).join('|');
  const order = both(x, my) !== both(y, mx);
  return { gone, come, changed, order, lines: [...gone.map((k) => `gone: ${k}`), ...come.map((k) => `new: ${k}`), ...changed.map(([k, f]) => `${k}: ${f}`), ...(order ? ['the order'] : [])] };
}
export interface Condition {
  name: string;
  query: string;
  /** What it is compared with, if not with the whole face. */
  beside?: string;
  /** All of these have to change, by draw and field, and nothing else may. */
  changes?: [draw: RegExp, field: RegExp][];
  /** May change with it: whatever is worked out from the above. */
  follows?: [draw: RegExp, field: RegExp][];
  gone?: RegExp;
  come?: RegExp;
  order?: boolean;
}
const FACE = /face|hood|mouth|hair|eye|lash|skin/i;
const HOOD = /hood|cowl/i;
const MOUTH = /mouth/i;
const S = 'show=hood,mouth';
/** A shader that asks for less is also given less. */
const LESS: [RegExp, RegExp] = [FACE, /^(uniform|texture|attribute) /];
export const LAB: Condition[] = [
  { name: 'show', query: S, gone: FACE },
  { name: 'dull', query: `${S}&dull=hood`, beside: S, changes: [[HOOD, /^fragment$/]], follows: [LESS] },
  { name: 'plain', query: `${S}&plain=hood`, beside: S, changes: [[HOOD, /^fragment$/], [HOOD, /^vertex$/]], follows: [LESS] },
  { name: 'last', query: `${S}&last=mouth`, beside: S, order: true },
  { name: 'wide', query: `${S}&form=hood:wide`, beside: S, changes: [[HOOD, /^indexType$/]] },
  { name: 'bare', query: `${S}&form=hood:bare`, beside: S, changes: [[HOOD, /^ind(ices|exType)$/], [HOOD, /^attribute /]] },
  { name: 'first', query: `${S}&form=hood:first`, beside: S, changes: [[HOOD, /^count$/], [HOOD, /^indices$/]] },
  { name: 'second', query: `${S}&form=hood:second`, beside: S, changes: [[HOOD, /^count$/], [HOOD, /^indices$/]] },
  { name: 'ball', query: `${S}&plain=hood&form=hood:ball`, beside: `${S}&plain=hood`, changes: [[HOOD, /^count$/], [HOOD, /^indices$/], [HOOD, /^attribute position$/]], follows: [[HOOD, /^indexType$/]] },
  { name: 'varyings', query: `${S}&alter=mouth:varyings`, beside: S, changes: [[MOUTH, /^fragment$/]], follows: [LESS] },
  { name: 'uniforms', query: `${S}&alter=mouth:uniforms`, beside: S, changes: [[MOUTH, /^fragment$/]], follows: [LESS] },
  { name: 'discard', query: `${S}&alter=mouth:discard`, beside: S, changes: [[MOUTH, /^fragment$/]], follows: [LESS] },
  // Only the text of both shaders: what they are given stays the same.
  { name: 'own', query: `${S}&alter=hood:own,mouth:own`, beside: S, changes: [[HOOD, /^fragment$/], [MOUTH, /^fragment$/]] },
  { name: 'fence', query: 'fence=0' },
  // Without samples the hair cannot fade by covering some of them, so its shader changes too: with hair this is NOT one condition.
  { name: 'samples', query: 'off=samples', changes: [[/./, /^samples$/], [/hair/, /^fragment$/], [/hair/, /^state coverage$/]] },
  { name: 'samples without hair', query: `${S}&off=samples`, beside: S, changes: [[/./, /^samples$/]] },
  { name: 'direct', query: 'pipe=direct', gone: /./, come: FACE },
];
export function judge(c: Condition, a: Draw[], b: Draw[]) {
  const d = differ(a, b);
  const faults: string[] = [];
  const fits = (list: Condition['changes'], [k, f]: [string, string]) => !!list?.some(([x, y]) => x.test(k) && y.test(f));
  for (const [i, [x, y]] of (c.changes ?? []).entries()) if (!d.changed.some(([k, f]) => x.test(k) && y.test(f))) faults.push(`does not change what it says (${i + 1}: ${x} ${y})`);
  for (const one of d.changed) if (!fits(c.changes, one) && !fits(c.follows, one)) faults.push(`also changes ${one.join(': ')}`);
  if (c.gone && !d.gone.length) faults.push('leaves nothing out');
  for (const k of d.gone) if (!c.gone?.test(k)) faults.push(`also leaves out ${k}`);
  if (c.come && !d.come.length) faults.push('draws nothing new');
  for (const k of d.come) if (!c.come?.test(k)) faults.push(`also draws ${k}`);
  if (d.order !== !!c.order) faults.push(c.order ? 'does not change the order' : 'also changes the order');
  return { faults, told: `${a.length} -> ${b.length} draws, ${d.changed.length} fields changed` };
}
