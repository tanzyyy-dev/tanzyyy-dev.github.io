import { spawn, type ChildProcess } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';
import { chromium, firefox, webkit } from 'playwright-core';

const servers: ChildProcess[] = [];
/** The development server of a copy of the repository. */
export async function serve(root: string, port: number) {
  servers.push(spawn(process.execPath, [join(root, 'node_modules/astro/astro.js'), 'dev', '--port', String(port)], { cwd: root, stdio: 'ignore' }));
  const at = `http://localhost:${port}/mimei/`;
  for (let i = 0; i < 240; i++) {
    if (await fetch(at).then((r) => r.ok, () => false)) return at;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('the development server does not answer');
}
export const stop = () => servers.forEach((s) => s.kill());

/** Files of this folder as one script for the page. */
export const bundle = (...files: string[]) => buildSync({
  stdin: { contents: files.map((f) => `import '${f}';`).join(''), resolveDir: fileURLToPath(new URL('./', import.meta.url)), loader: 'ts' },
  bundle: true, write: false, format: 'iife', target: 'es2022',
}).outputFiles[0].text;

export function launch(engine: string, soft: boolean) {
  const gpu = soft ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : process.platform === 'darwin' ? ['--use-angle=metal'] : [];
  if (engine === 'firefox') return firefox.launch({ firefoxUserPrefs: { 'webgl.force-enabled': true, 'media.autoplay.default': 0 } });
  if (engine === 'webkit') return webkit.launch();
  return chromium.launch({ channel: engine === 'chrome' ? 'chrome' : 'chromium', args: ['--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', ...gpu] });
}
/** Where a tour begins. */
export const hashOf = (tour: string) => (tour === 'museum' ? '' : tour === 'finale' ? '#dawn' : '#morning');
