import { Mesh, Vector3, type BufferGeometry, type CanvasTexture, type ShaderMaterial } from 'three';
import type { View } from '../core/rig';
import type { Save } from '../core/state';
import type { Stage } from '../stage';
import type { Lang } from '../ui/text';
import { KOTO, axisAngle, gateAngle, gates, onAxis } from '../world/plan';
import { Quads, carved, paint, sheet } from '../world/script';
import { Work } from './work';

const K = 5;
/** Where each column of the poem hangs, in letters from the top. */
const HANG = [0, 1.1, 2.3, 0.7, 1.9];

/**
 * 5. The garden of thirty-one sounds.
 *
 * Five rings of standing stones with seven openings each: five, seven, five,
 * seven, seven syllables. The way a visitor winds inwards is a poem, one of
 * 16,807, and the stone in the middle keeps it until the next one is walked.
 */
export class Koto extends Work {
  readonly k = K;
  pace = 3.6;
  framing = { distance: 6.4, pitch: 0.3, rise: 1.4, fov: 46 };
  private chosen: number[] = [];
  private radius = 99;
  private marks: Mesh<BufferGeometry, ShaderMaterial>;
  private stone: Mesh<BufferGeometry, ShaderMaterial>;
  private page: { c: CanvasRenderingContext2D; t: CanvasTexture };
  private ink = [0, 0, 0, 0, 0];
  /** While the stone reads, the lines still to come are dim. */
  private lit = [1, 1, 1, 1, 1];
  /** The line being read; -1 when nobody reads. */
  private line = -1;
  private drawn = '';
  private view: View = { eye: new Vector3(), at: new Vector3(), fov: 44 };
  private reciting = false;
  private recited = '';
  private inside = 0;
  private closing = false;

  constructor(s: Stage, private lang: Lang) {
    super(s);
    const { tanka } = s.text;
    const cols = 7;
    const [cw, ch] = [292, 409];
    const { c, t } = sheet(2048, 2048);
    const q = new Quads();
    const ja = lang === 'ja';
    for (const g of gates()) {
      const [x, y] = [g.index * cw, g.ring * ch];
      const line = tanka[g.ring][g.index];
      paint(c, x + 6, y + 6, cw - 12, ch - 12, ja
        ? { lines: [line], vertical: true, size: Math.min(0.27, 1.23 / [...line].length) }
        : { lines: wrap(line), vertical: false, size: 0.155 });
      // Lying before the threshold, upright for someone walking in.
      const out = [Math.sin(g.heading), Math.cos(g.heading)];
      const at = [g.x + out[0] * 0.95, g.y + 0.016, g.z + out[1] * 0.95];
      const [w, h] = [0.86, 1.2];
      q.add(at, [out[1] * w, 0, -out[0] * w], [-out[0] * h, 0, -out[1] * h], [x / 2048, y / 2048, (x + cw) / 2048, (y + ch) / 2048], g.ring * cols + g.index);
    }
    t.needsUpdate = true;
    this.marks = new Mesh(q.geometry(), carved(t, 35));
    this.marks.renderOrder = 5;
    this.marks.frustumCulled = false;

    this.page = sheet(768, 1280);
    const face = new Quads();
    const a = axisAngle(K);
    const [fx, fz] = onAxis(K, 0, KOTO.z + 0.7 - 0.345);
    face.add([fx, KOTO.summit + 2.35, fz], [-Math.cos(a) * 1.08, 0, Math.sin(a) * 1.08], [Math.sin(a) * 0.026, 1.8, Math.cos(a) * 0.026], [0, 0, 1, 1], 0);
    this.stone = new Mesh(face.geometry(), carved(this.page.t, 1));
    this.stone.material.uniforms.uRead.value[0] = 1;
    this.stone.renderOrder = 5;
    this.group.add(this.marks, this.stone);
    if (s.save.poem.length === 5) {
      this.chosen = [...s.save.poem];
      this.ink = [1, 1, 1, 1, 1];
      this.recited = this.chosen.join('');
      this.write();
    }
    void document.fonts?.load("40px 'Mimei Mincho'").then(() => {
      this.drawn = '';
    });
  }

