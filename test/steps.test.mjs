import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { fixture } from './harness.mjs';
import { runShell, shellInstalled } from './shell-harness.mjs';

const grove = (repo, settings) => writeFileSync(join(repo, '.grove.json'), JSON.stringify(settings));
const wtPath = (w, name, repo = 'alpha') => join(w.root, repo, name);

test('create copies globbed files from the main checkout and runs commands in order', () => {
  const { w, a } = fixture();
  writeFileSync(join(a, '.env'), 'A=1');
  writeFileSync(join(a, '.env.local'), 'B=2');
  mkdirSync(join(a, 'cfg'));
  writeFileSync(join(a, 'cfg', 'x.json'), '{}');
  grove(a, { copy: ['.env*', 'cfg/**'], run: ['echo one > order.txt', 'echo two >> order.txt'] });
  const r = w.run(['create', 'work-1'], { cwd: a });
  const p = wtPath(w, 'work-1');
  assert.equal(r.code, 0, r.stderr);
  assert.equal(readFileSync(join(p, '.env'), 'utf8'), 'A=1');
  assert.equal(readFileSync(join(p, '.env.local'), 'utf8'), 'B=2');
  assert.equal(readFileSync(join(p, 'cfg', 'x.json'), 'utf8'), '{}');
  assert.equal(readFileSync(join(p, 'order.txt'), 'utf8'), 'one\ntwo\n');
});

test('command output goes to stderr; stdout is only the path', () => {
  const { w, a } = fixture();
  grove(a, { run: ['echo hello-out', 'echo hello-err >&2'] });
  const r = w.run(['create', 'work-2'], { cwd: a });
  assert.equal(r.stdout, wtPath(w, 'work-2') + '\n');
  assert.match(r.stderr, /hello-out/);
  assert.match(r.stderr, /hello-err/);
});

test('user config overrides copy and run per repo; override wins', () => {
  const { w, a } = fixture();
  writeFileSync(join(a, '.env'), 'A=1');
  writeFileSync(join(a, 'other'), 'O');
  grove(a, { copy: ['.env'], run: ['touch from-file'] });
  w.updateConfig((c) => { c.overrides = { [a]: { copy: ['other'], run: ['touch from-user'] } }; });
  assert.equal(w.run(['create', 'work-3'], { cwd: a }).code, 0);
  const p = wtPath(w, 'work-3');
  assert.ok(existsSync(join(p, 'other')));
  assert.ok(!existsSync(join(p, '.env')));
  assert.ok(existsSync(join(p, 'from-user')));
  assert.ok(!existsSync(join(p, 'from-file')));
});

test('an empty user override list turns that key off', () => {
  const { w, a } = fixture();
  grove(a, { run: ['touch from-file'] });
  w.updateConfig((c) => { c.overrides = { [a]: { run: [] } }; });
  assert.equal(w.run(['create', 'work-3b'], { cwd: a }).code, 0);
  assert.ok(!existsSync(join(wtPath(w, 'work-3b'), 'from-file')));
});

test('steps do not run when the worktree already existed', () => {
  const { w, a } = fixture();
  assert.equal(w.run(['create', 'work-4'], { cwd: a }).code, 0);
  grove(a, { run: ['touch late'] });
  const r = w.run(['create', 'work-4'], { cwd: a });
  assert.equal(r.code, 0);
  assert.ok(!existsSync(join(wtPath(w, 'work-4'), 'late')));
});

test('a failed step keeps the worktree, names the step, exits 1, prints no path', () => {
  const { w, a } = fixture();
  grove(a, { run: ['touch first', 'exit 7', 'touch never'] });
  const r = w.run(['create', 'work-5'], { cwd: a });
  const p = wtPath(w, 'work-5');
  assert.equal(r.code, 1);
  assert.equal(r.stdout, '');
  assert.match(r.stderr, /exit 7/);
  assert.ok(existsSync(join(p, 'first')));
  assert.ok(!existsSync(join(p, 'never')));
});

test('create --json reports each step and result', () => {
  const { w, a } = fixture();
  writeFileSync(join(a, '.env'), 'A=1');
  grove(a, { copy: ['.env'], run: ['true'] });
  const j = JSON.parse(w.run(['create', 'work-6', '--json'], { cwd: a }).stdout);
  assert.equal(j.version, 1);
  assert.deepEqual(j.steps, [
    { type: 'copy', pattern: '.env', ok: true, files: ['.env'] },
    { type: 'run', command: 'true', ok: true, exitCode: 0 },
  ]);
});

