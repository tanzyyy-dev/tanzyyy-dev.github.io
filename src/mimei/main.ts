import { ImageBitmapLoader, LinearFilter, NoColorSpace, Texture, Vector3 } from 'three';
import { Watch, device, tablet } from './core/device';
import { detectQuality } from './core/engine';
import { shared } from './core/shared';
import { again, evening, forget, load, loadSettings, storeSettings } from './core/state';
import { Stage } from './stage';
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

/** Connections drop now and then on the move: ask a few times before giving up. */
async function patiently<T>(ask: () => Promise<T>, times = 4): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await ask();
    } catch (e) {
      if (i >= times) throw e;
      await new Promise((r) => setTimeout(r, 800 * i));
    }
  }
}

async function lightmap(name: string, small: boolean) {
  const loader = new ImageBitmapLoader();
  loader.setOptions({ colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const t = new Texture(await patiently(() => loader.loadAsync(`/mimei/light/${name}${small ? '-small' : ''}.webp`)));
  t.colorSpace = NoColorSpace;
  t.flipY = false;
  t.generateMipmaps = false;
  t.minFilter = t.magFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

const lang = (document.body.dataset.lang as Lang) ?? 'ja';
const t = text[lang];
const settings = loadSettings();
const saved = again ? evening(load()) : load();
const canvas = document.querySelector<HTMLCanvasElement>('#world')!;
let stage: Stage | null = null;
let broken = false;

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
    watch.chosen(q === 'high');
    chosen = true;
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
  leave(href) {
    stage?.persist();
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
  if (again) history.replaceState(null, '', location.pathname);
  location.reload();
}

const watch = new Watch((() => {
  try {
    return localStorage;
  } catch {
    return null;
  }
})());
let chosen = false;
const quality = detectQuality(watch.careful);
const best = { ...quality };
function applyQuality() {
  if (!stage) return;
  const q = stage.engine.quality;
  // After a fall the wish for a high quality of an earlier day does not count, only one made now.
  const wary = watch.careful && !chosen;
  const k = settings.quality === 'low' ? (wary ? 0.7 : 0.45) : settings.quality === 'high' && !wary ? 1.5 : 1;
  q.megapixels = best.megapixels * k;
  stage.engine.scale = 1;
  resize();
}
function resize() {
  stage?.engine.resize(canvas.clientWidth || innerWidth, canvas.clientHeight || innerHeight);
}

async function boot() {
  const look = () => watch.seen(!document.hidden);
  look();
  document.addEventListener('visibilitychange', look);
  addEventListener('pagehide', () => watch.seen(false));
  ui.progress(0.12);
  const small = quality.mobile || settings.quality === 'low';
  const light = await lightmap('a', small);
  ui.progress(0.5);
  await new Promise((r) => setTimeout(r));
  stage = new Stage(canvas, quality, light, ui, t, settings, saved);
  stage.fine = () => !watch.tooHeavy && (settings.quality === 'high' || !tablet(device()));
  stage.bearing = (on) => watch.bearing(on);
  // Letters are painted onto stone, so the typeface has to be there first.
  await Promise.race([document.fonts?.load("40px 'Mimei Mincho'", t.title), new Promise((r) => setTimeout(r, 2500))]).catch(() => {});
  stage.engine.scene.add(createInscriptions(t, lang));
  stage.addWorks([new Hibiki(stage), new Irodori(stage), new Toki(stage), new Nagare(stage), new Koto(stage, lang), new Moe(stage), new Ato(stage, lang)]);
  ui.progress(0.72);
  applyQuality();
  addEventListener('resize', resize);
  await stage.engine.compile();
  ui.progress(1);

  // The world is already there behind the title, seen from the shore.
  const s = stage;
  if (!saved?.path.length) {
    s.rig.view = { eye: new Vector3(0.7, 2.1, 105.6), at: new Vector3(0.2, 4.9, 60), fov: 42 };
    s.rig.cut();
  }
  s.engine.fade = 0;
  void s.director.to(2.4, (v) => (s.engine.fade = v * v * (3 - 2 * v)));
  let last = performance.now();
  s.engine.gl.setAnimationLoop((now: number) => {
    const ms = now - last;
    last = now;
    if (s.portrait ? s.portrait.pace(ms) : settings.quality === 'auto' && s.engine.pace(ms)) resize();
    s.frame(Math.min(0.05, Math.max(0.001, ms / 1000)));
  });
  // Phones may take the graphics away from a page that was in the background.
  canvas.addEventListener('webglcontextlost', () => {
    if (!document.hidden) watch.fall();
    if (s.walking) s.persist();
    s.walking = s.input.enabled = false;
    s.sound.setVolume(0);
    stopped(t.lost);
  });
  addEventListener('pagehide', () => s.walking && s.persist());
  // Coming back with the browser's own button finds the page as it was left: washed out.
  addEventListener('pageshow', (e) => {
    if (e.persisted) location.reload();
  });
  ui.ready(!!saved?.path.length);
  document.body.dataset.ready = '1';
  // Sunlight is only needed much later.
  void lightmap('b', small).then((b) => {
    s.stone.uniforms.uLightB.value = b;
    s.stone.uniforms.uSunReady.value = 1;
  });
  if (import.meta.env.DEV) Object.assign(window, { mimei: { stage: s, shared } });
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

function stopped(why: string) {
  broken = true;
  ui.broken(why);
}

boot().catch((e) => {
  console.error(e);
  if (document.createElement('canvas').getContext('webgl2')) stopped(t.stopped);
  else ui.fail();
});