  private write() {
    const shown = this.ink.map((v, j) => v * this.lit[j]);
    const key = this.chosen.join('') + shown.map((v) => Math.round(v * 20)).join(',');
    if (key === this.drawn) return;
    this.drawn = key;
    const { c, t } = this.page;
    const { width, height } = c.canvas;
    c.save();
    c.globalCompositeOperation = 'copy';
    c.fillStyle = '#000';
    c.fillRect(0, 0, width, height);
    c.restore();
    const lines = this.s.text.tanka.map((ring, j) => (j < this.chosen.length ? ring[this.chosen[j]] : ''));
    paint(c, 0, 0, width, height, this.lang === 'ja'
      ? { lines, vertical: true, size: 0.122, align: 'start', indent: HANG }
      : { lines, vertical: false, size: 0.066 }, shown);
    t.needsUpdate = true;
  }

  enter() {
    this.s.sound.preload(...Array.from({ length: 7 }, (_, i) => `v0${i}`));
    this.s.sound.preloadInstrument('pluck');
  }
  remember(save: Save) {
    if (this.chosen.length === 5) save.poem = [...this.chosen];
  }
  get poem() {
    return this.chosen.length === 5 ? this.chosen.map((i, j) => this.s.text.tanka[j][i]) : null;
  }

  private pass(ring: number, inwards: boolean, angle: number) {
    const { s } = this;
    if (!inwards) {
      // Going back out unsays everything from this ring inwards.
      if (this.chosen.length > ring && this.chosen.length < 5) this.chosen.length = ring;
      return;
    }
    let best = 0;
    let near = 9;
    for (let i = 0; i < 7; i++) {
      const d = Math.abs(Math.atan2(Math.sin(angle - gateAngle(ring, i)), Math.cos(angle - gateAngle(ring, i))));
      if (d < near) {
        near = d;
        best = i;
      }
    }
    if (ring === 0 || this.chosen.length === 5) {
      // A new poem begins with whichever gate is passed.
      this.chosen = this.chosen.slice(0, ring);
      this.recited = '';
    }
    while (this.chosen.length < ring) this.chosen.push(Math.floor(Math.random() * 7));
    this.chosen[ring] = best;
    this.chosen.length = ring + 1;
    for (let j = ring; j < 5; j++) this.ink[j] = 0;
    const at = { x: s.player.x, y: s.player.y + 1.4, z: s.player.z };
    const line = s.text.tanka[ring][best];
    // The last line needs no caption: the stone is showing it by then.
    if (ring < 4) s.ui.say(line, 3.6);
    else s.ui.tell(line);
    s.sound.duck('music', 0.4, 1);
    void s.sound.cue(`v${ring}${best}`, { gain: 0.95, bus: 'voice', echo: 0.5 }).then((p) => p.ended).then(() => s.sound.duck('music', 1, 3));
    const chord = [[50, 57], [53, 60], [57, 62], [58, 65], [62, 69]][ring];
    chord.forEach((n, i) => s.sound.note('pluck', n + 12 * i, { gain: 0.34, when: s.sound.now + i * 0.12, at, echo: 1 }));
    if (ring < 4) s.sound.preload(...Array.from({ length: 7 }, (_, i) => `v${ring + 1}${i}`));
  }

