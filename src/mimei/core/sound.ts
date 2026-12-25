import type { Vector3 } from 'three';

/**
 * Everything audible. Files are fetched when first needed and played through
 * three buses into a limiter; the echo of the world is one shared reverb whose
 * amount is a property the visitor gives back.
 */
export type Bus = 'sfx' | 'voice' | 'music';

export interface PlayOptions {
  gain?: number;
  rate?: number;
  /** World position; omitted sounds play in the middle of the head. */
  at?: { x: number; y: number; z: number };
  /** Distance at which it is half as loud. */
  reach?: number;
  when?: number;
  echo?: number;
  bus?: Bus;
  loop?: boolean;
  attack?: number;
  reverse?: boolean;
  offset?: number;
  length?: number;
}

export interface Playing {
  level(gain: number, seconds?: number): void;
  rate(rate: number, seconds?: number): void;
  move(at: { x: number; y: number; z: number }, reach?: number): void;
  stop(seconds?: number): void;
  readonly ended: Promise<void>;
}

/** Sampled instruments: MIDI note of each recorded sample. */
const INSTRUMENTS: Record<string, number[]> = {
  pluck: [50, 62, 74],
  bell: [62, 74, 86],
  glass: [69, 81],
  plate: [50, 62, 74],
};

/**
 * Exact lengths of the endless recordings in seconds. Encoders add silence of
 * their own, so the length of a file cannot be trusted; every one of these
 * carries a quarter of a second of its other end on both sides instead.
 */
export const LOOPS: Record<string, number> = {
  sand: 6, turn: 5, stream: 8, grow: 9, leaves: 12,
  air: 38, sea: 46, birds: 38,
  part1: 48, part2: 56, part3: 60, part4: 64, part5: 52, part6: 44,
  dawn: 19196 / 300, deep: 72, under: 24, race: 1280 / 21, words: 800 / 11, climb: 200 / 3, dream: 96, romp: 96,
  battle1: 46.449, battle2: 56.471, pant: 3.916,
};
const LAP = 0.25;

const nothing: Playing = { level() {}, rate() {}, move() {}, stop() {}, ended: Promise.resolve() };

export class Sound {
  ctx: AudioContext | null = null;
  private buses = {} as Record<Bus, GainNode>;
  private master!: GainNode;
  private echoIn!: GainNode;
  private echoOut!: GainNode;
  private domeIn!: GainNode;
  private domeOut!: GainNode;
  private files = new Map<string, Promise<AudioBuffer | null>>();
  private ready = new Map<string, AudioBuffer>();
  private flipped = new Map<string, AudioBuffer>();
  private ear = { x: 0, y: 0, z: 0, c: 1, s: 0 };
  private volume = 0.9;
  voices = 0;
  /** How much the world answers, 0..1. */
  echo = 0;

  constructor(private base = '/mimei/audio/') {}

  get live() {
    return !!this.ctx && this.ctx.state === 'running';
  }
  get now() {
    return this.ctx?.currentTime ?? 0;
  }

  /** Must be called from a user gesture. */
  start(volume: number) {
    this.volume = volume;
    if (this.ctx) return;
    // The way in says that there is sound, so it plays like a film does, even on a phone set to silent.
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'playback';
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor({ latencyHint: 'interactive' });
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = volume;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -9;
    limiter.knee.value = 8;
    limiter.ratio.value = 10;
    limiter.attack.value = 0.004;
    limiter.release.value = 0.22;
    // Browsers add make-up gain to a compressor; take most of it back.
    const out = ctx.createGain();
    out.gain.value = 0.84;
    this.master.connect(limiter).connect(out).connect(ctx.destination);
    for (const b of ['sfx', 'voice', 'music'] as Bus[]) {
      this.buses[b] = ctx.createGain();
      this.buses[b].connect(this.master);
    }
    const room = (seconds: number, bright: number, seed: number) => {
      const into = ctx.createGain();
      const c = ctx.createConvolver();
      c.buffer = impulse(ctx, seconds, bright, seed);
      const out = ctx.createGain();
      into.connect(c).connect(out).connect(this.master);
      return [into, out] as const;
    };
    [this.echoIn, this.echoOut] = room(3.4, 0.5, 3);
    [this.domeIn, this.domeOut] = room(6.8, 0.62, 11);
    this.echoOut.gain.value = 0;
    this.domeOut.gain.value = 0;
    // A call or another app may take the sound away; coming back or the next touch returns it.
    const wake = () => {
      if (!document.hidden && ctx.state !== 'running') ctx.resume().catch(() => {});
    };
    wake();
    document.addEventListener('visibilitychange', () => (document.hidden ? void ctx.suspend().catch(() => {}) : wake()));
    for (const e of ['pointerup', 'keydown']) addEventListener(e, wake);
  }

