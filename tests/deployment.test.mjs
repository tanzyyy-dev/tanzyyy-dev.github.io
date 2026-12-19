import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { load } from 'js-yaml';

// Execute the workflow's own shell steps. No network, tokens or Pages action.
const { jobs } = load(fs.readFileSync('.github/workflows/deploy.yml', 'utf8'));
const shell = (name) =>
  [...jobs.build.steps, ...jobs.acknowledge.steps].find((s) => s.name === name)
    .run;
const source = process.cwd();
for (const fallback of [false, true]) {
  test(
    'bootstrap, failed publication, retry and acknowledgement' +
      (fallback ? ' (legacy Git)' : ''),
    (t) => {
      const root = fs.mkdtempSync(path.join(os.tmpdir(), 'portfolio-git-'));
      t.after(() => fs.rmSync(root, { recursive: true, force: true }));
      const env = {
        HOME: root,
        PATH: process.env.PATH,
        GIT_ALLOW_PROTOCOL: 'file',
        GIT_CONFIG_NOSYSTEM: '1',
        GIT_AUTHOR_NAME: 'Test',
        GIT_AUTHOR_EMAIL: 'test@example.org',
        GIT_COMMITTER_NAME: 'Test',
        GIT_COMMITTER_EMAIL: 'test@example.org',
        GITHUB_OUTPUT: root + '/output',
        GITHUB_ENV: root + '/env',
        GITHUB_EVENT_NAME: 'schedule',
        BOOTSTRAP: 'false',
      };
      const run = (cwd, cmd, ...args) =>
        execFileSync(cmd, args, {
          cwd,
          env,
          encoding: 'utf8',
          stdio: 'pipe',
        }).trim();
      const git = (cwd, ...args) => run(cwd, 'git', ...args);
      const step = (cwd, name) =>
        run(cwd, 'bash', '-eo', 'pipefail', '-c', shell(name));
      const remote = root + '/origin.git';
      const ref = 'refs/heads/portfolio-data';
      const version = git(root, '--version');
      if (fallback) {
        // Simulate a runner whose worktree command lacks --orphan.
        const binary = run(root, 'bash', '-c', 'command -v git');
        fs.writeFileSync(
          root + '/git',
          `#!/bin/bash
if [[ "$1 $2 $3" == "worktree add -h" ]]; then exit 129; fi
if [[ "$1 $2 $3" == "worktree add --orphan" ]]; then exit 1; fi
exec "${binary}" "$@"
`,
          { mode: 0o755 },
        );
        env.PATH = root + ':' + env.PATH;
      }
      git(root, 'init', '--bare', '-b', 'fixture', remote);
      const checkout = (name, branch = 'fixture') => {
        git(root, 'clone', '--depth=1', '-b', branch, 'file://' + remote, name);
        return root + '/' + name;
      };
      const first = root + '/first';
      git(root, 'init', '-b', 'fixture', first);
      git(first, 'remote', 'add', 'origin', 'file://' + remote);
      fs.writeFileSync(first + '/site.txt', 'never publish in the data branch');
      git(first, 'add', 'site.txt');
      git(first, 'commit', '-m', 'fixture');
      git(first, 'push', 'origin', 'HEAD:refs/heads/fixture');
      assert.throws(() => step(first, 'Restore authoritative snapshot'));
      env.BOOTSTRAP = 'true';
      const selected = step(first, 'Restore authoritative snapshot');
      console.log(selected);
      const native = run(
        first,
        'bash',
        '-c',
        'git worktree add -h 2>&1 || true',
      ).includes('--orphan');
      assert.equal(
        selected.split('\n').slice(0, 2).join('\n'),
        version +
          '\nUsing git ' +
          (native ? 'worktree add' : 'switch') +
          ' --orphan',
      );
      if (fallback) assert.equal(native, false);
      env.BOOTSTRAP = 'false';
      const firstRef = git(first + '/.portfolio', 'symbolic-ref', 'HEAD');
      assert.equal(firstRef, ref);
      // Only external HTTP is stubbed. Execute the real sync in every clean checkout.
      fs.writeFileSync(
        root + '/mock.mjs',
        `
        globalThis.fetch=async url=>{
          if(url.includes('qiita.com'))return Response.json([]);
          if(url.includes('/orgs/'))return Response.json(
            ['tanzyyy-dev.github.io','hacktempo','hero-never-wins','ukabete-asobo','shotoku-challenge','deslop-lab','web-mv-prototype','melodiorama']
              .map((name,id)=>({name,id:id+1,owner:{login:'tanzyyy-dev'},private:false,visibility:'public'})));
          if(url.includes('stellates/'))return Response.json({private:false,visibility:'public'});
          return new Response(null,{status:404});
        }`,
      );
      const collect = (cwd) => {
        fs.mkdirSync(cwd + '/src/data', { recursive: true });
        fs.mkdirSync(cwd + '/public');
        fs.symlinkSync(source + '/public/images', cwd + '/public/images');
        run(
          cwd,
          process.execPath,
          '--import',
          root + '/mock.mjs',
          '--import',
          import.meta.resolve('tsx'),
          source + '/scripts/sync.ts',
          '--init',
        );
      };
      collect(first);
      const state = fs
        .readFileSync(first + '/.portfolio/state.json', 'utf8')
        .trim();
      assert.equal(JSON.parse(state).entries.length, 8);
      const publish = (cwd) => {
        fs.writeFileSync(env.GITHUB_OUTPUT, '');
        step(cwd, 'Check for changes');
        return (
          fs.readFileSync(env.GITHUB_OUTPUT, 'utf8').trim() === 'publish=true'
        );
      };
      const save = (cwd) => {
        fs.writeFileSync(env.GITHUB_ENV, '');
        step(cwd + '/.portfolio', 'Save validated data before publication');
        const sha = git(remote, 'rev-parse', ref);
        assert.equal(
          fs.readFileSync(env.GITHUB_ENV, 'utf8').trim(),
          'SNAPSHOT=' + sha,
        );
        return sha;
      };
      assert.ok(publish(first));
      const sha = save(first);
      assert.equal(git(remote, 'rev-list', '--count', ref), '1');
      assert.equal(
        git(remote, 'ls-tree', '--name-only', ref),
        'pending\nstate.json',
      );
      assert.equal(git(remote, 'show', ref + ':state.json'), state);
      // Failed Pages job skips acknowledge. A clean runner has no local changes.
      assert.deepEqual(jobs.acknowledge.needs, ['build', 'deploy']);
      assert.ok(!jobs.acknowledge.if);
      const retry = checkout('retry');
      step(retry, 'Restore authoritative snapshot');
      collect(retry);
      assert.equal(git(retry + '/.portfolio', 'status', '--porcelain'), '');
      assert.ok(publish(retry));
      assert.equal(save(retry), sha);
      const ack = checkout('ack', 'portfolio-data');
      git(ack, 'checkout', '--detach', sha);
      step(ack, 'Acknowledge publication');
      assert.equal(git(remote, 'ls-tree', '--name-only', ref), 'state.json');
      assert.equal(git(remote, 'show', ref + ':state.json'), state);
      const next = checkout('next');
      step(next, 'Restore authoritative snapshot');
      collect(next);
      assert.equal(publish(next), false);
    },
  );
}
