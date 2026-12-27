/**
 * Audit of all shaders of the museum, as three.js really hands them to WebGL.
 *
 *   npx tsx scripts/mimei/audit.ts [--engine chromium|chrome|firefox|webkit] [--soft]
 *     [--ways full,compat,light,safe] [--tours a,b] [--size 640x360] [--url http://…/mimei/] [--out dir]
 *
 * With --read dir nothing is drawn: what several runs have left in --out is judged together.
 *
 * It starts the development server, goes through every scene (`shaders/tour.ts`)
 * and fails if anything is drawn that GLSL ES 3.00 or WebGL 2 leave undefined.
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { together } from '../../src/mimei/core/apart';
import { bundle, hashOf, launch, serve, stop } from './shaders/browser';
import { broken, prove, written, type Told } from './shaders/judge';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const given = (name: string, or: string) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? or : process.argv[i + 1]; };
const ALL = 'museum,finale,morning,song,dress,race,parade,words,climb,meadow,deep,hunt,dream,again';
const engine = given('engine', 'chromium');
const tours = given('tours', ALL).split(',');
const ways = given('ways', 'full,compat').split(',');
const [width, height] = given('size', '640x360').split('x').map(Number);
const out = given('out', join(ROOT, 'node_modules/.cache/mimei-audit'));
const soft = process.argv.includes('--soft');
const most = Number(given('most', soft ? '1600' : '240')) * 1000;
/** Not part of any scene: the laboratory's own pictures. */
const APART = /^src\/mimei\/debug\//;

/** What browsers remark about speed and about their own ways, and three.js about names it does not find used. Nothing of it is undefined. */
const REMARKS = /GL Driver Message \(OpenGL, Performance|preloaded using link preload|KHR_parallel_shader_compile|not read by fragment shader|to match BindAttributeLocation|vertex attrib 0 array|microtasks on this page|incurring lazy initialization|destination rect smaller than the viewport/;

const page = bundle('./guard', './tour');

async function main() {
  const read = given('read', '');
  const told: Told[] = [];
  const wrong: string[] = [];
  if (read) {
    const found = readdirSync(read).filter((f) => f.endsWith('.json'));
    for (const f of found) told.push(JSON.parse(readFileSync(join(read, f), 'utf8')));
    for (const way of ways) for (const tour of tours) if (!found.some((f) => f.endsWith(`-${way}-${tour}.json`))) wrong.push(`${way} ${tour}: was not visited`);
    return judge(told, wrong);
  }
  const base = given('url', '') || await serve(ROOT, 4377);
  const browser = await launch(engine, soft);
  mkdirSync(out, { recursive: true });
  for (const way of ways) for (const tour of tours) {
    const from = Date.now();
    const context = await browser.newContext({ viewport: { width, height } });
    await context.addInitScript(page);
    if (soft) await context.addInitScript(() => Object.assign((window as unknown as { guard: { state: object } }).guard.state, { sparse: true, each: 1 }));
    await context.addInitScript(() => localStorage.setItem('mimei-settings', '{"moves":true}'));
    const p = await context.newPage();
    const said: string[] = [];
    p.on('pageerror', (e) => said.push(String(e.stack || e).slice(0, 400)));
    p.on('console', (m) => { if ((m.type() === 'error' || m.type() === 'warning') && !REMARKS.test(m.text())) said.push(m.text().slice(0, 400)); });
    let timer: NodeJS.Timeout | undefined;
    try {
      await p.goto(`${base}${way === 'full' ? '' : `?current&gpu=${way}`}${hashOf(tour)}`);
      await p.waitForSelector('body[data-ready]', { timeout: 120000 });
      await Promise.race([
        p.evaluate((n) => (window as unknown as { tour(n: string): Promise<unknown> }).tour(n), tour),
        new Promise((_, no) => { timer = setTimeout(() => no(new Error('takes too long')), most); }),
      ]);
    } catch (e) {
      said.push(String(e).slice(0, 400));
    }
    clearTimeout(timer);
    const one = await p.evaluate(() => (window as unknown as { guard: { told(): unknown } }).guard.told()) as Told;
    await context.close();
    told.push(one);
    writeFileSync(join(out, `${engine}-${way}-${tour}.json`), JSON.stringify({ ...one, said }));
    for (const s of said) wrong.push(`${way} ${tour}: said ${s}`);
    for (const [s, n] of one.faults) wrong.push(`${way} ${tour}: ${s} (${n} times)`);
    for (const h of one.hits) wrong.push(`${way} ${tour}: undefined in ${h.stage}: ${h.text} (${h.pixels} pixels)`);
    for (const s of one.notes) wrong.push(`${way} ${tour}: ${s}: not on four bytes`);
    const drawn = one.programs.filter((x) => x.draws);
    if (!drawn.length) wrong.push(`${way} ${tour}: nothing was drawn`);
    console.log(`${engine} ${way} ${tour}: ${((Date.now() - from) / 1000).toFixed(0)} s, ${drawn.length} programs drawn, ${drawn.filter((x) => x.watched).length} watched, ${one.hits.length} undefined, ${one.faults.length} faults, ${said.length} errors`);
  }
  await browser.close();
  judge(told, wrong);
}

function judge(told: Told[], wrong: string[]) {
  const { unproven, pairs, checks } = prove(told);
  for (const u of unproven) wrong.push(`not proven: ${u.kind} ${u.text}: ${u.why}\n    ${u.stage} ${u.shader} line ${u.at}: ${u.line.slice(0, 200)}`);
  for (const s of broken(told)) wrong.push(s);
  console.log(`${pairs} pairs of shaders, ${checks} operations looked at, ${unproven.length} not proven`);

  const sources = told.flatMap((t) => t.programs.flatMap((x) => (x.draws ? [t.shaders[x.v].source, t.shaders[x.f].source].map(together) : [])));
  let sites = 0;
  const missed: string[] = [];
  const look = (dir: string) => {
    for (const f of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, f.name);
      if (f.isDirectory()) look(path);
      else if (f.name.endsWith('.ts') && !APART.test(relative(ROOT, path))) for (const s of written(readFileSync(path, 'utf8'))) {
        sites++;
        if (!sources.some((x) => x.includes(s.piece))) missed.push(`${relative(ROOT, path)}:${s.line}`);
      }
    }
  };
  look(join(ROOT, 'src/mimei'));
  console.log(`${sites} main functions in the source, ${sites - missed.length} of them drawn`);
  if (tours.join() === ALL && ways.includes('full') && ways.includes('compat')) for (const m of missed) wrong.push(`never drawn: ${m}`);
  else for (const m of missed) console.log(`  not drawn: ${m}`);

  if (wrong.length) {
    console.error(`\n${wrong.length} to be put right:\n${wrong.map((s) => `- ${s}`).join('\n')}`);
    process.exitCode = 1;
  } else console.log('Nothing undefined.');
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => {
  stop();
  // A browser that is still open would keep this alive.
  process.exit();
});