  setVolume(v: number) {
    this.volume = v;
    if (this.ctx) this.master.gain.setTargetAtTime(v, this.now, 0.05);
  }
  get level() {
    return this.volume;
  }

  /** Open air answers through `echo`; the dome has a voice of its own. */
  room(dome: number) {
    if (!this.ctx) return;
    this.echoOut.gain.setTargetAtTime(this.echo * (1 - dome * 0.7) * 0.85, this.now, 0.4);
    this.domeOut.gain.setTargetAtTime(dome * (0.35 + 0.65 * this.echo) * 1.1, this.now, 0.4);
  }

  duck(bus: Bus, gain: number, seconds = 1.2) {
    if (this.ctx) this.buses[bus].gain.setTargetAtTime(gain, this.now, seconds / 3);
  }

  /** Look at the music while it sounds: loudness by pitch, 0 to 255, from low to high. */
  scope() {
    const { ctx } = this;
    if (!ctx) return null;
    const ear = ctx.createAnalyser();
    ear.fftSize = 2048;
    ear.smoothingTimeConstant = 0.6;
    ear.minDecibels = -88;
    ear.maxDecibels = -26;
    this.buses.music.connect(ear);
    const levels = new Uint8Array(ear.frequencyBinCount);
    return {
      /** Width of one step in hertz. */
      step: ctx.sampleRate / ear.fftSize,
      read() {
        ear.getByteFrequencyData(levels);
        return levels;
      },
      close: () => this.buses.music.disconnect(ear),
    };
  }

  listen(p: Vector3, yaw: number) {
    this.ear = { x: p.x, y: p.y, z: p.z, c: Math.cos(yaw), s: Math.sin(yaw) };
  }

  load(name: string) {
    let f = this.files.get(name);
    if (!f) {
      f = (async () => {
        try {
          const r = await fetch(`${this.base}${name}.m4a`);
          if (!r.ok) throw new Error(`${r.status}`);
          const buffer = await this.ctx!.decodeAudioData(await r.arrayBuffer());
          if (LOOPS[name]) close(buffer, LOOPS[name]);
          this.ready.set(name, buffer);
          return buffer;
        } catch {
          // Perhaps only the connection: whoever needs it later may ask again.
          setTimeout(() => this.files.delete(name), 4000);
          return null;
        }
      })();
      this.files.set(name, f);
    }
    return f;
  }
  preload(...names: string[]) {
    if (this.ctx) for (const n of names) void this.load(n);
  }
  has(name: string) {
    return this.ready.has(name);
  }
  buffer(name: string) {
    return this.ready.get(name) ?? null;
  }

  private place(at: PlayOptions['at'], reach: number): [number, number] {
    if (!at) return [1, 0];
    const dx = at.x - this.ear.x;
    const dy = at.y - this.ear.y;
    const dz = at.z - this.ear.z;
    const d = Math.hypot(dx, dy, dz);
    const gain = 1 / (1 + (d / reach) ** 2);
    // Right-hand component of the direction, softened close to the head.
    const right = (dx * this.ear.c - dz * this.ear.s) / (d + 1.6);
    return [gain, Math.max(-0.85, Math.min(0.85, right))];
  }

