import { Group, Mesh, Vector3, type BufferGeometry, type ShaderMaterial } from 'three';
import { GLOW, Glow } from '../beast/glow';
import type { Hunt } from '../beast/hunt';
import { clamp, ease, mix } from '../core/director';
import { shared } from '../core/shared';
import type { Stage } from '../stage';
import { block, carve, egg, geometry, limb, open, smin, type P } from './carve';
import { looseStone } from './loose';
import { ISLET } from './plan';
import { Quads, carved, paint, sheet } from './script';

const { max, hypot, abs } = Math;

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

function statue() {
  const { pos, idx } = carve(dog, [-0.36, -0.03, -0.66], [0.36, 0.53, 0.86], 0.0155);
  return geometry(pos, idx, {
    uv: { size: 2, of: (x, y, z) => [(x * 0.8 + z) * 2.2, (y + x * 0.6) * 2.2] },
    // Open space in front of the surface and height above the plinth.
    aShade: { size: 2, of: (x, y, z, n) => [clamp(0.18 + 0.82 * open(dog, x, y, z, n, [0.03, 0.08, 0.16])) * clamp(0.45 + y * 3.2), 9] },
  }, dog, 0.006);
}

/** The word cut into the plinth, on the side where the stepping stones arrive. */
function inscription(word: string) {
  const { c, t } = sheet(256, 128);
  const one = [...word].length === 1;
  paint(c, 0, 0, 256, 128, { lines: [word], vertical: false, size: one ? 0.8 : 0.36 });
  t.needsUpdate = true;
  const q = new Quads();
  const high = 0.19;
  q.add([ISLET.x + 0.529, ISLET.y + 0.25, ISLET.z + 0.9], [0, 0, -high * 2], [0, high, 0], [0, 0, 1, 1], 0);
  const mesh = new Mesh(q.geometry(), carved(t, 1));
  mesh.renderOrder = 5;
  return mesh;
}

/**
 * The dog on the plinth out in the water. Nothing points to it, and at night it
 * sleeps. When the morning has come its eyes are open.
 */
export class Islet {
  group = new Group();
  private stone = looseStone({ tone: 0.98 });
  private statue: Mesh<BufferGeometry, ShaderMaterial> | null = null;
  private sign: Mesh<BufferGeometry, ShaderMaterial> | null = null;
  private eyes = new Glow(4);
  private stay = 0;
  private told = false;
  /** How far the eyes are open, and how hard they stare. */
  private open = 0;
  private growl = 6;
  private hunt: Hunt | null = null;
  private dreams = false;
  private called = false;
  private asked = false;
  private offered = false;
  /** Set while the encounter shows or hides the statue itself. */
  stare = 1;
  crack = 0;
  away = false;

  constructor(private s: Stage) {
    s.onFrame.push((dt) => this.update(dt));
    this.group.add(this.eyes.points);
    s.engine.notMirrored.push(this.eyes.points);
  }

  /** Middle of the statue's head. */
  get head() {
    return new Vector3(ISLET.x - 0.06, ISLET.y + 0.8, ISLET.z + 0.33);
  }

