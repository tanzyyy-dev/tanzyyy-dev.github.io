import { BufferAttribute, BufferGeometry, DoubleSide, GLSL3, Mesh, ShaderMaterial, Vector2, Vector3, Vector4, type IUniform } from 'three';
import { SAFE } from '../core/safe';
import type { Piece } from '../wear/adorn';
import { deckOf, type Looks } from '../wear/me';
import { carry, light } from './worn';

/** Frames, earrings and what is pinned into the hair in one mesh, the glasses in another: they are seen through. */
export class Trinkets {
  readonly solid: Mesh<BufferGeometry, ShaderMaterial>;
  readonly glass: Mesh<BufferGeometry, ShaderMaterial>;
  private own = {
    uRim: { value: new Vector4(0, 0, 0, 0) },
    uGem: { value: new Vector4(0, 0, 0, 0) },
    uFit: { value: new Vector3() },
    uShell: { value: 0 },
    uGlass: { value: new Vector4(0, 0, 0, 0) },
    /** How far something hanging has swung, in radians: to the side, forwards. */
    uSwing: { value: new Vector2() },
  };
  private speed = new Vector2();
  private last = new Vector2();

  constructor(u: Record<string, IUniform>) {
    const uniforms = { ...u, ...this.own };
    this.solid = new Mesh(new BufferGeometry(), new ShaderMaterial({
      glslVersion: GLSL3, side: DoubleSide, uniforms,
      vertexShader: /* glsl */ `${SAFE}
        ${carry}
        uniform vec2 uSwing; in vec2 aInfo;
        out vec3 vWorld; out vec3 vN; out vec3 vIn; out vec3 vRest; out float vStuff;
        void main() {
          vRest = position; vStuff = aInfo.x;
          vec3 p = place(position + vec3(uSwing.x, 0.12 * dot(uSwing, uSwing), uSwing.y) * aInfo.y);
          vIn = p; vWorld = (modelMatrix * vec4(p, 1.0)).xyz;
          vN = mat3(modelMatrix) * turned(normal);
          gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
        }`,
      fragmentShader: /* glsl */ `${SAFE}
        ${light}
        uniform vec4 uRim, uGem; uniform vec3 uFit; uniform float uShell;
        in vec3 vRest; in float vStuff;
        void main() {
          vec3 V = unit(cameraPosition - vWorld), N = unit(vN), R = reflect(-V, N);
          if (dot(N, V) < 0.0) { N = -N; R = reflect(-V, N); }
          float gem = step(0.5, vStuff) * (1.0 - step(1.5, vStuff)), fit = step(1.5, vStuff) * (1.0 - step(2.5, vStuff)), soft = step(2.5, vStuff);
          vec4 stuff = mix(mix(uRim, uGem, max(gem, soft)), vec4(uFit, 1.0), fit);
          /* Tortoiseshell: honey with dark clouds in it. */
          float cloud = texture(uNoise, vRest.xy * 13.0 + vRest.z * 9.0).r;
          stuff.rgb = mix(stuff.rgb, mix(vec3(0.360, 0.165, 0.045), vec3(0.030, 0.012, 0.007), smoothstep(0.38, 0.62, cloud)), uShell * (1.0 - max(max(gem, fit), soft)));
          float metal = max(stuff.a, 0.0) * (1.0 - soft), pearl = max(-stuff.a, 0.0) * (1.0 - soft);
          float sun = sunlit(), nl = dot(N, uSunDir), nh = sat(dot(N, unit(V + uSunDir)));
          float rim = pow(1.0 - sat(dot(N, V)), 5.0);
          /* What is polished sees the bright sky above and the dark stone below, with an edge between them. */
          vec3 around = sky(R) * mix(0.35, 1.9, smoothstep(-0.25, 0.45, R.y));
          vec3 dull = stuff.rgb * (sky(N) + SUN * sun * sat(nl) * 0.9);
          vec3 c = dull + around * (0.045 + 0.60 * rim) * (1.0 - soft) + SUN * sun * (pow(nh, 160.0) * 1.1 + pow(nh, 24.0) * 0.06) * (1.0 - soft);
          vec3 leaf = stuff.rgb * (around * 1.25 + sky(N) * 0.30 + SUN * sun * (0.25 * sat(nl) + 2.6 * pow(nh, 60.0) + 0.5 * pow(nh, 9.0)));
          c = mix(c, leaf, metal);
          /* A pearl is lit from within, rosy where one looks straight at it and greenish at its edge. */
          float face = sat(dot(N, V));
          vec3 deep = stuff.rgb * mix(vec3(0.84, 0.98, 0.95), vec3(1.05, 0.96, 0.95), face) * (sky(N) * 1.10 + SUN * sun * (0.35 + 0.65 * sat(nl))) + around * (0.07 + 0.25 * rim) + SUN * sun * pow(nh, 70.0) * 0.8;
          c = mix(c, deep, pearl);
          /* Petals, silk and ribbon let the light through. */
          vec3 thin = stuff.rgb * (sky(N) * 1.05 + SUN * sun * (0.75 * sat(nl) + 0.40 * sat(-nl) + 0.12)) + sky(N) * 0.03 * rim;
          show(mix(c, thin, soft));
        }`,
    }));
    this.glass = new Mesh(new BufferGeometry(), new ShaderMaterial({
      glslVersion: GLSL3, side: DoubleSide, transparent: true, depthWrite: false, uniforms,
      vertexShader: /* glsl */ `${SAFE}
        ${carry}
        in vec2 aInfo;
        out vec3 vWorld; out vec3 vN; out vec3 vIn; out vec2 vInfo;
        void main() {
          vec3 p = place(position);
          vIn = p; vInfo = aInfo; vWorld = (modelMatrix * vec4(p, 1.0)).xyz;
          vN = mat3(modelMatrix) * turned(normal);
          gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
        }`,
      fragmentShader: /* glsl */ `${SAFE}
        ${light}
        uniform vec4 uGlass; in vec2 vInfo;
        void main() {
          vec3 V = unit(cameraPosition - vWorld), N = unit(vN);
          if (dot(N, V) < 0.0) N = -N;
          vec3 R = reflect(-V, N);
          float bent = pow(1.0 - sat(dot(N, V)), 5.0), sun = sunlit();
          /* Darker above than below, like glasses that are dipped into their dye. */
          float dense = uGlass.a * mix(0.80, 1.06, smoothstep(-0.9, 0.7, vInfo.x));
          float back = 0.030 + 0.035 * uGlass.a + 0.55 * bent;
          vec3 mirror = sky(R) * mix(0.35, 1.9, smoothstep(-0.10, 0.50, R.y)) * back + SUN * sun * pow(sat(dot(N, unit(V + uSunDir))), 420.0) * 1.4;
          /* One soft window across a corner says that there is glass at all. */
          vec3 L = transpose(mat3(viewMatrix)) * vec3(0.0, 0.0, 1.0);
          mirror += sky(vec3(0.0, 0.8, 0.0)) * 0.050 * smoothstep(0.10, 0.22, R.y - 0.6 * R.x * L.z + 0.6 * R.z * L.x) * (1.0 - smoothstep(0.30, 0.42, R.y - 0.6 * R.x * L.z + 0.6 * R.z * L.x));
          /* The ground edge gathers light. */
          mirror += sky(vec3(0.0, 0.6, 0.0)) * 0.16 * smoothstep(0.955, 0.985, vInfo.y);
          vec3 tone = uGlass.rgb * (sky(N) * 0.8 + SUN * sun * 0.35);
          float a = clamp(dense + 0.55 * bent + 0.02, 0.0, 0.97);
          show(tone * dense / max(a, 0.02) + mirror / max(a, 0.02) * 0.9);
          outColor.a = a;
        }`,
    }));
    this.glass.renderOrder = 5;
    for (const [mesh, name] of [[this.solid, 'trinkets'], [this.glass, 'glasses']] as const) {
      mesh.name = `face-${name}`;
      mesh.frustumCulled = false;
      mesh.visible = false;
    }
  }

