import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fixture } from './harness.mjs';

const specs = { one: ['a', 'feat-one'], two: ['a', 'feat-two'] };
const branches = (w, repo) => w.git(repo, 'branch', '--format=%(refname:short)').split('\n');

test('rm removes the one matching worktree and keeps the branch', () => {
  const { w, a, wt } = fixture(specs);
  const r = w.run(['rm', 'feat-one']);
  assert.equal(r.code, 0, r.stderr);
  assert.ok(!existsSync(wt.one));
  assert.ok(existsSync(wt.two));
  assert.ok(branches(w, a).includes('feat-one'));
});

test('rm with several matches exits 2 and removes nothing', () => {
  const { w, wt } = fixture(specs);
  const r = w.run(['rm', 'feat']);
  assert.equal(r.code, 2);
  assert.ok(existsSync(wt.one) && existsSync(wt.two));
});

test('rm with no match exits 3', () => {
  const { w } = fixture(specs);
  assert.equal(w.run(['rm', 'nope']).code, 3);
});

test('rm refuses a worktree with uncommitted changes unless --force', () => {
  const { w, wt } = fixture(specs);
  writeFileSync(join(wt.one, 'README.md'), 'edited');
  const r = w.run(['rm', 'feat-one']);
  assert.equal(r.code, 1);
  assert.match(r.stderr, /uncommitted/);
  assert.ok(existsSync(wt.one));
  assert.equal(w.run(['rm', 'feat-one', '--force']).code, 0);
  assert.ok(!existsSync(wt.one));
});

test('rm refuses a worktree with untracked files unless --force', () => {
  const { w, wt } = fixture(specs);
  writeFileSync(join(wt.one, 'new.txt'), 'x');
  assert.equal(w.run(['rm', 'feat-one']).code, 1);
  assert.ok(existsSync(wt.one));
  assert.equal(w.run(['rm', 'feat-one', '--force']).code, 0);
});

test('rm never removes a main checkout, even with --force', () => {
  const { w, a } = fixture(specs);
  for (const args of [['rm', 'main'], ['rm', 'main', '--force']]) {
    const r = w.run([...args, '--repo', a]);
    assert.equal(r.code, 1);
    assert.match(r.stderr, /main checkout/);
    assert.ok(existsSync(join(a, '.git')));
  }
});

test('rm --delete-branch deletes a merged branch', () => {
  const { w, a, wt } = fixture(specs);
  const r = w.run(['rm', 'feat-one', '--delete-branch', '--json']);
  assert.equal(r.code, 0, r.stderr);
  assert.ok(!branches(w, a).includes('feat-one'));
  assert.equal(JSON.parse(r.stdout).branchDeleted, true);
  assert.ok(!existsSync(wt.one));
});

test('rm --delete-branch keeps an unmerged branch and says why', () => {
  const { w, a, wt } = fixture(specs);
  writeFileSync(join(wt.one, 'f.txt'), 'x');
  w.git(wt.one, 'add', '.');
  w.git(wt.one, 'commit', '-q', '-m', 'work');
  const r = w.run(['rm', 'feat-one', '--delete-branch']);
  assert.equal(r.code, 0, r.stderr);
  assert.ok(!existsSync(wt.one));
  assert.ok(branches(w, a).includes('feat-one'));
  assert.match(r.stdout, /not merged/);
});

test('rm --json returns what was removed', () => {
  const { w, a, wt } = fixture(specs);
  const j = JSON.parse(w.run(['rm', 'feat-one', '--json']).stdout);
  assert.deepEqual(j, {
    version: 1,
    removed: { path: wt.one, branch: 'feat-one', repo: a },
    branchDeleted: false,
    note: null,
  });
});

test('rm works when run from inside the worktree being removed', () => {
  const { w, wt } = fixture(specs);
  const r = w.run(['rm', 'feat-one'], { cwd: wt.one });
  assert.equal(r.code, 0, r.stderr);
  assert.ok(!existsSync(wt.one));
});