test('create --json with a failed step: JSON error with code, message and steps, exit 1', () => {
  const { w, a } = fixture();
  grove(a, { run: ['exit 3'] });
  const r = w.run(['create', 'work-7', '--json'], { cwd: a });
  const j = JSON.parse(r.stdout);
  assert.equal(r.code, 1);
  assert.equal(j.code, 'step_failed');
  assert.match(j.message, /exit 3/);
  assert.deepEqual(j.steps, [{ type: 'run', command: 'exit 3', ok: false, exitCode: 3 }]);
  assert.equal(j.path, wtPath(w, 'work-7'));
});

test('copy never leaves the main checkout and never touches .git', () => {
  const { w, a } = fixture();
  writeFileSync(join(w.projects, 'outside.txt'), 'secret');
  writeFileSync(join(a, '.git', 'marker'), 'g');
  symlinkSync(join(w.projects, 'outside.txt'), join(a, 'link.txt'));
  grove(a, { copy: ['../outside.txt', '/etc/hosts', '.git/**', '.git/marker', '*.txt'] });
  const r = w.run(['create', 'work-8', '--json'], { cwd: a });
  const p = wtPath(w, 'work-8');
  assert.equal(r.code, 0, r.stderr);
  assert.ok(!existsSync(join(p, '..', 'outside.txt')));
  assert.ok(!existsSync(join(p, 'outside.txt')));
  assert.ok(!existsSync(join(p, 'link.txt')));
  assert.ok(!existsSync(join(p, 'hosts')));
  assert.ok(!existsSync(join(p, '.git', 'marker')));
  for (const s of JSON.parse(r.stdout).steps) assert.deepEqual(s.files, []);
});

test('setup-run reruns steps on an existing worktree', () => {
  const { w, a } = fixture();
  assert.equal(w.run(['create', 'work-9'], { cwd: a }).code, 0);
  writeFileSync(join(a, '.env'), 'NEW');
  grove(a, { copy: ['.env'], run: ['echo hi'] });
  const r = w.run(['setup-run', 'work-9'], { cwd: a });
  const p = wtPath(w, 'work-9');
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.stdout, p + '\n');
  assert.match(r.stderr, /hi/);
  assert.equal(readFileSync(join(p, '.env'), 'utf8'), 'NEW');
});

test('setup-run --json reports steps; failure exits 1', () => {
  const { w, a } = fixture();
  w.run(['create', 'work-10'], { cwd: a });
  grove(a, { run: ['true'] });
  const j = JSON.parse(w.run(['setup-run', 'work-10', '--json'], { cwd: a }).stdout);
  assert.deepEqual(j.steps, [{ type: 'run', command: 'true', ok: true, exitCode: 0 }]);
  grove(a, { run: ['false'] });
  assert.equal(w.run(['setup-run', 'work-10'], { cwd: a }).code, 1);
});

test('setup-run refuses a main checkout and reports no match', () => {
  const { w, a } = fixture();
  assert.equal(w.run(['setup-run', 'main', '--repo', a], { cwd: a }).code, 1);
  assert.equal(w.run(['setup-run', 'zzz-none'], { cwd: a }).code, 3);
});

test('setup-run refuses a main checkout when the config lists the repo through a symlink', () => {
  const { w, a } = fixture();
  const link = join(w.base, 'link');
  symlinkSync(w.projects, link);
  w.updateConfig((cfg) => { cfg.repos = [a.replace(w.projects, link)]; });
  grove(a, { run: ['touch ran-here'] });
  const r = w.run(['setup-run', 'main', '--json'], { cwd: w.base });
  assert.equal(JSON.parse(r.stdout).code, 'main_checkout');
  assert.ok(!existsSync(join(a, 'ran-here')), 'steps ran in the main checkout');
});

for (const sh of ['zsh', 'bash']) {
  (shellInstalled(sh) ? test : test.skip)(`${sh}: a failed step means no jump`, () => {
    const { w, a } = fixture();
    grove(a, { run: ['exit 1'] });
    const r = runShell(w, sh, `eval "$(grove init ${sh})"; cd "${a}"; grove create work-11; echo "PWD=$PWD"`);
    assert.match(r.stdout, new RegExp(`PWD=${a}\\n`));
  });
}
