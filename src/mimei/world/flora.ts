import { BufferAttribute, DoubleSide, DynamicDrawUsage, GLSL3, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, Sphere, Vector3 } from 'three';
import type { Ground } from '../core/ground';
import { GLSL, uniforms } from '../core/shared';
import { mulberry } from './kit';
import { OPEN_AIR } from './loose';

/** One tuft: blades of (side, height, number) and one five-petalled flower. */
function tuft(blades: number) {
  const pos: number[] = [];
  const idx: number[] = [];
  for (let b = 0; b < blades; b++) {
    const o = pos.length / 3;
    for (const [x, y] of [[-1, 0], [1, 0], [-0.72, 0.5], [0.72, 0.5], [0, 1]]) pos.push(x, y, b);
    idx.push(o, o + 1, o + 3, o, o + 3, o + 2, o + 2, o + 3, o + 4);
  }
  // Petals carry numbers from 100, ten apart for each flower.
  for (let p = 0; p < 10; p++) {
    const o = pos.length / 3;
    for (const [x, y] of [[0, 0], [-0.31, 0.62], [0, 1], [0.31, 0.62]]) pos.push(x, y, 100 + (p % 5) + 10 * Math.floor(p / 5));
    idx.push(o, o + 3, o + 1, o + 1, o + 3, o + 2);
  }
  return { pos: new Float32Array(pos), idx };
}

/**
 * Once life has returned, grass and small white flowers come up wherever the
 * visitor has walked, first beneath the tree and then along the whole way back.
 */
export class Flora {
  mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private place: InstancedBufferAttribute;
  private kind: InstancedBufferAttribute;
  private count = 0;
  private next = 0;
  private rnd = mulberry(31);
  private own = uniforms({ uFrom: { value: new Vector3() } });

  constructor(private max: number, private ground: Ground, private shade: (x: number, z: number) => number, blades = 6) {
    const { pos, idx } = tuft(blades);
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setIndex(idx);
    this.place = new InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(DynamicDrawUsage) as InstancedBufferAttribute;
    this.kind = new InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(DynamicDrawUsage) as InstancedBufferAttribute;
    g.setAttribute('aPlace', this.place);
    g.setAttribute('aKind', this.kind);
    g.instanceCount = 0;
    g.boundingSphere = new Sphere(new Vector3(), 200);
    this.mesh = new Mesh(g, new ShaderMaterial({
      glslVersion: GLSL3, side: DoubleSide, uniforms: this.own,
      vertexShader: /* glsl */ `
        ${GLSL}
        in vec4 aPlace; /* where, size */
        in vec3 aKind;  /* moment of growing, openness to the sky, chance */
        uniform vec3 uFrom;
        out vec3 vWorld, vN; out vec3 vInfo;
        void main() {
          /* The wave starts at the tree; what is planted later grows by itself. */
          float far = length(aPlace.xz - uFrom.xz);
          float t = aKind.x < 0.0
            ? smoothstep(0.0, 0.12, uLife * 1.12 - far / 190.0)
            : smoothstep(0.0, 2.6, uTime - aKind.x) * step(0.5, uLife);
          float near = 1.0 - smoothstep(46.0, 62.0, distance(cameraPosition, aPlace.xyz));
          t *= near;
          float n = position.z;
          bool flower = n > 99.0;
          float bloom = floor((n - 100.0) / 10.0);
          float id = flower ? bloom : n;
          vec3 h = hash31(aPlace.x * 13.1 + aPlace.z * 71.7 + id * 3.7);
          float turn = h.x * 6.2832;
          vec3 lean = vec3(cos(turn), 0.0, sin(turn));
          float tall = aPlace.w * (0.55 + 0.6 * h.y) * t;
          if (flower) tall = aPlace.w * 1.28 * t;
          float up = flower ? 1.0 : position.y;
          vec3 root = aPlace.xyz + vec3(cos(turn * 3.0), 0.0, sin(turn * 3.0)) * 0.13 * h.z;
          float breeze = (sin(uFlowTime * 1.3 + aPlace.x * 0.7) + 0.5 * sin(uFlowTime * 2.9 + aPlace.z * 1.3)) * (0.02 + 0.09 * uFlow);
          /* Grass gives way to whoever passes. */
          vec3 off = aPlace.xyz - uFigure;
          float push = exp(-dot(off.xz, off.xz) * 5.0) * 0.6;
          vec3 bend = lean * (0.35 + 0.5 * h.z) * (flower ? 0.25 : 1.0) + vec3(breeze, 0.0, breeze * 0.6) + vec3(off.x, 0.0, off.z) * push * 2.0;
          vec3 p = root + vec3(0.0, tall * up, 0.0) + bend * tall * up * up;
          p.y -= tall * up * up * 0.12;
          vec3 side = normalize(vec3(-lean.z, 0.0, lean.x));
          vN = normalize(vec3(lean.x, 1.1, lean.z));
          vInfo = vec3(position.y, aKind.y, 0.0);
          if (flower) {
            float a = mod(n, 10.0) * 1.2566 + turn;
            vec3 out1 = vec3(cos(a), 0.32, sin(a));
            vec3 across = vec3(-sin(a), 0.0, cos(a));
            float s = step(0.36 + 0.3 * bloom, aKind.z) * 0.036 * (0.7 + 0.6 * h.y) * t;
            p += (out1 * position.y + across * position.x) * s;
            vN = normalize(vec3(-out1.x * 0.4, 1.0, -out1.z * 0.4));
            vInfo.z = 1.0;
          } else p += side * position.x * 0.0105 * (1.0 - 0.75 * position.y) * step(0.001, t);
          vWorld = p;
          gl_Position = t > 0.0 ? projectionMatrix * viewMatrix * vec4(p, 1.0) : vec4(0.0, 0.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        ${OPEN_AIR}
        in vec3 vWorld, vN, vInfo; out vec4 outColor;
        void main() {
          vec3 n = normalize(vN);
          vec3 albedo = mix(vec3(0.055, 0.080, 0.040), vec3(0.20, 0.27, 0.115), vInfo.x);
          if (vInfo.z > 0.5) albedo = mix(vec3(0.80, 0.70, 0.36), vec3(0.88, 0.88, 0.86), smoothstep(0.1, 0.4, vInfo.x));
          vec3 E = (openSky(n) + openSun(n) * 0.8 + openSun(-n) * 0.25) * vInfo.y;
          E += lampLight(vWorld, n) * 0.9;
          vec3 c = albedo * E * (vInfo.z > 0.5 ? 1.0 : 0.45 + 0.55 * vInfo.x);
          outColor = vec4(develop(applyFog(c, vWorld, cameraPosition), vWorld), 1.0);
        }`,
    }));
    this.mesh.visible = false;
  }

