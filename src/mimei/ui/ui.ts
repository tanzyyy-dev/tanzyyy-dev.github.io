import type { Save, Settings } from '../core/state';
import { AXES, axisAngle, onAxis } from '../world/plan';
import { clauses, type Text, type WorkText } from './text';

const $ = <T extends Element>(q: string, root: ParentNode = document) => root.querySelector<T>(q)!;
/** Write a line that only turns between its clauses. */
const write = (el: Element, line: string) =>
  el.replaceChildren(...clauses(line).map((c) => Object.assign(document.createElement('span'), { className: 'clause', textContent: c })));

export interface UiActions {
  start(fresh: boolean): void;
  travel(k: number): void;
  restart(): void;
  volume(v: number): void;
  calm(on: boolean): void;
  quality(q: Settings['quality']): void;
  menu(open: boolean): void;
  leave(href: string): void;
}

const PLACE_Z = [103, 62, 64, 78, 66, 68, 66];

/** The thin layer of words over the world. */
export class Ui {
  private labelBox = $<HTMLElement>('#label');
  private sayBox = $<HTMLElement>('#say');
  private live = $<HTMLElement>('#live');
  private hintBox = $<HTMLElement>('#hint');
  private stickBox = $<HTMLElement>('#stick');
  private skipBox = $<HTMLElement>('#skip');
  private veil = $<HTMLElement>('#veil');
  private menu = $<HTMLDialogElement>('#menu');
  private sealBox = $<HTMLDialogElement>('#seal');
  private bar = $<HTMLElement>('#bar');
  private sayTimer = 0;
  private labelTimer = 0;
  private skipTimer = 0;
  private current: WorkText | null = null;
  save: Save | null = null;
  position: [number, number] = [0, 103];

  constructor(private text: Text, private act: UiActions, settings: Settings) {
    $('#start').addEventListener('click', () => act.start(false));
    $('#afresh').addEventListener('click', () => act.start(true));
    $('#open-menu').addEventListener('click', () => this.openMenu());
    this.menu.addEventListener('close', () => act.menu(false));
    this.sealBox.addEventListener('close', () => act.menu(false));
    for (const d of [this.menu, this.sealBox]) {
      d.addEventListener('click', (e) => {
        if (e.target === d || (e.target as Element).closest('[data-close]')) d.close();
      });
    }
    for (const a of document.querySelectorAll<HTMLAnchorElement>('a[data-leave]')) {
      a.addEventListener('click', (e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        act.leave(a.href);
      });
    }
    const volume = $<HTMLInputElement>('#volume');
    volume.value = String(Math.round(settings.volume * 100));
    volume.addEventListener('input', () => act.volume(Number(volume.value) / 100));
    const calm = $<HTMLInputElement>('#calm');
    calm.checked = settings.calm;
    calm.addEventListener('change', () => act.calm(calm.checked));
    for (const r of document.querySelectorAll<HTMLInputElement>('input[name=quality]')) {
      r.checked = r.value === settings.quality;
      r.addEventListener('change', () => r.checked && act.quality(r.value as Settings['quality']));
    }
    $('#restart').addEventListener('click', () => {
      if (confirm(text.restartAsk)) {
        this.menu.close();
        act.restart();
      }
    });
  }

  /** The title greets a returning visitor with what has changed. */
  greet(s: Save) {
    this.text.opening(s.awake, s.done).forEach((line, i) => ($('#opening').children[i].textContent = line));
  }
  progress(t: number) {
    this.bar.style.transform = `scaleX(${t})`;
  }
  /** Everything is loaded: offer the way in. */
  ready(resumable: boolean) {
    this.veil.dataset.state = 'ready';
    $<HTMLElement>('#afresh').hidden = !resumable;
    $('#start').textContent = resumable ? this.text.resume : this.text.start;
    $<HTMLButtonElement>('#start').focus({ preventScroll: true });
  }
  enter() {
    this.veil.dataset.state = 'gone';
    this.veil.setAttribute('inert', '');
    document.body.dataset.walking = '1';
    $<HTMLElement>('#world').focus({ preventScroll: true });
  }
  label(w: WorkText | null) {
    clearTimeout(this.labelTimer);
    if (!w) {
      this.current = null;
      this.labelBox.dataset.on = '0';
      return;
    }
    if (w === this.current && this.labelBox.dataset.on === '1') return;
    this.hint(null);
    this.current = w;
    $('b', this.labelBox).textContent = w.title;
    $('i', this.labelBox).textContent = w.media;
    write($('p', this.labelBox), w.how);
    this.labelBox.dataset.on = '1';
    this.live.textContent = `${w.title} ${w.how}`;
    this.labelTimer = window.setTimeout(() => (this.labelBox.dataset.on = '0'), 14000);
  }
  /** Change only the instruction, for works that count. */
  how(line: string) {
    if (!this.current || !line) return;
    write($('p', this.labelBox), line);
    this.labelBox.dataset.on = '1';
    clearTimeout(this.labelTimer);
    this.labelTimer = window.setTimeout(() => (this.labelBox.dataset.on = '0'), 6000);
  }

