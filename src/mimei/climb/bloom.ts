import { BufferAttribute, DoubleSide, GLSL3, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, Vector3 } from 'three';
import { GLSL, uniforms } from '../core/shared';
import { mulberry } from '../world/kit';
import { OPEN_AIR } from '../world/loose';
import type { Pad } from './course';
import type { Tip } from './wood';

const { sin, cos, hypot } = Math;
/** Room around the eye in which petals drift: as wide as this, and as high. */
const ROOM = new Vector3(26, 18, 26);

/** Petals are thin: sky, sun and lamp come from in front and from behind. */
const PETAL = /* glsl */ `
vec3 petal(vec3 world, vec3 n, float along, float tone) {
  vec3 V = unit(cameraPosition - world);
  if (dot(n, V) < 0.0) n = -n;
  vec3 E = openSky(n) * 0.95 + openSun(n) * 0.75 + openSun(-n) * 0.6 + lampLight(world, n) * 0.6 + lampLight(world, -n) * 0.4;
  return mix(vec3(0.66, 0.26, 0.36), vec3(0.76, 0.60, 0.645), smoothstep(0.0, 0.65, along)) * tone * E;
}`;

/** The blossom of the great tree, and the petals that are in the air all the time. */
export class Bloom {
  group = new Group();
  uniforms = uniforms({
    /** Seconds since the first flower opened, or less than nothing. */
    uBloom: { value: -1 },
    /** The part of the flowers that opens: whoever has gathered more dew sees more of them. */
    uRich: { value: 1 },
    /** How far the wind has carried the petals, and how fast it does so now. */
    uCarried: { value: new Vector3() },
    uBlow: { value: new Vector3() },
    /** How many are in the air. */
    uMany: { value: 0.2 },
  });

  constructor(tips: Tip[], pads: Pad[], top: number, mobile: boolean) {
    const rnd = mulberry(303);
    const sites: number[][] = [];
    const heart = [0, top + 9, 0];
    const flowers = mobile ? 2 : 3;
    const put = (x: number, y: number, z: number, dx: number, dy: number, dz: number, size: number) => {
      const far = hypot(x - heart[0], y - heart[1], z - heart[2]);
      sites.push([x, y, z, size, dx, dy, dz, y > top ? far * 0.17 + rnd() * 0.6 : 2.2 + (top - y) * 0.075 + rnd() * 0.5, rnd()]);
    };
    for (const t of tips) {
      if (mobile && rnd() < 0.2) continue;
      const n = mobile ? 1 : 3;
      for (let i = 0; i < n; i++) put(t.x + (rnd() - 0.5) * 1.3, t.y + (rnd() - 0.4) * 0.8, t.z + (rnd() - 0.5) * 1.3, t.dx + rnd() - 0.5, t.dy + rnd() * 0.6, t.dz + rnd() - 0.5, (mobile ? 0.86 : 0.62) * (0.75 + rnd() * 0.5));
    }
    // Every place one has climbed over blossoms too, below its rim.
    for (const p of pads) for (let i = 0; i < (mobile ? 5 : 10); i++) {
      const a = p.a + (rnd() - 0.5) * 4.4;
      const r = p.size * (0.82 + 0.25 * rnd());
      put(p.x + sin(a) * r, p.rest - 0.12 - 0.35 * rnd(), p.z + cos(a) * r, sin(a), 0.35, cos(a), 0.17 + 0.14 * rnd());
    }
    const pos: number[] = [];
    const idx: number[] = [];
    for (let p = 0; p < flowers * 5; p++) {
      const o = pos.length / 3;
      for (const [a, b] of [[0, 0], [0.52, -0.4], [0.52, 0.4], [0.98, -0.23], [0.98, 0.23], [0.85, 0]]) pos.push(a, b, p);
      idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 5, o + 1, o + 5, o + 3, o + 2, o + 4, o + 5);
    }
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setIndex(idx);
    g.setAttribute('aSite', new InstancedBufferAttribute(new Float32Array(sites.flatMap((s) => s.slice(0, 4))), 4));
    g.setAttribute('aFace', new InstancedBufferAttribute(new Float32Array(sites.flatMap((s) => s.slice(4, 8))), 4));
    g.setAttribute('aLot', new InstancedBufferAttribute(new Float32Array(sites.map((s) => s[8])), 1));
    g.instanceCount = sites.length;
    const flowerMesh = new Mesh(g, new ShaderMaterial({
      glslVersion: GLSL3, uniforms: this.uniforms, side: DoubleSide,
      vertexShader: /* glsl */ `
        ${GLSL}
        in vec4 aSite, aFace; in float aLot;
        uniform float uBloom, uRich;
        out vec3 vWorld, vN; out vec2 vInfo;
        void main() {
          float open = smoothstep(0.0, 1.5, uBloom - aFace.w) * step(aLot, uRich);
          vWorld = vec3(0.0); vN = vec3(0.0, 1.0, 0.0); vInfo = vec2(0.0);
          if (open <= 0.0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
          float flower = floor(position.z / 5.0), number = mod(position.z, 5.0);
          vec3 h = hash31(aSite.x * 91.7 + aSite.z * 47.3 + flower * 7.7) - 0.5;
          vec3 axis = unit(aFace.xyz + h * 1.6);
          float k = 1.0 / (1.0 + max(axis.y, -0.96));
          vec3 u = vec3(1.0 - axis.x * axis.x * k, -axis.x, -axis.x * axis.z * k), v = vec3(-axis.x * axis.z * k, -axis.z, 1.0 - axis.z * axis.z * k);
          float turn = (number + h.x) * 1.25663706;
          vec3 way = u * cos(turn) + v * sin(turn), side = cross(axis, way);
          float size = aSite.w * (0.8 + 0.5 * (h.y + 0.5)) * mix(0.3, 1.0, open);
          float lift = mix(1.38, 0.34 + 0.22 * h.z, open);
          vec3 bent = way * cos(lift) + axis * sin(lift) - axis * position.x * 0.30 * open;
          vec3 p = aSite.xyz + h * aSite.w * 2.4 * min(flower, 1.0);
          p += (bent * position.x + side * position.y * mix(0.45, 1.0, open)) * size;
          p += vec3(sin(uTime * 0.8 + p.y * 0.4), 0.3 * sin(uTime * 1.2 + p.x), cos(uTime * 0.7 + p.x * 0.4)) * 0.05;
          vN = unit(axis * cos(lift) - way * sin(lift) + side * position.y * 0.6);
          vWorld = p; vInfo = vec2(position.x, 0.86 + 0.28 * (h.z + 0.5));
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        ${OPEN_AIR}
        ${PETAL}
        in vec3 vWorld, vN; in vec2 vInfo; out vec4 outColor;
        void main() {
          vec3 c = petal(vWorld, unit(vN), vInfo.x, vInfo.y);
          outColor = vec4(develop(applyFog(c, vWorld, cameraPosition), vWorld), 1.0);
        }`,
    }));
    flowerMesh.frustumCulled = false;

