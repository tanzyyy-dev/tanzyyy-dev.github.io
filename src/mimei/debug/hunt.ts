import { BufferAttribute, GLSL3, ShaderMaterial, SphereGeometry, type BufferGeometry } from 'three';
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
const pair = ({ fell }: Came) => fell(1);
const small = { show: 'hood,mouth', plain: 'hood' };
/**
 * Found so far: in the size of the screen the hood falls together with any other
 * piece whose light is worked out, even with the mouth, which has 22 corners and
 * reads no texture. The colours of the hood do not matter. So: is it well alone,
 * and what of its triangles, and of the other piece, is needed?
 */
export const HUNT: { id: string; name: string; tries: Try[] } = {
  id: 'pair-1',
  name: 'フードと口だけに縮めて、落ちるのに必要なもの',
  tries: [
    { label: 'フードだけ（40秒）', query: { show: 'hood', time: '40' } },
    { label: 'フードの形 + 口', query: small },
    { label: 'フードの形 + 口、画面へ直接描く', query: { ...small, pipe: 'direct' }, when: pair },
    { label: '同じ、口をフードの後に描く', query: { ...small, last: 'mouth' }, when: pair },
    { label: '同じ、フードの番号を32ビットにする', query: { ...small, form: 'hood:wide' }, when: pair },
    { label: '同じ、フードを番号なしで描く', query: { ...small, form: 'hood:bare' }, when: pair },
    { label: '同じ、フードの三角形の前半だけ', query: { ...small, form: 'hood:first' }, when: pair },
    { label: '同じ、フードの三角形の後半だけ', query: { ...small, form: 'hood:second' }, when: pair },
    { label: '同じ、フードの代わりに三角形の数が近い球', query: { ...small, form: 'hood:ball' }, when: pair },
    { label: '同じ、口は頂点から渡された値だけで塗る', query: { ...small, alter: 'mouth:varyings' }, when: pair },
    { label: '同じ、口はuniformだけで塗る', query: { ...small, alter: 'mouth:uniforms' }, when: pair },
    { label: 'フード + 口、フードは1色', query: { show: 'hood,mouth', dull: 'hood' }, when: ({ bore }) => bore(1) },
    { label: 'フード + 口、何も変えない（比較用）', query: { show: 'hood,mouth' }, when: ({ bore }) => bore(1) },
  ],
};
type Shelf = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
/** What came of a try. It is kept here: the records themselves make room for newer ones. */
interface Outcome { run: string; status: Head['status']; why?: string; seconds?: number; begun?: string; pictures?: number; canvas?: string }
interface Kept { id: string; at: number; came: Outcome[][] }

