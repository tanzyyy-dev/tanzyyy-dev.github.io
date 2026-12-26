import { AdditiveBlending, BufferAttribute, BufferGeometry, Euler, GLSL3, Group, Mesh, Points, Quaternion, ShaderMaterial, Vector3 } from 'three';
import { GLSL, uniforms } from '../core/shared';
import { looseStone } from './loose';
import { mulberry } from './kit';
import { AXES, RING, axisAngle } from './plan';

const smooth = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/** One seventh of the ring around local +z, with broken ends. */
export function arc(seed: number) {
  const { radius, width, height, gap } = RING;
  const half = Math.PI / AXES - gap / 2;
  const rnd = mulberry(seed);
  const b = 0.11;
  const [w, h] = [width / 2, height / 2];
  // Section as (radial, vertical) corners of a softened rectangle, inner face first.
  const ring: [number, number][] = [
    [-w, -h + b], [-w, h - b], [-w + b, h], [w - b, h], [w, h - b], [w, -h + b], [w - b, -h], [-w + b, -h],
  ];
  const waves = Array.from({ length: 2 }, () => [rnd() * 9, rnd() * 9, rnd() * 9]);
  const wear = (end: number, x: number, y: number) => {
    const [p, q, r] = waves[end];
    return (0.35 * Math.sin(x * 1.9 + p) + 0.3 * Math.sin(y * 3.1 + q) + 0.2 * Math.sin((x + y) * 5.3 + r)) * 0.55;
  };
  const steps = 30;
  const pos: number[] = [];
  const nrm: number[] = [];
  const uv: number[] = [];
  const shade: number[] = [];
  const idx: number[] = [];
  const place = (t: number, x: number, y: number): Vector3 => {
    const k = t * 2 - 1;
    const bend = k > 0 ? smooth(clamp01((k - 0.86) / 0.14)) : -smooth(clamp01((-k - 0.86) / 0.14));
    const along = k * half * radius + bend * (wear(k > 0 ? 1 : 0, x, y) - 0.12);
    const a = along / radius;
    const r = radius + x;
    return new Vector3(Math.sin(a) * r, y, Math.cos(a) * r);
  };
  let along = 0;
  for (let s = 0; s < ring.length; s++) {
    const [x0, y0] = ring[s];
    const [x1, y1] = ring[(s + 1) % ring.length];
    const size = Math.hypot(x1 - x0, y1 - y0);
    const first = pos.length / 3;
    // Outward normal of this side in the section plane.
    const nx = -(y1 - y0) / size;
    const ny = (x1 - x0) / size;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const a = (t * 2 - 1) * half;
      for (let j = 0; j < 2; j++) {
        const p = place(t, j ? x1 : x0, j ? y1 : y0);
        pos.push(p.x, p.y, p.z);
        nrm.push(Math.sin(a) * nx, ny, Math.cos(a) * nx);
        uv.push(t * half * 2 * radius + seed, along + j * size);
        shade.push(1, s === 0 ? (j ? h - b : -h + b) : 9);
      }
    }
    for (let i = 0; i < steps; i++) {
      const q = first + i * 2;
      idx.push(q, q + 1, q + 3, q, q + 3, q + 2);
    }
    along += size;
  }
  for (const end of [0, 1]) {
    const first = pos.length / 3;
    const a = (end * 2 - 1) * half;
    const n = [Math.cos(a) * (end * 2 - 1), 0, -Math.sin(a) * (end * 2 - 1)];
    const add = (x: number, y: number) => {
      const p = place(end, x, y);
      pos.push(p.x, p.y, p.z);
      nrm.push(n[0], n[1], n[2]);
      uv.push(x + 7, y + seed);
      shade.push(0.8, 9);
    };
    add(0, 0);
    ring.forEach(([x, y]) => add(x, y));
    for (let i = 0; i < ring.length; i++) {
      const p = first + 1 + i;
      const q = first + 1 + ((i + 1) % ring.length);
      if (end) idx.push(first, q, p);
      else idx.push(first, p, q);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nrm), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setAttribute('aShade', new BufferAttribute(new Float32Array(shade), 2));
  g.setIndex(idx);
  return g;
}

export interface Fragment {
  k: number;
  /** 0 asleep in the sea, 1 in the ring. */
  t: number;
  rest: { p: Vector3; q: Quaternion };
  mesh: Mesh;
  uniforms: ReturnType<typeof looseStone>['uniforms'];
  /** Centre of the stone in the world, for cameras and sounds. */
  centre: Vector3;
}

/**
 * Six sevenths of a ring lie half sunk between the axes. Each work that wakes
 * lifts one. The seventh place, towards the causeway, is the visitor's.
 */
export class RingStones {
  group = new Group();
  fragments: Fragment[] = [];
  glow = 0;
  private spray: Points<BufferGeometry, ShaderMaterial>;
  private sprayInfo = uniforms({ uFrom: { value: new Vector3() }, uAge: { value: 99 }, uTurn: { value: 0 }, uLift: { value: 0 } });
  /** Slow idle motion of the finished parts. */
  sway = 0;