  /** Where the first shoots appear. */
  from(x: number, z: number) {
    this.own.uFrom.value.set(x, 0, z);
  }

  /** Try to plant one tuft beside a point of the path. */
  private plant(x: number, z: number, y: number, born: number) {
    const { rnd } = this;
    const a = rnd() * Math.PI * 2;
    const r = 0.14 + rnd() ** 0.7 * 0.95;
    const [px, pz] = [x + Math.cos(a) * r, z + Math.sin(a) * r];
    const f = this.ground.height(px, pz, y + 0.1, 0.35, 0.4);
    if (!f || f.wet || Math.abs(f.y - y) > 0.3) return;
    const i = this.next;
    this.next = (this.next + 1) % this.max;
    this.count = Math.min(this.max, this.count + 1);
    this.place.array.set([px, f.y - 0.012, pz, 0.13 + rnd() ** 2 * 0.24], i * 4);
    this.kind.array.set([born, this.shade(px, pz), rnd()], i * 3);
    this.place.addUpdateRange(i * 4, 4);
    this.kind.addUpdateRange(i * 3, 3);
    this.place.needsUpdate = this.kind.needsUpdate = true;
    this.mesh.geometry.instanceCount = this.count;
  }

  /** Sow the whole path walked so far (x, z, seconds...). */
  sow(points: number[]) {
    this.count = this.next = 0;
    const n = points.length / 3;
    const each = Math.max(1, Math.floor((this.max * 0.8) / Math.max(1, n)));
    const skip = Math.max(1, Math.ceil(n / (this.max * 0.8)));
    let y = 0.55;
    for (let i = 0; i < n; i++) {
      const [x, z] = [points[i * 3], points[i * 3 + 1]];
      y = this.ground.height(x, z, y + 0.3, 2.4, 3)?.y ?? y;
      if (i % skip) continue;
      for (let q = 0; q < Math.min(each, 3); q++) this.plant(x, z, y, -1);
    }
    this.mesh.visible = true;
  }
  /** A step after life has returned. */
  step(x: number, z: number, y: number, time: number) {
    this.plant(x, z, y, time);
  }
}
