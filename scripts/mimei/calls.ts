/**
 * Is there a function in any shader of the museum that the graphics chips of
 * iPads and iPhones would jump to, instead of having it written out? See
 * `src/mimei/core/apart.ts` for why there must be none.
 *
 *   npm run mimei:calls [-- --archs applegpu_g15p,…] [-- --told dir]
 *
 * It takes the shaders the audit has met (run `npm run mimei:audit` first), has
 * a browser turn them into Metal, compiles them with Apple's own compiler for
 * the chips themselves and reads which functions are left. That compiler comes
 * with Xcode's Metal toolchain; without it nothing is checked, and that is said.
 */
import { execFile, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from './shaders/browser';
import { left } from './shaders/macho';
import type { Told } from './shaders/judge';

const given = (name: string, or: string) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? or : process.argv[i + 1]; };
const told = given('told', fileURLToPath(new URL('../../node_modules/.cache/mimei-audit', import.meta.url)));
/** A15, A16, M5. */
const archs = given('archs', 'applegpu_g14p,applegpu_g15p,applegpu_g17g').split(',');
const run = (...a: string[]) => new Promise<string>((done, no) => execFile('xcrun', a, { maxBuffer: 1 << 26 }, (e, _out, err) => (e ? no(new Error(err.slice(0, 400) || e.message)) : done(err))));

/** What the browser fills in only when it draws. */
function filled(v: string, f: string) {
  let [a, c] = [0, 0];
  const plain = (s: string) => s.replaceAll('ANGLE_@@XFB-OUT@@', '').replace(/@@.*?@@/g, '');
  return [plain(v.replace(/__unassigned_attribute__/g, () => `[[attribute(${a++})]]`)), plain(f.replace(/__unassigned_output__/g, () => `color(${c++})`))];
}
const KIND: Record<string, string> = { float: 'Float', int: 'Int', uint: 'UInt', int32_t: 'Int', uint32_t: 'UInt' };
function pipeline(v: string, f: string, at: string) {
  const attributes = [...v.matchAll(/(?:metal::)?(float|int|uint|int32_t|uint32_t)([234]?) \w+ \[\[attribute\((\d+)\)\]\]/g)].map(([, t, n, i]) => ({ format: KIND[t] + n, size: 4 * Number(n || 1), index: Number(i) }));
  const derivatives = /metal::(fwidth|dfdx|dfdy)|ANGLE_texture\(/.test(f);
  const settled = (stage: string, s: string) => ({
    label: `${stage}s`, function: `alias:${stage}#main0`, specialized_name: `z_${stage}`,
    constant_values: [...s.matchAll(/#define ANGLE_(\w+)_INDEX\s+(\d+)/g)].map(([, name, id]) => ({ id_type: 'FunctionConstantIndex', id: { data: Number(id) }, value_type: 'ConstantBool', value: { data: /MULTISAMPLED|DEPTH_WRITE/i.test(name) || (derivatives && /DERIV|COVERAGE/i.test(name)) } })),
  });
  // Its reader knows this file only by how it begins, line by line.
  return JSON.stringify({
    libraries: { paths: [{ label: 'v', path: `${at}-v.metallib` }, { label: 'f', path: `${at}-f.metallib` }], specialized_functions: [settled('v', v), settled('f', f)] },
    pipelines: { render_pipelines: [{
      vertex_function: 'alias:vs#z_v', fragment_function: 'alias:fs#z_f', raster_sample_count: 4, input_primitive_topology: 'Triangle',
      color_attachments: [{ pixel_format: 'RGBA16Float' }], depth_attachment_pixel_format: 'Depth32Float',
      ...(attributes.length ? { vertex_descriptor: { attributes: attributes.map((x) => ({ format: x.format, offset: 0, buffer_index: x.index })), layouts: attributes.map((x) => ({ stride: x.size, step_function: 'PerVertex', step_rate: 1 })) } } : {}),
    }] },
  }, null, 1);
}

async function main() {
  if (spawnSync('xcrun', ['--find', 'metal-nt'], { stdio: 'ignore' }).status !== 0) return console.log('NOT CHECKED: Apple\'s Metal toolchain is not installed here (xcodebuild -downloadComponent MetalToolchain).');
  const pairs = new Map<string, [string, string]>();
  for (const f of readdirSync(told).filter((x) => x.endsWith('.json'))) {
    const { shaders, programs } = JSON.parse(readFileSync(join(told, f), 'utf8')) as Told;
    for (const p of programs) pairs.set(p.v + p.f, [shaders[p.v].source, shaders[p.f].source]);
  }
  if (!pairs.size) throw new Error('no shaders are there: run the audit first');
  const browser = await launch('chromium', false);
  const page = await browser.newPage();
  const metal = await page.evaluate((list) => {
    const gl = document.createElement('canvas').getContext('webgl2')!;
    for (const e of gl.getSupportedExtensions()!) gl.getExtension(e);
    return list.map((pair) => {
      const p = gl.createProgram()!;
      const out = pair.map((text, i) => {
        const s = gl.createShader(i ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER)!;
        gl.shaderSource(s, text);
        gl.compileShader(s);
        gl.attachShader(p, s);
        return gl.getExtension('WEBGL_debug_shaders')!.getTranslatedShaderSource(s);
      });
      gl.linkProgram(p);
      const well = gl.getProgramParameter(p, gl.LINK_STATUS);
      gl.deleteProgram(p);
      return well ? out : null;
    });
  }, [...pairs.values()]);
  await browser.close();
  const dir = mkdtempSync(join(tmpdir(), 'mimei-calls-'));
  mkdirSync(dir, { recursive: true });
  const kept = new Map<string, number>();
  const wrong: string[] = [];
  const queue = [...metal.entries()];
  try {
    await Promise.all(Array.from({ length: 4 }, async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        const [i, made] = next;
        const at = join(dir, String(i));
        try {
          if (!made?.[0].includes('metal_stdlib')) throw new Error('the browser gives no Metal for it');
          const [v, f] = filled(made[0], made[1]);
          for (const [stage, s] of [['v', v], ['f', f]]) {
            writeFileSync(`${at}-${stage}.metal`, s);
            await run('-sdk', 'iphoneos', 'metal', '-target', 'air64-apple-ios27.0', '-std=metal3.0', '-ffast-math', '-w', '-o', `${at}-${stage}.metallib`, `${at}-${stage}.metal`);
          }
          writeFileSync(`${at}.mtlp-json`, pipeline(v, f, at));
          for (const arch of archs) {
            await run('metal-nt', '-arch', arch, '-platform_version', 'ios', '27.0', '27.3', '-N', `${at}.mtlp-json`, '-o', `${at}.gpu`);
            for (const name of left(readFileSync(`${at}.gpu`))) kept.set(`${arch}: ${name}`, (kept.get(`${arch}: ${name}`) ?? 0) + 1);
          }
        } catch (e) {
          wrong.push(`pair ${i}: ${(e as Error).message}`);
        }
      }
    }));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  console.log(`${pairs.size} pairs of shaders compiled for ${archs.join(', ')}`);
  for (const [name, n] of kept) wrong.push(`${name} is jumped to in ${n} pairs: enter it in LONG of src/mimei/core/apart.ts`);
  if (wrong.length) {
    console.error(`\n${wrong.length} to be put right:\n${wrong.slice(0, 40).map((s) => `- ${s}`).join('\n')}`);
    process.exitCode = 1;
  } else console.log('Nothing is jumped to.');
}
main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => process.exit());
