import {
  ClampToEdgeWrapping,
  GLSL3,
  HalfFloatType,
  LinearFilter,
  Matrix3,
  Matrix4,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  Vector3,
  WebGLRenderTarget,
  type IUniform,
  type WebGLRenderer,
} from 'three';
import { SAFE } from '../core/safe';
/** What the scene has borrowed from the graphics card: its programs are made ready before it begins, and everything goes back when it is over. */
export const lent = { passes: [] as Pass[], targets: [] as WebGLRenderTarget[] };
export const lend = (t: WebGLRenderTarget) => {
  lent.targets.push(t);
  return t;
};
/** One pass over a whole target. */
export class Pass {
  scene = new Scene();
  camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  material: ShaderMaterial;
  constructor(fragment: string, uniforms: Record<string, IUniform>, defines: Record<string, unknown> = {}) {
    this.material = new ShaderMaterial({
      glslVersion: GLSL3,
      depthTest: false,
      depthWrite: false,
      uniforms,
      defines,
      vertexShader: 'out vec2 vQ; void main() { vQ = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: 'precision highp float; precision highp sampler2D; in vec2 vQ;\n' + fragment,
    });
    const m = new Mesh(new PlaneGeometry(2, 2), this.material);
    m.frustumCulled = false;
    this.scene.add(m);
    lent.passes.push(this);
  }
  render(gl: WebGLRenderer, to: WebGLRenderTarget | null) {
    gl.setRenderTarget(to);
    gl.render(this.scene, this.camera);
  }
  dispose() {
    (this.scene.children[0] as Mesh).geometry.dispose();
    this.material.dispose();
  }
}
/** What stands around the head, as an even light (nine numbers per colour), as a mirror image in four degrees of sharpness, and one hard light with a shadow. */
export const around = {
  uSky: { value: Array.from({ length: 9 }, () => new Vector3()) },
  uMirror: { value: null as unknown },
  uSunE: { value: new Vector3() },
  /* where the head is, and how directions of the world look from it */ uHeadM: { value: new Matrix4() },
  uToHead: { value: new Matrix3() },
};
/** Tell the shaders where the head is. */
export function place(m: Matrix4) {
  around.uHeadM.value.copy(m);
  const k = Math.hypot(m.elements[0], m.elements[1], m.elements[2]);
  around.uToHead.value
    .setFromMatrix4(m)
    .multiplyScalar(1 / k)
    .transpose();
}
/** What a scene adds: a sun with a shadow, a veil of night, haze. GLSL functions of places and directions of the world. */
export interface Shade {
  glsl: string;
  uniforms: Record<string, IUniform>;
}
export const MIRROR = /* glsl */ `
  uniform sampler2D uMirror; uniform vec3 uSky[9]; uniform vec3 uSunE; uniform mat4 uHeadM; uniform mat3 uToHead;
  vec2 octa(vec3 d) {
    d /= max(abs(d.x) + abs(d.y) + abs(d.z), 1e-6); vec2 p = d.z >= 0.0 ? d.xy : (1.0 - abs(d.yx)) * vec2(d.x >= 0.0 ? 1.0 : -1.0, d.y >= 0.0 ? 1.0 : -1.0);
    return p * 0.5 + 0.5;
  }
  vec3 mirrorTile(vec3 d, float i) {
    vec2 p = octa(d) * (62.0 / 64.0) + 1.0 / 64.0; return texture(uMirror, vec2((p.x + i) * 0.25, p.y)).rgb;
  }
  /* light that comes from around direction d; blur 0 sharp .. 3 very soft (lobe sharpness 400, 60, 16, 5) */
  vec3 mirror(vec3 d, float blur) {
    d = uToHead * d; float i = clamp(blur, 0.0, 3.0), a = min(floor(i), 2.0); return mix(mirrorTile(d, a), mirrorTile(d, a + 1.0), i - a);
  }
  float blurOf(float rough, float nv) {
    float a = rough * rough, la = 2.0 / max(a * a, 1e-6) / (4.0 * max(nv, 0.1)); return clamp(log(400.0 / max(la, 5.0)) / 1.46, 0.0, 3.0);
  }
  /* even light on a surface that sees everything above it */
  vec3 evenly(vec3 n) {
    n = uToHead * n;
    return max(vec3(0.0), uSky[0] * 0.282095 + 0.667 * 0.488603 * (uSky[1] * n.y + uSky[2] * n.z + uSky[3] * n.x) + 0.25 * (1.092548 * (uSky[4] *
      n.x * n.y + uSky[5] * n.y * n.z + uSky[7] * n.x * n.z) + 0.315392 * uSky[6] * (3.0 * n.z * n.z - 1.0) + 0.546274 * uSky[8] * (n.x * n.x - n.y * n.y)));
  }
`;
const OCTA_INV =
  'vec3 unocta(vec2 p) { p = p * 2.0 - 1.0; vec3 d = vec3(p, 1.0 - abs(p.x) - abs(p.y)); if (d.z < 0.0) d.xy = (1.0 - abs(d.yx)) * vec2(d.x >= 0.0 ? 1.0 : -1.0, d.y >= 0.0 ? 1.0 : -1.0); return unit(d); }';
/** The mirror image: `radiance` is GLSL `vec3 radiance(vec3 d)`. */
export class Mirror {
  target = lend(
    new WebGLRenderTarget(256, 64, {
      type: HalfFloatType,
      format: RGBAFormat,
      depthBuffer: false,
      minFilter: LinearFilter,
      magFilter: LinearFilter,
      wrapS: ClampToEdgeWrapping,
      wrapT: ClampToEdgeWrapping,
    }),
  );
  pass: Pass;
  constructor(radiance: string, uniforms: Record<string, IUniform>) {
    this.pass = new Pass(
      /* glsl */ `${SAFE}
        ${OCTA_INV}\n${radiance}\nout vec4 o;
        void main() {
          float i = floor(vQ.x * 4.0); vec2 p = (vec2(fract(vQ.x * 4.0), vQ.y) - 1.0 / 64.0) / (62.0 / 64.0); vec3 d = unocta(clamp(p, 0.0, 1.0));
          float la = i < 0.5 ? 400.0 : i < 1.5 ? 60.0 : i < 2.5 ? 16.0 : 5.0;
          vec3 t = unit(abs(d.y) < 0.9 ? cross(vec3(0.0, 1.0, 0.0), d) : cross(vec3(1.0, 0.0, 0.0), d)), b = cross(d, t); vec3 s = vec3(0.0);
          const float N = 96.0; for (float k = 0.0; k < N; k++) {
            float u = (k + 0.5) / N, c = max(-1.0, 1.0 + log(max(1.0 - u * (1.0 - exp(-2.0 * la)), 1e-9)) / la), r = sqrt(max(0.0, 1.0 - c * c)), a = k * 2.39996323;
            s += radiance(d * c + (t * cos(a) + b * sin(a)) * r);
          }
          o = vec4(s / N, 1.0);
        }
      `,
      uniforms,
    );
  }
  render(gl: WebGLRenderer) {
    const keep = gl.getRenderTarget();
    this.pass.render(gl, this.target);
    gl.setRenderTarget(keep);
    around.uMirror.value = this.target.texture;
  }
}
