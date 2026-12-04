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
  writeFileSync(join(dir, `${dir.split('/').pop()}.txt`), 'x'); // distinct per worktree: distinct commits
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

// Commit on `branch`, merge it into main, then move main on, so the branch tip is behind main's tip.
// Branches made earlier and left alone (like feat-three) never got a commit: --merged skips them even though main is ahead.
const landed = (w, a, dir, branch) => {
  commit(w, dir);
  w.git(a, 'merge', '-q', '--ff-only', branch);
  writeFileSync(join(a, 'next.txt'), 'x');
  w.git(a, 'add', '.');
  w.git(a, 'commit', '-q', '-m', 'main moves on');
};

test('rm --merged without --yes only lists the merged, clean worktrees', () => {
  const { w, a, wt } = fixture(three);
  commit(w, wt.two); // unmerged
  landed(w, a, wt.one, 'feat-one');
  const r = w.run(['rm', '--merged', '--json']);
  assert.equal(r.code, 0, r.stdout + r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.dryRun, true);
  assert.deepEqual(j.removed.map((x) => x.branch), ['feat-one']); // feat-three never had a commit
  assert.ok(existsSync(wt.one) && existsSync(wt.two) && existsSync(wt.three));
  const text = w.run(['rm', '--merged']);
  assert.match(text.stdout, /Would remove .*feat-one/);
  assert.match(text.stderr, /--yes/);
});

test('rm --merged skips a dirty worktree and a fresh one whose tip equals the default branch tip', () => {
  const { w, a, wt } = fixture(three);
  landed(w, a, wt.one, 'feat-one');
  writeFileSync(join(wt.one, 'new.txt'), 'x'); // merged but dirty
  w.git(wt.two, 'reset', '-q', '--hard', 'main'); // tip == main tip: fresh
  const j = JSON.parse(w.run(['rm', '--merged', '--yes', '--repo', a, '--json']).stdout);
  assert.deepEqual(j.removed, []);
  assert.deepEqual(j.failed, []);
  assert.ok(existsSync(wt.one) && existsSync(wt.two));
});

test('rm --merged --yes removes them, never a main checkout, and --delete-branch deletes their branches', () => {
  const { w, a, wt } = fixture(three);
  commit(w, wt.two);
  landed(w, a, wt.one, 'feat-one');
  const r = w.run(['rm', '--merged', '--yes', '--delete-branch', '--repo', a, '--json']);
  assert.equal(r.code, 0, r.stdout + r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.dryRun, false);
  assert.deepEqual(j.removed.map((x) => [x.branch, x.branchDeleted]).sort(), [['feat-one', true]]);
  assert.ok(!existsSync(wt.one) && existsSync(wt.two) && existsSync(wt.three) && existsSync(join(a, '.git')));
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
  landed(w, a, wt.one, 'feat-one');
  assert.equal(w.run(['rm', '--merged', 'feat-one']).code, 1);
  const j = JSON.parse(w.run(['rm', '--merged', '--yes', '--json'], { cwd: a }).stdout);
  assert.equal(j.removed.length, 1);
  assert.ok(!existsSync(wt.one) && existsSync(wt.three));
});

test('rm --merged skips a branch that never got a commit, even after main moves on; a committed and merged one is selected', () => {
  const { w, a, wt } = fixture(three);
  commit(w, wt.one);
  w.git(a, 'merge', '-q', '--ff-only', 'feat-one');
  commit(w, a); // main moves on: feat-two and feat-three are now strictly behind it
  const j = JSON.parse(w.run(['rm', '--merged', '--repo', a, '--json']).stdout);
  assert.deepEqual(j.removed.map((x) => x.branch), ['feat-one']);
});

test('rm --merged selects a committed branch fast-forwarded into main, tip equal to the main tip; a fresh branch at the main tip stays skipped', () => {
  const { w, a, wt } = fixture(three);
  commit(w, wt.one);
  w.git(a, 'merge', '-q', '--ff-only', 'feat-one'); // main tip == feat-one tip, no commit after
  const j = JSON.parse(w.run(['rm', '--merged', '--repo', a, '--json']).stdout);
  assert.deepEqual(j.removed.map((x) => x.branch), ['feat-one']); // feat-two, feat-three: fresh, now also at main's tip
});

