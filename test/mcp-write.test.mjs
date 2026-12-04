import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fixture } from './harness.mjs';
import { startMcp } from './mcp-harness.mjs';

const call = (mcp, name, args) => mcp.modern('tools/call', { name, arguments: args });
const grove = (repo, settings) => writeFileSync(join(repo, '.grove.json'), JSON.stringify(settings));

test('tools/list includes create_worktree and remove_worktree', async () => {
  const { w } = fixture();
  const mcp = startMcp(w);
  const r = await mcp.modern('tools/list');
  const names = r.result.tools.map((t) => t.name);
  assert.ok(names.includes('create_worktree') && names.includes('remove_worktree'));
  await mcp.close();
});

test('create_worktree makes a worktree for a ticket and says it was made', async () => {
  const { w, a } = fixture();
  const mcp = startMcp(w);
  const r = await call(mcp, 'create_worktree', { name: 'work-9', repo: a, no_fetch: true });
  const s = r.result.structuredContent;
  assert.equal(r.result.isError, undefined);
  assert.equal(s.version, 1);
  assert.equal(s.path, join(w.root, 'alpha', 'work-9'));
  assert.equal(s.branch, 'work-9');
  assert.equal(s.repo, a);
  assert.equal(s.created, true);
  assert.ok(existsSync(s.path));
  const again = await call(mcp, 'create_worktree', { name: 'work-9', repo: a });
  assert.equal(again.result.structuredContent.created, false);
  assert.equal(again.result.structuredContent.path, s.path);
  await mcp.close();
});

test('create_worktree: a failed setup step is an error result naming the step; worktree kept', async () => {
  const { w, a } = fixture();
  grove(a, { run: ['exit 3'] });
  const mcp = startMcp(w);
  const r = await call(mcp, 'create_worktree', { name: 'work-10', repo: a });
  assert.equal(r.result.isError, true);
  assert.equal(r.result.structuredContent.code, 'step_failed');
  assert.match(r.result.structuredContent.message, /exit 3/);
  assert.deepEqual(r.result.structuredContent.steps, [{ type: 'run', command: 'exit 3', ok: false, exitCode: 3 }]);
  assert.ok(existsSync(join(w.root, 'alpha', 'work-10')));
  await mcp.close();
});

test('create_worktree: setup step output never reaches stdout (it would corrupt JSON-RPC)', async () => {
  const { w, a } = fixture();
  grove(a, { run: ['echo OUT-$((40+2))', 'echo ERR-$((40+2)) >&2'] });
  const mcp = startMcp(w);
  const r = await call(mcp, 'create_worktree', { name: 'work-11', repo: a });
  assert.equal(r.result.structuredContent.steps.length, 2);
  await mcp.close();
  // The harness parses every stdout line as JSON, so a stray line would have thrown.
  assert.ok(mcp.lines.length >= 1);
  assert.ok(!JSON.stringify(mcp.lines).includes('OUT-42'));
  assert.match(mcp.stderr(), /OUT-42/);
});

test('create_worktree outside a repo without repo is an error result; bad params are -32602', async () => {
  const { w } = fixture();
  const mcp = startMcp(w);
  const r = await call(mcp, 'create_worktree', { name: 'x' });
  assert.equal(r.result.isError, true);
  assert.equal(r.result.structuredContent.code, 'usage');
  assert.equal((await call(mcp, 'create_worktree', {})).error.code, -32602);
  assert.equal((await call(mcp, 'create_worktree', { name: 'x', no_fetch: 'yes' })).error.code, -32602);
  await mcp.close();
});

test('remove_worktree removes a clean worktree and can delete a merged branch', async () => {
  const { w, wt } = fixture({ x: ['a', 'work-5'] });
  const mcp = startMcp(w);
  const r = await call(mcp, 'remove_worktree', { query: 'work-5', delete_branch: true });
  const s = r.result.structuredContent;
  assert.equal(r.result.isError, undefined);
  assert.equal(s.removed.path, wt.x);
  assert.equal(s.branchDeleted, true);
  assert.ok(!existsSync(wt.x));
  await mcp.close();
});

test('remove_worktree refuses a dirty worktree unless force', async () => {
  const { w, wt } = fixture({ x: ['a', 'work-6'] });
  writeFileSync(join(wt.x, 'dirty.txt'), 'x');
  const mcp = startMcp(w);
  const r = await call(mcp, 'remove_worktree', { query: 'work-6' });
  assert.equal(r.result.isError, true);
  assert.equal(r.result.structuredContent.code, 'dirty');
  assert.ok(existsSync(wt.x));
  const f = await call(mcp, 'remove_worktree', { query: 'work-6', force: true });
  assert.equal(f.result.isError, undefined);
  assert.ok(!existsSync(wt.x));
  await mcp.close();
});

