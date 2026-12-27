/**
 * Long functions that a shader calls from several places. Compilers write short
 * ones out wherever they are called; these they keep once, and jump there. On
 * the graphics chip of an iPad (A16) pictures with such a jump in the shaders
 * of two surfaces were lost within seconds, and never without it, even on a
 * page of plain WebGL (`public/mimei/repro/two-surfaces.html`, `call=1` and `call=2`).
 *
 * So every place that calls gets a copy of its own, which is then written out:
 * the same is reckoned, and nothing is left to jump to. `npm run mimei:calls`
 * asks the compiler for that chip whether another function belongs here.
 */
export const LONG = ['atmosphere', 'body', 'moved', 'cloak', 'hood', 'hung'];

interface Fn { name: string; from: number; to: number }
/** The same text with its comments blank, so that nothing in them counts. */
const bare = (s: string) => s.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (c) => c.replace(/[^\n]/g, ' '));
const DEFINED = /\b(?:void|bool|int|uint|float|[iu]?vec[234]|mat[234])\s+(\w+)\s*\([^(){};]*\)\s*\{/g;
function functions(s: string): Fn[] {
  const list: Fn[] = [];
  for (const m of s.matchAll(DEFINED)) {
    let to = m.index + m[0].length;
    for (let deep = 1; deep && to < s.length; to++) deep += s[to] === '{' ? 1 : s[to] === '}' ? -1 : 0;
    list.push({ name: m[1], from: m.index, to });
  }
  return list;
}
const calls = (name: string) => new RegExp(`\\b${name}(?=\\s*\\()`, 'g');

export function apart(shader: string, long: readonly string[] = LONG): string {
  const all = functions(bare(shader));
  const apart = new Set(long.filter((n) => all.some((f) => f.name === n)));
  if (!apart.size) return shader;
  // Whoever calls one of them has it written out inside, and is long as well. A function stands before those that call it.
  const text = bare(shader);
  for (const f of all) if (f.name !== 'main' && [...apart].some((n) => n !== f.name && calls(n).test(text.slice(f.from, f.to)))) apart.add(f.name);
  let s = shader;
  for (const { name } of all.filter((f) => apart.has(f.name)).reverse()) {
    const plain = bare(s);
    const now = functions(plain).filter((f) => f.name === name);
    if (now.length !== 1) throw new Error(`${name} is there ${now.length} times: which one is meant cannot be told`);
    const [{ from, to }] = now;
    const body = s.slice(from, to);
    const places = [...plain.slice(to).matchAll(calls(name))].map((m) => to + m.index);
    if (places.length === 1) continue;
    let rest = '';
    let at = to;
    places.forEach((p, i) => {
      rest += `${s.slice(at, p)}${name}_c${i}`;
      at = p + name.length;
    });
    // Called by nobody, it is left out.
    const copies = places.map((_, i) => body.replace(calls(name), `${name}_c${i}`));
    s = s.slice(0, from) + copies.join('\n') + rest + s.slice(at);
  }
  return s;
}
/** As it was written: for whoever looks for a piece of the source in a finished shader. */
export const together = (shader: string) => shader.replace(/_c\d+(?=\s*\()/g, '');
