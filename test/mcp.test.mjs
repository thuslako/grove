import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { mkdirSync, cpSync } from 'node:fs';
import { fixture } from './harness.mjs';
import { startMcp } from './mcp-harness.mjs';
import { childEnv } from './env.mjs';

const DIST = join(dirname(fileURLToPath(import.meta.url)), '..', 'dist');
const TOOLS = ['find_worktree', 'list_worktrees', 'main_checkout', 'create_worktree', 'remove_worktree'];

const call = (mcp, name, args) => mcp.modern('tools/call', { name, arguments: args });

test('stateless style: tools/list returns the read tools with object input schemas', async () => {
  const { w } = fixture();
  const mcp = startMcp(w);
  const r = await mcp.modern('tools/list');
  assert.equal(r.result.resultType, 'complete');
  assert.deepEqual(r.result.tools.map((t) => t.name), TOOLS);
  for (const t of r.result.tools) assert.equal(t.inputSchema.type, 'object');
  assert.equal(await mcp.close(), 0);
});

test('initialize style: handshake, then tools/list', async () => {
  const { w } = fixture();
  const mcp = startMcp(w);
  const init = await mcp.handshake('2025-11-25');
  assert.equal(init.result.protocolVersion, '2025-11-25');
  assert.deepEqual(init.result.capabilities, { tools: {} });
  assert.equal(init.result.serverInfo.name, 'grove');
  const r = await mcp.request('tools/list', {});
  assert.deepEqual(r.result.tools.map((t) => t.name), TOOLS);
  assert.equal(r.result.resultType, undefined);
  // The initialized notification gets no reply: only two replies so far.
  assert.equal(mcp.lines.length, 2);
  assert.equal(await mcp.close(), 0);
});

test('initialize with an unknown version gets the latest legacy version back', async () => {
  const { w } = fixture();
  const mcp = startMcp(w);
  const init = await mcp.handshake('1999-01-01');
  assert.equal(init.result.protocolVersion, '2025-11-25');
  await mcp.close();
});

test('find_worktree returns the one match, same as grove path', async () => {
  const { w, wt } = fixture({ x: ['a', 'lukundu/work-234-fix-login'], y: ['b', 'other'] });
  const mcp = startMcp(w);
  const r = await call(mcp, 'find_worktree', { query: '234' });
  assert.equal(r.result.isError, undefined);
  assert.equal(r.result.structuredContent.version, 1);
  assert.equal(r.result.structuredContent.worktree.path, wt.x);
  assert.equal(r.result.structuredContent.worktree.branch, 'lukundu/work-234-fix-login');
  assert.deepEqual(JSON.parse(r.result.content[0].text), r.result.structuredContent);
  assert.equal(w.run(['path', '234']).stdout.trim(), wt.x);
  await mcp.close();
});

test('find_worktree with a tie is an error result that lists the matches', async () => {
  const { w, wt } = fixture({ x: ['a', 'work-234-one'], y: ['b', 'work-234-two'] });
  const mcp = startMcp(w);
  const r = await call(mcp, 'find_worktree', { query: 'work-234' });
  assert.equal(r.result.isError, true);
  assert.equal(r.result.structuredContent.code, 'many_matches');
  assert.deepEqual(r.result.structuredContent.matches.map((m) => m.path).sort(), [wt.x, wt.y].sort());
  await mcp.close();
});

test('find_worktree with no match is an error result, and the server keeps running', async () => {
  const { w, wt } = fixture({ x: ['a', 'work-234-one'] });
  const mcp = startMcp(w);
  const r = await call(mcp, 'find_worktree', { query: 'nothing-here' });
  assert.equal(r.result.isError, true);
  assert.equal(r.result.structuredContent.code, 'no_match');
  const again = await call(mcp, 'find_worktree', { query: '234' });
  assert.equal(again.result.structuredContent.worktree.path, wt.x);
  await mcp.close();
});

test('find_worktree repo limits the search to one repo', async () => {
  const { w, a, wt } = fixture({ x: ['a', 'same-one'], y: ['b', 'same-two'] });
  const mcp = startMcp(w);
  const r = await call(mcp, 'find_worktree', { query: 'same', repo: a });
  assert.equal(r.result.structuredContent.worktree.path, wt.x);
  await mcp.close();
});

test('list_worktrees lists all, or only the matches for a query, like grove ls --json', async () => {
  const { w, a, b, wt } = fixture({ x: ['a', 'work-234-one'], y: ['b', 'other'] });
  const mcp = startMcp(w);
  const all = await call(mcp, 'list_worktrees', {});
  const paths = all.result.structuredContent.worktrees.map((t) => t.path).sort();
  assert.deepEqual(paths, [a, b, wt.x, wt.y].sort());
  assert.deepEqual(all.result.structuredContent.worktrees, JSON.parse(w.run(['ls', '--json']).stdout).worktrees);
  const some = await call(mcp, 'list_worktrees', { query: 'work-234' });
  assert.deepEqual(some.result.structuredContent.worktrees.map((t) => t.path), [wt.x]);
  const none = await call(mcp, 'list_worktrees', { query: 'zzz' });
  assert.equal(none.result.isError, true);
  assert.equal(none.result.structuredContent.code, 'no_match');
  await mcp.close();
});

