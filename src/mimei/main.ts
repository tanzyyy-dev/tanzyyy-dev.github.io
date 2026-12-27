import { Vector3 } from 'three';
import { apple, device, handheld, tablet } from './core/device';
import { Director } from './core/director';
import { qualityOf, share } from './core/engine';
import { asked, commonFor, endingOf, gpu, levelOf, off, settle } from './core/gpu';
import { Score } from './core/score';
import { Sound } from './core/sound';
import { Watch } from './core/watch';
import { shared } from './core/shared';
import { again, blank, debugging, dressing, evening, forget, load, loadSettings, store, storeSettings } from './core/state';
import { Stage } from './stage';
import { lightmap } from './world/lightmap';
import { createInscriptions } from './world/script';
import { text, type Lang } from './ui/text';
import { Ui } from './ui/ui';
import { Ato } from './works/ato';
import { Hibiki } from './works/hibiki';
import { Irodori } from './works/irodori';
import { Koto } from './works/koto';
import { Moe } from './works/moe';
import { Nagare } from './works/nagare';
import { Toki } from './works/toki';

const lang = (document.body.dataset.lang as Lang) ?? 'ja';
const t = text[lang];
const settings = loadSettings();
const saved = again ? evening(load()) : load();
const canvas = document.querySelector<HTMLCanvasElement>('#world')!;
let stage: Stage | null = null;
let broken = false;
/** Everything that is drawn is written down, while a fault is looked for. */
let trail: import('./debug/follow').Trail | null = null;

const dev = device();
const wish = asked(location.search);
const common = commonFor(wish);
const watch = new Watch((() => {
  try {
    const { localStorage: kept } = window;
    // Looking for a fault leaves no marks on what other visits go by.
    const own = (k: string) => `debug:${k}`;
    return debugging ? { getItem: (k: string) => kept.getItem(own(k)), setItem: (k: string, v: string) => kept.setItem(own(k), v), removeItem: (k: string) => kept.removeItem(own(k)) } : kept;
  } catch {
    return null;
  }
})(), document.body.dataset.build, apple(dev));
// It happened on tablets only, but there on every one that was seen.
watch.doubt = !common && apple(dev) && tablet(dev);
const level = levelOf(dev, watch.careful, wish.level, common);
// Before anything is built: every shader and every picture depends on it.
settle(level, wish);
const ending = () => endingOf(dev, gpu, {
  high: settings.quality === 'high', careful: watch.careful, fell: watch.finales, wish: wish.finale ?? (common ? null : watch.wish), common, sure: watch.trusts('face') && watch.trusts('birds'),
});

const ui = new Ui(t, {
  start: (fresh) => (broken ? location.reload() : void begin(fresh)),
  travel: (k) => void stage?.travel(k),
  restart: startOver,
  volume(v) {
    settings.volume = v;
    storeSettings(settings);
    stage?.sound.setVolume(v);
  },
  calm(on) {
    settings.calm = on;
    storeSettings(settings);
  },
  quality(q) {
    settings.quality = q;
    storeSettings(settings);
    watch.chosen();
    applyQuality();
  },
  menu(open) {
    if (stage) stage.input.enabled = !open && stage.walking;
    if (open && stage) {
      stage.input.release();
      stage.persist();
      ui.save = stage.save;
      ui.position = stage.arena ? [stage.arena.home[0], stage.arena.home[1]] : [stage.player.x, stage.player.z];
    }
  },
  jump(down) {
    if (down) stage?.input.leap();
    else if (stage) stage.input.rising = false;
  },
  report,
  ending: (way) => (watch.wish = way),
  // A page of its own, on which nothing else is going on.
  trial: () => {
    watch.agree();
    location.assign(`${location.pathname}?trial#morning`);
  },
  leave(href) {
    stage?.persist();
    watch.left();
    if (!stage) {
      location.href = href;
      return;
    }
    const { engine, director } = stage;
    // Wash out to the paper white of the portfolio.
    engine.fadeColor.set(0.941, 0.937, 0.922);
    stage.sound.setVolume(0);
    ui.quiet(true);
    const go = () => (location.href = href);
    void director.to(settings.calm ? 0.2 : 0.9, (v) => (engine.fade = 1 - v)).then(go);
    // The way out must work even if the picture has stopped.
    setTimeout(go, 1600);
  },
}, settings);
ui.save = saved;
if (saved) ui.greet(saved);

