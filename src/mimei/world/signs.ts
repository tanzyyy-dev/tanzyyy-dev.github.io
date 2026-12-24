import { CustomBlending, GLSL3, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, ShaderMaterial, type CanvasTexture, type Vector3Like } from 'three';
import { GLSL, uniforms } from '../core/shared';
import { FONT, sheet } from './script';

export interface Sign {
  at: Vector3Like;
  name: string;
  /** What one does there. */
  kind: string;
}

/** Pixels of one sign, and its size in metres where it is read from nearby. */
const [W, H] = [1024, 288];
const WIDE = 4;

/**
 * Small plates that hang in the air and always face the visitor. Unlike the
 * carved names they are for finding one's way, so they are plain to read.
 */
export class Signs {
  mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private map: CanvasTexture;
  private c: CanvasRenderingContext2D;
  private written = false;

  constructor(private signs: Sign[]) {
    const { c, t } = sheet(W, H * signs.length);
    this.c = c;
    this.map = t;
    const plane = new PlaneGeometry(1, 1);
    const g = new InstancedBufferGeometry();
    g.setIndex(plane.index);
    g.setAttribute('position', plane.attributes.position);
    g.setAttribute('uv', plane.attributes.uv);
    g.setAttribute('aAt', new InstancedBufferAttribute(new Float32Array(signs.flatMap(({ at }) => [at.x, at.y, at.z])), 3));
    g.instanceCount = signs.length;
    this.mesh = new Mesh(g, new ShaderMaterial({
      glslVersion: GLSL3, transparent: true, depthWrite: false,
      blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
      uniforms: uniforms({ uMap: { value: t }, uShown: { value: 0 } }),
      vertexShader: /* glsl */ `
        in vec3 aAt; out vec2 vUv; out float vNear;
        void main() {
          float away = distance(aAt, cameraPosition);
          vUv = vec2(uv.x, 1.0 - (float(gl_InstanceID) + 1.0 - uv.y) / ${signs.length.toFixed(1)});
          vNear = smoothstep(60.0, 44.0, away);
          /* Grows with the distance, so that it can still be read from the pool. */
          float size = ${WIDE.toFixed(1)} * clamp(away / 11.0, 0.8, 2.3);
          float tall = size * ${(H / W).toFixed(5)};
          vec4 p = viewMatrix * vec4(aAt + vec3(0.0, 0.95 + tall * 0.5, 0.0), 1.0);
          p.xy += position.xy * vec2(size, tall);
          gl_Position = projectionMatrix * p;
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        uniform sampler2D uMap; uniform float uShown;
        in vec2 vUv; in float vNear; out vec4 outColor;
        void main() {
          vec2 m = texture(uMap, vUv).rg; /* letters, plate */
          float a = max(m.r, m.g * 0.86) * uShown * vNear;
          if (a < 0.004) discard;
          outColor = vec4(mix(vec3(0.006, 0.007, 0.009), vec3(1.35, 1.27, 1.14), m.r) * a, a);
        }`,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 27;
    this.mesh.visible = false;
  }

  private write() {
    const { c } = this;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    this.signs.forEach(({ name, kind }, i) => {
      const y = i * H;
      const set = (text: string, px: number) => {
        c.font = `${px}px ${FONT}`;
        const most = W - 120;
        const wide = c.measureText(text).width;
        if (wide > most) c.font = `${(px * most) / wide}px ${FONT}`;
        return Math.min(wide, most);
      };
      const wide = Math.max(set(name, 96), set(kind, 68)) + 90;
      c.fillStyle = 'rgb(0,255,0)';
      c.fillRect((W - wide) / 2, y + 12, wide, H - 24);
      c.fillStyle = 'rgb(255,0,0)';
      set(name, 96);
      c.fillText(name, W / 2, y + 102);
      set(kind, 68);
      c.fillText(kind, W / 2, y + 208);
    });
    this.map.needsUpdate = true;
  }

  show(on: boolean, dt: number) {
    if (on && !this.written) {
      this.written = true;
      this.write();
    }
    const shown = this.mesh.material.uniforms.uShown;
    shown.value += ((on ? 1 : 0) - shown.value) * (1 - Math.exp(-dt * 4));
    this.mesh.visible = on || shown.value > 0.01;
  }
}
