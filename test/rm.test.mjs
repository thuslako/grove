import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, rmSync, writeFileSync } from 'node:fs';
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

test('rm --delete-branch: merged into the default branch counts even when the main checkout has another branch checked out', () => {
  const { w, a, wt } = fixture(specs);
  writeFileSync(join(wt.one, 'f.txt'), 'x');
  w.git(wt.one, 'add', '.');
  w.git(wt.one, 'commit', '-q', '-m', 'work');
  // main moves to feat-one's commit; the main checkout's HEAD sits on another branch.
  w.git(a, 'checkout', '-q', '-b', 'elsewhere');
  w.git(a, 'branch', '-f', 'main', 'feat-one');
  const r = w.run(['rm', 'feat-one', '--delete-branch', '--json']);
  assert.equal(r.code, 0, r.stdout + r.stderr);
  const j = JSON.parse(r.stdout);
  assert.ok(!existsSync(wt.one));
  assert.equal(j.branchDeleted, true);
  assert.ok(!branches(w, a).includes('feat-one'));
});

test('rm accepts a worktree absolute path as the query', () => {
  const { w, a, wt } = fixture(specs);
  const r = w.run(['rm', wt.one, '--repo', a]);
  assert.equal(r.code, 0, r.stdout + r.stderr);
  assert.ok(!existsSync(wt.one));
  assert.ok(existsSync(wt.two));
});

const three = { one: ['a', 'feat-one'], two: ['a', 'feat-two'], three: ['a', 'feat-three'] };
const commit = (w, dir) => {
  writeFileSync(join(dir, 'f.txt'), 'x');
  w.git(dir, 'add', '.');
  w.git(dir, 'commit', '-q', '-m', 'work');
};

test('rm with several queries removes each and reports them in one result', () => {
  const { w, a, wt } = fixture(three);
  const r = w.run(['rm', 'feat-one', wt.two, '--delete-branch', '--json']);
  assert.equal(r.code, 0, r.stdout + r.stderr);
  const j = JSON.parse(r.stdout);
  assert.deepEqual(j, {
    version: 1,
    dryRun: false,
    aborted: false,
    removed: [
      { query: 'feat-one', path: wt.one, branch: 'feat-one', repo: a, branchDeleted: true, note: null },
      { query: wt.two, path: wt.two, branch: 'feat-two', repo: a, branchDeleted: true, note: null },
    ],
    failed: [],
  });
  assert.ok(!existsSync(wt.one) && !existsSync(wt.two) && existsSync(wt.three));
});

test('rm with several queries removes nothing when any query has no match or many matches, and reports every problem', () => {
  const { w, wt } = fixture(three);
  const r = w.run(['rm', 'feat-one', 'nope', 'feat', '--json']);
  assert.equal(r.code, 1);
  const j = JSON.parse(r.stdout);
  assert.equal(j.aborted, true);
  assert.deepEqual(j.removed, []);
  assert.deepEqual(j.failed.map((f) => [f.query, f.code]), [['nope', 'no_match'], ['feat', 'many_matches']]);
  assert.equal(j.failed[1].matches.length, 3);
  assert.ok(existsSync(wt.one) && existsSync(wt.two) && existsSync(wt.three));
});

test('rm with several queries: a dirty worktree is reported and the others are still removed', () => {
  const { w, wt } = fixture(three);
  writeFileSync(join(wt.one, 'new.txt'), 'x');
  const r = w.run(['rm', 'feat-one', 'feat-two', '--json']);
  assert.equal(r.code, 1);
  const j = JSON.parse(r.stdout);
  assert.equal(j.aborted, false);
  assert.deepEqual(j.removed.map((x) => x.branch), ['feat-two']);
  assert.deepEqual(j.failed.map((f) => [f.query, f.code]), [['feat-one', 'dirty']]);
  assert.ok(existsSync(wt.one) && !existsSync(wt.two));
});

test('rm with several queries: a main checkout is refused and the others are removed; the same worktree twice is removed once', () => {
  const { w, a, wt } = fixture(three);
  const r = w.run(['rm', 'main', 'feat-one', wt.one, '--repo', a, '--json']);
  assert.equal(r.code, 1);
  const j = JSON.parse(r.stdout);
  assert.deepEqual(j.failed.map((f) => [f.query, f.code]), [['main', 'main_checkout']]);
  assert.equal(j.removed.length, 1);
  assert.ok(!existsSync(wt.one) && existsSync(join(a, '.git')));
});

test('rm --merged without --yes only lists the merged, clean worktrees', () => {
  const { w, wt } = fixture(three);
  commit(w, wt.two); // unmerged
  writeFileSync(join(wt.three, 'new.txt'), 'x'); // merged but dirty
  const r = w.run(['rm', '--merged', '--json']);
  assert.equal(r.code, 0, r.stdout + r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.dryRun, true);
  assert.deepEqual(j.removed.map((x) => x.branch), ['feat-one']);
  assert.ok(existsSync(wt.one) && existsSync(wt.two) && existsSync(wt.three));
  const text = w.run(['rm', '--merged']);
  assert.match(text.stdout, /Would remove .*feat-one/);
  assert.match(text.stderr, /--yes/);
});

test('rm --merged --yes removes them, never a main checkout, and --delete-branch deletes their branches', () => {
  const { w, a, wt } = fixture(three);
  commit(w, wt.two);
  const r = w.run(['rm', '--merged', '--yes', '--delete-branch', '--repo', a, '--json']);
  assert.equal(r.code, 0, r.stdout + r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.dryRun, false);
  assert.deepEqual(j.removed.map((x) => [x.branch, x.branchDeleted]).sort(), [['feat-one', true], ['feat-three', true]]);
  assert.ok(!existsSync(wt.one) && existsSync(wt.two) && !existsSync(wt.three) && existsSync(join(a, '.git')));
  assert.ok(branches(w, a).includes('feat-two') && !branches(w, a).includes('feat-one'));
});

test('rm --merged counts a branch merged into origin/<default> when local main is behind', () => {
  const { w, a, wt } = fixture(three);
  commit(w, wt.one);
  w.git(a, 'push', '-q', 'origin', 'feat-one:main'); // origin/main moves; local main stays behind
  w.git(a, 'fetch', '-q', 'origin');
  const j = JSON.parse(w.run(['rm', '--merged', '--yes', '--repo', a, '--json']).stdout);
  assert.ok(j.removed.some((x) => x.branch === 'feat-one'));
  assert.ok(!existsSync(wt.one));
});

test('rm --merged takes no query and works from inside a repo without --repo', () => {
  const { w, a, wt } = fixture(three);
  assert.equal(w.run(['rm', '--merged', 'feat-one']).code, 1);
  const j = JSON.parse(w.run(['rm', '--merged', '--yes', '--json'], { cwd: a }).stdout);
  assert.equal(j.removed.length, 3);
  assert.ok(!existsSync(wt.one));
});

test('rm: a git failure is a typed error (git_failed), not a raw "usage" error', () => {
  const { w, wt } = fixture(specs);
  rmSync(wt.one, { recursive: true }); // git still lists it; `git status` inside it fails
  const r = w.run(['rm', 'feat-one', '--json']);
  assert.equal(r.code, 1);
  assert.equal(JSON.parse(r.stdout).code, 'git_failed');
});
