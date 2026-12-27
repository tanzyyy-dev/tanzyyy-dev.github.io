import { FIRST, WORN, alike } from '../wear/me';
import type { Save, Settings } from '../core/state';
import { SONGS } from '../song/songs';
import { AXES, ISLET, axisAngle, onAxis } from '../world/plan';
import { clauses, type Text, type WorkText } from './text';

const $ = <T extends Element>(q: string, root: ParentNode = document) => root.querySelector<T>(q)!;
/** Write a line that only turns between its clauses. */
const write = (el: Element, line: string) =>
  el.replaceChildren(...clauses(line).map((c) => Object.assign(document.createElement('span'), { className: 'clause', textContent: c })));
/** How much room a text takes while it is shown. */
const tall = (el: HTMLElement) => (el.dataset.on === '1' ? el.offsetHeight : 0);

export interface UiActions {
  start(fresh: boolean): void;
  travel(k: number): void;
  restart(): void;
  volume(v: number): void;
  calm(on: boolean): void;
  quality(q: Settings['quality']): void;
  menu(open: boolean): void;
  leave(href: string): void;
  /** What is known about this device and this visit, line by line. */
  report(): string;
  /** How the finale is to be shown; null leaves it to the museum. */
  ending(way: 'gentle' | 'still' | null): void;
  /** To find out what this device can draw. */
  trial(): void;
  /** The button for jumping goes down or up. */
  jump(down: boolean): void;
}

