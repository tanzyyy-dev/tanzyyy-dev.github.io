import { Matrix4, Vector3, type BufferGeometry, type Material, type Mesh, type Texture } from 'three';
import { clamp, ease, easeInOut, mix } from '../core/director';
import { lens, widening, type View } from '../core/rig';
import { shared } from '../core/shared';
import type { Stage } from '../stage';
import { casts, DAWN, Morning, morning, shadow } from './dawn';
import { windowLight } from './eye';
import type { Detail } from './hair';
import { createHer, type Her } from './her';
import { createHood, glow } from './hood';
import { around, lent } from './light';
import { unpack } from './packed';
import { fetchAll, hair, person } from './parts';

/** Seconds from the dark before the face to the dark after it. */
const SCENE = 14.4;
/** Where the visitor's eyes are, from the floor under them. */
const EYES = [0, 1.533, 0.02] as const;

const FOV = 25;
/** The lower edge of the picture, seen from the eyes: the cape ends 0.41 m under them. */
const LOWEST = -0.306;
const rad = Math.PI / 180;
const soft = (t: number, a: number, b: number) => ease(clamp((t - a) / (b - a)));
const slow = (t: number, a: number, b: number) => easeInOut(clamp((t - a) / (b - a)));
const blink = (t: number, at: number) => (t < at || t > at + 0.42 ? 0 : t < at + 0.12 ? soft(t, at, at + 0.12) : 1 - soft(t, at + 0.12, at + 0.42));

/** Eyes are never quite still: every half second or so they jump by a fraction of a degree. */
const jumps = (() => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const list = [[0, 0, 0]];
  for (let t = 0; t < 30; ) list.push([(t += 0.45 + 0.95 * random()), (random() - 0.5) * 1.1, (random() - 0.5) * 0.6]);
  return list;
})();
function dart(t: number) {
  let i = 0;
  while (i < jumps.length - 1 && jumps[i + 1][0] <= t) i++;
  const [a, b] = [jumps[Math.max(0, i - 1)], jumps[i]];
  const k = soft(t, b[0], b[0] + 0.045);
  return [mix(a[1], b[1], k), mix(a[2], b[2], k)];
}

/**
 * What a second of the scene asks for: the sun comes down over the face, she
 * lifts her head, opens her eyes, finds the one who is looking, and smiles.
 * Angles in degrees; `veil` is the height down to which the sun has come, in
 * millimetres above the eyes. With `calm` only light and face move.
 */
export function moment(t: number, calm: boolean) {
  const near = calm ? 1 : slow(t, -2.5, 10);
  const late = calm ? 0.45 : slow(t, 8.6, 14.6);
  const wake = soft(t, 6.3, 8.3);
  const [dx, dy] = dart(t);
  return {
    fade: soft(t, 0, 1.2) * (1 - soft(t, SCENE - 0.8, SCENE)),
    dawn: mix(0.84, 1, soft(t, 0, 7)),
    veil: mix(150, -300, soft(t, 0.9, 6.6)),
    camera: { round: mix(84, 47, near) - 5 * late, up: mix(-3, -2.5, near), far: mix(1.3, 0.94, near) - 0.27 * late, height: mix(-18, -30, near) + 13 * late },
    turn: calm ? 27 : mix(6, 27, slow(t, 2.6, 8.4)),
    nod: calm ? 0.5 : mix(13, 0.5, slow(t, 1.2, 7.4)),
    tilt: calm ? 0 : -2.2 * slow(t, 9, 11.4),
    open: 0.9 * wake * (1 - 0.94 * blink(t, 8.75) - 0.94 * blink(t, 11.6)),
    smile: 0.92 * slow(t, 9.5, 12.1),
    /** First past the viewer into the morning, then at them. */
    gaze: mix(-0.14, 0, soft(t, 6.6, 8.6)),
    meet: slow(t, 8.9, 10),
    dart: [dx * wake, dy * wake],
    lamp: [mix(-330, -430, near), calm ? 40 : 40 + 14 * Math.sin(t * 1.3), 120],
  };
}

/** From a strong computer down to a small phone: relatives of every hair, pieces per hair, share of the hairs, thickness; then the same for the loose ones. */
const LEVELS: Detail[] = [
  { kin: 3, segments: 44, share: 1, wide: 0.0001, fineSegments: 54, fineShare: 1, fineWide: 0.00007 },
  { kin: 2, segments: 32, share: 1, wide: 0.00012, fineSegments: 40, fineShare: 1, fineWide: 0.00007 },
  { kin: 1, segments: 26, share: 1, wide: 0.00017, fineSegments: 30, fineShare: 0.85, fineWide: 0.000075 },
  { kin: 1, segments: 20, share: 0.62, wide: 0.00023, fineSegments: 22, fineShare: 0.6, fineWide: 0.000085 },
];

