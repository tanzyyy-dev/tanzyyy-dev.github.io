import {
  DepthTexture,
  FloatType,
  GLSL3,
  Matrix4,
  Mesh,
  NearestFilter,
  OrthographicCamera,
  Scene,
  ShaderMaterial,
  UnsignedByteType,
  UnsignedIntType,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
  type Material,
  type Object3D,
} from 'three';
import { shared } from '../core/shared';
/** A sharp shadow of the sun for something small: head, hood and hair. */
export class SmallShade {
  target: WebGLRenderTarget;
  camera = new OrthographicCamera(-0.2, 0.2, 0.2, -0.2, 0.05, 1.4);
  scene = new Scene();
  uniforms = {
    uShade: { value: null as unknown },
    uShadeM: { value: new Matrix4() },
    uShadeSpan: { value: 0.4 },
    uShadeDepth: { value: 1.35 },
    uShadeSize: { value: 2048 },
  };
  private items: { mesh: Mesh; depth: Material }[] = [];
  constructor(size = 2048, span = 0.44) {
    this.target = new WebGLRenderTarget(size, size, {
      type: UnsignedByteType,
      depthBuffer: true,
      minFilter: NearestFilter,
      magFilter: NearestFilter,
    });
    this.target.depthTexture = new DepthTexture(size, size, UnsignedIntType);
    this.target.depthTexture.minFilter = this.target.depthTexture.magFilter = NearestFilter;
    const c = this.camera;
    c.left = c.bottom = -span / 2;
    c.right = c.top = span / 2;
    c.updateProjectionMatrix();
    this.uniforms.uShade.value = this.target.depthTexture;
    this.uniforms.uShadeSpan.value = span;
    this.uniforms.uShadeSize.value = size;
  }
  add(mesh: Mesh, depth: Material) {
    this.items.push({ mesh, depth });
  }
  /** What casts the shadow, dressed for the map: to have its programs ready in time. */
  async compile(gl: WebGLRenderer) {
    for (const { mesh, depth } of this.items) {
      const was = mesh.material;
      mesh.material = depth;
      const ready = gl.compileAsync(mesh, this.camera, this.scene);
      mesh.material = was;
      await ready;
    }
  }
  dispose() {
    for (const { depth } of this.items) depth.dispose();
    this.items = [];
    this.target.depthTexture?.dispose();
    this.target.dispose();
  }
  resize(n: number) {
    this.target.setSize(n, n);
    this.uniforms.uShadeSize.value = n;
  }
  render(gl: WebGLRenderer, centre: Vector3) {
    const c = this.camera,
      d = shared.uSunDir.value;
    c.position.copy(centre).addScaledVector(d, 0.7);
    c.up.set(0, 1, 0);
    c.lookAt(centre);
    c.updateMatrixWorld();
    c.matrixWorldInverse.copy(c.matrixWorld).invert();
    this.uniforms.uShadeM.value
      .set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
      .multiply(c.projectionMatrix)
      .multiply(c.matrixWorldInverse);
    const keep = gl.getRenderTarget();
    gl.setRenderTarget(this.target);
    gl.clear(true, true, false);
    for (const { mesh, depth } of this.items) {
      if (!mesh.visible) continue;
      const was = mesh.material,
        parent = mesh.parent as Object3D;
      mesh.updateWorldMatrix(true, false);
      mesh.material = depth;
      const m = mesh.matrixWorld.clone();
      const auto = mesh.matrixWorldAutoUpdate;
      mesh.matrixWorldAutoUpdate = false;
      this.scene.children = [mesh];
      gl.render(this.scene, c);
      mesh.material = was;
      mesh.matrixWorldAutoUpdate = auto;
      mesh.matrixWorld.copy(m);
      mesh.parent = parent;
      this.scene.children = [];
    }
    gl.setRenderTarget(keep);
  }
}
export const depthMaterial = (
  vertexShader: string,
  uniforms: Record<string, { value: unknown }>,
  side: 0 | 1 | 2 = 2,
  fragment = 'out vec4 o; void main() { o = vec4(1.0); }',
) => new ShaderMaterial({ glslVersion: GLSL3, vertexShader, fragmentShader: `precision highp float; ${fragment}`, uniforms, side });
/** GLSL: how much of the sun arrives, for three colours that travel differently far inside the skin. */
export const SHADE = /* glsl */ `
  uniform highp sampler2D uShade; uniform mat4 uShadeM; uniform float uShadeSpan; uniform float uShadeDepth; uniform float uShadeSize;
  const vec2 DISC[16] = vec2[16](vec2(-0.94201624,-0.39906216),vec2(0.94558609,-0.76890725),vec2(-0.09418410,-0.92938870),vec2(0.34495938,0.29387760),vec2(-0.91588581,0.45771432),vec2(-0.81544232,-0.87912464),vec2(-0.38277543,0.27676845),vec2(0.97484398,0.75648379),vec2(0.44323325,-0.97511554),vec2(0.53742981,-0.47373420),vec2(-0.26496911,-0.41893023),vec2(0.79197514,0.19090188),vec2(-0.24188840,0.99706507),vec2(-0.81409955,0.91437590),vec2(0.19984126,0.78641367),vec2(0.14383161,-0.14100790));
  float shadeTap(vec3 q, vec2 d) { return step(q.z, textureLod(uShade, q.xy + d, 0.0).r); }
  /* metres of matter between this point and the sun, by the map */
  float shadeDepthAt(vec3 q, vec2 d) { return max(0.0, q.z - textureLod(uShade, q.xy + d, 0.0).r) * uShadeDepth; }
  vec3 shadeAt(vec3 p, vec3 n, float turn, float soft) {
    float nl = dot(n, uSunDir); vec3 q = (uShadeM * vec4(p + n * (0.0006 + 0.0011 * (1.0 - clamp(nl, 0.0, 1.0))), 1.0)).xyz;
    if (any(greaterThan(abs(q - 0.5), vec3(0.5)))) return vec3(1.0); q.z -= 0.00030; float c = cos(turn), s = sin(turn); mat2 r = mat2(c, s, -s, c);
    vec3 sum = vec3(0.0), w = vec3(0.0); float rad = soft / max(uShadeSpan, 1e-3); for (int i = 0; i < 16; i++) {
      vec2 d = r * DISC[i]; float l = dot(d, d); vec3 k = exp(-l * vec3(1.3, 2.4, 3.0)); float t = shadeTap(q, d * rad); sum += k * t; w += k;
    }
    vec2 rim = abs(q.xy - 0.5); return mix(sum / max(w, 1e-4), vec3(1.0), smoothstep(0.44, 0.5, max(rim.x, rim.y)));
  }
`;