/** What can be worn, in rows of one kind each. */
export interface Wardrobe {
  name: string;
  rows: { key: string; name: string; options: { id: string; name: string; tint?: string }[]; go?: () => void; mix?: Mix; pads?: Pad[]; sliders?: Slider[] }[];
  now(): Record<string, string>;
  /** A row that has no effect at the moment. One with `go` leads to another panel instead. */
  idle(key: string): boolean;
  /** What is looked at reaches the upper edge of the picture: hints stand below it. */
  tall?: boolean;
  /** A row has been turned to. */
  open?(key: string): void;
  pick(key: string, id: string): void;
  acts: [name: string, fn: () => void][];
  done: [name: string, fn: () => void];
  mixer?: Mixer;
}
/** Something between -100 and 100, in the middle at first. */
export interface Slider { name: string; now(): number; set(v: number): void; done(): void }
/** Two of them on one square: across and upwards. */
export interface Pad { name: string; x: Slider; y: Slider }
export interface Mixer { hue: string; depth: string; light: string; pick: string; back: string }
/** A colour of one's own, as #rrggbb: the option that stands for it, and what happens while and after it is changed. */
export interface Mix { id: string; now(): string; set(hex: string): void; done(): void }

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
  private reportBox = $<HTMLDialogElement>('#report');
  private bar = $<HTMLElement>('#bar');
  private taking = $<HTMLButtonElement>('#take-seal');
  private box = $<HTMLElement>('#ask');
  private cryBox = $<HTMLElement>('#cry');
  private dressBox = $<HTMLElement>('#wardrobe');
  private clockBox = $<HTMLElement>('#clock');
  private first: (() => void) | null = null;
  private asked = 0;
  private cryTimer = 0;
  private sayTimer = 0;
  private labelTimer = 0;
  private skipTimer = 0;
  private current: WorkText | null = null;
  save: Save | null = null;
  position: [number, number] = [0, 103];

  constructor(private text: Text, private act: UiActions, settings: Settings) {
    addEventListener('resize', () => this.settle());
    $('#start').addEventListener('click', () => act.start(false));
    $('#afresh').addEventListener('click', () => act.start(true));
    $('#open-menu').addEventListener('click', () => this.openMenu());
    for (const d of [this.menu, this.sealBox]) {
      d.addEventListener('close', () => {
        act.menu(false);
        // The next key belongs to the world again, not to the button that opened this.
        $<HTMLElement>('#world').focus({ preventScroll: true });
      });
    }
    for (const b of document.querySelectorAll('[data-report]')) b.addEventListener('click', () => this.openReport());
    this.reportBox.addEventListener('click', (e) => (e.target as Element).closest('[data-close]') && this.reportBox.close());
    const copy = $<HTMLButtonElement>('#copy');
    copy.addEventListener('click', () => {
      const pre = $<HTMLElement>('pre', this.reportBox);
      void navigator.clipboard?.writeText(pre.textContent ?? '').then(() => (copy.textContent = text.aid.copied)).catch(() => getSelection()?.selectAllChildren(pre));
    });
    for (const r of document.querySelectorAll<HTMLInputElement>('input[name=ending]')) {
      r.addEventListener('change', () => {
        if (!r.checked) return;
        act.ending(r.value === 'auto' ? null : (r.value as 'gentle' | 'still'));
        $('pre', this.reportBox).textContent = act.report();
      });
    }
    const jump = $<HTMLButtonElement>('#jump');
    jump.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      jump.dataset.down = '1';
      act.jump(true);
    });
    for (const e of ['pointerup', 'pointercancel', 'pointerleave']) {
      jump.addEventListener(e, () => {
        delete jump.dataset.down;
        act.jump(false);
      });
    }
    jump.addEventListener('contextmenu', (e) => e.preventDefault());
    jump.addEventListener('click', (e) => {
      // Screen readers and keyboards press buttons without touching them.
      if (e.detail === 0) act.jump(true);
    });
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
  openReport(ending?: 'gentle' | 'still' | null) {
    $('pre', this.reportBox).textContent = this.act.report();
    if (ending !== undefined) this.showEnding(ending);
    if (!this.reportBox.open) this.reportBox.showModal();
  }
  /** Here the moving finale has to be earned first. */
  offerTrial(passed: boolean) {
    $<HTMLElement>('#trial').hidden = false;
    $<HTMLInputElement>('input[name=ending][value=gentle]').disabled = !passed;
    $('#trial button').addEventListener('click', () => this.act.trial());
  }
  /** The same picture for every device: the choices about it go. */
  oneQuality() {
    for (const q of ['#quality', '#ending']) $<HTMLElement>(q).hidden = true;
  }
  showEnding(ending: 'gentle' | 'still' | null) {
    for (const r of document.querySelectorAll<HTMLInputElement>('input[name=ending]')) r.checked = r.value === (ending ?? 'auto');
  }
  /** Something else than the world is offered; none of it needs the graphics card. */
  gate(why: string, options: [name: string, fn: () => void][]) {
    this.broken(why);
    for (const q of ['#start', '#afresh']) $<HTMLElement>(q).hidden = true;
    const box = $<HTMLElement>('#choices');
    box.replaceChildren(...options.map(([name, fn]) => {
      const b = Object.assign(document.createElement('button'), { type: 'button', textContent: name });
      b.addEventListener('click', () => {
        box.replaceChildren();
        fn();
      });
      return b;
    }));
    box.querySelector('button')?.focus({ preventScroll: true });
  }
  /** The title gives way to whatever comes. */
  wait() {
    this.veil.dataset.state = 'loading';
    $<HTMLElement>('#start').hidden = false;
    $('.doors small').textContent = this.text.sound;
  }
  aside() {
    this.veil.dataset.state = 'gone';
    this.veil.setAttribute('inert', '');
  }
  /** Everything is loaded: offer the way in. */
  ready(resumable: boolean, way = resumable ? this.text.resume : this.text.start) {
    this.veil.dataset.state = 'ready';
    $<HTMLElement>('#afresh').hidden = !resumable;
    $('#start').textContent = way;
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
      this.unlabel();
      return;
    }
    if (w === this.current && this.labelBox.dataset.on === '1') return;
    this.hint(null);
    this.current = w;
    $('b', this.labelBox).textContent = w.title;
    $('i', this.labelBox).textContent = w.media;
    write($('p', this.labelBox), w.how);
    this.labelBox.dataset.on = '1';
    this.settle();
    this.live.textContent = `${w.title} ${w.how}`;
    this.labelTimer = window.setTimeout(() => this.unlabel(), 14000);
  }
  private unlabel() {
    this.labelBox.dataset.on = '0';
    this.settle();
  }
  /** Change only the instruction, for works that count. */
  how(line: string) {
    if (!this.current || !line) return;
    write($('p', this.labelBox), line);
    this.labelBox.dataset.on = '1';
    this.settle();
    clearTimeout(this.labelTimer);
    this.labelTimer = window.setTimeout(() => this.unlabel(), 6000);
  }
  /** What is said keeps clear of the title and of the hint. */
  private settle() {
    this.sayBox.style.setProperty('--title', `${tall(this.labelBox)}px`);
    this.sayBox.style.setProperty('--over', `${tall(this.hintBox)}px`);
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
    const box = this.hintBox;
    if (line) {
      write(box, line);
      // Next to a title it has a place of its own, and keeps it while it fades.
      box.dataset.beside = this.labelBox.dataset.on;
      box.style.setProperty('--title', `${tall(this.labelBox)}px`);
    }
    box.dataset.on = line ? '1' : '0';
    this.settle();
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

  stick(s: { x0: number; y0: number; x: number; y: number; far: boolean } | null) {
    const b = this.stickBox;
    b.dataset.on = s ? '1' : '0';
    if (!s) return;
    b.dataset.far = s.far ? '1' : '0';
    b.style.transform = `translate(${s.x0}px, ${s.y0}px)`;
    const k = s.far ? 70 : 40;
    (b.firstElementChild as HTMLElement).style.transform = `translate(${s.x * k}px, ${-s.y * k}px)`;
  }
  /** The controls that only make sense while one walks. */
  scene(on: boolean) {
    document.body.dataset.scene = on ? '1' : '0';
  }
  touch() {
    document.body.dataset.touch = '1';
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
    // In the morning something out on the water has its eyes open. Nobody says what.
    const eyes = s?.done && !s.pup ? [-1.7, 1.7].map((x) => `<circle cx="${ISLET.x + x}" cy="${ISLET.z}" r="1.1"/>`).join('') : '';
    // North is up, so the causeway comes in from below.
    box.innerHTML = `<svg viewBox="-96 -96 192 210" role="img" aria-label="${this.text.plan}">
      <g class="lines"><circle r="28"/><circle r="13"/><path d="${d}"/></g>
      <g class="petals">${petals}</g>
      <path class="walked" d="${path}"/>
      <g class="works">${[0, 1, 2, 3, 4, 5, 6].map(mark).join('')}</g>
      <g class="eyes">${eyes}</g>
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
    if (s?.done && s.sea !== undefined) this.door(list, 7, this.text.deep.place, this.text.deep.met([1, 2, 4, 8].filter((q) => s.sea! & q).length));
    if (s?.done && s.dream) this.door(list, 8, this.text.dream.place, this.text.dream.best(s.dream.best, s.dream.blows));
    if (s?.done && s.songs) this.door(list, 11, this.text.song.place, this.text.song.heard(SONGS.filter((_, i) => s.songs!.heard & (1 << i)).length));
    if (s?.done && s.dog) this.door(list, 12, this.text.dress.place, s.me && !alike(s.me, FIRST, WORN) ? this.text.dress.worn(s.me) : this.text.dress.now(s.dog));
    if (s?.done && s.race) this.door(list, 13, this.text.race.place, this.text.race.best(s.race.best));
    if (s?.done && s.parade) this.door(list, 14, this.text.parade.place, this.text.parade.seen(s.parade));
    if (s?.done && s.words) this.door(list, 15, this.text.words.place, this.text.words.most(s.words.best));
    if (s?.done && s.climb) this.door(list, 16, this.text.climb.place, this.text.climb.best(s.climb.best, s.climb.dew));
    if (s?.done && s.romp) this.door(list, 17, this.text.romp.place, this.text.romp.seen(s.romp));
  }

  /** A place that is only in the plan for whoever has found it. */
  private door(list: HTMLElement, k: number, title: string, note: string) {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.on = '1';
    b.append(Object.assign(document.createElement('b'), { textContent: title }), Object.assign(document.createElement('small'), { textContent: note }));
    b.setAttribute('aria-label', `${title} ${note} ${this.text.go}`);
    b.addEventListener('click', () => {
      this.menu.close();
      this.act.travel(k);
    });
    li.append(b);
    list.append(li);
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
    this.taking.hidden = !on;
    if (fn) this.taking.onclick = fn;
    this.makeRoom();
  }

  /** One or two answers to choose from; the first one also listens to E and Enter. */
  ask(options: [label: string, fn: () => void][] | null) {
    this.box.replaceChildren(...(options ?? []).map(([label, fn]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.addEventListener('click', () => this.answer(fn));
      return b;
    }));
    this.box.hidden = !options?.length;
    this.makeRoom();
    this.first = options?.[0]?.[1] ?? null;
    this.asked = performance.now();
  }
  /** Buttons that stay until they are taken away. */
  deck(options: [label: string, fn: () => void][] | null) {
    const box = $<HTMLElement>('#deck');
    box.replaceChildren(...(options ?? []).map(([label, fn]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = label;
      b.addEventListener('click', fn);
      return b;
    }));
    box.hidden = !options?.length;
    document.body.style.setProperty('--deck', options?.length ? `${box.offsetHeight}px` : '0px');
  }
  /** A button stands where the hints would be. */
  get asking() {
    return !this.box.hidden || !this.taking.hidden;
  }
  private makeRoom() {
    document.body.dataset.asked = this.asking ? '1' : '0';
    if (this.asking) this.hint(null);
  }
  private answer(fn: () => void) {
    this.ask(null);
    $<HTMLElement>('#world').focus({ preventScroll: true });
    fn();
  }
  /** The keyboard says yes; a key that was already going up and down before the question does not count. */
  yes() {
    if (!this.first || performance.now() - this.asked < 450) return false;
    this.answer(this.first);
    return true;
  }
  /** A word called out over the picture, with a line of advice as long as it is needed. */
  cry(word: string | null, tip = '') {
    clearTimeout(this.cryTimer);
    if (!word) {
      this.cryBox.dataset.on = '0';
      return;
    }
    $('b', this.cryBox).textContent = word;
    write($('span', this.cryBox), tip);
    this.cryBox.style.setProperty('--title', `${tall(this.labelBox)}px`);
    this.cryBox.dataset.on = '1';
    this.live.textContent = `${word} ${tip}`;
    this.cryTimer = window.setTimeout(() => (this.cryBox.dataset.on = '0'), tip ? 3000 : 1500);
  }

  /** A small clock at the top; `note` is how far ahead or behind one is. */
  clock(time: string | null, note = '', good = true) {
    const box = this.clockBox;
    box.dataset.on = time ? '1' : '0';
    if (!time) return;
    const [b, i] = [$('b', box), $<HTMLElement>('i', box)];
    if (b.textContent !== time) b.textContent = time;
    if (i.textContent !== note) i.textContent = note;
    i.dataset.good = good ? '1' : '0';
  }

  /**
   * Things to choose from, one row of them at a time, below the picture. The
   * tabs choose the row; whoever has no pointer gets everywhere with the keys.
   */
  wardrobe(w: Wardrobe | null) {
    const box = this.dressBox;
    this.turnTo = null;
    document.body.dataset.dressing = w ? (w.tall ? 'tall' : '1') : '0';
    box.hidden = !w;
    if (!w) {
      const inside = box.contains(document.activeElement);
      box.replaceChildren();
      if (inside) $<HTMLElement>('#world').focus({ preventScroll: true });
      return;
    }
    const button = (name: string, fn: () => void, className = '') => {
      const b = Object.assign(document.createElement('button'), { type: 'button', textContent: name, className });
      b.addEventListener('click', fn);
      return b;
    };
    const group = (className: string, label: string) => {
      const d = Object.assign(document.createElement('div'), { className });
      d.setAttribute('role', 'group');
      d.setAttribute('aria-label', label);
      return d;
    };
    box.setAttribute('aria-label', w.name);
    // Where parts are chosen, the tabs look like something to press: only one of them can be seen at work.
    box.dataset.parts = w.rows.some((r) => r.sliders) ? '1' : '0';
    const [tabs, options, acts] = [group('tabs', w.name), group('options', ''), group('acts', w.name)];
    let row = w.rows[0];
    const paint = () => {
      const now = w.now();
      [...tabs.children].forEach((b, i) => {
        if (!w.rows[i].go) b.setAttribute('aria-pressed', String(w.rows[i] === row));
        (b as HTMLButtonElement).disabled = w.idle(w.rows[i].key);
      });
      if (!mixing && !row.sliders) [...options.children].forEach((b, i) => b.setAttribute('aria-pressed', String(row.options[i].id === now[row.key])));
    };
    let mixing = false;
    const turn = (to: Wardrobe['rows'][number], ready = false) => {
      row = to;
      w.open?.(row.key);
      options.setAttribute('aria-label', row.name);
      mixing = !!row.mix && !!w.mixer && !ready && w.now()[row.key] === row.mix.id;
      if (row.sliders) options.replaceChildren(shaper(row.pads ?? [], row.sliders));
      else if (mixing) options.replaceChildren(mixer(row.mix!, w.mixer!, button(w.mixer!.back, () => {
        turn(row, true);
        options.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
      })));
      else options.replaceChildren(...row.options.map((o) => {
        const own = o.id === row.mix?.id;
        const b = button(o.name, () => {
          w.pick(row.key, o.id);
          if (own) {
            turn(row);
            options.querySelector<HTMLElement>('input')?.focus({ preventScroll: true });
          } else paint();
        }, own ? 'own' : '');
        if (o.tint) {
          b.classList.add('tint');
          b.style.setProperty('--tint', o.tint);
        }
        return b;
      }));
      paint();
      document.body.style.setProperty('--panel', `${this.covered}px`);
      options.scrollLeft = 0;
      options.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
    };
    this.turnTo = (key) => {
      const to = w.rows.find((r) => r.key === key && !r.go);
      if (to && to !== row) turn(to);
    };
    tabs.append(...w.rows.map((r) => button(r.name, r.go ?? (() => turn(r)), r.go ? 'door' : '')));
    acts.append(...w.acts.map(([name, fn]) => button(name, () => {
      fn();
      if (w.idle(row.key)) turn(w.rows[0]);
      // What was mixed may have been laid aside, or the other way round.
      else if (mixing || row.sliders) turn(row);
      paint();
    })), button(w.done[0], w.done[1], 'done'));
    // One panel may lead to another: the keys stay in it.
    const inside = box.contains(document.activeElement);
    box.replaceChildren(tabs, options, acts);
    turn(row);
    if (inside) tabs.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
  }
  /** Opens another row of what is on the screen, as its tab would. */
  turnTo: ((key: string) => void) | null = null;
  /** Pixels of the lower edge of the picture that are covered by it. */
  get covered() {
    return this.dressBox.hidden ? 0 : window.innerHeight - this.dressBox.offsetTop;
  }

  /** Something was cut off on the way: say what, and offer to open the page again. */
  broken(why: string) {
    delete document.body.dataset.walking;
    this.quiet(false);
    this.label(null);
    this.hint(null);
    this.skippable(false);
    this.offerSeal(false);
    this.ask(null);
    this.deck(null);
    this.cry(null);
    this.clock(null);
    this.wardrobe(null);
    this.sayBox.dataset.on = '0';
    this.veil.removeAttribute('inert');
    $('.doors small').textContent = why;
    this.ready(false);
    $('#start').textContent = this.text.reopen;
  }
}

/** Sliders that start in the middle, and find it again. */
function shaper(pads: Pad[], all: Slider[]) {
  const box = Object.assign(document.createElement('div'), { className: 'mixer shaper' });
  const [squares, bars] = ['pads', 'bars'].map((className) => Object.assign(document.createElement('div'), { className }));
  squares.append(...pads.map(square));
  if (pads.length) box.append(squares);
  if (all.length) box.append(bars);
  bars.append(...all.map((s) => {
    const q = Object.assign(document.createElement('input'), { type: 'range', min: '-100', max: '100', step: '1', value: String(s.now()) });
    let held = false;
    q.addEventListener('pointerdown', () => (held = true));
    q.addEventListener('input', () => {
      // Under a finger the middle holds on a little; the keys go through it step by step.
      if (held && Math.abs(Number(q.value)) < 6) q.value = '0';
      s.set(Number(q.value));
    });
    q.addEventListener('change', () => {
      held = false;
      s.done();
    });
    const label = Object.assign(document.createElement('label'), { textContent: s.name });
    label.append(q);
    return label;
  }));
  box.addEventListener('keydown', (e) => e.target instanceof HTMLInputElement && e.key !== 'Escape' && e.stopPropagation());
  return box;
}

/** A point on a square. For the keys, and for whoever cannot see it, it is two sliders one after the other. */
function square(p: Pad) {
  const box = Object.assign(document.createElement('div'), { className: 'pad' });
  const field = Object.assign(document.createElement('div'), { className: 'field' });
  const dot = document.createElement('i');
  const paint = () => {
    dot.style.left = `${50 + p.x.now() / 2}%`;
    dot.style.top = `${50 - p.y.now() / 2}%`;
  };
  const inputs = [p.x, p.y].map((s) => {
    const q = Object.assign(document.createElement('input'), { type: 'range', min: '-100', max: '100', step: '1', value: String(s.now()), className: 'unseen' });
    q.setAttribute('aria-label', `${p.name} ${s.name}`);
    q.addEventListener('input', () => {
      s.set(Number(q.value));
      paint();
    });
    q.addEventListener('change', () => s.done());
    return q;
  });
  const put = (e: PointerEvent) => {
    const r = field.getBoundingClientRect();
    const to = (v: number) => {
      const n = Math.max(-100, Math.min(100, Math.round(v * 100)));
      return Math.abs(n) < 7 ? 0 : n;
    };
    // The point stays under the finger; its middle can reach the edge.
    const at = [to(((e.clientX - r.left) / r.width) * 2 - 1), to(1 - ((e.clientY - r.top) / r.height) * 2)];
    [p.x, p.y].forEach((s, i) => {
      if (s.now() !== at[i]) s.set(at[i]);
      inputs[i].value = String(at[i]);
    });
    paint();
  };
  let held = false;
  field.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    held = true;
    field.setPointerCapture(e.pointerId);
    put(e);
  });
  field.addEventListener('pointermove', (e) => held && put(e));
  for (const end of ['pointerup', 'pointercancel'] as const) field.addEventListener(end, () => {
    if (held) p.x.done();
    held = false;
  });
  field.append(dot, ...inputs);
  const words = document.createElement('div');
  words.setAttribute('aria-hidden', 'true');
  const line = (tag: string, text: string, className = '') => Object.assign(document.createElement(tag), { textContent: text, className });
  words.append(line('b', p.name), line('span', p.x.name, 'across'), line('span', p.y.name, 'upwards'));
  box.append(field, words);
  paint();
  return box;
}

/** Three sliders and the colour itself, which opens whatever the device has for choosing one. */
function mixer(mix: Mix, t: Mixer, back: HTMLElement) {
  const box = Object.assign(document.createElement('div'), { className: 'mixer' });
  let [h, s, v] = hsv(mix.now());
  const swatch = Object.assign(document.createElement('input'), { type: 'color', title: t.pick });
  swatch.setAttribute('aria-label', t.pick);
  const show = () => {
    const hex = rgb(h, s, v);
    swatch.value = hex;
    const ramp = (n: number, f: (q: number) => string) => `linear-gradient(90deg, ${Array.from({ length: n }, (_, i) => f(i / (n - 1))).join(', ')})`;
    [ramp(7, (q) => rgb(q * 360, 0.35 + 0.65 * s, 0.45 + 0.55 * v)), ramp(3, (q) => rgb(h, q, v)), ramp(3, (q) => rgb(h, s, q))].forEach((g, i) => sliders[i].style.setProperty('--ramp', g));
    [h, s * 100, v * 100].forEach((q, i) => (sliders[i].value = String(Math.round(q))));
    return hex;
  };
  const sliders = ([[t.hue, 359], [t.depth, 100], [t.light, 100]] as const).map(([name, most], i) => {
    const q = Object.assign(document.createElement('input'), { type: 'range', min: '0', max: String(most), step: '1' });
    q.addEventListener('input', () => {
      const to = Number(q.value);
      if (i === 0) h = to;
      else if (i === 1) s = to / 100;
      else v = to / 100;
      mix.set(show());
    });
    q.addEventListener('change', () => mix.done());
    const label = Object.assign(document.createElement('label'), { textContent: name });
    label.append(q);
    box.append(label);
    return q;
  });
  swatch.addEventListener('input', () => {
    [h, s, v] = hsv(swatch.value, h, s);
    mix.set(show());
  });
  swatch.addEventListener('change', () => mix.done());
  // Here the arrows move a slider and nobody walks.
  box.addEventListener('keydown', (e) => e.target instanceof HTMLInputElement && e.key !== 'Escape' && e.stopPropagation());
  box.append(swatch, back);
  show();
  return box;
}
/** Hue in degrees, the others from 0 to 1. Greys have no hue of their own and keep the one there was. */
function hsv(hex: string, h = 0, s = 0): [number, number, number] {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [v, low] = [Math.max(...c), Math.min(...c)];
  const d = v - low;
  if (!v) return [h, s, 0];
  if (!d) return [h, 0, v];
  const k = c.indexOf(v);
  return [(60 * (k * 2 + (c[(k + 1) % 3] - c[(k + 2) % 3]) / d) + 360) % 360, d / v, v];
}
function rgb(h: number, s: number, v: number) {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return Math.round(255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1)))).toString(16).padStart(2, '0');
  };
  return `#${f(5)}${f(3)}${f(1)}`;
}
