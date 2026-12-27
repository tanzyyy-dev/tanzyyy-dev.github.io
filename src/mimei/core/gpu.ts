import { apart } from './apart';
import { AdditiveBlending, CustomBlending, ShaderMaterial, type IUniform } from 'three';
import { apple, handheld, tablet, type Device } from './device';

/**
 * What the graphics card is asked to do. Every kind of work that is known to
 * bring a browser down can be left out by itself: some phones and tablets do
 * not only close the page then, but lose the pictures of all others as well.
 */
export interface Gpu {
  /** Render targets of half floats; without them everything is kept in 8 bits. */
  half: boolean;
  /** Floats are read back from the card. */
  readback: boolean;
  /** Several samples per pixel. */
  samples: boolean;
  /** The scene is drawn a second time for the water. */
  mirror: boolean;
  bloom: boolean;
  /** Shafts of light between the stones. */
  rays: boolean;
  /** Shadow maps. Only the fine portrait has one. */
  shadows: boolean;
  /** Mipmaps made anew in every picture. */
  mips: boolean;
}
export type Trait = keyof Gpu;
/** full: computers; light: phones and tablets; compat: those of Apple, and a computer after a fall; safe: any of them after a fall. */
export type Level = 'full' | 'light' | 'compat' | 'safe';

const all = (on: boolean): Gpu => ({ half: on, readback: on, samples: on, mirror: on, bloom: on, rays: on, shadows: on, mips: on });
export const gpuOf = (level: Level): Gpu => (level === 'compat' || level === 'safe' ? all(false) : { ...all(true), samples: level === 'full' });

/**
 * One picture for every device: the one of computers, with the fine face in the
 * finale, and nothing that lowers it by itself. While `everywhere` is false only
 * the development server and `?debug` show it, because on iPads the picture
 * still brings the browser down and the reason is not known. Once a real iPad
 * has borne it, set it to true and take out what then no longer has a use:
 * levels, `endingOf`, `share`, `pace`, `coat`, `doubt` and `trial.ts`.
 */
export const everywhere = false;
export const commonFor = (a: Pick<Asked, 'debug' | 'current'>, dev = !!import.meta.env?.DEV) => everywhere || a.debug || (dev && !a.current);
/** Settled together with `gpu`. */
export const rule = { common: false, /** Second at which the finale begins, for whoever looks for a fault in its end. */ from: 0 };

/** Parts of the finale that can be left out to find out which one is too much. */
export const SCENES = ['face', 'act', 'sun', 'birds', 'release'] as const;
export type Part = (typeof SCENES)[number];

/** What stands behind the address: `?off=bloom,birds&on=mirror&gpu=safe&finale=still`. */
export interface Asked { off: Set<string>; on: Set<string>; level: Level | null; finale: 'gentle' | 'still' | null; open: boolean; trial: boolean; debug: boolean; current: boolean; scene: string | null; from: number }
export function asked(search: string): Asked {
  const q = new URLSearchParams(search);
  const list = (k: string) => new Set((q.get(k) ?? '').split(',').filter(Boolean));
  const [level, finale] = [q.get('gpu'), q.get('finale')];
  return {
    off: list('off'), on: list('on'), open: q.has('diag'), trial: q.has('trial'),
    debug: q.has('debug'), current: q.has('current'), scene: q.get('scene'), from: Math.min(58, Math.max(0, Number(q.get('from')) || 0)),
    level: level === 'full' || level === 'light' || level === 'compat' || level === 'safe' ? level : null,
    finale: finale === 'gentle' || finale === 'still' ? finale : null,
  };
}

/** In use now. It is settled before anything is built, and stays as it is until the page is closed. */
export const gpu: Gpu = all(true);
export const off = new Set<string>();
export function settle(level: Level, a: Asked) {
  rule.common = commonFor(a);
  rule.from = a.debug ? a.from : 0;
  Object.assign(gpu, gpuOf(level));
  for (const k of Object.keys(gpu) as Trait[]) gpu[k] = (gpu[k] || a.on.has(k)) && !a.off.has(k);
  off.clear();
  for (const p of a.off) off.add(p);
  if (!gpu.half) coat();
}

/*
 * Eight bits hold light if it is bent before it is stored: x / (1 + x) keeps
 * the bright ends apart, the root keeps the night from falling into steps. The
 * last pass bends it back, so exposure and curve stay the same for both ways.
 */
const BEND = 'vec3(0.4545455)';
/** For the passes: what is read from a picture, and what is written into it. */
export const store = () => (gpu.half
  ? { 'LOAD(c)': '(c)', 'STORE(c)': '(c)' }
  : { 'LOAD(c)': '(1.0 / (max(pow(max(c, vec3(1e-3)), vec3(-2.2)), vec3(1.04)) - 1.0))', 'STORE(c)': `pow(max(c, vec3(0.0)) / (1.0 + max(c, vec3(0.0))), ${BEND})` });