/** A breath for the picture between two pieces of work. */
const rest = () => new Promise((r) => setTimeout(r, 60));

/**
 * The face that returns in the finale: a woman in the first light, drawn as
 * finely as the device allows. She takes the place of the figure's hood and
 * shoulders for one scene and is given back to the graphics card afterwards.
 */
export class Portrait {
  readonly length = SCENE;
  private scale = 1;
  private seen = '';
  private frames: number[] = [];
  private on = false;
  private light = new Morning();
  private at = new Vector3();
  private eye = new Vector3();
  private far = new Vector3();
  private turn = new Matrix4();

  private constructor(private s: Stage, private her: Her, private level: number) {}

  /** Fetches and prepares everything, in pieces, so that the world outside goes on moving. */
  static async load(s: Stage) {
    const { gl, camera, scene, quality } = s.engine;
    const small = quality.mobile;
    const file = await fetchAll();
    const parts = await person(file);
    await rest();
    const locks = hair(file('hoodhair.bin'));
    await rest();
    const fine = hair(file('hoodfine.bin'));
    await rest();
    if (small) shadow.resize(1024);
    const level = small ? 2 : 0;
    const her = createHer(parts, { shade: DAWN, hair: locks, fine, texture: small ? 768 : 1024, detail: LEVELS[level] });
    await rest();
    const hood = createHood(gl, shadow, unpack(file('hood.bin')), (p) => {
      // A little wider at the shoulders and higher at the crown than it was sewn.
      for (let i = 0; i < p.length; i += 3) {
        const k = soft(p[i + 1], -210, -70);
        p[i] *= 1 + 0.13 * k;
        p[i + 1] *= p[i + 1] > 0 ? 1.06 : 1;
        p[i + 2] = -60 + (p[i + 2] + 60) * (1 + 0.07 * k);
      }
    });
    hood.mesh.scale.setScalar(0.001);
    her.group.add(hood.mesh);
    casts(her.inner, her.skin.mesh, her.hair, small ? 0.4 : 1);
    her.skin.uniforms.uCut.value.set(0.172, -0.012);
    await rest();
    const portrait = new Portrait(s, her, level);
    await gl.compileAsync(her.group, camera, scene);
    await shadow.compile(gl);
    for (const p of lent.passes) await gl.compileAsync(p.scene, p.camera);
    return portrait;
  }

  /** Second t of the scene: puts everybody in their place and returns how bright the picture is. */
  play(t: number, view: View) {
    const { s, her, at, eye, far, turn } = this;
    const { gl } = s.engine;
    const calm = s.settings.calm;
    const m = moment(t, calm);
    const p = s.player;
    if (!this.on) this.enter();
    s.dawn(m.dawn);
    p.heading = m.turn * rad;

    const now = shared.uTime.value;
    const still = calm ? 0 : 1;
    const breath = still * Math.sin(now * 1.55);
    const head = her.group;
    head.position.set(p.x + EYES[0], p.y + EYES[1] + breath * 0.0013, p.z + EYES[2]);
    head.rotation.set((m.nod - breath * 0.22 + still * 0.35 * Math.sin(now * 0.53)) * rad, (m.turn + still * 0.6 * Math.sin(now * 0.37 + 1)) * rad, m.tilt * rad, 'YXZ');
    head.updateMatrixWorld(true);

    // The camera stands before her with the same lens on every screen. Upright ones step back until the hood has
    // room. None looks below its hem.
    const { round, up, height } = m.camera;
    const { aspect } = s.engine.camera;
    const away = m.camera.far * Math.max(1, 0.56 / aspect);
    const lowest = LOWEST + away * Math.tan((FOV / 2) * rad);
    turn.makeRotationY(p.heading);
    at.set(0, Math.max(height * 0.001, lowest), 0).applyMatrix4(turn).add(eye.set(p.x + EYES[0], p.y + EYES[1], p.z + EYES[2]));
    eye.set(Math.sin(round * rad) * Math.cos(up * rad), Math.sin(up * rad), Math.cos(round * rad) * Math.cos(up * rad)).multiplyScalar(away).add(at);
    view.eye.copy(eye);
    view.at.copy(at);
    view.fov = lens(FOV, 1 / widening(aspect));

    this.shine(m.veil);
    s.lamp.jump(far.fromArray(m.lamp).multiplyScalar(0.001).applyMatrix4(head.matrixWorld));

    far.set(-0.09, m.gaze, 1).applyMatrix4(turn).multiplyScalar(3).add(head.position).lerp(eye, m.meet);
    for (const h of [her.hair, her.fine]) h.uniforms.uWind.value = now;
    her.hair.uniforms.uSway.value = still * 0.0004;
    her.fine.uniforms.uSway.value = still * 0.0011;
    her.look(far, m.dart[0], m.dart[1], 1 - m.open, m.smile);
    her.prepare(gl, shared.uResolution.value.x, shared.uResolution.value.y, false);

    // Sky, shadow and skin are drawn again only when something about them has changed.
    const r = head.rotation;
    const seen = [shared.uSunDir.value.y * 900, r.x * 90, r.y * 90, r.z * 90, m.open * 500, m.smile * 500, m.veil].map(Math.round).join();
    if (seen !== this.seen) {
      this.light.update(gl);
      shadow.render(gl, at.set(0, -0.014, 0).applyMatrix4(head.matrixWorld));
      her.skin.update(gl);
      this.seen = seen;
    }
    return m.fade;
  }

