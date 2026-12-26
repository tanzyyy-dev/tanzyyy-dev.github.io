import { GLSL3, ShaderMaterial } from 'three';
import { EYES } from '../face/worn';
import type { Drawn } from './inspect';
import type { Head } from './journal';

/*
 * One question, asked in several ways, one page each. The answers may each cost
 * the browser its pictures, so where the hunt has got to is kept on the shelf
 * and it goes on when somebody asks for it, after the browser has been closed.
 */
const KEY = 'mimei-debug-hunt';
/** Whether an earlier try, counted from 0, brought the picture down, or was drawn to its end. */
type Came = { fell: (i: number) => boolean; bore: (i: number) => boolean };
export interface Try { label: string; query: Record<string, string>; /** Only made if the earlier ones came out like this. */ when?: (c: Came) => boolean }
const eyes = ({ fell }: Came) => fell(0);
const none = ({ bore }: Came) => bore(0) && bore(1) && bore(2);
/**
 * Found so far: the triangles of the hood are enough, whatever colours them, and
 * the fault goes away when eyes, lashes and mouth are given one flat colour. So:
 * which of the three, and by which of its work?
 */
export const HUNT: { id: string; name: string; tries: Try[] } = {
  id: 'eyes-1',
  name: 'フードと一緒だと落ちる部位と、その処理',
  tries: [
    { label: 'フード + 目', query: { show: 'hood,eyes' } },
    { label: 'フード + まつげ', query: { show: 'hood,lashes' } },
    { label: 'フード + 口', query: { show: 'hood,mouth' } },
    { label: 'フード + 肌 + 髪', query: { show: 'hood,skin,hair' } },
    { label: 'フード + 目、配列を決まった番号だけで読む', query: { show: 'hood,eyes', alter: 'eyes:index' }, when: eyes },
    { label: 'フード + 目、discard なし', query: { show: 'hood,eyes', alter: 'eyes:discard' }, when: eyes },
    { label: 'フード + 目、fwidth なし', query: { show: 'hood,eyes', alter: 'eyes:fwidth' }, when: eyes },
    { label: 'フード + 目、テクスチャを読まない', query: { show: 'hood,eyes', alter: 'eyes:noise' }, when: eyes },
    { label: 'フード + まつげ、discard なし', query: { show: 'hood,lashes', alter: 'lashes:discard' }, when: ({ fell }) => fell(1) },
    { label: 'フード + 口、discard なし', query: { show: 'hood,mouth', alter: 'mouth:discard' }, when: ({ fell }) => fell(2) },
    { label: 'フード + 目 + まつげ', query: { show: 'hood,eyes,lashes' }, when: none },
    { label: 'フード + 目 + 口', query: { show: 'hood,eyes,mouth' }, when: none },
    { label: 'フード + まつげ + 口', query: { show: 'hood,lashes,mouth' }, when: none },
    { label: '全部、目の配列を決まった番号だけで読む（1分）', query: { alter: 'eyes:index', time: '60' }, when: ({ fell, bore }) => fell(0) && bore(4) },
    { label: '全部、何も変えない（比較用）', query: {} },
  ],
};
type Shelf = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
interface Kept { id: string; at: number; runs: (string | null)[] }

