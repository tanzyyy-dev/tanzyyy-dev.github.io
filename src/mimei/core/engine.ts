import {
  BufferAttribute, BufferGeometry, Camera, GLSL3, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, LinearSRGBColorSpace,
  Matrix4, Mesh, NoToneMapping, PerspectiveCamera, Scene, ShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderer,
  WebGLRenderTarget, type Texture, type Object3D,
} from 'three';
import { device, handheld } from './device';
import { shared } from './shared';

export interface Quality {
  mobile: boolean;
  /** Upper bound of rendered pixels, in millions. */
  megapixels: number;
  maxRatio: number;
  samples: number;
  mirror: number;
  dust: number;
  stars: number;
}

/** `careful`: the last visit was cut off, so ask for less than ever. */
export function detectQuality(careful = false): Quality {
  if (careful) return { mobile: true, megapixels: 0.7, maxRatio: 2, samples: 0, mirror: 0.35, dust: 900, stars: 1100 };
  const mobile = handheld(device());
  return mobile
    ? { mobile, megapixels: 1.15, maxRatio: 2, samples: 2, mirror: 0.42, dust: 1400, stars: 1100 }
    : { mobile, megapixels: 2.9, maxRatio: 2, samples: 4, mirror: 0.5, dust: 3600, stars: 2400 };
}