/** Back to the first shore: everything is built anew, so nothing of the old visit can remain. */
async function startOver() {
  if (stage) {
    stage.walking = false;
    await Promise.race([stage.fade(0, 0.6), new Promise((r) => setTimeout(r, 1200))]);
  }
  forget();
  watch.left();
  if (again) history.replaceState(null, '', location.pathname);
  location.reload();
}

const quality = qualityOf(level);
const best = { ...quality };
function applyQuality() {
  if (!stage) return;
  const q = stage.engine.quality;
  q.megapixels = best.megapixels * share(settings.quality, level, common);
  stage.engine.scale = 1;
  resize();
}
function resize() {
  stage?.engine.resize(canvas.clientWidth || innerWidth, canvas.clientHeight || innerHeight);
}

/** What has happened, for whoever looks for a fault. */
function report() {
  const time = (at: number) => new Date(at).toLocaleString();
  const { width, height } = screen;
  if (stage && !broken) watch.facts(stage.engine.facts());
  const visit = (l: typeof watch.log) => [
    `build ${l.build}  ${time(l.from)}${l.lost ? '  CONTEXT LOST' : ''}`,
    ...Object.entries(l.facts).map(([k, v]) => `${k}: ${v}`),
    `steps: ${l.steps.map(([name, ms]) => `${name} ${(ms / 1000).toFixed(1)}s`).join(' > ')}`,
  ];
  return [
    `build: ${watch.log.build}`,
    `device: ${apple(dev) ? 'apple handheld' : handheld(dev) ? 'handheld' : 'computer'}, fingers ${dev.fingers}, coarse ${dev.coarse}, screen ${width}x${height} @${devicePixelRatio}`,
    `agent: ${dev.agent}`,
    `level: ${level}, wish ${settings.quality}, up to ${(best.megapixels * share(settings.quality, level, common)).toFixed(2)} MP, ratio ${best.maxRatio}`,
    `gpu: ${Object.entries(gpu).map(([k, v]) => `${v ? '+' : '-'}${k}`).join(' ')}${off.size ? `  left out: ${[...off].join(', ')}` : ''}`,
    `picture: ${common ? 'the same for every device' : 'by device'}`,
    `finale: ${ending()}`,
    ...(watch.doubt || Object.keys(watch.tried).length ? [`trial: ${Object.entries(watch.tried).map(([k, v]) => `${k} ${v}`).join(', ') || 'none yet'}`] : []),
    `context lost: ${watch.log.lost ? 'yes' : 'no'}`,
    '', '[this visit]', ...visit(watch.log),
    ...(watch.before ? ['', '[the last visit that was cut off]', ...visit(watch.before)] : []),
    ...(watch.falls.length ? ['', '[cut off]', ...watch.falls.map((f) => `${time(f.at)}  at ${f.step}${f.lost ? ' (context lost)' : ''}  ${f.build}`)] : []),
  ].join('\n');
}

