import { BufferAttribute, DoubleSide, GLSL3, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, Vector3, Vector4 } from 'three';
import { clamp, ease } from '../core/director';
import { SAFE } from '../core/safe';
import { GLSL, uniforms } from '../core/shared';
import type { Stage } from '../stage';
import { mulberry } from '../world/kit';
import { Gathering } from './gathering';
import { bed } from './place';
import { WATER, glows } from './water';

/** Silver fish with one will. They give way to whoever walks, and close around whoever stands still. */
export class Shoal extends Gathering {
  /** How far they have come round the visitor. */
  gather = 0;
  private still = 0;
  private held = 0;
  private chimed = 0;
  private own = uniforms({
    ...glows,
    /** Middle of the hall and height of its ground; then the visitor, and how far they have come round. */
    uHome: { value: new Vector4() },
    uGuest: { value: new Vector4() },
    uSwim: { value: 0 },
    uStir: { value: 0 },
  });
  private guest = new Vector3();

  constructor(s: Stage) {
    super(s, 1);
    const count = s.quality.mobile ? 760 : 1900;
    const { x, z } = this.hall;
    this.own.uHome.value.set(x, bed(x, z), z, 0);
    this.guest.set(x, bed(x, z), z);
    // Seen from the side: nose at +z, tail at -z; a second sheet across gives it a back.
    const pos = [0, 0, 0.5, 0, 0.085, 0.16, 0, -0.09, 0.12, 0, 0.022, -0.32, 0, -0.022, -0.32, 0, 0.10, -0.5, 0, -0.10, -0.5, 0.04, 0.005, 0.16, -0.04, 0.005, 0.16];
    const idx = [0, 1, 7, 0, 7, 2, 0, 8, 1, 0, 2, 8, 1, 3, 7, 7, 3, 4, 7, 4, 2, 1, 8, 3, 8, 4, 3, 8, 2, 4, 3, 5, 6, 3, 6, 4];
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setIndex(idx);
    const rnd = mulberry(77);
    const seed = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      // Not evenly: a shoal has a head, a belly and stragglers.
      const crowd = (rnd() + rnd() + rnd()) / 3;
      seed.set([(crowd * 1.35 + 1) % 1, rnd(), (rnd() + rnd()) / 2, (rnd() + rnd()) / 2], i * 4);
    }
    g.setAttribute('aSeed', new InstancedBufferAttribute(seed, 4));
    g.instanceCount = count;
    const mesh = new Mesh(g, new ShaderMaterial({
      glslVersion: GLSL3, side: DoubleSide, uniforms: this.own,
      vertexShader: /* glsl */ `${SAFE}
        #define PI 3.14159265359
        uniform float uTime; uniform vec4 uHome; uniform vec4 uGuest; uniform float uSwim; uniform float uStir;
        in vec4 aSeed; out vec3 vWorld; out vec3 vN; out vec2 vQ;
        vec3 way(float t) {
          float a = aSeed.x * 2.0 * PI + t * 0.26;
          float R = 6.6 + 1.9 * sin(a * 2.0 + t * 0.11) + (aSeed.z - 0.5) * 5.0;
          vec3 p = uHome.xyz + vec3(cos(a) * R, 4.2 + 1.9 * sin(a + t * 0.17) + (aSeed.w - 0.5) * 4.4, sin(a) * R);
          p += 0.30 * vec3(sin(t * 1.1 + aSeed.y * 40.0), sin(t * 0.9 + aSeed.y * 70.0), cos(t * 1.0 + aSeed.y * 90.0));
          /* Around the visitor: a slow wheel, open at eye level so that one can look out. */
          float b = aSeed.x * 6.0 * PI + t * (0.72 + 0.22 * aSeed.y);
          float h = aSeed.w * 6.4 - 0.4, r = 2.9 + 1.9 * aSeed.z + 0.5 * sin(b * 2.0 + t * 0.3) + 0.09 * h * h;
          vec3 q = uGuest.xyz + vec3(cos(b) * r, h, sin(b) * r);
          float k = smoothstep(0.0, 1.0, clamp(uGuest.w * 1.9 - aSeed.y * 0.9, 0.0, 1.0));
          p = mix(p, q, k);
          /* They give way to a body, further the faster it is. */
          vec3 d = p - (uGuest.xyz + vec3(0.0, 0.9, 0.0)); d.y *= 0.6;
          float l = length(d), room = 1.7 + 1.9 * uStir;
          p += d / (l + 0.01) * max(0.0, room - l) * 0.8;
          p.y = max(p.y, uHome.y + 0.35);
          return p;
        }
        void main() {
          vec3 c = way(uSwim), f = unit(way(uSwim + 0.12) - c + 1e-5);
          vec3 side = unit(cross(vec3(0.0, 1.0, 0.0), f)), up = cross(f, side);
          float size = 0.19 + 0.14 * aSeed.y;
          vec3 p = position;
          float beat = sin(uTime * (9.0 + 5.0 * aSeed.y) + aSeed.y * 60.0 + p.z * 5.0);
          p.x += beat * 0.075 * (1.0 - smoothstep(-0.5, 0.3, p.z));
          vec3 n = unit(vec3(sign(position.x + 1e-4 * beat) * 0.9 + beat * 0.2, position.y * 3.0, 0.25 * beat));
          mat3 m = mat3(side, up, f);
          vWorld = c + m * (p * size); vN = m * n; vQ = position.yz;
          gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        ${GLSL}
        ${WATER}
        in vec3 vWorld; in vec3 vN; in vec2 vQ; out vec4 outColor;
        void main() {
          if (hash12(floor(gl_FragCoord.xy)) > smoothstep(1.0, 3.4, distance(vWorld, cameraPosition))) discard;
          vec3 N = unit(vN), V = unit(cameraPosition - vWorld);
          if (dot(N, V) < 0.0) N = -N;
          /* Scales are small mirrors: dark from most sides, bright from one. */
          vec3 R = reflect(-V, N);
          float up = pow(sat(R.y * 0.5 + 0.55), 5.0);
          vec3 c = mix(vec3(0.030, 0.060, 0.080), vec3(0.20, 0.30, 0.34), 1.0 - smoothstep(-0.10, 0.10, vQ.x)) * waterLight(vWorld, N) * 2.2;
          c += vec3(0.30, 0.66, 0.78) * up * 0.42;
          c += lampLight(vWorld, N) * 0.55 * pow(sat(dot(N, unit(V + unit(uLamp - vWorld)))), 12.0);
          outColor = vec4(develop(applyFog(c, vWorld, cameraPosition), vWorld), 1.0);
        }`,
    }));
    mesh.frustumCulled = false;
    this.group.add(mesh);
  }

  remember() {
    this.met = true;
  }

  update(dt: number, away: number) {
    const { player, sound } = this.s;
    this.group.visible = away < 58;
    if (!this.group.visible) return;
    const inside = away < this.hall.r + 1;
    const calm = inside && player.speed < 0.35 && Math.abs(player.vy) < 2 && this.s.walking;
    this.still = calm ? this.still + dt : 0;
    const want = this.still > 0.7 ? 1 : 0;
    this.gather += clamp(want - this.gather, -dt / 1.5, dt / 5);
    // Whoever walks on leaves the wheel where it was, until it comes apart.
    const k = 1 - Math.exp(-dt * (this.gather > 0.02 ? 1.6 : 9));
    this.guest.lerp(v.set(player.x, player.y, player.z), inside ? k : this.gather > 0.02 ? 0 : k);
    this.own.uGuest.value.set(this.guest.x, this.guest.y, this.guest.z, ease(clamp(this.gather)));
    this.own.uStir.value += (clamp(player.speed / 5) - this.own.uStir.value) * (1 - Math.exp(-dt * 3));
    this.own.uSwim.value += dt * (1 + 0.5 * this.own.uStir.value * (inside ? 1 : 0));
    this.held = this.gather > 0.97 ? this.held + dt : 0;
    if (this.gather > 0.15 && inside) {
      this.chimed -= dt;
      if (this.chimed < 0) {
        this.chimed = 1.5 - this.gather;
        const n = [62, 65, 69, 74, 76, 81];
        sound.note('glass', n[Math.floor(Math.random() * n.length)], { gain: 0.05 + 0.07 * this.gather, echo: 1, attack: 0.05, at: { x: player.x + Math.random() * 6 - 3, y: player.y + 3, z: player.z + Math.random() * 6 - 3 } });
      }
    }
    if (this.held > 1.2) this.answer();
  }
}
const v = new Vector3();
