import { BufferAttribute, BufferGeometry, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, GLSL3 } from 'three';
import { clamp } from '../core/director';
import { GLSL, shared, uniforms } from '../core/shared';
import type { Stage } from '../stage';
import { looseStone } from './loose';
import { ISLET, START } from './plan';

type P = [number, number, number];
const { min, max, hypot, abs } = Math;

/* ------------------------------------------------ a dog carved from distances */

const smin = (a: number, b: number, k: number) => {
  const h = max(k - abs(a - b), 0) / k;
  return min(a, b) - h * h * k * 0.25;
};
/** Approximate distance to an ellipsoid turned by `tilt` about the x axis and `roll` about z. */
function egg(p: P, c: P, r: P, tilt = 0, roll = 0) {
  let [x, y, z] = [p[0] - c[0], p[1] - c[1], p[2] - c[2]];
  if (roll) [x, y] = [x * Math.cos(roll) + y * Math.sin(roll), -x * Math.sin(roll) + y * Math.cos(roll)];
  if (tilt) [y, z] = [y * Math.cos(tilt) + z * Math.sin(tilt), -y * Math.sin(tilt) + z * Math.cos(tilt)];
  const k = hypot(x / r[0], y / r[1], z / r[2]);
  const g = hypot(x / r[0] ** 2, y / r[1] ** 2, z / r[2] ** 2);
  return g < 1e-6 ? -min(...r) : (k * (k - 1)) / g;
}
function limb(p: P, a: P, b: P, r: number) {
  const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const [vx, vy, vz] = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const t = clamp((ux * vx + uy * vy + uz * vz) / (ux * ux + uy * uy + uz * uz));
  return hypot(vx - ux * t, vy - uy * t, vz - uz * t) - r;
}
function block(p: P, c: P, h: P, r: number) {
  const q = [abs(p[0] - c[0]) - h[0] + r, abs(p[1] - c[1]) - h[1] + r, abs(p[2] - c[2]) - h[2] + r];
  return hypot(max(q[0], 0), max(q[1], 0), max(q[2], 0)) + min(max(q[0], q[1], q[2]), 0) - r;
}

/** A miniature schnauzer asleep with its chin on its paws; +z is forwards. */
function dog(x: number, y: number, z: number) {
  const s: P = [abs(x), y, z];
  const p: P = [x, y, z];
  let body = egg(p, [0, 0.245, -0.16], [0.225, 0.215, 0.40]);
  body = smin(body, egg(p, [0, 0.25, 0.16], [0.195, 0.205, 0.20]), 0.09);
  body = smin(body, egg(s, [0.165, 0.18, -0.36], [0.125, 0.18, 0.20], 0.25), 0.05);
  body = smin(body, limb(s, [0.255, 0.052, -0.36], [0.262, 0.05, -0.10], 0.052), 0.035);
  body = smin(body, limb(p, [0, 0.38, -0.50], [0, 0.475, -0.555], 0.036), 0.05);
  body = smin(body, limb(s, [0.15, 0.10, 0.12], [0.118, 0.058, 0.52], 0.06), 0.05);
  body = smin(body, egg(s, [0.115, 0.055, 0.575], [0.066, 0.058, 0.085]), 0.03);
  // Long hair on belly and legs, cut in grooves.
  const low = clamp((0.2 - y) / 0.16);
  body += 0.0075 * low * Math.sin(z * 74 + 2 * Math.sin(x * 21)) * clamp((0.44 - z) / 0.1);

  let head = block(p, [0, 0.305, 0.465], [0.112, 0.098, 0.125], 0.05);
  head = smin(head, limb(p, [0, 0.30, 0.22], [0, 0.31, 0.42], 0.116), 0.08);
  head = smin(head, block(p, [0, 0.250, 0.665], [0.054, 0.052, 0.120], 0.024), 0.03);
  // Moustache, beard and brows are what makes the breed: square, bristling, cut in locks.
  let hair = block(p, [0, 0.176, 0.690], [0.082, 0.072, 0.098], 0.03);
  hair = smin(hair, egg(s, [0.070, 0.165, 0.640], [0.040, 0.092, 0.095], 0.25, 0.30), 0.02);
  hair = smin(hair, block(p, [0, 0.112, 0.742], [0.056, 0.076, 0.048], 0.028), 0.02);
  hair += 0.0095 * Math.sin(abs(x) * 118 + z * 46 + y * 30) * clamp((0.25 - y) / 0.05);
  head = smin(head, hair, 0.012);
  let brow = egg(s, [0.054, 0.394, 0.606], [0.054, 0.030, 0.062], -0.62, -0.42);
  brow += 0.0035 * Math.sin(abs(x) * 170 + z * 80);
  head = smin(head, brow, 0.012);
  head = smin(head, egg(p, [0, 0.280, 0.790], [0.036, 0.029, 0.026]), 0.008);
  // Folded ears.
  let ear = egg(s, [0.105, 0.405, 0.43], [0.062, 0.024, 0.075], 0.15, -0.42);
  ear = smin(ear, egg(s, [0.152, 0.352, 0.475], [0.020, 0.062, 0.050], 0.25, 0.28), 0.022);
  head = smin(head, ear, 0.016);
  // Closed eyes.
  head = max(head, -limb(s, [0.040, 0.322, 0.604], [0.082, 0.314, 0.592], 0.0105));
  return smin(body, head, 0.03);
}