export class Hunt {
  private kept: Kept = { id: HUNT.id, at: 0, runs: [] };
  constructor(private shelf: Shelf | null, private heads: () => Head[]) {
    try {
      const k = JSON.parse(shelf?.getItem(KEY) ?? 'null') as Kept | null;
      if (k?.id === HUNT.id && Array.isArray(k.runs)) this.kept = k;
    } catch {
      // Not readable: it begins anew.
    }
  }
  private save() {
    try {
      this.shelf?.setItem(KEY, JSON.stringify(this.kept));
    } catch {
      // Without a shelf it cannot be gone on with.
    }
  }
  /** Which try is next, or null when all that are of use have been made. */
  get next() {
    const heads = this.heads();
    const was = (i: number) => heads.find((h) => h.id === this.kept.runs[i])?.status;
    const came: Came = { fell: (i) => ['lost', 'cut'].includes(was(i) ?? ''), bore: (i) => was(i) === 'done' };
    const i = HUNT.tries.findIndex((t, k) => k >= this.kept.at && (t.when?.(came) ?? true));
    return i < 0 ? null : i;
  }
  get runs() {
    return this.kept.runs;
  }
  query(i: number): Record<string, string> {
    return { test: 'face', view: 'near', hold: '1', time: '20', ...HUNT.tries[i].query, hunt: String(i) };
  }
  /** Counted before it is drawn: whatever happens, it is not made again by itself. */
  begin(i: number, run: string) {
    this.kept.runs[i] = run;
    this.kept.at = i + 1;
    this.save();
  }
  /** Nothing was drawn at all, so nothing was learnt. */
  undo(i: number) {
    this.kept.runs[i] = null;
    this.kept.at = i;
    this.save();
  }
  again() {
    this.kept = { id: HUNT.id, at: 0, runs: [] };
    this.save();
  }
  /** Short enough to be read at a glance. */
  text() {
    const heads = this.heads();
    return HUNT.tries.map(({ label, query }, i) => {
      const h = heads.find((x) => x.id === this.kept.runs[i]);
      const what = `${i + 1}. ${label} ${JSON.stringify(query)}`;
      if (!h) return `${what}\n   -`;
      return `${what}\n   ${h.status.toUpperCase()}${h.why ? ` (${h.why})` : ''} after ${((h.at - h.started) / 1000).toFixed(1)}s | last begun: ${h.begun} | open: ${h.open.join(' > ') || '-'} | ${JSON.stringify(h.count)} | ${JSON.stringify(h.facts.pace ?? null)} | ${(h.facts.targets as { canvas?: string } | undefined)?.canvas ?? '-'}`;
    }).join('\n');
  }
}

const FLAT = 'precision highp float; out vec4 outColor; void main() { outColor = vec4(0.16, 0.15, 0.18, 1.0); }';
/** The same triangles, drawn with less work. `dull`: only one colour. `plain`: nor anything that bends or turns them. */
export function simpler(o: Drawn, how: 'dull' | 'plain') {
  const m = o.material as ShaderMaterial;
  o.material = new ShaderMaterial({
    name: `${how}-${o.name}`, glslVersion: GLSL3, uniforms: m.uniforms, side: m.side, transparent: m.transparent, depthWrite: m.depthWrite, blending: m.blending, alphaToCoverage: m.alphaToCoverage,
    vertexShader: how === 'dull' ? m.vertexShader : `void main() { gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(vec3(${EYES.toArray().map((v) => v.toFixed(3)).join(', ')}) + 1.06 * position, 1.0); }`,
    fragmentShader: FLAT,
  });
}

/*
 * One kind of work at a time taken out of a shader, or put in another way. What
 * is replaced has to be there: a try that changes nothing would say something
 * wrong.
 */
const STEPS = 32;
/** The same lines between the same points, added up piece by piece: every number in brackets is known beforehand. */
const lid = (eye: number) => `(uLid[${eye * STEPS}]${Array.from({ length: STEPS - 1 }, (_, k) => ` + (uLid[${eye * STEPS + k + 1}] - uLid[${eye * STEPS + k}]) * sat(x - ${k}.0)`).join('')})`;
const which = (name: string) => `(vEye == 0 ? ${name}[0] : ${name}[1])`;
export const WAYS: Record<string, [from: string | RegExp, to: string][]> = {
  index: [
    [' int i = int(x) + vEye * 32;', ''], ['mix(uLid[i], uLid[i + 1], fract(x))', `vEye == 0 ? ${lid(0)} : ${lid(1)}`],
    ['uAim[vEye]', which('uAim')], [/uEnds\[vEye\]/g, which('uEnds')],
  ],
  discard: [['dissolve();', ''], [/void dissolve\(\) \{[^\n]*\}/, '']],
  fwidth: [['fwidth(a)', '0.01']],
  noise: [[/texture\(uNoise, (?:[^()]|\([^()]*\))*\)/g, 'vec4(0.5)']],
};
export function altered(shader: string, way: string) {
  let s = shader;
  for (const [from, to] of WAYS[way] ?? []) {
    const now = s.replace(from, () => to);
    if (now === s) throw new Error(`${way}: nothing to replace`);
    s = now;
  }
  if (s === shader) throw new Error(`${way}: not known`);
  return s;
}
/** Has to be done before the first picture: afterwards a material keeps its shader. */
export function alter(o: Drawn, way: string) {
  const m = o.material as ShaderMaterial;
  m.fragmentShader = altered(m.fragmentShader, way);
}