  /** The museum's sun and sky as they fall on skin, eyes and cloth. */
  private shine(veil: number) {
    const m = shared.uSunMix.value;
    const up = m.x + m.y + m.z;
    glow.uSunE.value.set(2.05 - 0.15 * (1 - m.z), 0.86 + 0.72 * m.z, 0.4 + 0.74 * m.z).multiplyScalar(0.3872 * up);
    around.uSunE.value.copy(glow.uSunE.value);
    glow.uGround.value.set(0.336, 0.232, 0.16).multiplyScalar(up);
    morning.uGround.value.copy(glow.uGround.value);
    morning.uAir.value = 0.52;
    glow.uAir.value = 0.3224;
    glow.uLamped.value = 0.05;
    glow.uVeil.value = morning.uVeil.value = veil;
    morning.uHeadO.value.copy(this.her.group.position);
    // The brightest part of the sky as the eye mirrors it lies between the sun and the viewer.
    const pane = windowLight.uPane.value;
    pane.copy(this.eye).sub(this.her.group.position).normalize().multiplyScalar(0.62).add(shared.uSunDir.value);
    pane.y += 0.42;
    pane.normalize();
    windowLight.uPaneRow.value = 0;
    windowLight.uPaneSize.value.set(0.24, 0.192);
    windowLight.uPanePower.value.setRGB(3.6, 3.04, 2.48).multiplyScalar(up);
  }

  private enter() {
    const { s } = this;
    this.on = true;
    this.scale = s.engine.scale;
    s.portrait = this;
    s.figure.bare = true;
    s.lamp.size = 0.16;
    s.engine.scene.add(this.her.group);
    s.engine.notMirrored.push(this.her.group);
  }

  /** The scene is over, or came too late to be played: the figure is whole again, and the memory is free. */
  leave() {
    const { s, her } = this;
    if (this.on) {
      s.portrait = null;
      s.figure.bare = false;
      s.lamp.size = 1;
      s.player.heading = 0;
      if (s.engine.scale !== this.scale) {
        const { clientWidth, clientHeight } = s.engine.gl.domElement;
        s.engine.scale = this.scale;
        s.engine.resize(clientWidth || innerWidth, clientHeight || innerHeight);
      }
      s.engine.scene.remove(her.group);
      s.engine.notMirrored = s.engine.notMirrored.filter((o) => o !== her.group);
    }
    her.group.traverse((o) => {
      const { geometry, material } = o as Partial<Mesh<BufferGeometry, Material & { uniforms?: Record<string, { value: unknown }> }>>;
      for (const u of Object.values(material?.uniforms ?? {})) if ((u.value as Texture | null)?.isTexture && u.value !== shared.uNoise.value) (u.value as Texture).dispose();
      geometry?.dispose();
      material?.dispose();
    });
    for (const p of lent.passes) p.dispose();
    for (const t of lent.targets) t.dispose();
    lent.passes = [];
    lent.targets = [];
    shadow.dispose();
  }

  /** On a slow device first the hairs become fewer, then the picture coarser. Returns true when its size has changed. */
  pace(ms: number) {
    if (document.hidden || ms > 250) return false;
    this.frames.push(ms);
    if (this.frames.length < 24) return false;
    const typical = this.frames.sort((a, b) => a - b)[14];
    this.frames = [];
    if (typical < 23) return false;
    if (this.level < LEVELS.length - 1) {
      this.level++;
      this.her.hair.detail(LEVELS[this.level]);
      this.her.fine.detail(LEVELS[this.level]);
      return false;
    }
    const { engine } = this.s;
    if (engine.scale <= 0.6) return false;
    engine.scale = Math.max(0.6, engine.scale * 0.85);
    return true;
  }
}
