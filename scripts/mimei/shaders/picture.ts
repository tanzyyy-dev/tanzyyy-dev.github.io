/**
 * Put into a page before anything else: writes down one whole picture, draw by
 * draw, with everything that a draw depends on, so that two can be compared.
 */
type GL = WebGL2RenderingContext;
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
const G = WebGL2RenderingContext;
const P = G.prototype as Any;
const real: Record<string, Any> = {};
for (const k of Object.getOwnPropertyNames(P)) {
  const d = Object.getOwnPropertyDescriptor(P, k)!;
  if (typeof d.value === 'function' && k !== 'constructor') real[k] = d.value;
}
const digest = (b: ArrayLike<number>) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i], 0x01000193);
  return (h >>> 0).toString(16);
};
const sizes = new WeakMap<WebGLTexture, string>();
const unitOf = (target: number) => (target >= 0x8515 && target <= 0x851a ? 0x8514 : ({ 0x0de1: 0x8069, 0x8513: 0x8514, 0x806f: 0x806a, 0x8c1a: 0x8c1d } as Record<number, number>)[target]);
for (const [k, w] of [['texStorage2D', 3], ['texStorage3D', 3], ['texImage2D', 3], ['texImage3D', 3]] as const) P[k] = function (this: GL, ...a: Any[]) {
  const r = real[k].apply(this, a);
  const t = real.getParameter.call(this, unitOf(a[0]));
  if (t && (k.startsWith('texStorage') || a[1] === 0)) sizes.set(t, a.length > 6 || k.startsWith('texStorage') ? `${a[w]}x${a[w + 1]} ${a[2]}` : `${a[5]?.width}x${a[5]?.height} ${a[2]}`);
  return r;
};
export type Draw = Record<string, string>;
let armed = 0;
let now: Draw[] = [];
const pictures: Draw[][] = [];
/** Whatever one draw could depend on. */
function look(gl: GL, count: number, type: number, from: number, instances: number, mode: number) {
  const g = (k: number) => real.getParameter.call(gl, k);
  const p = g(G.CURRENT_PROGRAM) as WebGLProgram;
  const text = (t: number) => real.getShaderSource.call(gl, (real.getAttachedShaders.call(gl, p) as WebGLShader[]).find((s) => real.getShaderParameter.call(gl, s, G.SHADER_TYPE) === t)) as string;
  /** The name of a material stands in its shaders as well and does nothing there. */
  const codes = (s: string) => digest(Array.from(s.replace(/#define SHADER_NAME [^\n]*/, ''), (c) => c.charCodeAt(0)));
  const [v, f] = [text(G.VERTEX_SHADER), text(G.FRAGMENT_SHADER)];
  const target = g(G.DRAW_FRAMEBUFFER_BINDING);
  const d: Draw = {
    name: (window as Any).probe?.drawing ?? '', vertex: codes(v), fragment: codes(f), mode: String(mode), count: String(count), instances: String(instances),
    target: target ? 'target' : 'screen', viewport: Array.from(g(G.VIEWPORT) as Int32Array).join(), samples: String(g(G.SAMPLES)), depthBits: String(g(G.DEPTH_BITS)),
  };
  for (const [k, n] of [['blend', G.BLEND], ['depth', G.DEPTH_TEST], ['cull', G.CULL_FACE], ['scissor', G.SCISSOR_TEST], ['coverage', G.SAMPLE_ALPHA_TO_COVERAGE], ['offset', G.POLYGON_OFFSET_FILL]] as const) d[`state ${k}`] = String(real.isEnabled.call(gl, n));
  // What is off keeps the numbers of whoever used it last.
  const idle: Record<string, string> = { src: 'blend', dst: 'blend', cullFace: 'cull', front: 'cull', depthFunc: 'depth', depthMask: 'depth' };
  for (const [k, n] of [['depthFunc', G.DEPTH_FUNC], ['depthMask', G.DEPTH_WRITEMASK], ['front', G.FRONT_FACE], ['cullFace', G.CULL_FACE_MODE], ['src', G.BLEND_SRC_RGB], ['dst', G.BLEND_DST_RGB], ['colorMask', G.COLOR_WRITEMASK]] as const) if (d[`state ${idle[k]}`] !== 'false') d[`state ${k}`] = String(g(n));
  if (type) {
    const List = { [G.UNSIGNED_BYTE]: Uint8Array, [G.UNSIGNED_SHORT]: Uint16Array, [G.UNSIGNED_INT]: Uint32Array }[type]!;
    const list = new List(count);
    real.getBufferSubData.call(gl, G.ELEMENT_ARRAY_BUFFER, from, list);
    d.indexType = String(type);
    d.indices = digest(list);
  }
  const was = g(G.ARRAY_BUFFER_BINDING);
  for (let i = 0; i < real.getProgramParameter.call(gl, p, G.ACTIVE_ATTRIBUTES); i++) {
    const a = real.getActiveAttrib.call(gl, p, i) as WebGLActiveInfo;
    const at = real.getAttribLocation.call(gl, p, a.name) as number;
    if (at < 0) continue;
    const q = (k: number) => real.getVertexAttrib.call(gl, at, k);
    real.bindBuffer.call(gl, G.ARRAY_BUFFER, q(G.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING));
    const bytes = new Uint8Array(real.getBufferParameter.call(gl, G.ARRAY_BUFFER, G.BUFFER_SIZE) as number);
    real.getBufferSubData.call(gl, G.ARRAY_BUFFER, 0, bytes);
    d[`attribute ${a.name}`] = `${digest(bytes)} ${bytes.length} ${q(G.VERTEX_ATTRIB_ARRAY_SIZE)}x${q(G.VERTEX_ATTRIB_ARRAY_TYPE)} ${q(G.VERTEX_ATTRIB_ARRAY_DIVISOR)}`;
  }
  real.bindBuffer.call(gl, G.ARRAY_BUFFER, was);
  const unit = g(G.ACTIVE_TEXTURE);
  for (let i = 0; i < real.getProgramParameter.call(gl, p, G.ACTIVE_UNIFORMS); i++) {
    const u = real.getActiveUniform.call(gl, p, i) as WebGLActiveInfo;
    for (let k = 0; k < u.size; k++) {
      const name = u.size > 1 ? u.name.replace('[0]', `[${k}]`) : u.name;
      const x = real.getUniform.call(gl, p, real.getUniformLocation.call(gl, p, name));
      const kind = ({ [G.SAMPLER_2D]: G.TEXTURE_BINDING_2D, [G.SAMPLER_2D_SHADOW]: G.TEXTURE_BINDING_2D, [G.SAMPLER_CUBE]: G.TEXTURE_BINDING_CUBE_MAP, [G.SAMPLER_3D]: G.TEXTURE_BINDING_3D, [G.SAMPLER_2D_ARRAY]: G.TEXTURE_BINDING_2D_ARRAY } as Record<number, number>)[u.type];
      if (kind) {
        real.activeTexture.call(gl, G.TEXTURE0 + x);
        d[`texture ${name}`] = sizes.get(g(kind)) ?? 'none';
      } else d[`uniform ${name}`] = String(x?.length === undefined ? x : Array.from(x));
    }
  }
  real.activeTexture.call(gl, unit);
  now.push(d);
}
const on = (k: string, see: (gl: GL, a: Any[]) => void) => {
  P[k] = function (this: GL, ...a: Any[]) {
    if (armed) see(this, a);
    return real[k].apply(this, a);
  };
};
on('drawArrays', (gl, a) => look(gl, a[2], 0, a[1], 1, a[0]));
on('drawArraysInstanced', (gl, a) => look(gl, a[2], 0, a[1], a[3], a[0]));
on('drawElements', (gl, a) => look(gl, a[1], a[2], a[3], 1, a[0]));
on('drawElementsInstanced', (gl, a) => look(gl, a[1], a[2], a[3], a[4], a[0]));
const raf = requestAnimationFrame.bind(window);
window.requestAnimationFrame = (f) => raf((t) => {
  f(t);
  if (armed && now.length) {
    pictures.push(now);
    now = [];
    armed--;
  }
});
Object.assign(window, { picture: { take: (n: number) => { now = []; pictures.length = 0; armed = n; }, taken: () => (armed ? null : pictures) } });