  /** Start a sound now if it is loaded; otherwise fetch it for the next time. */
  play(name: string, o: PlayOptions = {}): Playing {
    const ctx = this.ctx;
    if (!ctx) return nothing;
    const buffer = this.ready.get(name);
    if (!buffer) {
      void this.load(name);
      return nothing;
    }
    return this.start1(o.reverse ? this.reversed(name, buffer) : buffer, o, o.loop ? LOOPS[name] : 0);
  }

  /** Like play(), but waits for the file. */
  async cue(name: string, o: PlayOptions = {}): Promise<Playing> {
    const b = await this.load(name);
    return b ? this.start1(b, o) : nothing;
  }

  private reversed(name: string, b: AudioBuffer) {
    let r = this.flipped.get(name);
    if (!r) {
      r = this.ctx!.createBuffer(b.numberOfChannels, b.length, b.sampleRate);
      for (let c = 0; c < b.numberOfChannels; c++) r.copyToChannel(Float32Array.from(b.getChannelData(c)).reverse(), c);
      this.flipped.set(name, r);
    }
    return r;
  }

  /** Let go of recordings that will not be heard again. */
  forget(...names: string[]) {
    for (const n of names) {
      this.files.delete(n);
      this.ready.delete(n);
    }
  }

  private start1(buffer: AudioBuffer, o: PlayOptions, round = 0): Playing {
    const ctx = this.ctx!;
    if (this.voices > 56 && !o.loop) return nothing;
    const bus = o.bus ?? 'sfx';
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = o.rate ?? 1;
    if (o.loop) {
      src.loop = true;
      if (round) {
        src.loopStart = LAP;
        src.loopEnd = LAP + round;
      }
    }
    const level = ctx.createGain();
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    const reach = o.reach ?? 7;
    const [near, side] = this.place(o.at, reach);
    let gain = o.gain ?? 1;
    let distance = near;
    const t0 = Math.max(ctx.currentTime, o.when ?? 0);
    const attack = o.attack ?? 0;
    if (attack > 0) {
      level.gain.setValueAtTime(0, t0);
      level.gain.linearRampToValueAtTime(gain * distance, t0 + attack);
    } else level.gain.value = gain * distance;
    if (pan) {
      pan.pan.value = side;
      src.connect(level).connect(pan).connect(this.buses[bus]);
    } else src.connect(level).connect(this.buses[bus]);
    const wet = o.echo ?? (bus === 'music' ? 0 : 1);
    if (wet > 0) {
      const send = ctx.createGain();
      // Far sounds are mostly echo.
      send.gain.value = wet * (o.at ? Math.min(3, 1 / Math.sqrt(near)) : 1) * 0.8;
      level.connect(send);
      send.connect(this.echoIn);
      send.connect(this.domeIn);
    }
    src.start(t0, (o.offset ?? 0) + (round ? LAP : 0), o.length);
    this.voices++;
    let finished: () => void;
    const ended = new Promise<void>((ok) => (finished = ok));
    src.onended = () => {
      this.voices--;
      level.disconnect();
      finished();
    };
    const set = (seconds: number) => level.gain.setTargetAtTime(gain * distance, ctx.currentTime, Math.max(0.01, seconds / 3));
    return {
      ended,
      level(g, seconds = 0.2) {
        gain = g;
        set(seconds);
      },
      rate(r, seconds = 0.05) {
        src.playbackRate.setTargetAtTime(r, ctx.currentTime, Math.max(0.005, seconds / 3));
      },
      move: (at, r = reach) => {
        const [n, p] = this.place(at, r);
        distance = n;
        set(0.15);
        if (pan) pan.pan.setTargetAtTime(p, ctx.currentTime, 0.05);
      },
      stop(seconds = 0.05) {
        level.gain.cancelScheduledValues(ctx.currentTime);
        level.gain.setTargetAtTime(0, ctx.currentTime, Math.max(0.005, seconds / 4));
        try {
          src.stop(ctx.currentTime + seconds + 0.05);
        } catch {
          // Already over.
        }
      },
    };
  }