export class Hunt {
  private kept: Kept = { id: HUNT.id, at: 0, came: [] };
  constructor(private shelf: Shelf | null, private heads: () => Head[]) {
    try {
      const k = JSON.parse(shelf?.getItem(KEY) ?? 'null') as Kept | null;
      if (k?.id === HUNT.id && Array.isArray(k.came)) this.kept = { ...k, came: k.came.map((c) => c ?? []) };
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
  /** Takes over what the records tell about tries whose end is not known here yet. */
  private learn() {
    const open = this.kept.came.flat().filter((o) => o?.status === 'running');
    if (!open.length) return;
    const heads = this.heads();
    for (const o of open) {
      const h = heads.find((x) => x.id === o.run);
      if (!h || h.status === 'running') continue;
      Object.assign(o, {
        status: h.status, why: h.why, seconds: Math.round((h.at - h.started) / 100) / 10, begun: h.begun,
        pictures: (h.facts.pace as { pictures?: number } | undefined)?.pictures, canvas: (h.facts.targets as { canvas?: string } | undefined)?.canvas,
      } satisfies Partial<Outcome>);
    }
    this.save();
  }
  /** Which try is next, or null when all that are of use have been made. */
  get next() {
    this.learn();
    const was = (i: number) => (this.kept.came[i] ?? []).map((o) => o.status);
    const fell = (i: number) => was(i).some((s) => s === 'lost' || s === 'cut');
    const came: Came = { fell, bore: (i) => was(i).includes('done') && !fell(i) };
    const i = HUNT.tries.findIndex((t, k) => k >= this.kept.at && (t.when?.(came) ?? true));
    return i < 0 ? null : i;
  }
  get begun() {
    return this.kept.came.some((c) => c?.length);
  }
  query(i: number): Record<string, string> {
    return { test: 'face', view: 'near', hold: '1', time: '20', ...HUNT.tries[i].query, hunt: String(i) };
  }
  /** Counted before it is drawn: whatever happens, it is not made again by itself. */
  begin(i: number, run: string) {
    this.learn();
    for (let k = this.kept.came.length; k <= i; k++) this.kept.came[k] = [];
    this.kept.came[i].push({ run, status: 'running' });
    this.kept.at = Math.max(this.kept.at, i + 1);
    this.save();
  }
  /** Nothing was drawn at all, so nothing was learnt. */
  undo(i: number) {
    this.kept.came[i]?.pop();
    if (!this.kept.came[i]?.length) this.kept.at = Math.min(this.kept.at, i);
    this.save();
  }
  again() {
    this.kept = { id: HUNT.id, at: 0, came: [] };
    this.save();
  }
  /** Short enough to be read at a glance. */
  text() {
    this.learn();
    return HUNT.tries.map(({ label, query }, i) => {
      const lines = (this.kept.came[i] ?? []).map((o) => `   ${o.status.toUpperCase()}${o.why ? ` (${o.why})` : ''} after ${o.seconds ?? '?'}s | pictures ${o.pictures ?? '?'} | last begun: ${o.begun ?? '?'} | ${o.canvas ?? '-'}`);
      return [`${i + 1}. ${label} ${JSON.stringify(query)}`, ...(lines.length ? lines : ['   -'])].join('\n');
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
  /* The whole light is left out: what comes from the corners, or the numbers given to the shader, are all that is still read. */
  varyings: [[/void main\(\) \{[\s\S]*$/, 'void main() { outColor = vec4(fract(abs(vWorld) + abs(vN) + abs(vIn)), 1.0); }']],
  uniforms: [[/void main\(\) \{[\s\S]*$/, 'void main() { outColor = vec4(uSunDir * uDawn + uLampColor * uLampPower + uChroma.xyz + uSunIn * uAmbient + uShow * 0.1, 1.0); }']],
  noise: [[/texture\(uNoise, (?:[^()]|\([^()]*\))*\)/g, 'vec4(0.5)']],
};
/**
 * A function of its own for every place that calls it. The same is reckoned, but
 * a compiler that keeps a long function called from several places as one, and
 * jumps there, now has none to jump to.
 */
export function own(shader: string, names = ['sky', 'atmosphere']) {
  let s = shader;
  for (const name of names) {
    const from = s.search(new RegExp(`\\bvec3 ${name}\\(vec3 \\w+\\) \\{`));
    if (from < 0) continue;
    let to = s.indexOf('{', from);
    for (let deep = 0; ; to++) {
      if (s[to] === '{') deep++;
      if (s[to] === '}' && !--deep) break;
    }
    const body = s.slice(from, ++to);
    let n = 0;
    const rest = s.slice(to).replace(new RegExp(`\\b${name}\\(`, 'g'), () => `${name}_${n++}(`);
    if (n) s = s.slice(0, from) + Array.from({ length: n }, (_, i) => body.replace(`${name}(`, `${name}_${i}(`)).join('\n') + rest;
  }
  return s;
}
export function altered(shader: string, way: string) {
  if (way === 'own') {
    const s = own(shader);
    if (s === shader) throw new Error('own: nothing to replace');
    return s;
  }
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

/** The same piece from other data. `ball` is another thing altogether, with about as many triangles, just behind the face. */
export const FORMS: Record<string, (g: BufferGeometry) => BufferGeometry> = {
  wide: (g) => g.clone().setIndex(new BufferAttribute(new Uint32Array(g.index!.array), 1)),
  bare: (g) => g.toNonIndexed(),
  first: (g) => g.clone().setIndex(new BufferAttribute(g.index!.array.slice(0, half(g)), 1)),
  second: (g) => g.clone().setIndex(new BufferAttribute(g.index!.array.slice(half(g)), 1)),
  ball: () => new SphereGeometry(0.16, 136, 69).translate(0, 0, -0.17),
};
/** Between two triangles. */
const half = (g: BufferGeometry) => Math.floor(g.index!.count / 6) * 3;
export function reform(o: Drawn, how: string) {
  if (!FORMS[how]) throw new Error(`${how}: not known`);
  o.geometry = FORMS[how](o.geometry);
}
