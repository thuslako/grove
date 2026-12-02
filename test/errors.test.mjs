import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './harness.mjs';
import { startMcp } from './mcp-harness.mjs';

// A config without groveRoot makes `create` fail with a plain TypeError inside the core.
function brokenFixture() {
  const f = fixture();
  f.w.updateConfig((cfg) => { delete cfg.groveRoot; });
  return f;
}

test('an unexpected failure has the same error code in the CLI and in MCP', async () => {
  const { w, a } = brokenFixture();
  const cli = JSON.parse(w.run(['create', 'work-1', '--repo', a, '--no-fetch', '--json']).stdout);
  const mcp = startMcp(w);
  const r = await mcp.modern('tools/call', { name: 'create_worktree', arguments: { name: 'work-1', repo: a, no_fetch: true } });
  await mcp.close();
  assert.equal(r.result.isError, true);
  assert.equal(r.result.structuredContent.code, cli.code);
  assert.equal(cli.code, 'internal');
});

test('a bad flag is still a usage error', () => {
  const { w } = fixture();
  const j = JSON.parse(w.run(['ls', '--nope', '--json']).stdout);
  assert.equal(j.code, 'usage');
});
