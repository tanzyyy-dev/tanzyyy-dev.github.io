/**
 * Keyboard, mouse and touch, reduced to: walk, run, jump, look, zoom, tap, and a
 * press that a work may claim. On touch screens the lower left corner is a
 * floating walking stick, which runs when it is pulled beyond its ring; every
 * other finger looks around or handles the work.
 */
export interface Press {
  x: number;
  y: number;
  /** Movement since the previous frame, in units of screen height. */
  dx: number;
  dy: number;
}

const MOVE_KEYS: Record<string, [number, number]> = {
  KeyW: [0, 1], ArrowUp: [0, 1], KeyS: [0, -1], ArrowDown: [0, -1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};
/** The keyboard's way of touching a work. */
const HAND = new Set(['KeyE', 'Enter']);
/** Pixels to a full walk, and to where running begins and ends. */
const REACH = 52;
const FAR = [84, 70];

export class Input {
  /** Strafe and forward, each -1..1. */
  move = { x: 0, y: 0 };
  run = false;
  lookX = 0;
  lookY = 0;
  zoom = 0;
  /** Last pointer position in normalised device coordinates. */
  pointer = { x: 0, y: 0, active: false };
  held: Press | null = null;
  touch = false;
  /** E or Enter is held: the keyboard's way of touching a work. */
  action = false;
  /** Whatever asked for the jump is still held. */
  rising = false;
  enabled = false;
  /** While a scene plays, every touch is a tap: nobody walks. */
  watching = false;
  lastInput = 0;
  stick: { id: number; x0: number; y0: number; x: number; y: number; far: boolean } | null = null;
  /**
   * Ask whether a press at (x, y) belongs to the work in front of the visitor.
   * `corner` says that the finger would otherwise start the walking stick.
   */
  claims: (x: number, y: number, corner: boolean) => boolean = () => false;
  /** A short touch; `twice` when it follows another one at the same place. */
  onTap: (x: number, y: number, twice: boolean) => void = () => {};
  onJump: () => void = () => {};
  /** While set, every press outside the walking corner goes here at once. */
  strike: ((x: number, y: number) => void) | null = null;
  onKey: (code: string) => void = () => {};
  onStick: (s: Input['stick']) => void = () => {};
  /** A finger instead of a mouse. */
  onTouch: () => void = () => {};
  private keys = new Set<string>();
  private shift = false;
  private lastTap = { x: 0, y: 0, t: -1e9 };
  private fingers = new Map<number, { x: number; y: number; x0: number; y0: number; t: number; work: boolean; moved: boolean }>();

  constructor(private el: HTMLElement) {
    addEventListener('keydown', (e) => {
      if (!this.enabled || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof HTMLElement && e.target.closest('dialog, input, button, a') && !MOVE_KEYS[e.code]) return;
      this.lastInput = performance.now();
      if (MOVE_KEYS[e.code]) {
        e.preventDefault();
        this.keys.add(e.code);
      }
      if (e.key === 'Shift') this.shift = true;
      if (HAND.has(e.code)) {
        e.preventDefault();
        // A key that stays down does not touch anew what has come up in the meantime.
        if (!e.repeat) this.action = true;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) this.leap();
      }
      if (!e.repeat) this.onKey(e.code);
    });
    addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      if (HAND.has(e.code)) this.action = false;
      if (e.code === 'Space') this.rising = false;
      if (e.key === 'Shift') this.shift = false;
    });
    addEventListener('blur', () => this.release());
    document.addEventListener('visibilitychange', () => this.release());

    el.addEventListener('pointerdown', (e) => this.down(e));
    addEventListener('pointermove', (e) => this.moved(e));
    addEventListener('pointerup', (e) => this.up(e, false));
    addEventListener('pointercancel', (e) => this.up(e, true));
    el.addEventListener('wheel', (e) => {
      if (!this.enabled) return;
      e.preventDefault();
      this.zoom += Math.sign(e.deltaY) * Math.min(1, Math.abs(e.deltaY) / 80);
    }, { passive: false });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    // Safari still zooms on a double tap or pinch without this.
    el.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
  }

  /** Jump, from the keyboard or from the button; `rising` stays on until it is let go. */
  leap() {
    if (!this.enabled) return;
    this.lastInput = performance.now();
    this.rising = true;
    this.onJump();
  }

  /** A finger or the mouse button is down, other than for walking. */
  get pressing() {
    return this.fingers.size > 0;
  }

  release() {
    this.keys.clear();
    this.fingers.clear();
    this.run = this.shift = false;
    this.action = this.rising = false;
    this.held = null;
    this.stick = null;
    this.onStick(null);
  }

  private ndc(x: number, y: number): [number, number] {
    const r = this.el.getBoundingClientRect();
    return [((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2];
  }

  private down(e: PointerEvent) {
    if (!this.enabled) return;
    this.lastInput = performance.now();
    this.touch = e.pointerType !== 'mouse';
    if (this.touch) this.onTouch();
    const [x, y] = this.ndc(e.clientX, e.clientY);
    const corner = this.touch && !this.stick && !this.watching && x < -0.1 && y < -0.12;
    // The lowest quarter always walks, whatever is drawn there.
    const free = !(corner && y < -0.5) && ![...this.fingers.values()].some((f) => f.work);
    const work = e.button === 0 && free && this.claims(x, y, corner);
    if (corner && !work) {
      this.stick = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: 0, y: 0, far: false };
      this.onStick(this.stick);
      return;
    }
    this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now(), work, moved: false });
    this.pointer = { x, y, active: true };
    if (work) this.held = { x, y, dx: 0, dy: 0 };
    if (e.button === 0 && !this.watching) this.strike?.(x, y);
  }

  private moved(e: PointerEvent) {
    if (!this.enabled) return;
    if (this.stick?.id === e.pointerId) {
      const dx = e.clientX - this.stick.x0;
      const dy = e.clientY - this.stick.y0;
      const l = Math.hypot(dx, dy);
      const k = Math.min(1, l / REACH) / (l || 1);
      this.stick.x = dx * k;
      this.stick.y = -dy * k;
      this.stick.far = l > FAR[this.stick.far ? 1 : 0];
      this.lastInput = performance.now();
      this.onStick(this.stick);
      return;
    }
    const [x, y] = this.ndc(e.clientX, e.clientY);
    if (e.pointerType === 'mouse' || this.fingers.has(e.pointerId)) this.pointer = { x, y, active: true };
    const f = this.fingers.get(e.pointerId);
    if (!f) return;
    this.lastInput = performance.now();
    const h = this.el.clientHeight || 1;
    const dx = (e.clientX - f.x) / h;
    const dy = (e.clientY - f.y) / h;
    const looking = [...this.fingers.values()].filter((g) => !g.work);
    if (f.work && this.held) {
      this.held.x = x;
      this.held.y = y;
      this.held.dx += dx;
      this.held.dy += dy;
    } else if (looking.length === 2) {
      const other = looking.find((g) => g !== f)!;
      const before = Math.hypot(f.x - other.x, f.y - other.y);
      const after = Math.hypot(e.clientX - other.x, e.clientY - other.y);
      this.zoom -= ((after - before) / h) * 9;
    } else {
      this.lookX += dx;
      this.lookY += dy;
    }
    f.x = e.clientX;
    f.y = e.clientY;
    if (Math.hypot(f.x - f.x0, f.y - f.y0) > 9) f.moved = true;
  }

  private up(e: PointerEvent, cancelled: boolean) {
    if (this.stick?.id === e.pointerId) {
      this.stick = null;
      this.onStick(null);
      return;
    }
    const f = this.fingers.get(e.pointerId);
    this.fingers.delete(e.pointerId);
    if (!f) return;
    if (f.work) this.held = null;
    else if (!cancelled && this.enabled && !f.moved && performance.now() - f.t < 380) {
      const [x, y] = this.ndc(e.clientX, e.clientY);
      const l = this.lastTap;
      const now = performance.now();
      const twice = now - l.t < 420 && Math.hypot(e.clientX - l.x, e.clientY - l.y) < 44;
      this.lastTap = { x: e.clientX, y: e.clientY, t: twice ? -1e9 : now };
      this.onTap(x, y, twice);
    }
  }

  /** Read walking intent; call once per frame. */
  sample() {
    let x = 0;
    let y = 0;
    for (const k of this.keys) {
      x += MOVE_KEYS[k][0];
      y += MOVE_KEYS[k][1];
    }
    const l = Math.hypot(x, y);
    if (l > 1) {
      x /= l;
      y /= l;
    }
    if (this.stick) {
      x = this.stick.x;
      y = this.stick.y;
    }
    this.move.x = x;
    this.move.y = y;
    this.run = this.shift || !!this.stick?.far;
    if (x || y) this.lastInput = performance.now();
  }

  /** Forget per-frame deltas; call at the end of the frame. */
  flush() {
    this.lookX = this.lookY = this.zoom = 0;
    if (this.held) this.held.dx = this.held.dy = 0;
  }
}