  private update(dt: number) {
    const { s } = this;
    const { player } = s;
    const near = s.arena ? 99 : hypot(player.x - ISLET.x, player.z - ISLET.z);
    const morning = s.save.done && s.walking && !s.director.playing;
    if (!this.statue && (near < 62 || morning)) {
      this.statue = new Mesh(statue(), this.stone.material);
      this.statue.position.set(ISLET.x, ISLET.y + 0.5, ISLET.z + 0.86);
      this.statue.rotation.y = Math.PI - 0.16;
      this.group.add(this.statue);
      this.sign = inscription(s.text.hunt.sign);
      this.group.add(this.sign);
    }
    // With the dog at one's side there is another word on the stone.
    if (s.save.pup && s.save.done && !this.dreams) {
      this.dreams = true;
      this.sign?.removeFromParent();
      this.sign = inscription(s.text.dream.sign);
      this.group.add(this.sign);
    }
    if (!this.statue || !this.sign) return;
    // Whoever has been let out does not lie here any more.
    const here = !this.away && !(s.save.pup && !s.arena);
    this.statue.visible = here && near < 160;
    // It wakes a moment after the visitor has the morning to themselves, and that can be heard from afar.
    if (morning && !this.open && !s.save.pup) void s.sound.cue('growl1', { gain: 0.6, rate: 0.8, at: this.head, reach: 45, echo: 0.9, when: s.sound.now + 2.2 });
    if (morning || this.open) this.open = Math.min(1, this.open + dt / 5);

    // Stay long enough and the stone turns out to be breathing.
    const still = near < 3.4 && s.walking && player.speed < 0.4;
    this.stay = still ? this.stay + dt : Math.max(0, this.stay - dt * 2);
    const deep = Math.max(clamp((this.stay - 5) / 5), 1.5 * this.open);
    const b = Math.sin(s.time * 1.25) * deep;
    this.statue.scale.set(0.9 * (1 + 0.008 * b), 0.9 * (1 + 0.022 * b), 0.9);
    this.stone.uniforms.uState.value.set(0, 0, 0, 0);
    if (near < 12 && !s.save.done) s.sound.preload('sigh');
    if (this.stay > 8 && !this.told && !s.save.done) {
      this.told = true;
      s.ui.say(s.text.dog, 4.5);
      s.sound.play('sigh', { gain: 0.5, at: this.statue.position, reach: 5, echo: 0.3 });
    }
    if (near > 20) this.told = false;

    this.eyes.begin();
    if (here && this.open > 0.1) {
      // Two embers, still to be seen from the middle of the museum; they flare up when they open.
      const far = s.rig.eye.distanceTo(this.statue.position);
      this.statue.updateMatrixWorld();
      const k = ease(clamp((this.open - 0.1) / 0.5)) * this.stare * (0.9 + 0.1 * Math.sin(s.time * 2.3));
      const wide = (0.15 + 0.0085 * far) * (1 + 0.6 * Math.sin(Math.PI * this.open));
      for (const [i, x] of [0.061, -0.061].entries()) this.eyes.add(at.set(x, 0.318, 0.607).applyMatrix4(this.statue.matrixWorld), wide, k * mix(1.1, 2.2, clamp(far / 50)), GLOW.eye, i);
    }
    // Warm still, where somebody lay for so long.
    const warm = this.dreams && !s.arena && s.walking && !s.director.playing;
    if (warm) for (let i = 0; i < 3; i++) {
      const a = s.time * 0.5 + i * 2.1;
      this.eyes.add(at.set(ISLET.x + 0.22 * Math.sin(a), ISLET.y + 0.78 + 0.1 * Math.sin(s.time * 0.8 + i * 2), ISLET.z + 0.86 + 0.3 * Math.cos(a)), 0.34 + 0.006 * near, 0.9, GLOW.light, i);
    }
    if (warm && near < 9 && !this.called) {
      this.called = true;
      s.ui.say(s.text.dream.call, 4);
    }
    this.eyes.end();
    const { uGlow } = this.sign.material.uniforms;
    uGlow.value[0] = Math.max(this.crack, warm ? 0.5 + 0.3 * Math.sin(s.time * 1.25) : 0, here ? this.open * (0.45 + 0.35 * Math.sin(s.time * 1.25)) : 0);

    if (s.save.done && !s.arena) this.watch(dt, near);
  }

  /** Morning on the islet. */
  private watch(dt: number, near: number) {
    const { s } = this;
    const { hunt: words } = s.text;
    if (near < 60 && !s.save.pup && s.walking) s.sound.preload('growl1', 'growl2');
    // Whoever has a dog is met by it wherever they are.
    if ((near < 34 || s.save.pup) && !this.asked && s.walking && shared.uDawn.value > 0.9) {
      this.asked = true;
      import('../beast/hunt').then((m) => {
        this.hunt = new m.Hunt(s, this);
      }, () => setTimeout(() => (this.asked = false), 6000));
    }
    this.growl -= dt;
    if (this.growl < 0 && !s.save.pup && !s.director.playing) {
      this.growl = 11 + Math.random() * 9;
      s.sound.play(`growl${1 + Math.floor(Math.random() * 2)}`, { gain: 0.34, rate: 1.5, at: this.head, reach: 9, echo: 0.6 });
    }
    if (near < 14) void this.hunt?.prepare();
    const offer = near < 3.6 && s.walking && !s.director.playing && !!this.hunt;
    if (offer === this.offered) return;
    this.offered = offer;
    const { hunt } = this;
    s.ui.ask(!offer ? null : s.save.pup
      ? [[s.text.dream.open, () => void hunt?.start(true)], [words.again, () => void hunt?.start()]]
      : [[words.open, () => void hunt?.start()]]);
    if (offer && !s.save.pup) s.ui.say(words.eyes, 5);
  }
}
const at = new Vector3();
