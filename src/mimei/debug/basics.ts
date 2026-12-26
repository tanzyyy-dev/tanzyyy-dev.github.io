import { AdditiveBlending, BufferAttribute, BufferGeometry, DataTexture, GLSL3, InstancedBufferAttribute, InstancedBufferGeometry, LinearMipmapLinearFilter, HalfFloatType, Mesh, ShaderMaterial, WebGLRenderTarget, type ShaderMaterialParameters } from 'three';
import { Pass } from '../core/engine';
import type { Bench, Thing } from './bench';

/** One property of the interface at a time, with as little of anything else as possible. All of them are used somewhere in the museum. */
const grid = (n = 60) => {
  const g = new BufferGeometry();
  const [at, index]: [number[], number[]] = [[], []];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    at.push(i / n - 0.5, j / n - 0.5, 0);
    if (i < n && j < n) {
      const a = j * (n + 1) + i;
      index.push(a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1);
    }
  }
  g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
  g.setIndex(index);
  return g;
};
const VERTEX = 'out vec3 vC; void main() { vC = position + 0.5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const FRAGMENT = 'precision highp float; in vec3 vC; out vec4 o; void main() { o = vec4(vC, 1.0); }';
const mesh = (name: string, g: BufferGeometry, m: ShaderMaterialParameters = {}) => {
  const it = new Mesh(g, new ShaderMaterial({ glslVersion: GLSL3, side: 2, vertexShader: VERTEX, fragmentShader: FRAGMENT, ...m }));
  it.name = name;
  it.frustumCulled = false;
  return it;
};
/** In front of the camera of the bench, a metre wide. */
const before = (b: Bench, m: Mesh): Thing => {
  m.position.set(b.player.x, b.player.y + 1.4, b.player.z + 0.2);
  return { objects: [m] };
};
/** Every point gets numbers of this kind, `items` of them: with less than four bytes they lie across what a card likes to read. */
const packed = (b: Bench, name: string, Kind: typeof Int8Array | typeof Uint8Array | typeof Int16Array, items: number) => {
  const g = grid();
  const n = g.attributes.position.count;
  const a = new Kind(n * items);
  for (let i = 0; i < a.length; i++) a[i] = (i * 37) % 127;
  g.setAttribute('aMore', new BufferAttribute(a, items, true));
  return before(b, mesh(name, g, { vertexShader: `in vec${items} aMore; ${VERTEX.replace('position + 0.5', `vec3(aMore.xy, position.x + 0.5)`)}` }));
};

