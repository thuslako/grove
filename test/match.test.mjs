import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './harness.mjs';

test('a ticket key matches a branch with a prefix segment, ignoring case', () => {
  const { w, wt } = fixture({ x: ['a', 'lukundu/work-234-fix-login'] });
  const r = w.run(['path', 'WORK-234']);
  assert.equal(r.code, 0, r.stderr);
  assert.equal(r.stdout, wt.x + '\n');
});

test('a bare number matches a whole number token and never a longer number', () => {
  const { w, wt } = fixture({ x: ['a', '234-fix-login'], y: ['b', '1234-other'] });
  assert.equal(w.run(['path', '234']).stdout, wt.x + '\n');
  assert.equal(w.run(['path', '99']).code, 3);
  const only = fixture({ y: ['b', '1234-other'] });
  assert.equal(only.w.run(['path', '234']).code, 3);
});

test('a worktree is matched by its folder name too', () => {
  const { w, wt } = fixture({ x: ['a', 'topic', 'folder-name-9'] });
  assert.equal(w.run(['path', 'folder-name-9']).stdout, wt.x + '\n');
});

test('exact beats prefix beats substring, so a better rank wins without a tie', () => {
  const { w, a, wt } = fixture({
    sub: ['a', 'x-login-y'], pre: ['a', 'login-page'], exact: ['a', 'login'],
  });
  assert.equal(w.run(['path', 'login']).stdout, wt.exact + '\n');
  w.git(a, 'worktree', 'remove', wt.exact);
  assert.equal(w.run(['path', 'login']).stdout, wt.pre + '\n');
  w.git(a, 'worktree', 'remove', wt.pre);
  assert.equal(w.run(['path', 'login']).stdout, wt.sub + '\n');
});