/** Only pictures and sound: for whoever cannot, or should not, have the graphics card drawn on. */
async function pictures() {
  const save = stage?.save ?? saved ?? blank();
  const director = new Director();
  const sound = stage?.sound ?? new Sound();
  const score = stage?.score ?? new Score(sound);
  sound.start(settings.volume);
  sound.setVolume(settings.volume);
  ui.aside();
  let last = performance.now();
  let on = true;
  const beat = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    director.update(dt);
    score.update(dt, [0, 1, 1, 1, 1, 1, 1]);
    if (on) requestAnimationFrame(beat);
  };
  requestAnimationFrame(beat);
  const skip = (e: KeyboardEvent) => ['Space', 'Enter', 'Escape'].includes(e.code) && director.skip();
  addEventListener('keydown', skip);
  await director.scene(async () => {
    const { still } = await import('./ui/still');
    await still({ text: t, ui, score, sound, director, points: save.path, calm: settings.calm, stay: true });
  });
  removeEventListener('keydown', skip);
  score.day();
  save.done = true;
  save.at = [0, 8.2, 0, 1.2];
  store(save);
  ui.say(t.record(save.steps, Math.round(save.metres), Math.max(1, Math.round(save.seconds / 60))), 9);
  // After a lost picture Safari gives no new one to any page before it has been closed.
  ui.gate(watch.log.lost && apple(dev) ? t.aid.over + (document.body.dataset.lang === 'en' ? ' ' : '') + t.aid.rest : t.aid.over, [[t.aid.walk, () => {
    on = false;
    watch.agree();
    watch.left();
    // In the way of a trial nothing is kept, so the morning has to be asked for.
    if (again) location.hash = '#morning';
    location.reload();
  }]]);
}
const waiting = () => {
  const s = stage?.save ?? saved;
  return !!s && !s.done && s.awake.length === 6;
};
/** The graphics have failed, now or last time. Nothing is tried again before somebody asks for it. */
function gate(why: string, go: [name: string, fn: () => void]) {
  broken = true;
  const still: [string, () => void] = [t.aid.still, () => void pictures()];
  ui.gate(apple(dev) ? why + (document.body.dataset.lang === 'en' ? ' ' : '') + t.aid.quit : why, [...(waiting() ? (stage || watch.finaleFell ? [still, go] : [go, still]) : [go]), ...(debugging ? [records] : [])]);
}
/** Without the graphics card, and without the museum. */
const records: [string, () => void] = [t.aid.report, () => {
  watch.left();
  location.assign(`${location.pathname}?debug`);
}];
const reload: [string, () => void] = [t.aid.again, () => {
  watch.agree();
  location.reload();
}];

/** A page that was closed by the device is opened again by the browser itself: without this it would fall again and again. */
function open() {
  if (!('WebGL2RenderingContext' in window)) {
    gate(t.unsupported, reload);
    return;
  }
  if (watch.halted || (watch.fallen && (common || handheld(dev) || watch.often > 1))) {
    watch.hold();
    gate(t.aid.fell, [common ? t.aid.again : t.aid.light, () => {
      broken = false;
      watch.agree();
      ui.wait();
      start();
    }]);
    return;
  }
  start();
}
function start() {
  boot().catch((e) => {
    console.error(e);
    // Another canvas is not tried here: where the card has given up, every new context makes it worse.
    gate(stage ? t.stopped : t.aid.none, reload);
  });
}

async function boot() {
  const look = () => watch.seen(!document.hidden);
  look();
  document.addEventListener('visibilitychange', look);
  addEventListener('pagehide', () => watch.seen(false));
  if (debugging) {
    const { follow } = await import('./debug/follow');
    trail = await follow(watch, wish, { level, quality, gpu, finale: ending() });
  }
  watch.facts({ level, finale: ending() });
  watch.step('boot');
  ui.progress(0.12);
  const small = quality.mobile || (!common && settings.quality === 'low');
  const light = await lightmap('a', small);
  ui.progress(0.5);
  await new Promise((r) => setTimeout(r));
  // Before the renderer hears of it: a picture that was taken away is not asked back, and nothing is drawn any more.
  canvas.addEventListener('webglcontextlost', (e) => {
    e.stopImmediatePropagation();
    trail?.lost((e as WebGLContextEvent).statusMessage);
    lost();
  });
  watch.step('world');
  if (wish.trial && saved) saved.pup = 0;
  stage = new Stage(canvas, quality, light, ui, t, settings, saved, watch);
  stage.ending = ending;
  trail?.attach(stage);
  // Letters are painted onto stone, so the typeface has to be there first.
  await Promise.race([document.fonts?.load("40px 'Mimei Mincho'", t.title), new Promise((r) => setTimeout(r, 2500))]).catch(() => {});
  stage.engine.scene.add(createInscriptions(t, lang));
  stage.addWorks([new Hibiki(stage), new Irodori(stage), new Toki(stage), new Nagare(stage), new Koto(stage, lang), new Moe(stage), new Ato(stage, lang)]);
  ui.progress(0.72);
  applyQuality();
  addEventListener('resize', resize);
  stage.step('compile');
  await stage.engine.compile();
  stage.step('title');
  ui.progress(1);

  // The world is already there behind the title, seen from the shore.
  const s = stage;
  if (!saved?.path.length) {
    s.rig.view = { eye: new Vector3(0.7, 2.1, 105.6), at: new Vector3(0.2, 4.9, 60), fov: 42 };
    s.rig.cut();
  }
  s.engine.fade = 0;
  void s.director.to(2.4, (v) => {
    // Straight into a room, the picture is already going dark again.
    if (!dressing || !s.walking) s.engine.fade = v * v * (3 - 2 * v);
  });
  let last = performance.now();
  let looked = 0;
  s.engine.gl.setAnimationLoop((now: number) => {
    const ms = now - last;
    last = now;
    // Some browsers take the picture away without saying so.
    if (now - looked > 1000) {
      looked = now;
      if (s.engine.gl.getContext().isContextLost()) {
        trail?.lost('');
        return lost();
      }
    }
    if (s.portrait ? s.portrait.pace(ms) : !common && settings.quality === 'auto' && (gpu.half || !s.director.playing) && s.engine.pace(ms)) resize();
    s.frame(Math.min(0.05, Math.max(0.001, ms / 1000)));
    trail?.frame();
  });
  addEventListener('pagehide', () => s.walking && s.persist());
  // Coming back with the browser's own button finds the page as it was left: washed out.
  addEventListener('pageshow', (e) => {
    if (e.persisted && !broken) location.reload();
  });
  if (wish.trial) void examine(s);
  else ui.ready(!!saved?.path.length, dressing ? t.into(t.dress.place) : undefined);
  document.body.dataset.ready = '1';
  // Sunlight is only needed much later.
  void lightmap('b', small).then((b) => {
    s.stone.uniforms.uLightB.value = b;
    s.stone.uniforms.uSunReady.value = 1;
  });
  if (import.meta.env.DEV || debugging) Object.assign(window, { mimei: { stage: s, shared } });
}