export const BASICS: Record<string, [label: string, make: (b: Bench) => Thing]> = {
  empty: ['何も描かない（後処理だけ）', () => ({ objects: [] })],
  plain: ['ふつうの三角形', (b) => before(b, mesh('plain', grid()))],
  flat: ['flat 修飾子', (b) => before(b, mesh('flat', grid(), {
    vertexShader: 'flat out vec3 vC; void main() { vC = position + 0.5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'precision highp float; flat in vec3 vC; out vec4 o; void main() { o = vec4(vC, 1.0); }',
  }))],
  coverage: ['alphaToCoverage', (b) => before(b, mesh('coverage', grid(), { alphaToCoverage: true, fragmentShader: 'precision highp float; in vec3 vC; out vec4 o; void main() { float a = fract(vC.x * 40.0); if (a < 0.04) discard; o = vec4(vC, a); }' }))],
  bytes2: ['頂点データ 1バイト×2（間隔2）', (b) => packed(b, 'bytes2', Uint8Array, 2)],
  bytes3: ['頂点データ 1バイト×3（間隔3）', (b) => packed(b, 'bytes3', Int8Array, 3)],
  shorts3: ['頂点データ 2バイト×3（間隔6）', (b) => packed(b, 'shorts3', Int16Array, 3)],
  missing: ['シェーダーにあって渡されない頂点データ', (b) => before(b, mesh('missing', grid(), { vertexShader: `in vec3 aNone; ${VERTEX.replace('position + 0.5', 'position + 0.5 + aNone')}` }))],
  instances: ['インスタンス描画（gl_InstanceID と divisor 3）', (b) => {
    const g = new InstancedBufferGeometry();
    const own = grid(4);
    g.setIndex(own.index);
    g.setAttribute('position', own.attributes.position);
    const n = 60000;
    g.setAttribute('aLock', new InstancedBufferAttribute(Uint8Array.from({ length: (n / 3) * 4 }, (_, i) => (i * 91) % 255), 4, true, 3));
    g.instanceCount = n;
    return before(b, mesh('instances', g, { vertexShader: 'in vec4 aLock; out vec3 vC; void main() { vC = aLock.xyz; float i = float(gl_InstanceID); vec3 p = position * vec3(0.004, 0.2, 1.0) + vec3(fract(i * 0.618) - 0.5, fract(i * 0.381) - 0.5, (aLock.w - 0.5) * 0.2); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }' }));
  }],
  blending: ['加算合成を重ねる', (b) => before(b, mesh('blending', (() => {
    const g = new InstancedBufferGeometry();
    const own = grid(1);
    g.setIndex(own.index);
    g.setAttribute('position', own.attributes.position);
    g.instanceCount = 40;
    return g;
  })(), { transparent: true, depthWrite: false, blending: AdditiveBlending, fragmentShader: FRAGMENT.replace('vec4(vC, 1.0)', 'vec4(vC * 0.03, 1.0)') }))],
  floats: ['32ビット浮動小数のテクスチャを頂点で読む', (b) => {
    const t = new DataTexture(Float32Array.from({ length: 2048 * 64 * 4 }, (_, i) => Math.sin(i * 0.01)), 2048, 64, undefined, 1015);
    t.needsUpdate = true;
    return before(b, mesh('floats', grid(), { uniforms: { uData: { value: t } }, vertexShader: 'uniform highp sampler2D uData; out vec3 vC; void main() { vec4 d = texelFetch(uData, ivec2(gl_VertexID % 2048, gl_VertexID / 2048), 0); vC = d.xyz * 0.5 + 0.5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position + vec3(0.0, 0.0, d.w * 0.05), 1.0); }' }));
  }],
  mipmaps: ['毎フレームのミップマップ生成', (b) => {
    const target = new WebGLRenderTarget(1280, 1280, { type: HalfFloatType, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, depthBuffer: false });
    const pass = new Pass('precision highp float; uniform float uT; in vec2 vUv; out vec4 o; void main() { o = vec4(vUv, 0.5 + 0.5 * sin(uT), 1.0); }', { uT: { value: 0 } });
    return { ...before(b, mesh('mipmaps', grid(), { uniforms: { uMap: { value: target.texture } }, fragmentShader: 'precision highp float; uniform sampler2D uMap; in vec3 vC; out vec4 o; void main() { o = textureLod(uMap, vC.xy, vC.x * 8.0); }' })), targets: [target], frame: (_dt, t) => {
      pass.material.uniforms.uT.value = t;
      pass.render(b.engine.gl, target);
    } };
  }],
  readback: ['毎フレームの同期読み戻し（32×32、浮動小数）', (b) => {
    const target = new WebGLRenderTarget(32, 32, { type: HalfFloatType, depthBuffer: false });
    const pass = new Pass('precision highp float; in vec2 vUv; out vec4 o; void main() { o = vec4(vUv, 0.5, 1.0); }', {});
    const into = new Float32Array(32 * 32 * 4);
    return { ...before(b, mesh('readback', grid())), targets: [target], frame: () => {
      const c = b.engine.gl.getContext() as WebGL2RenderingContext;
      pass.render(b.engine.gl, target);
      c.readPixels(0, 0, 32, 32, c.RGBA, c.FLOAT, into);
    } };
  }],
};
