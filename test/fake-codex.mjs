// A stateful stand-in for the `codex` CLI, written in Node and put on PATH with world.fakeBin.
// It logs each call (one JSON argv per line) to `base/codex-calls.log` and keeps the registered MCP
// servers in `base/codex-mcp.json`. It copies the real behaviour of @openai/codex 0.173.0 (run with a
// temp HOME and CODEX_HOME): `mcp get <missing> --json` prints an error on stderr and exits 1, `mcp add`
// on an existing name overwrites it and exits 0, and a CODEX_HOME that is set but is not a folder makes
// every call exit 1. `get --json` prints the full entry (name, enabled, transport, timeouts, ...).
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

export function fakeCodex(w, { mcp } = {}) {
  const state = join(w.base, 'codex-mcp.json');
  const log = join(w.base, 'codex-calls.log');
  if (mcp) writeFileSync(state, JSON.stringify({ grove: mcp }));
  w.fakeBin('codex', `
const fs = require('node:fs');
const [state, log] = ${JSON.stringify([state, log])};
const argv = process.argv.slice(2);
fs.appendFileSync(log, JSON.stringify(argv) + '\\n');
const home = process.env.CODEX_HOME;
if (home && !(fs.existsSync(home) && fs.statSync(home).isDirectory())) {
  console.error('Error finding codex home: CODEX_HOME points to "' + home + '", but that path does not exist');
  process.exit(1);
}
const reg = fs.existsSync(state) ? JSON.parse(fs.readFileSync(state, 'utf8')) : {};
const [a, b, name] = argv;
if (a === 'mcp' && b === 'get') {
  if (!reg[name]) { console.error('Error: No MCP server named \\'' + name + '\\' found.'); process.exit(1); }
  console.log(JSON.stringify({
    name, enabled: true, disabled_reason: null,
    transport: { type: 'stdio', command: reg[name].command, args: reg[name].args, env: null, env_vars: [], cwd: null },
    enabled_tools: null, disabled_tools: null, startup_timeout_sec: null, tool_timeout_sec: null,
  }, null, 2));
} else if (a === 'mcp' && b === 'add') {
  const rest = argv.slice(argv.indexOf('--') + 1);
  reg[name] = { command: rest[0], args: rest.slice(1) };
  fs.writeFileSync(state, JSON.stringify(reg));
  console.log('Added global MCP server \\'' + name + '\\'.');
} else { console.error('unexpected: ' + argv.join(' ')); process.exit(2); }
`);
  return {
    calls: () => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []),
    registry: () => (existsSync(state) ? JSON.parse(readFileSync(state, 'utf8')) : {}),
  };
}
