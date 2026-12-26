import { BackSide, BufferAttribute, BufferGeometry, FrontSide, GLSL3, Matrix4, Mesh, ShaderMaterial, Vector3, type IUniform } from 'three';
import { SAFE } from '../core/safe';
import { GLSL } from '../core/shared';
import { bytes, decode } from '../face/packed';
import { OPEN_AIR } from '../world/loose';
import type { Hand } from './limbs';

/**
 * Two hands with fingers that bend, from GNM Body by Google (see
 * scripts/mimei/hand.py). There is one, and the other is it in the glass.
 */
interface Meta { bones: string[]; joints: number[][]; turns: number[][]; elbow: number[] }
/** How far the three joints of a finger bend, in radians, when it is curled up; the thumb bends less. */
const BEND = [[0.45, 0.55, 0.8], [1.35, 1.6, 1.0]];
const FAN = [0, 0.16, 0.03, -0.10, -0.22];

export class Hands {
  meshes: Mesh<BufferGeometry, ShaderMaterial>[] = [];
  private bones: Matrix4[][] = [];
  private rest: Matrix4[];
  private home: Matrix4[];
  private fore: Matrix4;

  static async load(u: Record<string, IUniform>) {
    return new Hands(await bytes('/mimei/body/hand.bin'), u);
  }
  private constructor(raw: ArrayBuffer, u: Record<string, IUniform>) {
    const { meta, f } = decode<Meta>(raw);
    this.rest = meta.joints.map((j, i) => {
      const t = meta.turns[i];
      return new Matrix4().set(t[0], t[1], t[2], j[0], t[3], t[4], t[5], j[1], t[6], t[7], t[8], j[2], 0, 0, 0, 1);
    });
    this.home = this.rest.map((q) => q.clone().invert());
    const elbow = new Vector3(...meta.elbow);
    this.fore = along(elbow, new Vector3(), Y, 0).invert();
    const g = new BufferGeometry();
    g.setIndex(new BufferAttribute(f.tri as Uint32Array, 1));
    g.setAttribute('position', new BufferAttribute(f.at as Float32Array, 3));
    g.setAttribute('normal', new BufferAttribute(Float32Array.from(f.normal, (v) => v / 127), 3));
    g.setAttribute('aBone', new BufferAttribute(f.bone as Uint8Array, 4));
    g.setAttribute('aShare', new BufferAttribute(f.share as Uint8Array, 4, true));
    g.setAttribute('aTone', new BufferAttribute(Float32Array.from(f.tone, (v) => v / 255), 2));
    for (const side of [FrontSide, BackSide]) {
      const bones = Array.from({ length: 4 + meta.bones.length }, () => new Matrix4());
      this.bones.push(bones);
      const mesh = new Mesh(g, skin({ ...u, uBone: { value: bones } }, bones.length));
      mesh.material.side = side;
      mesh.frustumCulled = false;
      this.meshes.push(mesh);
    }
  }

  update(hands: readonly Hand[]) {
    hands.forEach((h, n) => {
      const bones = this.bones[n];
      // The forearm turns with the hand little by little.
      const back = Y.clone().applyQuaternion(h.turn);
      const d = h.end.clone().sub(h.elbow).normalize();
      const [a, b] = [h.axis, back].map((q) => q.clone().addScaledVector(d, -q.dot(d)).normalize());
      const turn = Math.atan2(new Vector3().crossVectors(a, b).dot(d), a.dot(b));
      for (let i = 0; i < 4; i++) bones[i].multiplyMatrices(along(h.elbow, h.end, h.axis, turn * 0.25 * i), this.fore);
      const hand = bones[4].makeRotationFromQuaternion(h.turn).setPosition(h.end);
      for (let i = 1; i < this.rest.length; i++) {
        const [finger, joint] = [Math.floor((i - 1) / 3), (i - 1) % 3];
        const bent = turnY.makeRotationY(-(0.04 + h.curl[finger]) * BEND[finger ? 1 : 0][joint]);
        if (!joint) bent.premultiply(turnX.makeRotationX(FAN[finger] * h.spread));
        bones[4 + i].copy(joint ? bones[3 + i] : hand).multiply(this.rest[i]).multiply(bent).multiply(this.home[i]);
      }
      if (h.side < 0) for (const q of bones) q.premultiply(GLASS);
    });
  }
}
const Y = new Vector3(0, 1, 0);
const [turnX, turnY] = [new Matrix4(), new Matrix4()];
const GLASS = new Matrix4().makeScale(-1, 1, 1);
function along(from: Vector3, to: Vector3, back: Vector3, turn: number) {
  const z = to.clone().sub(from).normalize();
  const y = back.clone().addScaledVector(z, -back.dot(z)).normalize().applyAxisAngle(z, turn);
  return new Matrix4().makeBasis(new Vector3().crossVectors(y, z), y, z).setPosition(to);
}

