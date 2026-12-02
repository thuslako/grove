import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { makeWorld } from './harness.mjs';
import { runShell, shellInstalled } from './shell-harness.mjs';

function fixture() {
  const w = makeWorld();
  const a = w.makeRepo('alpha');
  const wt = w.addWorktree(a, 'feat-one', join(w.root, 'alpha', 'feat-one'));
  w.setup();
  return { w, a, wt };
}

for (const sh of ['zsh', 'bash']) {
  const t = shellInstalled(sh) ? test : test.skip;
  const init = `eval "$(grove init ${sh})"`;

  t(`${sh}: grove <query> jumps the shell to the match`, () => {
    const { w, wt } = fixture();
    const r = runShell(w, sh, `${init}; grove feat-one; pwd`);
    assert.equal(r.code, 0, r.stderr);
    assert.equal(r.stdout, wt + '\n');
  });

  t(`${sh}: gv is an alias for grove`, () => {
    const { w, wt } = fixture();
    assert.equal(runShell(w, sh, `${init}; gv feat-one; pwd`).stdout, wt + '\n');
  });

  t(`${sh}: no match means no jump and the exit code is kept`, () => {
    const { w } = fixture();
    const r = runShell(w, sh, `${init}; grove nope; echo "code=$?"; pwd`);
    assert.equal(r.stdout, `code=3\n${w.base}\n`);
    assert.match(r.stderr, /nope/);
  });

  t(`${sh}: an error means no jump and exit 1`, () => {
    const w = makeWorld(); // no config
    const r = runShell(w, sh, `${init}; grove feat-one; echo "code=$?"; pwd`);
    assert.equal(r.stdout, `code=1\n${w.base}\n`);
  });

  t(`${sh}: other subcommands pass through unchanged`, () => {
    const { w, wt } = fixture();
    const r = runShell(w, sh, `${init}; grove path feat-one; pwd`);
    assert.equal(r.stdout, `${wt}\n${w.base}\n`);
    const j = runShell(w, sh, `${init}; grove path feat-one --json; echo "code=$?"; pwd`);
    assert.match(j.stdout, /^\{"version":1,.*\}\ncode=0\n/);
    assert.ok(j.stdout.endsWith(`${w.base}\n`));
  });

  t(`${sh}: grove root jumps from a worktree to the main checkout`, () => {
    const { w, a, wt } = fixture();
    const r = runShell(w, sh, `${init}; grove root; pwd`, { cwd: wt });
    assert.equal(r.stdout, a + '\n');
  });

  t(`${sh}: grove root stays in the main checkout`, () => {
    const { w, a } = fixture();
    assert.equal(runShell(w, sh, `${init}; grove root; pwd`, { cwd: a }).stdout, a + '\n');
  });

  t(`${sh}: grove root outside a repo jumps to the projects folder`, () => {
    const { w } = fixture();
    assert.equal(runShell(w, sh, `${init}; grove root; pwd`, { cwd: w.base }).stdout, w.projects + '\n');
  });

  t(`${sh}: grove root --print does not jump`, () => {
    const { w, a, wt } = fixture();
    const r = runShell(w, sh, `${init}; grove root --print; pwd`, { cwd: wt });
    assert.equal(r.stdout, `${a}\n${wt}\n`);
  });
}

test('init prints a function for grove and gv', () => {
  const w = makeWorld();
  for (const sh of ['zsh', 'bash']) {
    const r = w.run(['init', sh]);
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /grove\s*\(\)/);
    assert.match(r.stdout, /gv\s*\(\)/);
  }
});

test('init rejects an unknown shell with exit 1', () => {
  const w = makeWorld();
  const r = w.run(['init', 'fish']);
  assert.equal(r.code, 1);
  assert.match(r.stderr, /zsh|bash/);
});

test('init --json keeps the script: {version, script}', () => {
  const w = makeWorld();
  const plain = w.run(['init', 'zsh']).stdout.trimEnd();
  const r = w.run(['init', 'zsh', '--json']);
  assert.equal(r.code, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.version, 1);
  assert.equal(j.script, plain);
  assert.match(j.script, /grove\s*\(\)/);
});

test('`grove help` shows the usage and exits 0 (it is not a query)', () => {
  const w = makeWorld();
  const r = w.run(['help']);
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stdout, /^Usage: grove/);
});

test('root --print prints the main checkout path from a worktree', () => {
  const { w, a, wt } = fixture();
  const r = w.run(['root', '--print'], { cwd: wt });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.stdout, a + '\n');
});

test('root --json returns the path with version 1', () => {
  const { w, a, wt } = fixture();
  const r = w.run(['root', '--json'], { cwd: wt });
  assert.deepEqual(JSON.parse(r.stdout), { version: 1, path: a, inRepo: true });
});

test('root --json outside a repo returns the projects folder', () => {
  const { w } = fixture();
  const r = w.run(['root', '--json'], { cwd: w.base });
  assert.deepEqual(JSON.parse(r.stdout), { version: 1, path: w.projects, inRepo: false });
});

test('grove <query> without the function prints the path and never changes folder', () => {
  const { w, wt } = fixture();
  assert.equal(w.run(['feat-one']).stdout, wt + '\n');
});
