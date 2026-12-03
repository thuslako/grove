import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { makeWorld } from './harness.mjs';

function fixture() {
  const w = makeWorld();
  const a = w.makeRepo('alpha');
  const b = w.makeRepo('beta');
  const wtA = w.addWorktree(a, 'feat-one', join(w.root, 'alpha', 'feat-one'));
  // A worktree made by another tool, outside the grove root.
  const wtB = w.addWorktree(b, 'lukundu/fix-login', join(b, '.claude', 'worktrees', 'fix-login'));
  w.setup();
  return { w, a, b, wtA, wtB };
}

test('path prints only the worktree path for an exact branch', () => {
  const { w, wtA } = fixture();
  const r = w.run(['path', 'feat-one']);
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.stdout, wtA + '\n');
});

test('path finds a branch in any known repo, wherever git lists the worktree', () => {
  const { w, wtB } = fixture();
  assert.equal(w.run(['path', 'lukundu/fix-login']).stdout, wtB + '\n');
});

test('path finds the main checkout by its branch', () => {
  const { w } = fixture();
  const solo = w.makeRepo('gamma');
  w.git(solo, 'checkout', '-q', '-b', 'solo');
  w.run(['scan']);
  assert.equal(w.run(['path', 'solo']).stdout, solo + '\n');
});

test('path reads git live: a worktree made after setup is found without a scan', () => {
  const { w, a } = fixture();
  const late = w.addWorktree(a, 'late', join(w.root, 'alpha', 'late'));
  assert.equal(w.run(['path', 'late']).stdout, late + '\n');
});

test('path exits 3 when no branch matches exactly', () => {
  const { w } = fixture();
  const r = w.run(['path', 'zzz']);
  assert.equal(r.code, 3);
  assert.equal(r.stdout, '');
  assert.match(r.stderr, /zzz/);
});

test('path --json returns path, branch and repo with version 1', () => {
  const { w, a, wtA } = fixture();
  const r = w.run(['path', 'feat-one', '--json']);
  assert.equal(r.code, 0);
  assert.deepEqual(JSON.parse(r.stdout), { version: 1, path: wtA, branch: 'feat-one', repo: a });
});

test('path --json no match exits 3 with code and message', () => {
  const { w } = fixture();
  const r = w.run(['path', 'nope', '--json']);
  assert.equal(r.code, 3);
  const out = JSON.parse(r.stdout);
  assert.equal(out.version, 1);
  assert.equal(out.code, 'no_match');
  assert.equal(typeof out.message, 'string');
});

test('path without a config exits 1', () => {
  const w = makeWorld();
  const r = w.run(['path', 'x']);
  assert.equal(r.code, 1);
  assert.match(r.stderr, /setup/);
});

test('path without a query exits 1', () => {
  const { w } = fixture();
  assert.equal(w.run(['path']).code, 1);
});

test('path accepts a worktree absolute path, with a trailing slash, or relative to the cwd', () => {
  const { w, wtB } = fixture();
  assert.equal(w.run(['path', wtB]).stdout, wtB + '\n');
  assert.equal(w.run(['path', wtB + '/']).stdout, wtB + '\n');
  assert.equal(w.run(['path', './fix-login'], { cwd: join(wtB, '..') }).stdout, wtB + '\n');
  assert.equal(w.run(['path', '.'], { cwd: wtB }).stdout, wtB + '\n');
});

test('path: a bare name is a name match even when it also names a folder in the cwd', () => {
  const { w, a } = fixture();
  const dir = join(w.root, 'alpha');
  const byFolder = w.addWorktree(a, 'bar', join(dir, 'foo'));
  const byBranch = w.addWorktree(a, 'foo', join(dir, 'baz'));
  w.setup();
  assert.equal(w.run(['path', 'foo', '--repo', a], { cwd: dir }).code, 2);
  assert.equal(w.run(['path', './foo', '--repo', a], { cwd: dir }).stdout, byFolder + '\n');
  assert.equal(w.run(['path', 'baz', '--repo', a], { cwd: dir }).stdout, byBranch + '\n');
});

test('path finds a worktree of the current repo even when the repo is not in the config', () => {
  const { w } = fixture();
  const solo = w.makeRepo('solo', join(w.base, 'elsewhere'));
  const p = w.addWorktree(solo, 'solo-77', join(w.root, 'solo', 'solo-77'));
  const r = w.run(['path', 'solo-77'], { cwd: solo });
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.stdout, p + '\n');
});