  constructor() {
    for (let k = 1; k < AXES; k++) {
      const { material, uniforms: own } = looseStone({ lines: true });
      const mesh = new Mesh(arc(k * 13), material);
      mesh.frustumCulled = false;
      const a = axisAngle(k - 0.5);
      const r = 46 + (k % 3) * 2.4;
      const rnd = mulberry(k * 101);
      // Tilted so that one horn stands out of the water.
      const side = k % 2 ? 1 : -1;
      const q = new Quaternion().setFromEuler(new Euler(0.35 + rnd() * 0.35, a + 1.1 * side + rnd() * 0.5, side * (0.42 + rnd() * 0.22), 'YXZ'));
      const middle = new Vector3(0, 0, RING.radius).applyQuaternion(q);
      const p = new Vector3(Math.sin(a) * r, -0.3 - rnd() * 0.5, Math.cos(a) * r).sub(middle);
      this.fragments.push({ k, t: 0, rest: { p, q }, mesh, uniforms: own, centre: new Vector3() });
      this.group.add(mesh);
    }
    const n = 900;
    const g = new BufferGeometry();
    const pos = new Float32Array(n * 3);
    const rnd = mulberry(5);
    for (let i = 0; i < n; i++) pos.set([rnd(), rnd(), rnd()], i * 3);
    g.setAttribute('position', new BufferAttribute(pos, 3));
    this.spray = new Points(g, new ShaderMaterial({
      glslVersion: GLSL3, transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: this.sprayInfo,
      vertexShader: /* glsl */ `
        ${GLSL}
        uniform vec3 uFrom; uniform float uAge; uniform float uTurn; uniform float uLift;
        out float vA; out vec3 vWorld;
        void main() {
          /* Water that runs off the stone while it climbs out of the sea. */
          float born = position.x * 5.5;
          float age = uAge - born;
          float along = (position.y - 0.5) * 13.0;
          vec3 p = uFrom + vec3(cos(uTurn) * along, 0.0, -sin(uTurn) * along);
          float from = max(0.0, uLift * smoothstep(0.0, 6.0, born));
          p.xz += (hash22(position.xy * 91.0) - 0.5) * 2.4 + (hash22(position.yz * 57.0) - 0.5) * age * 0.8;
          p.y = from - 0.6 - 4.9 * age * age;
          vWorld = p;
          vA = step(0.0, age) * step(0.0, p.y) * (1.0 - smoothstep(4.0, 6.5, born));
          vec4 q = viewMatrix * vec4(p, 1.0);
          gl_Position = vA > 0.0 ? projectionMatrix * q : vec4(0.0, 0.0, 2.0, 1.0);
          gl_PointSize = clamp((0.05 + 0.07 * position.z) * uResolution.y * projectionMatrix[1][1] / max(-q.z, 1e-4), 1.0, 14.0);
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        in float vA; in vec3 vWorld; out vec4 outColor;
        void main() {
          float d = length(gl_PointCoord - 0.5) * 2.0;
          vec3 c = atmosphere(vec3(0.0, 0.05, -1.0)) * 0.55 * vA * (1.0 - smoothstep(0.2, 1.0, d));
          outColor = vec4(develop(c, vWorld) * (1.0 - fogAmount(vWorld, cameraPosition)), 1.0);
        }`,
    }));
    this.spray.frustumCulled = false;
    this.spray.visible = false;
    this.group.add(this.spray);
    this.update(0, 0);
  }

  at(k: number) {
    return this.fragments[k - 1];
  }

  /** Start pouring water from fragment k. */
  pour(k: number) {
    const f = this.at(k);
    this.sprayInfo.uFrom.value.set(f.centre.x, 0, f.centre.z);
    this.sprayInfo.uTurn.value = axisAngle(k - 0.5);
    this.sprayInfo.uAge.value = 0;
    this.spray.visible = true;
  }

  update(dt: number, time: number) {
    const up = new Vector3(0, 1, 0);
    for (const f of this.fragments) {
      const t = clamp01(f.t);
      // First free of the water, then across, then down into place.
      const rise = smooth(clamp01(t / 0.62));
      const cross = smooth(clamp01((t - 0.24) / 0.68));
      const turn = smooth(clamp01((t - 0.12) / 0.74));
      const settle = smooth(clamp01((t - 0.86) / 0.14));
      const q = f.rest.q.clone().slerp(new Quaternion().setFromAxisAngle(up, axisAngle(f.k)), turn);
      const home = new Vector3(Math.sin(axisAngle(f.k)) * RING.radius, RING.y, Math.cos(axisAngle(f.k)) * RING.radius);
      const start = new Vector3(0, 0, RING.radius).applyQuaternion(f.rest.q).add(f.rest.p);
      const c = new Vector3(
        start.x + (home.x - start.x) * cross,
        start.y + (home.y + 1.5 - start.y) * rise - 1.5 * settle,
        start.z + (home.z - start.z) * cross,
      );
      if (t >= 1) c.y += Math.sin(time * 0.35 + f.k) * 0.09 * this.sway;
      f.centre.copy(c);
      const middle = new Vector3(0, 0, RING.radius).applyQuaternion(q);
      f.mesh.position.copy(c).sub(middle);
      f.mesh.quaternion.copy(q);
      f.uniforms.uState.value.set(1 - smooth(clamp01((t - 0.2) / 0.8)) * 0.85, this.glow * smooth(clamp01((t - 0.9) / 0.1)) , t > 0 ? c.y - 0.2 : 0, 0);
    }
    if (this.spray.visible) {
      this.sprayInfo.uAge.value += dt;
      const active = this.fragments.find((f) => f.t > 0 && f.t < 1);
      this.sprayInfo.uLift.value = active ? active.centre.y : this.sprayInfo.uLift.value;
      if (this.sprayInfo.uAge.value > 9) this.spray.visible = false;
    }
  }
}