/** What the water shows: the mirrored picture, or without one the sky it would show. `look` reads that picture, `r` is the way the light comes. */
export const mirrored = (look: string, r: string) => (gpu.mirror
  ? gpu.half ? look : `(1.0 / (max(pow(max(${look}, vec3(1e-3)), vec3(-2.2)), vec3(1.04)) - 1.0))`
  : `atmosphere(unit(vec3(${r}.x, abs(${r}.y) + 0.01, ${r}.z)))`);

/** The light on the floor of the hall of glass, the softer the higher `lod`: from mipmaps, or from a small copy of it. Needs `uSpectrum`. */
export const softly = () => (gpu.mips
  ? 'vec3 softly(vec2 s, float lod) { return textureLod(uSpectrum, s, lod).rgb; }'
  : `uniform sampler2D uSoft;
vec3 softly(vec2 s, float lod) {
  if (lod < 2.5) return textureLod(uSpectrum, s, 0.0).rgb;
  vec3 c = vec3(0.0);
  float r = exp2(lod) / float(textureSize(uSpectrum, 0).x);
  for (int i = 0; i < 12; i++) {
    float a = float(i) * 2.39996, q = sqrt((float(i) + 0.5) / 12.0) * r;
    c += textureLod(uSoft, s + q * vec2(cos(a), sin(a)), 0.0).rgb;
  }
  return c / 12.0;
}`);

/** How bright whatever is behind something transparent usually is: sums of bent light depend on it. */
export const ground: IUniform<number> = { value: 0.05 };

/** The shader of a material, ending with the light bent for eight bits. */
export function bent(fragment: string, blending: number) {
  const name = /\bout\s+(?:highp\s+)?vec4\s+(\w+)\s*;/.exec(fragment)?.[1];
  const main = /\bvoid\s+main\s*\(\s*(?:void)?\s*\)/;
  if (!name || !main.test(fragment)) return fragment;
  const end = blending === AdditiveBlending
    // Light is added: as much as it would change what is behind it. Channel by channel strong colours would all end white.
    ? `vec3 l_ = max(k.rgb, 0.0) * k.a; float m_ = max(l_.r, max(l_.g, l_.b));
      ${name} = vec4(l_ / max(m_, 1e-5) * (bend_(vec3(uGround_ + m_)) - bend_(vec3(uGround_))), 1.0);`
    : blending === CustomBlending
      ? `${name} = vec4(max(bend_(vec3(uGround_) * (1.0 - k.a) + max(k.rgb, 0.0)) - bend_(vec3(uGround_)) * (1.0 - k.a), 0.0), k.a);`
      : `${name} = vec4(bend_(k.rgb) + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0, k.a);`;
  return `${fragment.replace(main, 'void drawn_()')}
uniform float uGround_;
vec3 bend_(vec3 c) { c = clamp(c, 0.0, 1e4); return pow(c / (1.0 + c), ${BEND}); }
void main() { drawn_(); vec4 k = ${name}; ${end} }`;
}

/** Materials that draw data and not light. */
export const plain = <M extends ShaderMaterial>(m: M) => {
  m.userData.plain = true;
  return m;
};
let coated = false;
/** From now on every material of the world is stored in eight bits. */
const coat = () => (coated = true);
/** What every material of the museum goes through before it is compiled, whichever way things are drawn. */
ShaderMaterial.prototype.onBeforeCompile = function (this: ShaderMaterial, shader) {
  if (coated && !this.userData.plain) {
    shader.uniforms.uGround_ = ground;
    shader.fragmentShader = bent(shader.fragmentShader, this.blending);
  }
  shader.vertexShader = apart(shader.vertexShader);
  shader.fragmentShader = apart(shader.fragmentShader);
};
ShaderMaterial.prototype.customProgramCacheKey = function (this: ShaderMaterial) {
  return coated ? `${this.userData.plain ? 'plain' : 'bent'}${this.blending}` : '';
};

/* ----------------------------------------------------------- decisions */

export function levelOf(d: Device, careful: boolean, wish: Level | null = null, common = false): Level {
  // The same for everybody; only whoever looks for a fault may ask for something else.
  if (common) return wish ?? 'full';
  const own = handheld(d) ? (careful ? 'safe' : apple(d) ? 'compat' : 'light') : careful ? 'compat' : 'full';
  // An address may ask for less anywhere, but for more only where no other page can be harmed.
  return !wish || (apple(d) && (wish === 'full' || wish === 'light')) ? own : wish;
}

/** portrait: the finest face; gentle: the one that is walked about in; still: pictures, without the graphics card. */
export type Ending = 'portrait' | 'gentle' | 'still';
export function endingOf(d: Device, has: Gpu, o: { high: boolean; careful: boolean; fell: number; wish: 'gentle' | 'still' | null; sure?: boolean; common?: boolean }): Ending {
  if (o.common) return o.wish ?? 'portrait';
  // Where the face has not been drawn without harm yet, nobody can ask for it.
  if (o.sure === false) return 'still';
  if (o.wish) return o.wish;
  // Whatever has cut the finale off once is not tried again.
  if (handheld(d) ? o.careful || o.fell > 0 : o.fell > 1) return 'still';
  if (apple(d) || (tablet(d) && !o.high) || o.careful || o.fell > 0) return 'gentle';
  return has.half && has.readback && has.shadows ? 'portrait' : 'gentle';
}
