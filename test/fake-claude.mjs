// A stateful stand-in for the `claude` CLI, written in Node and put on PATH with world.fakeBin.
// It logs each call (one JSON argv per line) to `base/claude-calls.log`, keeps the registered MCP
// servers in `base/claude-mcp.json`, and copies the real exit codes (Claude Code 2.1.332):
// `mcp get <missing>` exits 1, a duplicate `mcp add` exits 1. `get` prints Command and Args lines.
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

export function fakeClaude(w, { mcp } = {}) {
  const state = join(w.base, 'claude-mcp.json');
  const log = join(w.base, 'claude-calls.log');
  if (mcp) writeFileSync(state, JSON.stringify({ grove: mcp }));
  w.fakeBin('claude', `
const fs = require('node:fs');
const [state, log] = ${JSON.stringify([state, log])};
const argv = process.argv.slice(2);
fs.appendFileSync(log, JSON.stringify(argv) + '\\n');
const reg = fs.existsSync(state) ? JSON.parse(fs.readFileSync(state, 'utf8')) : {};
const [a, b, name] = argv;
if (a === 'mcp' && b === 'get') {
  if (!reg[name]) { console.error('No MCP server named "' + name + '".'); process.exit(1); }
  console.log(name + ':\\n  Scope: User config\\n  Type: stdio\\n  Command: ' + reg[name].command + '\\n  Args: ' + reg[name].args.join(' '));
} else if (a === 'mcp' && b === 'add') {
  const scope = argv[argv.indexOf('--scope') + 1];
  const rest = argv.slice(argv.indexOf('--') + 1);
  const n = argv[argv.indexOf('--scope') + 2];
  if (reg[n]) { console.error('MCP server ' + n + ' already exists in ' + scope + ' config'); process.exit(1); }
  reg[n] = { command: rest[0], args: rest.slice(1), scope };
  fs.writeFileSync(state, JSON.stringify(reg));
  console.log('Added stdio MCP server ' + n);
} else { console.error('unexpected: ' + argv.join(' ')); process.exit(2); }
`);
  return {
    calls: () => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []),
    registry: () => (existsSync(state) ? JSON.parse(readFileSync(state, 'utf8')) : {}),
  };
}
