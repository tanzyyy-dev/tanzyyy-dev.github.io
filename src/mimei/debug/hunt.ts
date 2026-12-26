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
const ALL = 'half,readback,samples,mirror,bloom,rays,shadows,mips';
const REST = 'skin,hair,eyes,lashes,mouth';
/** The hood with the others brings an iPad down, and neither does so alone: with which of them, and by which of its work? */
export const HUNT: { id: string; name: string; tries: [label: string, query: Record<string, string>][] } = {
  id: 'hood-1',
  name: 'フードと組み合わせると落ちる条件',
  tries: [
    ['フード + 肌', { show: 'hood,skin' }],
    ['フード + 髪', { show: 'hood,hair' }],
    ['フード + 目・まつげ・口', { show: 'hood,eyes,lashes,mouth' }],
    ['全部、HDR・MSAA・反射・ブルームなどをすべて外す', { off: ALL }],
    ['全部、フードの色の計算だけ外す', { dull: 'hood' }],
    ['全部、フード以外の色の計算だけ外す', { dull: REST }],
    ['全部、フードは形だけ', { plain: 'hood' }],
    // Eyes and mouth get their size where they are placed, so that stays.
    ['全部、フード以外は形だけ', { plain: 'skin,hair,lashes', dull: 'eyes,mouth' }],
    ['全部、すべての色の計算を外す', { dull: `hood,${REST}` }],
    ['全部、何も外さない（比較用）', {}],
  ],
};
type Shelf = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
interface Kept { id: string; at: number; runs: (string | null)[] }

export class Hunt {
  private kept: Kept = { id: HUNT.id, at: 0, runs: [] };
  constructor(private shelf: Shelf | null) {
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
  /** Which try is next, or null when all have been made. */
  get next() {
    return this.kept.at < HUNT.tries.length ? this.kept.at : null;
  }
  get runs() {
    return this.kept.runs;
  }
  query(i: number): Record<string, string> {
    return { test: 'face', view: 'near', hold: '1', time: '20', ...HUNT.tries[i][1], hunt: String(i) };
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
  text(heads: Head[]) {
    return HUNT.tries.map(([label, query], i) => {
      const h = heads.find((x) => x.id === this.kept.runs[i]);
      const what = `${i + 1}. ${label} ${JSON.stringify(query)}`;
      if (!h) return `${what}\n   -`;
      return `${what}\n   ${h.status.toUpperCase()}${h.why ? ` (${h.why})` : ''} after ${((h.at - h.started) / 1000).toFixed(1)}s | last begun: ${h.begun} | open: ${h.open.join(' > ') || '-'} | ${JSON.stringify(h.count)} | ${JSON.stringify(h.facts.pace ?? null)}`;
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
