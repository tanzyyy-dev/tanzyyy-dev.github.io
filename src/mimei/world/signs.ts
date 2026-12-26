import { CustomBlending, DynamicDrawUsage, GLSL3, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, ShaderMaterial, type CanvasTexture, type Vector3Like } from 'three';
import { SAFE } from '../core/safe';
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
/** Nobody is told from afar: this close one has to be before a sign appears, and this far away before it goes. */
const NEAR = [7.5, 9];

/**
 * Small plates that hang in the air and always face the visitor. Unlike the
 * carved names they are for finding one's way, so they are plain to read, and
 * they show only to whoever has come close.
 */
export class Signs {
  mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private map: CanvasTexture;
  private c: CanvasRenderingContext2D;
  private written = false;
  private shown: InstancedBufferAttribute;
  private close: boolean[];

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
    this.shown = new InstancedBufferAttribute(new Float32Array(signs.length), 1).setUsage(DynamicDrawUsage) as InstancedBufferAttribute;
    this.close = signs.map(() => false);
    g.setAttribute('aShown', this.shown);
    g.instanceCount = signs.length;
    this.mesh = new Mesh(g, new ShaderMaterial({
      glslVersion: GLSL3, transparent: true, depthWrite: false,
      blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
      uniforms: uniforms({ uMap: { value: t } }),
      vertexShader: /* glsl */ `${SAFE}
        in vec3 aAt; in float aShown; out vec2 vUv; out float vNear;
        void main() {
          float away = distance(aAt, cameraPosition);
          vUv = vec2(uv.x, 1.0 - (float(gl_InstanceID) + 1.0 - uv.y) / ${signs.length.toFixed(1)});
          vNear = aShown;
          /* Grows a little with the distance of the eyes, so that it stays as easy to read. */
          float size = ${WIDE.toFixed(1)} * clamp(away / 11.0, 0.8, 1.6);
          float tall = size * ${(H / W).toFixed(5)};
          vec4 p = viewMatrix * vec4(aAt + vec3(0.0, 0.95 + tall * 0.5 - 0.18 * (1.0 - aShown), 0.0), 1.0);
          p.xy += position.xy * vec2(size, tall);
          gl_Position = aShown > 0.004 ? projectionMatrix * p : vec4(0.0, 0.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        uniform sampler2D uMap;
        in vec2 vUv; in float vNear; out vec4 outColor;
        void main() {
          vec2 m = texture(uMap, vUv).rg; /* letters, plate */
          float a = max(m.r, m.g * 0.86) * vNear;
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

  /** `on` is whether they may be seen at all; `who` is the one who has to be near. */
  show(on: boolean, dt: number, who: { x: number; z: number }) {
    let any = false;
    const k = 1 - Math.exp(-dt * 4.5);
    this.signs.forEach(({ at }, i) => {
      const away = Math.hypot(who.x - at.x, who.z - at.z);
      this.close[i] = on && away < NEAR[this.close[i] ? 1 : 0];
      const was = this.shown.getX(i);
      const now = was + ((this.close[i] ? 1 : 0) - was) * k;
      if (this.close[i] || now > 0.004) any = true;
      this.shown.setX(i, now);
    });
    if (any && !this.written) {
      this.written = true;
      this.write();
    }
    this.shown.needsUpdate = any;
    this.mesh.visible = any;
  }
}