test('main_checkout takes a path or repo, and falls back to the projects folder', async () => {
  const { w, a, wt } = fixture({ x: ['a', 'work-234-one'] });
  const mcp = startMcp(w);
  const fromWt = await call(mcp, 'main_checkout', { path: wt.x });
  assert.deepEqual(fromWt.result.structuredContent, { version: 1, path: a, inRepo: true });
  const fromRepo = await call(mcp, 'main_checkout', { repo: wt.x });
  assert.equal(fromRepo.result.structuredContent.path, a);
  const outside = await call(mcp, 'main_checkout', {});
  assert.deepEqual(outside.result.structuredContent, { version: 1, path: w.projects, inRepo: false });
  await mcp.close();
});

test('the initialize style serves tool calls too, without _meta', async () => {
  const { w, wt } = fixture({ x: ['a', 'work-234-one'] });
  const mcp = startMcp(w);
  await mcp.handshake();
  const r = await mcp.request('tools/call', { name: 'find_worktree', arguments: { query: '234' } });
  assert.equal(r.result.structuredContent.worktree.path, wt.x);
  assert.equal(r.result.resultType, undefined);
  await mcp.close();
});

test('protocol errors: unknown method, unknown tool, bad params, bad JSON, bad version, no _meta', async () => {
  const { w } = fixture();
  const mcp = startMcp(w);
  assert.equal((await mcp.modern('nope/nothing')).error.code, -32601);
  assert.equal((await call(mcp, 'no_such_tool', {})).error.code, -32602);
  assert.equal((await call(mcp, 'find_worktree', {})).error.code, -32602);
  assert.equal((await call(mcp, 'find_worktree', { query: 5 })).error.code, -32602);
  assert.equal((await mcp.modern('tools/call', { name: 'find_worktree', arguments: 'x' })).error.code, -32602);
  const old = await mcp.request('tools/list', { _meta: {
    'io.modelcontextprotocol/protocolVersion': '1999-01-01',
    'io.modelcontextprotocol/clientCapabilities': {},
  } });
  assert.equal(old.error.code, -32022);
  assert.deepEqual(old.error.data, { supported: ['2026-07-28'], requested: '1999-01-01' });
  assert.equal((await mcp.request('tools/list', {})).error.code, -32602);
  mcp.sendRaw('{not json');
  await new Promise((res) => setTimeout(res, 300));
  assert.deepEqual(mcp.lines.at(-1), { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
  await mcp.close();
});

test('server/discover and ping answer; notifications get no reply', async () => {
  const { w } = fixture();
  const mcp = startMcp(w);
  const d = await mcp.modern('server/discover');
  assert.deepEqual(d.result.supportedVersions, ['2026-07-28']);
  assert.deepEqual(d.result.capabilities, { tools: {} });
  assert.equal(d.result._meta['io.modelcontextprotocol/serverInfo'].name, 'grove');
  assert.deepEqual((await mcp.request('ping', {})).result, {});
  mcp.send({ jsonrpc: '2.0', method: 'notifications/cancelled', params: {} });
  mcp.send({ jsonrpc: '2.0', method: 'nope/unknown' });
  await mcp.modern('tools/list');
  assert.equal(mcp.lines.length, 3);
  await mcp.close();
});

test('stdout holds only JSON-RPC lines; closing stdin exits 0', async () => {
  const { w } = fixture({ x: ['a', 'work-234-one'] });
  const mcp = startMcp(w);
  await call(mcp, 'list_worktrees', {});
  await call(mcp, 'find_worktree', { query: 'zzz' });
  // The harness parses every stdout line; here each must be a JSON-RPC 2.0 message.
  for (const m of mcp.lines) assert.equal(m.jsonrpc, '2.0');
  assert.equal(await mcp.close(), 0);
});

test('other commands do not load MCP code', () => {
  const { w } = fixture({ x: ['a', 'work-234-one'] });
  const copy = join(w.base, 'bin-copy');
  mkdirSync(copy);
  cpSync(join(DIST, '..', 'package.json'), join(copy, 'package.json'));
  cpSync(DIST, join(copy, 'dist'), { recursive: true, filter: (p) => !/mcp[^/]*\.js$/.test(p) });
  const run = (...args) => spawnSync(process.execPath, [join(copy, 'dist', 'cli.js'), ...args], {
    encoding: 'utf8', env: childEnv({ GROVE_CONFIG: w.config }),
  });
  assert.equal(run('ls').status, 0);
  assert.equal(run('path', '234').status, 0);
  assert.notEqual(run('mcp').status, 0); // proves the copy lacks the MCP files
});