  tone(l: Looks) {
    const { rim, shell, glass, gem } = deckOf(l);
    this.own.uRim.value.set(...rim[0], rim[1]);
    this.own.uGem.value.set(...gem[0], gem[1]);
    this.own.uFit.value.set(...((gem[1] === 1 ? gem[0] : [0.72, 0.47, 0.17]) as [number, number, number]));
    this.own.uShell.value = shell;
    this.own.uGlass.value.set(...glass[0], glass[1]);
  }
  /** Other pieces; none of a kind hides its mesh. */
  put(solid: Piece[], glass: Piece[]) {
    for (const [mesh, all] of [[this.solid, solid], [this.glass, glass]] as const) {
      mesh.visible = all.length > 0;
      mesh.geometry.dispose();
      const g = (mesh.geometry = new BufferGeometry());
      if (!all.length) continue;
      const tri: number[] = [];
      let first = 0;
      for (const p of all) {
        for (const i of p.tri) tri.push(i + first);
        first += p.at.length / 3;
      }
      g.setIndex(tri);
      const join = (k: 'at' | 'normal' | 'info') => new Float32Array(all.flatMap((p) => p[k]));
      g.setAttribute('position', new BufferAttribute(join('at'), 3));
      g.setAttribute('normal', new BufferAttribute(join('normal'), 3));
      g.setAttribute('aInfo', new BufferAttribute(join('info'), 2));
    }
  }
  /** Earrings hang straight down however the head is held, and are late when it moves. */
  swing(dt: number, head: Vector2, pace: Vector2) {
    if (!this.solid.visible || dt <= 0) return;
    const { value } = this.own.uSwing;
    const step = Math.min(dt, 0.05);
    const push = [(this.last.x - head.x) * 9, 0];
    this.last.copy(head);
    const rest = [pace.x * 2.2, Math.max(-0.45, Math.min(0.45, -head.y + pace.y * 2.2))];
    (['x', 'y'] as const).forEach((k, i) => {
      this.speed[k] += ((rest[i] - value[k]) * 150 - this.speed[k] * 3.2) * step + push[i];
      value[k] = Math.max(-0.5, Math.min(0.5, value[k] + this.speed[k] * step));
    });
  }
}