function skin(uniforms: Record<string, IUniform>, count: number) {
  return new ShaderMaterial({
    glslVersion: GLSL3, uniforms,
    vertexShader: /* glsl */ `${SAFE}
      uniform mat4 uBone[${count}];
      in vec4 aBone; in vec4 aShare; in vec2 aTone;
      out vec3 vWorld; out vec3 vN; out vec2 vTone; out float vUp;
      void main() {
        ivec4 i = clamp(ivec4(aBone + 0.5), 0, ${count - 1});
        mat4 b = uBone[i.x] * aShare.x + uBone[i.y] * aShare.y + uBone[i.z] * aShare.z + uBone[i.w] * aShare.w;
        vWorld = (modelMatrix * b * vec4(position, 1.0)).xyz;
        vN = mat3(modelMatrix) * mat3(b) * normal;
        vTone = aTone; vUp = position.z;
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL}
      ${OPEN_AIR}
      uniform float uAmbient, uShow; uniform vec3 uTone;
      in vec3 vWorld; in vec3 vN; in vec2 vTone; in float vUp; out vec4 outColor;
      void main() {
        if (uShow < 0.999 && hash12(floor(gl_FragCoord.xy)) > uShow) discard;
        /* The rest of the forearm is inside the sleeve. */
        if (vUp < -0.085) discard;
        vec3 N = unit(vN), V = unit(cameraPosition - vWorld);
        float nail = smoothstep(0.35, 0.65, vTone.y), free = mix(0.45, 1.0, vTone.x);
        vec3 albedo = uTone * mix(vec3(0.40, 0.250, 0.190), vec3(0.34, 0.165, 0.130), 1.0 - vTone.x);
        albedo = mix(albedo, uTone * vec3(0.50, 0.300, 0.250), nail);
        float day = smoothstep(0.35, 1.0, uDawn) * (1.0 - uEclipse.x);
        /* Light goes on a little under the skin, the red furthest. */
        vec3 far = vec3(0.34, 0.16, 0.12), lit = clamp((dot(N, uSunDir) + far) / (1.0 + far), 0.0, 1.0);
        vec3 E = (openSky(N) * free + vec3(2.6, 1.30, 0.68) * 0.72 * day * lit * smoothstep(0.2, 0.8, free)) * uAmbient + lampLight(vWorld, N) * 0.9;
        E += vec3(0.10, 0.035, 0.02) * day * free * uAmbient;
        vec3 c = albedo * E, R = reflect(-V, N);
        float F = pow(1.0 - sat(dot(V, N)), 4.0);
        c += atmosphere(vec3(R.x, abs(R.y), R.z)) * uAmbient * free * (0.012 + 0.08 * F + 0.05 * nail);
        c += vec3(2.2, 1.3, 0.8) * day * uAmbient * pow(sat(dot(R, uSunDir)), mix(12.0, 60.0, nail)) * mix(0.03, 0.14, nail);
        outColor = vec4(develop(applyFog(c, vWorld, cameraPosition), vWorld), 1.0);
      }`,
  });
}
