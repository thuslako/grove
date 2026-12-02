import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './harness.mjs';

const TTY = { GROVE_FORCE_TTY: '1' };

function two() {
  return fixture({ x: ['a', 'work-234-x'], y: ['b', 'work-234-y'] });
}

test('person mode: many matches show a numbered list on stderr; the choice prints only the path', () => {
  const { w, wt } = two();
  const r = w.run(['work-234'], { env: TTY, input: '2\n' });
  assert.equal(r.code, 0, r.stderr);
  assert.match(r.stderr, /1\b.*\n.*2\b/s);
  assert.match(r.stderr, /work-234-x/);
  assert.match(r.stderr, /work-234-y/);
  const chosen = r.stdout.trim();
  assert.ok([wt.x, wt.y].includes(chosen), chosen);
  assert.equal(chosen.split('\n').length, 1);
});

test('person mode: each number picks a different entry', () => {
  const { w, wt } = two();
  const one = w.run(['work-234'], { env: TTY, input: '1\n' }).stdout.trim();
  const second = w.run(['work-234'], { env: TTY, input: '2\n' }).stdout.trim();
  assert.deepEqual([one, second].sort(), [wt.x, wt.y].sort());
});

test('person mode: empty input cancels with no path and a non-zero exit', () => {
  const { w } = two();
  const r = w.run(['work-234'], { env: TTY, input: '\n' });
  assert.notEqual(r.code, 0);
  assert.equal(r.stdout, '');
});

test('person mode: closed stdin cancels', () => {
  const { w } = two();
  const r = w.run(['work-234'], { env: TTY, input: '' });
  assert.notEqual(r.code, 0);
  assert.equal(r.stdout, '');
});

test('person mode: a bad choice fails with no path', () => {
  const { w } = two();
  const r = w.run(['work-234'], { env: TTY, input: '9\n' });
  assert.notEqual(r.code, 0);
  assert.equal(r.stdout, '');
});

test('agent mode: many matches still exit 2 with no prompt', () => {
  const { w } = two();
  const r = w.run(['work-234'], { input: '1\n' });
  assert.equal(r.code, 2);
});

test('--json is agent mode even with a forced TTY', () => {
  const { w } = two();
  const r = w.run(['work-234', '--json'], { env: TTY, input: '1\n' });
  assert.equal(r.code, 2);
  assert.equal(JSON.parse(r.stdout).code, 'many_matches');
});

test('person mode: one match jumps with no prompt', () => {
  const { w, wt } = fixture({ x: ['a', 'work-234-x'], y: ['b', 'other-9'] });
  const r = w.run(['work-234'], { env: TTY, input: '' });
  assert.equal(r.code, 0);
  assert.equal(r.stdout.trim(), wt.x);
});

test('person mode: no query lists every worktree to pick from', () => {
  const { w, a, b, wt } = two();
  const r = w.run([], { env: TTY, input: '1\n' });
  assert.equal(r.code, 0, r.stderr);
  for (const p of [a, b, wt.x, wt.y]) assert.ok(r.stderr.includes(p), p);
  assert.ok([a, b, wt.x, wt.y].includes(r.stdout.trim()));
});

test('agent mode: no query lists like grove ls', () => {
  const { w } = two();
  const r = w.run([]);
  assert.equal(r.code, 0);
  assert.equal(r.stdout.trim(), w.run(['ls']).stdout.trim());
});

test('agent mode: no query with --json lists worktrees', () => {
  const { w } = two();
  const out = JSON.parse(w.run(['--json'], { env: TTY }).stdout);
  assert.equal(out.version, 1);
  assert.equal(out.worktrees.length, 4);
});
