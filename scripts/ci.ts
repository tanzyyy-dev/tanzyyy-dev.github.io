/**
 * The local CI: everything a pull request has to pass, on your own computer.
 *
 *   npm run ci [-- --all] [-- --base origin/main]
 *
 * The audit of the museum's shaders takes minutes and a graphics card, so it is
 * run only if something changed that the museum draws with, or with --all.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { needsAudit } from './ci-scope';

const given = (name: string, or: string) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? or : process.argv[i + 1]; };
const git = (...a: string[]) => execFileSync('git', a, { encoding: 'utf8' }).trim();
const lines = (s: string) => s.split('\n').filter(Boolean);

const base = git('merge-base', given('base', 'origin/main'), 'HEAD');
// What is not committed yet counts as well: it is what the checks see.
const changed = [...new Set([...lines(git('diff', '--name-only', base)), ...lines(git('ls-files', '--others', '--exclude-standard'))])];
const open = lines(git('status', '--porcelain', '--untracked-files=no')).length > 0;
const audit = process.argv.includes('--all') || needsAudit(changed);

const steps: [name: string, command: string, args: string[]][] = [
  ['tests', 'npm', ['test']],
  ['deployment', process.execPath, ['--test', 'tests/deployment.test.mjs']],
  ['types', 'npx', ['tsc', '--noEmit']],
  ['build', 'npm', ['run', 'build']],
  ...(audit ? [['shaders', 'npm', ['run', 'mimei:audit']], ['calls', 'npm', ['run', 'mimei:calls']]] as [string, string, string[]][] : []),
];
const told: string[] = [];
let failed = false;
for (const [name, command, args] of steps) {
  console.log(`\n== ${name}`);
  const from = Date.now();
  const ok = spawnSync(command, args, { stdio: 'inherit' }).status === 0;
  told.push(`${ok ? 'passed' : 'FAILED'}  ${name}  ${Math.round((Date.now() - from) / 1000)} s`);
  if (!ok) {
    failed = true;
    break;
  }
}
if (!audit) told.push('not needed  shaders, calls  (nothing the museum draws with has changed)');
console.log(`\nLocal CI of ${git('rev-parse', '--short', 'HEAD')}${open ? ' WITH CHANGES THAT ARE NOT COMMITTED' : ''}\n${told.join('\n')}`);
process.exitCode = failed ? 1 : 0;
