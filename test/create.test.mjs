import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fixture, makeWorld } from './harness.mjs';
import { runShell, shellInstalled } from './shell-harness.mjs';

test('create makes a worktree at <root>/<repo>/<name> and prints the path', () => {
  const { w, a } = fixture();
  const r = w.run(['create', 'work-234'], { cwd: a });
  const path = join(w.root, 'alpha', 'work-234');
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.stdout, path + '\n');
  assert.ok(existsSync(join(path, 'README.md')));
  assert.equal(w.git(path, 'branch', '--show-current'), 'work-234');
});

test('create --json returns path, branch, repo, created and version', () => {
  const { w, a } = fixture();
  const r = w.run(['create', 'work-234', '--json'], { cwd: a });
  assert.deepEqual(JSON.parse(r.stdout), {
    version: 1, path: join(w.root, 'alpha', 'work-234'), branch: 'work-234', repo: a, created: true, steps: [],
  });
});

test('create without a name is a usage error', () => {
  const { w, a } = fixture();
  assert.equal(w.run(['create'], { cwd: a }).code, 1);
});

test('--repo works from outside a repo', () => {
  const { w, b } = fixture();
  const r = w.run(['create', 'x-1', '--repo', b], { cwd: w.base });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.stdout, join(w.root, 'beta', 'x-1') + '\n');
});

test('outside a repo with no --repo fails with exit 1', () => {
  const { w } = fixture();
  const r = w.run(['create', 'x-1'], { cwd: w.base });
  assert.equal(r.code, 1);
  assert.match(r.stderr, /--repo/);
});

test('an existing local branch is used as is', () => {
  const { w, a } = fixture();
  w.git(a, 'branch', 'work-5');
  w.git(a, 'commit', '-q', '--allow-empty', '-m', 'x');
  const r = w.run(['create', 'work-5', '--json'], { cwd: a });
  assert.equal(JSON.parse(r.stdout).created, true);
  assert.equal(w.git(join(w.root, 'alpha', 'work-5'), 'rev-parse', 'HEAD'), w.git(a, 'rev-parse', 'work-5'));
});

test('a branch only on origin is tracked', () => {
  const { w, a } = fixture();
  const other = join(w.base, 'other');
  w.git(w.base, 'clone', '-q', join(w.origins, 'alpha.git'), other);
  w.git(other, 'checkout', '-q', '-b', 'work-7');
  w.git(other, 'commit', '-q', '--allow-empty', '-m', 'remote work');
  w.git(other, 'push', '-q', 'origin', 'work-7');
  const r = w.run(['create', 'work-7'], { cwd: a });
  assert.equal(r.code, 0, r.stderr);
  const path = join(w.root, 'alpha', 'work-7');
  assert.equal(w.git(path, 'log', '-1', '--format=%s'), 'remote work');
  assert.equal(w.git(path, 'rev-parse', '--abbrev-ref', 'work-7@{upstream}'), 'origin/work-7');
});

test('a new branch starts from origin/HEAD, not the current branch', () => {
  const { w, a } = fixture();
  w.git(a, 'checkout', '-q', '-b', 'side');
  w.git(a, 'commit', '-q', '--allow-empty', '-m', 'side only');
  const r = w.run(['create', 'work-9'], { cwd: a });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(w.git(join(w.root, 'alpha', 'work-9'), 'log', '-1', '--format=%s'), 'init');
});

test('fetch runs first; --no-fetch skips it', () => {
  const { w, a } = fixture();
  const other = join(w.base, 'other');
  w.git(w.base, 'clone', '-q', join(w.origins, 'alpha.git'), other);
  w.git(other, 'commit', '-q', '--allow-empty', '-m', 'new upstream');
  w.git(other, 'push', '-q', 'origin', 'main');
  w.run(['create', 'skip-1', '--no-fetch'], { cwd: a });
  assert.equal(w.git(join(w.root, 'alpha', 'skip-1'), 'log', '-1', '--format=%s'), 'init');
  w.run(['create', 'fetch-1'], { cwd: a });
  assert.equal(w.git(join(w.root, 'alpha', 'fetch-1'), 'log', '-1', '--format=%s'), 'new upstream');
});