/** Naive surface nets: one vertex per crossed cell, one quad per crossed edge. */
function carve(f: (x: number, y: number, z: number) => number, from: P, to: P, h: number) {
  const n = from.map((a, i) => Math.ceil((to[i] - a) / h) + 1);
  const [nx, ny, nz] = n;
  const at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  const v = new Float32Array(nx * ny * nz);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) v[at(i, j, k)] = f(from[0] + i * h, from[1] + j * h, from[2] + k * h);
  const cell = new Int32Array(nx * ny * nz).fill(-1);
  const pos: number[] = [];
  const idx: number[] = [];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let [x, y, z, m] = [0, 0, 0, 0];
    for (let e = 0; e < 12; e++) {
      const axis = e >> 2;
      const [b, c] = [e & 1, (e >> 1) & 1];
      const o = axis === 0 ? [0, b, c] : axis === 1 ? [b, 0, c] : [b, c, 0];
      const p = [...o];
      p[axis] = 1;
      const va = v[at(i + o[0], j + o[1], k + o[2])];
      const vb = v[at(i + p[0], j + p[1], k + p[2])];
      if (va < 0 === vb < 0) continue;
      const t = va / (va - vb);
      x += o[0] + (p[0] - o[0]) * t;
      y += o[1] + (p[1] - o[1]) * t;
      z += o[2] + (p[2] - o[2]) * t;
      m++;
    }
    if (!m) continue;
    cell[at(i, j, k)] = pos.length / 3;
    pos.push(from[0] + (i + x / m) * h, from[1] + (j + y / m) * h, from[2] + (k + z / m) * h);
  }
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (min(a, b, c, d) < 0) return;
    if (flip) idx.push(a, c, b, a, d, c);
    else idx.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const inside = v[at(i, j, k)] < 0;
    if (inside !== v[at(i + 1, j, k)] < 0) quad(cell[at(i, j - 1, k - 1)], cell[at(i, j, k - 1)], cell[at(i, j, k)], cell[at(i, j - 1, k)], !inside);
    if (inside !== v[at(i, j + 1, k)] < 0) quad(cell[at(i - 1, j, k - 1)], cell[at(i - 1, j, k)], cell[at(i, j, k)], cell[at(i, j, k - 1)], !inside);
    if (inside !== v[at(i, j, k + 1)] < 0) quad(cell[at(i - 1, j - 1, k)], cell[at(i, j - 1, k)], cell[at(i, j, k)], cell[at(i - 1, j, k)], !inside);
  }
  return { pos, idx };
}

function statue() {
  const { pos, idx } = carve(dog, [-0.36, -0.03, -0.66], [0.36, 0.53, 0.86], 0.0155);
  const count = pos.length / 3;
  const nrm = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  const shade = new Float32Array(count * 2);
  const e = 0.006;
  for (let i = 0; i < count; i++) {
    const [x, y, z] = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]];
    let n = [dog(x + e, y, z) - dog(x - e, y, z), dog(x, y + e, z) - dog(x, y - e, z), dog(x, y, z + e) - dog(x, y, z - e)];
    const l = hypot(...n) || 1;
    n = n.map((q) => q / l);
    nrm.set(n, i * 3);
    uv.set([(x * 0.8 + z) * 2.2, (y + x * 0.6) * 2.2], i * 2);
    // Open space in front of the surface and height above the plinth.
    let open = 0;
    for (const d of [0.03, 0.08, 0.16]) open += clamp(dog(x + n[0] * d, y + n[1] * d, z + n[2] * d) / d) / 3;
    shade.set([clamp(0.18 + 0.82 * open) * clamp(0.45 + y * 3.2), 9], i * 2);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(nrm, 3));
  g.setAttribute('uv', new BufferAttribute(uv, 2));
  g.setAttribute('aShade', new BufferAttribute(shade, 2));
  g.setIndex(idx);
  return g;
}

/* ------------------------------------------------------------- wet paw prints */