test('remove_worktree keeps an unmerged branch and says why', async () => {
  const { w, wt } = fixture({ x: ['a', 'work-7'] });
  writeFileSync(join(wt.x, 'f.txt'), 'x');
  w.git(wt.x, 'add', '.');
  w.git(wt.x, 'commit', '-q', '-m', 'work');
  const mcp = startMcp(w);
  const r = await call(mcp, 'remove_worktree', { query: 'work-7', delete_branch: true });
  assert.equal(r.result.structuredContent.branchDeleted, false);
  assert.match(r.result.structuredContent.note, /not merged/);
  await mcp.close();
});

test('remove_worktree never removes a main checkout', async () => {
  const { w, a } = fixture();
  const mcp = startMcp(w);
  const r = await call(mcp, 'remove_worktree', { query: 'alpha', force: true });
  assert.equal(r.result.isError, true);
  assert.equal(r.result.structuredContent.code, 'main_checkout');
  assert.ok(existsSync(a));
  await mcp.close();
});

test('remove_worktree: many matches and no match are error results; missing query is -32602', async () => {
  const { w, wt } = fixture({ x: ['a', 'work-8-one'], y: ['b', 'work-8-two'] });
  const mcp = startMcp(w);
  const many = await call(mcp, 'remove_worktree', { query: 'work-8' });
  assert.equal(many.result.isError, true);
  assert.equal(many.result.structuredContent.code, 'many_matches');
  assert.ok(existsSync(wt.x) && existsSync(wt.y));
  const none = await call(mcp, 'remove_worktree', { query: 'zzz-nope' });
  assert.equal(none.result.structuredContent.code, 'no_match');
  assert.equal((await call(mcp, 'remove_worktree', {})).error.code, -32602);
  await mcp.close();
});

test('remove_worktree with queries removes many; isError is true when any failed', async () => {
  const { w, wt } = fixture({ x: ['a', 'work-20'], y: ['a', 'work-21'] });
  writeFileSync(join(wt.y, 'dirty.txt'), 'x');
  const mcp = startMcp(w);
  const r = await call(mcp, 'remove_worktree', { queries: ['work-20', 'work-21'] });
  const s = r.result.structuredContent;
  assert.equal(r.result.isError, true);
  assert.deepEqual(s.removed.map((x) => x.branch), ['work-20']);
  assert.deepEqual(s.failed.map((x) => x.code), ['dirty']);
  assert.ok(!existsSync(wt.x) && existsSync(wt.y));
  assert.equal((await call(mcp, 'remove_worktree', { query: 'a', queries: ['b'] })).error.code, -32602);
  assert.equal((await call(mcp, 'remove_worktree', { queries: [1] })).error.code, -32602);
  await mcp.close();
});

test('remove_worktree with merged lists first and removes only with yes', async () => {
  const { w, a, wt } = fixture({ x: ['a', 'work-22'] });
  writeFileSync(join(wt.x, 'w.txt'), 'x');
  w.git(wt.x, 'add', '.');
  w.git(wt.x, 'commit', '-q', '-m', 'work');
  w.git(a, 'merge', '-q', '--ff-only', 'work-22');
  writeFileSync(join(a, 'next.txt'), 'x');
  w.git(a, 'add', '.');
  w.git(a, 'commit', '-q', '-m', 'main moves on'); // a branch equal to main's tip would count as fresh
  const mcp = startMcp(w);
  const dry = await call(mcp, 'remove_worktree', { merged: true, repo: w.projects + '/alpha' });
  assert.equal(dry.result.structuredContent.dryRun, true);
  assert.equal(dry.result.structuredContent.removed.length, 1);
  assert.ok(existsSync(wt.x));
  const real = await call(mcp, 'remove_worktree', { merged: true, yes: true, repo: w.projects + '/alpha' });
  assert.equal(real.result.structuredContent.dryRun, false);
  assert.ok(!existsSync(wt.x));
  await mcp.close();
});

test('remove_worktree with dry_run lists and removes nothing, for query and queries', async () => {
  const { w, wt } = fixture({ x: ['a', 'work-30'], y: ['a', 'work-31'] });
  const mcp = startMcp(w);
  const one = await call(mcp, 'remove_worktree', { query: 'work-30', dry_run: true });
  assert.equal(one.result.structuredContent.dryRun, true);
  assert.deepEqual(one.result.structuredContent.removed.map((x) => x.branch), ['work-30']);
  const many = await call(mcp, 'remove_worktree', { queries: ['work-30', 'work-31'], dry_run: true });
  assert.equal(many.result.structuredContent.removed.length, 2);
  assert.ok(existsSync(wt.x) && existsSync(wt.y));
  await mcp.close();
});

test('create_worktree: a ping during a slow setup step is answered before the step ends', async () => {
  const { w, a } = fixture();
  grove(a, { run: ['node -e "setTimeout(() => {}, 2000)"'] });
  const mcp = startMcp(w);
  const create = call(mcp, 'create_worktree', { name: 'work-12', repo: a, no_fetch: true });
  await new Promise((r) => setTimeout(r, 300)); // let the server reach the slow step
  const ping = await mcp.modern('ping');
  assert.deepEqual(ping.result, {});
  assert.ok(!mcp.lines.some((m) => m.result?.structuredContent), 'create must still be running');
  assert.equal((await create).result.structuredContent.created, true);
  await mcp.close();
});