test('rm --merged without a branch reflog falls back to the ancestor check', () => {
  const { w, a, wt } = fixture(three);
  commit(w, a); // main moves on
  w.git(a, 'reflog', 'expire', '--expire=now', '--all'); // no reflog left to say the branches are fresh
  const j = JSON.parse(w.run(['rm', '--merged', '--repo', a, '--json']).stdout);
  assert.deepEqual(j.removed.map((x) => x.branch).sort(), ['feat-one', 'feat-three', 'feat-two']);
  assert.ok(existsSync(wt.one));
});

test('rm --dry-run lists what a plain rm would remove, for one query or several, and removes nothing', () => {
  const { w, a, wt } = fixture(three);
  const many = JSON.parse(w.run(['rm', 'feat-one', 'feat-two', '--dry-run', '--json']).stdout);
  assert.equal(many.dryRun, true);
  assert.deepEqual(many.removed.map((x) => x.branch), ['feat-one', 'feat-two']);
  const one = JSON.parse(w.run(['rm', 'feat-three', '--dry-run', '--delete-branch', '--json']).stdout);
  assert.equal(one.dryRun, true);
  assert.deepEqual(one.removed.map((x) => x.branch), ['feat-three']);
  const text = w.run(['rm', 'feat-one', '--dry-run']);
  assert.match(text.stdout, /Would remove .*feat-one/);
  assert.doesNotMatch(text.stderr, /--yes/);
  assert.ok(existsSync(wt.one) && existsSync(wt.two) && existsSync(wt.three));
  assert.ok(branches(w, a).includes('feat-one'));
});

test('rm --dry-run still reports a dirty worktree and a main checkout as failed', () => {
  const { w, a, wt } = fixture(three);
  writeFileSync(join(wt.one, 'new.txt'), 'x');
  const j = JSON.parse(w.run(['rm', 'feat-one', 'main', 'feat-two', '--repo', a, '--dry-run', '--json']).stdout);
  assert.deepEqual(j.failed.map((f) => f.code).sort(), ['dirty', 'main_checkout']);
  assert.deepEqual(j.removed.map((x) => x.branch), ['feat-two']);
});

test('rm with several queries exits 3 when all are no_match, 2 when all are many_matches, else 1', () => {
  const { w } = fixture(three);
  assert.equal(w.run(['rm', 'nope', 'zzz']).code, 3);
  assert.equal(w.run(['rm', 'feat', 'feat-t']).code, 2);
  assert.equal(w.run(['rm', 'nope', 'feat']).code, 1);
});

test('rm --delete-branch never deletes when the repo has no origin/HEAD and no main or master', () => {
  const { w, a, wt } = fixture(three);
  w.git(a, 'branch', '-m', 'main', 'trunk');
  const r = w.run(['rm', 'feat-one', '--delete-branch', '--repo', a, '--json']);
  assert.equal(r.code, 0, r.stdout + r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.branchDeleted, false);
  assert.match(j.note, /feat-one.*kept/);
  assert.ok(branches(w, a).includes('feat-one'));
  const m = JSON.parse(w.run(['rm', '--merged', '--yes', '--repo', a, '--json']).stdout);
  assert.deepEqual(m.removed, []);
  assert.ok(existsSync(wt.two));
});

test('rm treats a query as a path only when it has a slash or starts with . or ~', () => {
  const { w, a } = fixture();
  const dir = join(w.root, 'alpha');
  const byFolder = w.addWorktree(a, 'bar', join(dir, 'foo')); // folder foo, branch bar
  const byBranch = w.addWorktree(a, 'foo', join(dir, 'baz')); // branch foo, folder baz
  w.setup();
  const r = w.run(['rm', 'foo', '--repo', a, '--json'], { cwd: dir });
  assert.equal(r.code, 2, r.stdout + r.stderr); // a name match: both are matches
  assert.ok(existsSync(byFolder) && existsSync(byBranch));
  const p = w.run(['rm', './foo', '--repo', a], { cwd: dir });
  assert.equal(p.code, 0, p.stdout + p.stderr);
  assert.ok(!existsSync(byFolder) && existsSync(byBranch));
});

test('rm: a git failure is a typed error (git_failed), not a raw "usage" error', () => {
  const { w, wt } = fixture(specs);
  rmSync(wt.one, { recursive: true }); // git still lists it; `git status` inside it fails
  const r = w.run(['rm', 'feat-one', '--json']);
  assert.equal(r.code, 1);
  assert.equal(JSON.parse(r.stdout).code, 'git_failed');
});