function pawPrints(stage: Stage) {
  // From the plinth over the stepping stones to the causeway and the shore.
  const way: [number, number][] = [[ISLET.x + 0.7, ISLET.z - 0.4], [ISLET.x + ISLET.r - 0.2, ISLET.z - 0.5]];
  for (let i = 14; i >= 0; i--) {
    const t = (i + 0.6) / 15;
    way.push([-2 + (ISLET.x + ISLET.r + 1.6) * t, 59.6 + (ISLET.z - 59.6) * t + Math.sin(i * 1.3) * 0.22]);
  }
  way.push([-0.5, 60.4], [0.35, 66], [0.1, 72], [-0.4, 84], [0.5, 96], [0.2, START[1] - 1], [0.9, START[1] + 3.6]);
  const data: number[] = [];
  let along = 0;
  let foot = 0;
  for (let i = 1; i < way.length; i++) {
    const [ax, az] = way[i - 1];
    const [bx, bz] = way[i];
    const l = hypot(bx - ax, bz - az);
    const [ux, uz] = [(bx - ax) / l, (bz - az) / l];
    for (; along < l; along += 0.17) {
      const side = foot % 2 ? 1 : -1;
      const back = foot % 4 > 1 ? 0.045 : 0;
      const [x, z] = [ax + ux * along + uz * side * (0.075 + back * 0.3), az + uz * along - ux * side * (0.075 + back * 0.3)];
      const f = stage.ground.height(x, z, 0.6, 0.6, 0.6);
      if (f) data.push(x, f.y + 0.012, z, Math.atan2(ux, uz));
      foot++;
    }
    along -= l;
  }
  const g = new InstancedBufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1]), 3));
  g.setIndex([0, 2, 1, 0, 3, 2]);
  g.setAttribute('aPrint', new InstancedBufferAttribute(new Float32Array(data), 4));
  g.instanceCount = data.length / 4;
  const mesh = new Mesh(g, new ShaderMaterial({
    glslVersion: GLSL3, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, uniforms: uniforms({}),
    vertexShader: /* glsl */ `
      in vec4 aPrint; out vec2 vQ; out vec3 vWorld;
      void main() {
        float c = cos(aPrint.w), s = sin(aPrint.w);
        vec2 p = position.xz * 0.036;
        vWorld = aPrint.xyz + vec3(p.x * c + p.y * s, 0.0, -p.x * s + p.y * c);
        vQ = position.xz;
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      ${GLSL}
      in vec2 vQ; in vec3 vWorld; out vec4 outColor;
      void main() {
        float d = length((vQ - vec2(0.0, -0.28)) / vec2(0.52, 0.42)) - 1.0;
        vec2 q = vec2(abs(vQ.x), vQ.y);
        d = min(d, length((q - vec2(0.22, 0.60)) / vec2(0.17, 0.25)) - 1.0);
        d = min(d, length((q - vec2(0.60, 0.26)) / vec2(0.16, 0.24)) - 1.0);
        float wet = smoothstep(0.12, -0.12, d) * smoothstep(0.0, 1.0, uDawn) * (0.45 + 0.4 * texture(uNoise, vWorld.xz * 0.8).b);
        outColor = vec4(develop(atmosphere(vec3(0.0, 0.6, -0.8)) * 0.05, vWorld), wet * (1.0 - fogAmount(vWorld, cameraPosition)));
      }`,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return mesh;
}

/** The dog on the plinth out in the water. Nothing points to it. */
export class Islet {
  group = new Group();
  private stone = looseStone({ tone: 0.98 });
  private statue: Mesh | null = null;
  private prints: Mesh | null = null;
  private stay = 0;
  private told = false;

  constructor(private s: Stage) {
    s.onFrame.push((dt) => this.update(dt));
  }

  private update(dt: number) {
    const { s } = this;
    const away = hypot(s.player.x - ISLET.x, s.player.z - ISLET.z);
    const gone = s.save.done;
    if (!this.statue && away < 62 && !gone) {
      this.statue = new Mesh(statue(), this.stone.material);
      this.statue.position.set(ISLET.x, ISLET.y + 0.5, ISLET.z + 0.86);
      this.statue.rotation.y = Math.PI - 0.16;
      this.statue.scale.setScalar(0.9);
      this.group.add(this.statue);
    }
    if (gone && !this.prints) {
      this.prints = pawPrints(s);
      this.group.add(this.prints);
      s.engine.notMirrored.push(this.prints);
    }
    if (this.statue) {
      this.statue.visible = !gone && away < 160;
      // Stay long enough and the stone turns out to be breathing.
      const near = away < 3.4 && s.walking && s.player.speed < 0.4;
      this.stay = near ? this.stay + dt : Math.max(0, this.stay - dt * 2);
      const deep = clamp((this.stay - 5) / 5);
      const b = Math.sin(s.time * 1.25) * deep;
      this.statue.scale.set(0.9 * (1 + 0.008 * b), 0.9 * (1 + 0.022 * b), 0.9);
      this.stone.uniforms.uState.value.set(0, 0, 0, 0);
      if (this.stay > 8 && !this.told) {
        this.told = true;
        s.ui.say(s.text.dog, 4.5);
        s.sound.play('sigh', { gain: 0.5, at: this.statue.position, reach: 5, echo: 0.3 });
      }
      if (away < 12) s.sound.preload('sigh');
    }
    if (gone && away < 3.4 && s.walking && !this.told && shared.uDawn.value > 0.9) {
      this.told = true;
      s.ui.say(s.text.dogGone, 5);
    }
    if (away > 20) this.told = false;
  }
}