const fullscreen = (() => {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  return g;
})();
const passVertex = /* glsl */ `
out vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** Runs a fragment shader over a render target. */
export class Pass {
  scene = new Scene();
  camera = new Camera();
  material: ShaderMaterial;
  constructor(fragmentShader: string, uniforms: Record<string, { value: unknown }>, defines: Record<string, string> = {}) {
    this.material = new ShaderMaterial({
      glslVersion: GLSL3, vertexShader: passVertex, fragmentShader, uniforms, defines, depthTest: false, depthWrite: false,
    });
    const mesh = new Mesh(fullscreen, this.material);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }
  render(gl: WebGLRenderer, target: WebGLRenderTarget | null) {
    gl.setRenderTarget(target);
    gl.render(this.scene, this.camera);
  }
}

const down = /* glsl */ `
precision highp float;
uniform sampler2D uMap; uniform vec2 uTexel; uniform float uFirst;
in vec2 vUv; out vec4 o;
vec3 s(vec2 d) { return min(texture(uMap, vUv + d * uTexel).rgb, vec3(24.0)); }
void main() {
  vec3 c = s(vec2(0.0)) * 4.0 + s(vec2(-1.0)) + s(vec2(1.0)) + s(vec2(1.0, -1.0)) + s(vec2(-1.0, 1.0));
  c /= 8.0;
  if (uFirst > 0.5) {
    float l = max(c.r, max(c.g, c.b));
    c *= smoothstep(0.62, 1.7, l);
  }
  o = vec4(c, 1.0);
}`;
const up = /* glsl */ `
precision highp float;
uniform sampler2D uMap; uniform sampler2D uAdd; uniform vec2 uTexel; uniform float uMixing;
in vec2 vUv; out vec4 o;
void main() {
  vec3 c = vec3(0.0);
  c += texture(uMap, vUv + vec2(-2.0, 0.0) * uTexel).rgb + texture(uMap, vUv + vec2(2.0, 0.0) * uTexel).rgb;
  c += texture(uMap, vUv + vec2(0.0, -2.0) * uTexel).rgb + texture(uMap, vUv + vec2(0.0, 2.0) * uTexel).rgb;
  c += 2.0 * (texture(uMap, vUv + vec2(-1.0, 1.0) * uTexel).rgb + texture(uMap, vUv + vec2(1.0, 1.0) * uTexel).rgb);
  c += 2.0 * (texture(uMap, vUv + vec2(-1.0, -1.0) * uTexel).rgb + texture(uMap, vUv + vec2(1.0, -1.0) * uTexel).rgb);
  o = vec4(texture(uAdd, vUv).rgb + c / 12.0 * uMixing, 1.0);
}`;
const rays = /* glsl */ `
precision highp float;
uniform sampler2D uMap; uniform vec2 uSun; uniform float uSeed; uniform float uReach; uniform float uAspect;
in vec2 vUv; out vec4 o;
float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + uSeed) * 43758.5453); }
void main() {
  /* March towards the sun; whatever is brighter than the sky leaks past edges. */
  vec2 d = (uSun - vUv) / 26.0 * 0.92;
  vec2 p = vUv + d * h(gl_FragCoord.xy);
  vec3 c = vec3(0.0); float w = 1.0, t = 0.0;
  for (int i = 0; i < 26; i++) {
    vec3 s = texture(uMap, p).rgb;
    float l = max(s.r, max(s.g, s.b));
    c += min(s, vec3(6.0)) * smoothstep(1.9, 4.6, l) * smoothstep(uReach, uReach * 0.6, length((p - uSun) * vec2(uAspect, 1.0))) * w; t += w;
    w *= 0.955; p += d;
  }
  o = vec4(c / t, 1.0);
}`;
const composite = /* glsl */ `
precision highp float;
uniform sampler2D uMap; uniform sampler2D uBloom; uniform sampler2D uRays;
uniform float uBloomPower; uniform float uRayPower; uniform float uExposure; uniform float uFade; uniform vec3 uFadeColor;
uniform float uGrain; uniform float uTime; uniform vec2 uResolution; uniform float uContrast;
in vec2 vUv; out vec4 o;
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 curve(vec3 x) {
  /* Long shoulder, soft toe: closer to paper than to a screen. */
  x = max(vec3(0.0), x);
  return (x * (2.35 * x + 0.055)) / (x * (2.28 * x + 0.66) + 0.135);
}
void main() {
  vec2 q = vUv - 0.5;
  vec3 c = texture(uMap, vUv).rgb;
  c += texture(uBloom, vUv).rgb * uBloomPower;
  if (uRayPower > 0.0) {
    /* The march is sown unevenly; its neighbours together make it smooth. */
    vec2 e = 1.0 / vec2(textureSize(uRays, 0));
    vec3 s = texture(uRays, vUv).rgb * 2.0;
    for (int i = 0; i < 8; i++) s += texture(uRays, vUv + e * (i < 4 ? 1.1 : 2.3) * vec2(cos(float(i) * 1.5708 + (i < 4 ? 0.4 : 1.1)), sin(float(i) * 1.5708 + (i < 4 ? 0.4 : 1.1)))).rgb;
    c += s * 0.1 * uRayPower;
  }
  float aspect = uResolution.x / uResolution.y;
  float v = dot(q * vec2(min(aspect, 1.5), 1.0), q * vec2(min(aspect, 1.5), 1.0));
  c *= uExposure * (1.0 - 0.62 * smoothstep(0.10, 0.92, v));
  c = curve(c);
  c = pow(c, vec3(1.0 / 2.2));
  c = mix(c, c * c * (3.0 - 2.0 * c), uContrast);
  /* Grain sits in the mid tones like silver, coarser than the pixel grid. */
  float g = hash(floor(gl_FragCoord.xy * 0.72) + fract(uTime * 7.13) * 611.0) + hash(gl_FragCoord.xy + fract(uTime * 3.1) * 397.0) - 1.0;
  float l = dot(c, vec3(0.3, 0.55, 0.15));
  c += g * uGrain * (0.35 + 1.3 * l * (1.0 - l) * 2.0);
  c = mix(uFadeColor, c, uFade);
  o = vec4(c, 1.0);
}`;

export class Engine {
  gl: WebGLRenderer;
  scene = new Scene();
  camera = new PerspectiveCamera(46, 1, 0.08, 2400);
  quality: Quality;
  main: WebGLRenderTarget;
  mirror: WebGLRenderTarget;
  mirrorCamera = new PerspectiveCamera();
  mirrorMatrix = new Matrix4();
  /** Called around the mirror pass to swap in cheap materials. */
  beforeMirror: () => void = () => {};
  afterMirror: () => void = () => {};
  mirrorOn = true;
  /** Objects that must not appear in the water. */
  notMirrored: Object3D[] = [];
  exposure = 1.18;
  fade = 0;
  fadeColor = new Vector3(0, 0, 0);
  bloom = 0.9;
  /** How far from the sun, in heights of the picture, something bright may still throw shafts. */
  shaft = 9;
  contrast = 0.42;
  grain = 0.032;
  scale = 1;
  drawCalls = 0;
  private levels: { a: WebGLRenderTarget; b: WebGLRenderTarget }[] = [];
  private raysTarget: WebGLRenderTarget;
  private downPass = new Pass(down, { uMap: { value: null }, uTexel: { value: new Vector2() }, uFirst: { value: 0 } });
  private upPass = new Pass(up, { uMap: { value: null }, uAdd: { value: null }, uTexel: { value: new Vector2() }, uMixing: { value: 1 } });
  private raysPass = new Pass(rays, { uMap: { value: null }, uSun: { value: new Vector2() }, uSeed: { value: 0 }, uReach: { value: 9 }, uAspect: { value: 1 } });
  private outPass: Pass;
  private frames: number[] = [];
  private settled = 0;

  constructor(canvas: HTMLCanvasElement, quality: Quality) {
    this.quality = quality;
    this.gl = new WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, depth: false, powerPreference: 'high-performance' });
    this.gl.outputColorSpace = LinearSRGBColorSpace;
    this.gl.toneMapping = NoToneMapping;
    this.gl.autoClear = false;
    this.gl.info.autoReset = false;
    const hdr = { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false, generateMipmaps: false };
    this.main = new WebGLRenderTarget(4, 4, { ...hdr, depthBuffer: true, samples: quality.samples });
    this.mirror = new WebGLRenderTarget(4, 4, { ...hdr, depthBuffer: true, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, samples: quality.mobile ? 0 : 4 });
    for (let i = 0; i < 5; i++) this.levels.push({ a: new WebGLRenderTarget(4, 4, hdr), b: new WebGLRenderTarget(4, 4, hdr) });
    this.raysTarget = new WebGLRenderTarget(4, 4, hdr);
    this.outPass = new Pass(composite, {
      uMap: { value: null }, uBloom: { value: null }, uRays: { value: null }, uBloomPower: { value: 1 }, uRayPower: { value: 0 },
      uExposure: { value: 1 }, uFade: { value: 1 }, uFadeColor: { value: this.fadeColor }, uGrain: { value: 0 }, uTime: shared.uTime,
      uResolution: shared.uResolution, uContrast: { value: 0 },
    });
    this.camera.matrixAutoUpdate = true;
    this.mirrorCamera.matrixAutoUpdate = false;
  }

  resize(width: number, height: number) {
    const q = this.quality;
    const cap = Math.sqrt((q.megapixels * 1e6) / (width * height));
    const ratio = Math.min(devicePixelRatio || 1, q.maxRatio, cap) * this.scale;
    this.gl.setPixelRatio(ratio);
    this.gl.setSize(width, height, false);
    const w = Math.max(2, Math.floor(width * ratio));
    const h = Math.max(2, Math.floor(height * ratio));
    this.main.setSize(w, h);
    this.mirror.setSize(Math.ceil(w * q.mirror), Math.ceil(h * q.mirror));
    let [bw, bh] = [w, h];
    for (const l of this.levels) {
      bw = Math.max(2, bw >> 1);
      bh = Math.max(2, bh >> 1);
      l.a.setSize(bw, bh);
      l.b.setSize(bw, bh);
    }
    this.raysTarget.setSize(Math.max(2, w >> 2), Math.max(2, h >> 2));
    shared.uResolution.value.set(w, h);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  /** Lower the resolution if frames keep arriving late; never oscillate. */
  pace(ms: number) {
    if (document.hidden || ms > 250) return false;
    this.frames.push(ms);
    if (this.frames.length < 90) return false;
    const sorted = [...this.frames].sort((a, b) => a - b);
    this.frames = [];
    const typical = sorted[Math.floor(sorted.length * 0.6)];
    if (typical > 22.5 && this.scale > 0.55) {
      this.scale = Math.max(0.55, this.scale * (typical > 34 ? 0.78 : 0.88));
      this.settled = 0;
      return true;
    }
    this.settled++;
    return false;
  }

  private renderMirror(plane: number) {
    const cam = this.camera;
    const m = this.mirrorCamera;
    // Reflect the camera about y = plane.
    const reflect = new Matrix4().set(1, 0, 0, 0, 0, -1, 0, 2 * plane, 0, 0, 1, 0, 0, 0, 0, 1);
    m.matrixWorld.multiplyMatrices(reflect, cam.matrixWorld);
    // Keep a right-handed view by flipping its own vertical axis back.
    m.matrixWorld.multiply(new Matrix4().makeScale(1, -1, 1));
    m.matrixWorldInverse.copy(m.matrixWorld).invert();
    m.projectionMatrix.copy(cam.projectionMatrix);
    m.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
    // The mirrored view is flipped vertically, so the lookup flips back.
    this.mirrorMatrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    this.mirrorMatrix.multiply(m.projectionMatrix).multiply(m.matrixWorldInverse);
    this.beforeMirror();
    for (const o of this.notMirrored) o.visible = false;
    this.gl.setRenderTarget(this.mirror);
    this.gl.clear(true, true, false);
    this.gl.render(this.scene, m);
    for (const o of this.notMirrored) o.visible = true;
    this.afterMirror();
  }

  render() {
    const { gl } = this;
    gl.info.reset();
    this.camera.updateMatrixWorld();
    if (this.mirrorOn) this.renderMirror(shared.uPlane.value);
    gl.setRenderTarget(this.main);
    gl.clear(true, true, false);
    gl.render(this.scene, this.camera);
    this.drawCalls = gl.info.render.calls;

    let source: Texture = this.main.texture;
    let size = new Vector2(this.main.width, this.main.height);
    this.levels.forEach((l, i) => {
      const u = this.downPass.material.uniforms;
      u.uMap.value = source;
      u.uTexel.value.set(1 / size.x, 1 / size.y);
      u.uFirst.value = i === 0 ? 1 : 0;
      this.downPass.render(gl, l.a);
      source = l.a.texture;
      size = new Vector2(l.a.width, l.a.height);
    });
    let last: Texture = this.levels[this.levels.length - 1].a.texture;
    for (let i = this.levels.length - 2; i >= 0; i--) {
      const u = this.upPass.material.uniforms;
      const from = this.levels[i + 1].a;
      u.uMap.value = last;
      u.uAdd.value = this.levels[i].a.texture;
      u.uTexel.value.set(0.5 / from.width, 0.5 / from.height);
      u.uMixing.value = 0.92;
      this.upPass.render(gl, this.levels[i].b);
      last = this.levels[i].b.texture;
    }

    // Shafts between the stones, only while the sun is up and in view.
    let rayPower = 0;
    const dawn = shared.uDawn.value;
    if (dawn > 0.4) {
      const s = new Vector4(...shared.uSunDir.value.toArray(), 0).applyMatrix4(this.camera.matrixWorldInverse).applyMatrix4(this.camera.projectionMatrix);
      if (s.w > 0) {
        const p = new Vector2((s.x / s.w) * 0.5 + 0.5, (s.y / s.w) * 0.5 + 0.5);
        const out = Math.max(Math.abs(p.x - 0.5), Math.abs(p.y - 0.5));
        rayPower = Math.max(0, Math.min(1, (1.25 - out) / 0.6)) * Math.min(1, (dawn - 0.4) * 2);
        if (rayPower > 0) {
          const u = this.raysPass.material.uniforms;
          u.uMap.value = this.levels[0].a.texture;
          u.uSun.value.copy(p);
          u.uSeed.value = shared.uTime.value % 7;
          u.uReach.value = this.shaft;
          u.uAspect.value = this.camera.aspect;
          this.raysPass.render(gl, this.raysTarget);
        }
      }
    }
    const o = this.outPass.material.uniforms;
    o.uMap.value = this.main.texture;
    o.uBloom.value = last;
    o.uRays.value = this.raysTarget.texture;
    o.uBloomPower.value = this.bloom * 0.3;
    o.uRayPower.value = rayPower * 0.5;
    o.uExposure.value = this.exposure;
    o.uFade.value = this.fade;
    o.uGrain.value = this.grain;
    o.uContrast.value = this.contrast;
    this.outPass.render(gl, null);
  }

  /** Warm the shader cache before the curtain rises. */
  async compile() {
    await this.gl.compileAsync(this.scene, this.camera);
  }
}