  /** A held tone built from partials, for things that are bowed rather than struck. */
  drone(partials: [ratio: number, gain: number][], echo = 1): Drone {
    const ctx = this.ctx;
    if (!ctx) return { tone() {}, level() {} };
    const out = ctx.createGain();
    out.gain.value = 0;
    const soft = ctx.createBiquadFilter();
    soft.type = 'lowpass';
    soft.frequency.value = 2600;
    out.connect(soft).connect(this.buses.sfx);
    const send = ctx.createGain();
    send.gain.value = echo;
    soft.connect(send);
    send.connect(this.echoIn);
    send.connect(this.domeIn);
    const voices = partials.flatMap(([ratio, gain], i) => [-1, 1].map((side) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      o.detune.value = side * (2.2 + i * 1.3);
      g.gain.value = gain * 0.5;
      if (p) {
        p.pan.value = side * 0.45;
        o.connect(g).connect(p).connect(out);
      } else o.connect(g).connect(out);
      o.start();
      return { o, ratio };
    }));
    return {
      tone: (hz, seconds = 0.12) => {
        for (const v of voices) v.o.frequency.setTargetAtTime(hz * v.ratio, ctx.currentTime, seconds / 3);
        soft.frequency.setTargetAtTime(Math.min(5200, 900 + hz * 3.2), ctx.currentTime, seconds / 3);
      },
      level: (gain, seconds = 0.25) => out.gain.setTargetAtTime(gain, ctx.currentTime, seconds / 3),
    };
  }

  /** Play a note on a sampled instrument, from the nearest recorded pitch. */
  note(instrument: keyof typeof INSTRUMENTS | string, midi: number, o: PlayOptions = {}) {
    const keys = INSTRUMENTS[instrument];
    if (!keys) return nothing;
    let best = keys[0];
    for (const k of keys) if (Math.abs(k - midi) < Math.abs(best - midi)) best = k;
    return this.play(`${instrument}${best}`, { ...o, rate: 2 ** ((midi - best) / 12) * (o.rate ?? 1) });
  }
  preloadInstrument(...names: string[]) {
    for (const n of names) for (const k of INSTRUMENTS[n]) this.preload(`${n}${k}`);
  }
}

export interface Drone {
  tone(hz: number, seconds?: number): void;
  level(gain: number, seconds?: number): void;
}

/** Lead the end of a loop into what comes before its beginning, so that the seam cannot be heard. */
function close(b: AudioBuffer, round: number) {
  const a = Math.round(LAP * b.sampleRate);
  const z = a + Math.round(round * b.sampleRate);
  const n = Math.min(2400, a);
  for (let c = 0; c < b.numberOfChannels; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < n; i++) d[z - n + i] += (d[a - n + i] - d[z - n + i]) * (i / n);
  }
}

/** Stereo tail of decaying noise whose high notes die first. */
function impulse(ctx: BaseAudioContext, seconds: number, bright: number, seed: number) {
  const rate = ctx.sampleRate;
  const n = Math.floor(seconds * rate);
  const b = ctx.createBuffer(2, n, rate);
  let s = seed * 7919;
  const rnd = () => {
    s = (Math.imul(s, 1664525) + 1013904223) | 0;
    return s / 2147483648;
  };
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    let low = 0;
    let mid = 0;
    let energy = 0;
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      const w = rnd();
      // Two one-pole filters that close as the tail grows older.
      const k1 = bright * Math.exp(-t * 1.1) + 0.02;
      low += (w - low) * k1;
      mid += (low - mid) * 0.35;
      const swell = 1 - Math.exp(-t * 38);
      const v = (low * 0.65 + mid * 0.6) * swell * Math.exp((-6.9 * t) / seconds) * Math.min(1, (n - i) / 2000);
      d[i] = v;
      energy += v * v;
    }
    const g = 1 / Math.sqrt(energy);
    for (let i = 0; i < n; i++) d[i] *= g;
  }
  return b;
}