    const n = mobile ? 260 : 620;
    const loose = new InstancedBufferGeometry();
    loose.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    loose.setIndex([0, 1, 2, 0, 2, 3]);
    loose.setAttribute('aSeed', new InstancedBufferAttribute(new Float32Array(Array.from({ length: n * 4 }, () => rnd())), 4));
    loose.instanceCount = n;
    const petals = new Mesh(loose, new ShaderMaterial({
      glslVersion: GLSL3, uniforms: { ...this.uniforms, uRoom: { value: ROOM } }, side: DoubleSide,
      vertexShader: /* glsl */ `
        ${GLSL}
        in vec4 aSeed; uniform vec3 uCarried, uBlow, uRoom; uniform float uMany;
        out vec3 vWorld, vN; out vec2 vQ; out float vTone;
        void main() {
          vec3 q = aSeed.xyz * uRoom - vec3(0.0, uTime * (0.45 + 0.3 * aSeed.w), 0.0) + uCarried * (0.75 + 0.5 * aSeed.w);
          q.xz += 0.5 * vec2(sin(uTime * 0.9 + aSeed.x * 30.0), cos(uTime * 0.7 + aSeed.z * 30.0));
          vec3 rel = mod(q - cameraPosition, max(uRoom, 1e-3)) - uRoom * 0.5;
          vec3 p = cameraPosition + rel;
          float s = uTime * (1.5 + aSeed.y * 1.6) + aSeed.x * 40.0;
          vec3 a = unit(vec3(cos(s), 0.55 * sin(s * 0.7), sin(s))), b = unit(cross(a, vec3(sin(s * 0.6 + aSeed.z * 9.0), 1.0, 0.3)));
          /* In a gust they lie along it, and are drawn out. */
          float blow = length(uBlow);
          b = unit(mix(b, uBlow / max(blow, 1e-3), sat(blow * 0.12)));
          vec3 edge = abs(rel) / max(uRoom * 0.5, 1e-3);
          float fade = (1.0 - smoothstep(0.8, 1.0, max(edge.x, max(edge.y, edge.z)))) * step(fract(aSeed.w * 7.3), uMany) * smoothstep(0.6, 1.6, length(rel)) * step(0.02, p.y);
          float size = 0.052 * (0.7 + 0.6 * aSeed.w) * fade;
          p += a * position.x * size * 0.72 + b * position.y * size * (1.0 + 0.22 * blow);
          vN = unit(cross(a, b)); vQ = position.xy; vTone = 0.9 + 0.2 * aSeed.y; vWorld = p;
          gl_Position = fade > 0.0 ? projectionMatrix * viewMatrix * vec4(p, 1.0) : vec4(0.0, 0.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        ${OPEN_AIR}
        ${PETAL}
        in vec3 vWorld, vN; in vec2 vQ; in float vTone; out vec4 outColor;
        void main() {
          float y = vQ.y * 0.5 + 0.5;
          float wide = sqrt(max(0.0, y * (1.06 - y))) * 1.9 - 0.32 * smoothstep(0.86, 1.0, y) * (1.0 - smoothstep(0.0, 0.35, abs(vQ.x)));
          if (abs(vQ.x) > wide) discard;
          outColor = vec4(develop(applyFog(petal(vWorld, unit(vN), y, vTone), vWorld, cameraPosition), vWorld), 1.0);
        }`,
    }));
    petals.frustumCulled = false;
    this.group.add(flowerMesh, petals);
  }

  /** The wind at the visitor's place, round the tree. */
  update(dt: number, a: number, gust: number) {
    const { uCarried, uBlow } = this.uniforms;
    uBlow.value.set(cos(a) * gust * 9, gust * 0.8, -sin(a) * gust * 9);
    uCarried.value.addScaledVector(uBlow.value, dt);
    uCarried.value.x += dt * 0.25;
  }
}
