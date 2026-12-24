import { DynamicDrawUsage, GLSL3, IcosahedronGeometry, InstancedMesh, Matrix4, ShaderMaterial } from 'three';
import { GLSL, uniforms } from '../core/shared';
import { DEW, type Drop } from './course';

const m = new Matrix4();

/** Drops of dew that hang in the air: round, clear, and full of sky. */
export class Dew {
  mesh = new InstancedMesh(new IcosahedronGeometry(1, 4), new ShaderMaterial({
    glslVersion: GLSL3, uniforms: uniforms({}),
    vertexShader: /* glsl */ `
      ${GLSL}
      out vec3 vWorld, vN;
      void main() {
        mat4 k = modelMatrix * instanceMatrix;
        float id = float(gl_InstanceID);
        vec3 p = position * (1.0 + 0.07 * sin(uTime * 3.1 + id + position.y * 2.5));
        vec4 w = k * vec4(p, 1.0);
        vWorld = w.xyz; vN = normalize(mat3(k) * position);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL}
      in vec3 vWorld, vN; out vec4 outColor;
      void main() {
        vec3 n = normalize(vN), v = normalize(cameraPosition - vWorld);
        float rim = pow(1.0 - sat(dot(n, v)), 2.2);
        /* Everything stands on its head in it. */
        vec3 through = refract(-v, n, 0.72); through.y = abs(through.y);
        vec3 c = atmosphere(normalize(through)) * 0.75 + atmosphere(reflect(-v, n)) * rim * 1.4;
        c += vec3(0.62, 0.86, 1.0) * (0.10 + 0.75 * rim);
        c += vec3(1.8) * smoothstep(0.965, 0.99, dot(n, normalize(v + vec3(-0.45, 0.75, 0.0))));
        c += lampLight(vWorld, n) * 0.25;
        outColor = vec4(develop(applyFog(c, vWorld, cameraPosition), vWorld), 1.0);
      }`,
  }), DEW);

  constructor() {
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
  }
  show(drops: Drop[], time: number, shown: (d: Drop) => boolean) {
    drops.forEach((d, i) => {
      const k = shown(d) ? 0.17 : 0;
      this.mesh.setMatrixAt(i, m.makeScale(k, k * 1.08, k).setPosition(d.x, d.y + 0.08 * Math.sin(time * 2 + d.id), d.z));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