/** This device draws what it is not trusted with yet, and nothing else. */
async function examine(s: Stage) {
  ui.aside();
  const { trial } = await import('./trial');
  const well = await trial(s, watch, (item, n, of) => ui.say(t.aid.trying(t.aid.items[item], n, of), 30)).catch((e) => {
    console.warn(e);
    return false;
  });
  if (broken) return;
  s.engine.resting = true;
  s.engine.gl.setAnimationLoop(null);
  ui.say('', 0);
  watch.left();
  ui.gate(well ? t.aid.passed : t.aid.partly, [[t.aid.enter, () => location.assign(location.pathname)]]);
}

async function begin(fresh: boolean) {
  const s = stage;
  if (!s || s.walking) return;
  if (fresh) {
    await startOver();
    return;
  }
  s.sound.start(settings.volume);
  ui.enter();
  s.rig.view = null;
  s.begin();
  if (dressing) void s.lanterns.straight(2);
  trail?.begin(s);
  const touch = matchMedia('(pointer: coarse)').matches;
  if (touch) ui.touch();
  if (!s.save.path.length) ui.hint(touch ? t.moveTouch : t.moveMouse);
  // First how to walk; a little later, and only once, how to run and jump.
  const from = s.player.distance;
  let told = settings.moves ? 3 : 0;
  let shown = 0;
  const check = setInterval(() => {
    const far = s.player.distance - from;
    if (s.input.run || s.player.air) told = Math.max(told, 2);
    if (far > 4 && !shown) {
      ui.hint(null);
      if (told > 2) clearInterval(check);
      shown = 1;
    } else if (shown === 1 && far > 15 && s.place.spot !== 'work' && !ui.asking) {
      if (told < 2) ui.hint(touch || s.input.touch ? t.moreTouch : t.moreMouse);
      shown = performance.now();
    } else if (shown > 1 && (told > 1 || performance.now() - shown > 11000)) {
      ui.hint(null);
      settings.moves = true;
      storeSettings(settings);
      clearInterval(check);
    }
  }, 400);
}

/** The picture has been taken away: no more is drawn, and nothing new is asked of the card. */
function lost() {
  const s = stage;
  if (broken) return;
  watch.fall();
  s?.engine.gl.setAnimationLoop(null);
  if (s) {
    s.engine.resting = true;
    if (s.walking) s.persist();
    s.walking = s.input.enabled = false;
    s.sound.setVolume(0);
  }
  gate(t.lost, reload);
}

open();
ui.showEnding(watch.wish);
// With one picture for everybody there is nothing to choose.
if (common) ui.oneQuality();
if (watch.doubt) ui.offerTrial(watch.trusts('face') && watch.trusts('birds'));
if (wish.open) ui.openReport(watch.wish);