test('branchTemplate from .grove.json builds the branch name', () => {
  const { w, a } = fixture();
  writeFileSync(join(a, '.grove.json'), JSON.stringify({ branchTemplate: 'lukundu/{ticket}' }));
  const out = JSON.parse(w.run(['create', 'work-234', '--json'], { cwd: a }).stdout);
  assert.equal(out.branch, 'lukundu/work-234');
  assert.equal(out.path, join(w.root, 'alpha', 'work-234'));
});

test('user config branchTemplate wins over .grove.json', () => {
  const { w, a } = fixture();
  writeFileSync(join(a, '.grove.json'), JSON.stringify({ branchTemplate: 'file/{ticket}' }));
  w.updateConfig((c) => { c.overrides = { [a]: { branchTemplate: 'user/{ticket}' } }; });
  const r = w.run(['create', 'work-1', '--json'], { cwd: a });
  assert.equal(JSON.parse(r.stdout).branch, 'user/work-1');
});

test('rerun returns the existing worktree with a note on stderr, exit 0', () => {
  const { w, a } = fixture();
  w.run(['create', 'work-3'], { cwd: a });
  const r = w.run(['create', 'work-3'], { cwd: a });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.stdout, join(w.root, 'alpha', 'work-3') + '\n');
  assert.match(r.stderr, /already/);
  const j = JSON.parse(w.run(['create', 'work-3', '--json'], { cwd: a }).stdout);
  assert.equal(j.created, false);
});

test('a branch checked out in a worktree elsewhere is returned', () => {
  const { w, a } = fixture();
  const elsewhere = w.addWorktree(a, 'work-4', join(w.base, 'elsewhere'));
  const r = w.run(['create', 'work-4'], { cwd: a });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.stdout, elsewhere + '\n');
});

test('two repos with the same folder name: the second gets the owner from origin', () => {
  const w = makeWorld();
  const first = w.makeRepo('api');
  const second = join(w.base, 'elsewhere', 'api');
  w.git(w.base, 'clone', '-q', join(w.origins, 'api.git'), second);
  // Give the second repo an owner/name remote, like github.com/acme/api.
  w.git(second, 'remote', 'set-url', 'origin', 'git@example.com:acme/api.git');
  w.setup();
  const r1 = w.run(['create', 'x-1'], { cwd: first });
  const r2 = w.run(['create', 'x-1', '--no-fetch', '--repo', second], { cwd: w.base });
  assert.equal(r1.stdout, join(w.root, 'api', 'x-1') + '\n');
  assert.equal(r2.stdout, join(w.root, 'acme-api', 'x-1') + '\n', r2.stderr);
});

for (const sh of ['zsh', 'bash']) {
  const t = shellInstalled(sh) ? test : test.skip;
  t(`${sh}: create through the shell function jumps in`, () => {
    const { w, a } = fixture();
    const r = runShell(w, sh, `eval "$(grove init ${sh})"; cd "${a}"; grove create work-8; pwd`);
    assert.equal(r.code, 0, r.stderr);
    assert.equal(r.stdout, join(w.root, 'alpha', 'work-8') + '\n');
  });
  t(`${sh}: create still jumps in person mode (forced TTY)`, () => {
    const { w, a } = fixture();
    const r = runShell(w, sh, `eval "$(grove init ${sh})"; export GROVE_FORCE_TTY=1; cd "${a}"; grove create work-9; pwd`);
    assert.equal(r.code, 0, r.stderr);
    assert.equal(r.stdout, join(w.root, 'alpha', 'work-9') + '\n');
  });
  t(`${sh}: create --json does not jump`, () => {
    const { w, a } = fixture();
    const r = runShell(w, sh, `eval "$(grove init ${sh})"; cd "${a}"; grove create work-8 --json; pwd`);
    assert.match(r.stdout, /"version":1.*\n[^\n]*$/s);
    assert.equal(r.stdout.split('\n').slice(-2)[0], a);
    assert.equal(r.stderr, '');
  });
}