  say(line: string, seconds = 4) {
    clearTimeout(this.sayTimer);
    write(this.sayBox, line);
    this.sayBox.dataset.on = '1';
    this.live.textContent = line;
    this.sayTimer = window.setTimeout(() => (this.sayBox.dataset.on = '0'), seconds * 1000);
  }
  /** For those who listen: words that the world itself is already showing. */
  tell(line: string) {
    this.live.textContent = line;
  }
  hint(line: string | null) {
    if (line) write(this.hintBox, line);
    this.hintBox.dataset.on = line ? '1' : '0';
  }
  /** Mention once that scenes can be skipped, then leave the picture alone. */
  skippable(on: boolean) {
    clearTimeout(this.skipTimer);
    this.skipBox.dataset.on = on ? '1' : '0';
    if (on) this.skipTimer = window.setTimeout(() => (this.skipBox.dataset.on = '0'), 4200);
  }
  /** Hide everything while the world speaks for itself. */
  quiet(on: boolean) {
    document.body.dataset.quiet = on ? '1' : '0';
  }
  day(on: boolean) {
    document.body.dataset.light = on ? 'day' : 'night';
  }

  stick(s: { x0: number; y0: number; x: number; y: number } | null) {
    const b = this.stickBox;
    b.dataset.on = s ? '1' : '0';
    if (!s) return;
    b.style.transform = `translate(${s.x0}px, ${s.y0}px)`;
    (b.firstElementChild as HTMLElement).style.transform = `translate(${s.x * 40}px, ${-s.y * 40}px)`;
  }

  openMenu() {
    if (this.menu.open) return;
    this.act.menu(true);
    this.draw();
    this.menu.showModal();
  }

  /** The plan, with the path walked so far. */
  private draw() {
    const box = $<HTMLElement>('#plan');
    const list = $<HTMLElement>('#places');
    const s = this.save;
    const awake = s?.awake ?? [];
    const at = (k: number, z: number, x = 0) => onAxis(k, x, z).map((v) => v.toFixed(1)).join(' ');
    let d = '';
    for (let k = 0; k < AXES; k++) d += `M${at(k, 28)}L${at(k, k ? PLACE_Z[k] - 12 : 98)}`;
    let path = '';
    const p = s?.path ?? [];
    for (let i = 0; i < p.length; i += 3) {
      const jump = i === 0 || Math.hypot(p[i] - p[i - 3], p[i + 1] - p[i - 2]) > 6;
      path += `${jump ? 'M' : 'L'}${p[i]} ${p[i + 1]}`;
    }
    const mark = (k: number) => {
      const [x, z] = k ? onAxis(k, 0, PLACE_Z[k]) : [0, 0];
      const on = k ? awake.includes(k) : awake.length === 6;
      return `<circle cx="${x}" cy="${z}" r="${k ? 9 : 5}" class="${on ? 'on' : ''}"/>`;
    };
    let petals = '';
    for (let k = 0; k < AXES; k++) {
      const a = axisAngle(k + 0.5);
      petals += `<path d="M${(Math.sin(a - 0.07) * 33).toFixed(1)} ${(Math.cos(a - 0.07) * 33).toFixed(1)}L${(Math.sin(a) * 25).toFixed(1)} ${(Math.cos(a) * 25).toFixed(1)}L${(Math.sin(a + 0.07) * 33).toFixed(1)} ${(Math.cos(a + 0.07) * 33).toFixed(1)}Z"/>`;
    }
    // North is up, so the causeway comes in from below.
    box.innerHTML = `<svg viewBox="-96 -96 192 210" role="img" aria-label="${this.text.plan}">
      <g class="lines"><circle r="28"/><circle r="13"/><path d="${d}"/></g>
      <g class="petals">${petals}</g>
      <path class="walked" d="${path}"/>
      <g class="works">${[0, 1, 2, 3, 4, 5, 6].map(mark).join('')}</g>
      <circle class="here" cx="${this.position[0].toFixed(1)}" cy="${this.position[1].toFixed(1)}" r="3.2"/>
    </svg>`;
    list.textContent = '';
    for (const k of [1, 2, 3, 4, 5, 6, 0]) {
      const w = k ? this.text.works[k] : this.text.centre;
      const on = k ? awake.includes(k) : awake.length === 6;
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      const name = document.createElement('b');
      name.textContent = w.title;
      const state = document.createElement('small');
      state.textContent = on ? this.text.awake : this.text.asleep;
      b.append(name, state);
      b.dataset.on = on ? '1' : '0';
      b.setAttribute('aria-label', `${w.title} ${on ? this.text.awake : this.text.asleep} ${this.text.go}`);
      b.addEventListener('click', () => {
        this.menu.close();
        this.act.travel(k);
      });
      li.append(b);
      list.append(li);
    }
  }

  showSeal(url: string, name: string) {
    const img = $<HTMLImageElement>('#seal img');
    const a = $<HTMLAnchorElement>('#seal a');
    img.src = url;
    a.href = url;
    a.download = name;
    this.act.menu(true);
    this.sealBox.showModal();
  }
  offerSeal(on: boolean, fn?: () => void) {
    const b = $<HTMLButtonElement>('#take-seal');
    b.hidden = !on;
    if (fn) b.onclick = fn;
  }

  /** WebGL is missing. */
  fail() {
    this.veil.dataset.state = 'failed';
  }
  /** Something was cut off on the way: say what, and offer to open the page again. */
  broken(why: string) {
    delete document.body.dataset.walking;
    this.quiet(false);
    this.label(null);
    this.hint(null);
    this.skippable(false);
    this.offerSeal(false);
    this.sayBox.dataset.on = '0';
    this.veil.removeAttribute('inert');
    $('.doors small').textContent = why;
    this.ready(false);
    $('#start').textContent = this.text.reopen;
  }
}