  update(dt: number, here: boolean) {
    const { s } = this;
    const [cx, cz] = onAxis(K, 0, KOTO.z);
    const dx = s.player.x - cx;
    const dz = s.player.z - cz;
    const r = Math.hypot(dx, dz);
    this.group.visible = r < 75 || s.director.playing;
    const angle = Math.atan2(dx, dz) - axisAngle(K);
    if (Math.abs(r - this.radius) < 2.5) {
      KOTO.radii.forEach((R, j) => {
        if (this.radius > R && r <= R) this.pass(j, true, angle);
        else if (this.radius <= R && r > R) this.pass(j, false, angle);
      });
    }
    this.radius = r;

    const glow = this.marks.material.uniforms.uGlow.value as Float32Array;
    const read = this.marks.material.uniforms.uRead.value as Float32Array;
    for (let i = 0; i < 35; i++) {
      const on = this.chosen[Math.floor(i / 7)] === i % 7;
      glow[i] += ((on ? 1.15 : 0) - glow[i]) * (1 - Math.exp(-dt * (on ? 5 : 1)));
      read[i] += ((on ? 1 : 0) - read[i]) * (1 - Math.exp(-dt * (on ? 3.5 : 0.5)));
    }
    let changed = false;
    for (let j = 0; j < 5; j++) {
      const want = j < this.chosen.length ? 1 : 0;
      if (this.ink[j] !== want) {
        this.ink[j] = want > this.ink[j] ? Math.min(1, this.ink[j] + dt * 0.8) : Math.max(0, this.ink[j] - dt * 2);
        changed = true;
      }
      const lit = this.line === -1 || j <= this.line ? 1 : 0.28;
      if (this.lit[j] !== lit) {
        this.lit[j] = lit > this.lit[j] ? Math.min(lit, this.lit[j] + dt * 1.6) : Math.max(lit, this.lit[j] - dt * 0.7);
        changed = true;
      }
    }
    if (changed || !this.drawn) this.write();
    const light = this.stone.material.uniforms.uGlow.value as Float32Array;
    light[0] += ((this.reciting ? 1.5 : this.chosen.length === 5 ? 0.7 : 0.4) - light[0]) * (1 - Math.exp(-dt * 1.2));

    // The stone's own light, and what of it falls on the summit.
    this.light = 0.5 * light[0];

    if (!here) {
      this.inside = 0;
      return;
    }
    this.inside = r < 3.25 ? this.inside + dt : 0;
    if (r < 5 && this.chosen.length === 5 && s.walking && !s.director.playing) {
      // From above the visitor's head, so that nobody stands in front of the words.
      const [ex, ez] = onAxis(K, 0.7, KOTO.z - 5.9);
      this.view.eye.set(ex, KOTO.summit + 3.7, ez);
      const [ax, az] = onAxis(K, 0, KOTO.z + 0.4);
      this.view.at.set(ax, KOTO.summit + 2.1, az);
      if (r < 3.25) s.rig.view = this.view;
    }
    const key = this.chosen.join('');
    if (this.inside > 0.9 && this.chosen.length === 5 && !this.reciting && key !== this.recited) void this.recite(key);
  }

  /** The stone gives the poem back, line by line. */
  private async recite(key: string) {
    const { s } = this;
    this.reciting = true;
    this.recited = key;
    const lines = [...this.chosen];
    s.sound.duck('music', 0.45, 1.5);
    await s.director.wait(0.9);
    this.line = -0.5;
    await s.director.wait(1.4);
    for (let j = 0; j < 5; j++) {
      if (this.chosen.join('') !== key) break;
      const p = await s.sound.cue(`v${j}${lines[j]}`, { gain: 1, bus: 'voice', echo: 1 });
      this.line = j;
      s.ui.tell(s.text.tanka[j][lines[j]]);
      const spoken = s.sound.live && s.sound.has(`v${j}${lines[j]}`);
      await Promise.race([p.ended, s.director.wait(4)]);
      await s.director.wait(spoken ? (j === 2 ? 0.75 : 0.35) : 2.4);
    }
    s.sound.duck('music', 1, 4);
    this.line = -1;
    this.reciting = false;
    if (!this.awake && !this.closing && this.chosen.join('') === key) {
      this.closing = true;
      await s.director.wait(0.8);
      await s.awaken(K);
      s.ui.how(s.text.poemAgain);
      this.closing = false;
    }
  }
}

/** Break an English phrase into short lines for a narrow slab. */
function wrap(line: string) {
  const out: string[] = [];
  let now = '';
  for (const w of line.split(' ')) {
    if (now && (now + ' ' + w).length > 11) {
      out.push(now);
      now = w;
    } else now = now ? `${now} ${w}` : w;
  }
  out.push(now);
  return out;
}
