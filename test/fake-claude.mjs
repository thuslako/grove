// A stateful stand-in for the `claude` CLI, written in Node and put on PATH with world.fakeBin.
// It logs each call (one JSON argv per line) to `base/claude-calls.log`, keeps the registered MCP
// servers per scope in `base/claude-mcp.json`, and copies the real behaviour (Claude Code 2.1.332,
// run with a temp CLAUDE_CONFIG_DIR and HOME):
// - `mcp get <missing>` prints `No MCP server named "x". ...` and exits 1.
// - `mcp get` shows the first scope that has the name, in the order local, project, user, with a
//   line `Scope: <User|Local|Project> config (...)`, then Command and Args lines.
// - `mcp add` defaults to the local scope; a duplicate in the same scope exits 1 with
//   `MCP server x already exists in <scope> config`. Another scope is fine.
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

/** `mcp` is the grove entry to pre-register: { command, args, scope = 'user' }. */
export function fakeClaude(w, { mcp } = {}) {
  const state = join(w.base, 'claude-mcp.json');
  const log = join(w.base, 'claude-calls.log');
  if (mcp) writeFileSync(state, JSON.stringify({ [mcp.scope ?? 'user']: { grove: { command: mcp.command, args: mcp.args } } }));
  w.fakeBin('claude', `
const fs = require('node:fs');
const [state, log] = ${JSON.stringify([state, log])};
const argv = process.argv.slice(2);
fs.appendFileSync(log, JSON.stringify(argv) + '\\n');
const reg = fs.existsSync(state) ? JSON.parse(fs.readFileSync(state, 'utf8')) : {};
const TITLE = { local: 'Local config (private to you in this project)', project: 'Project config (shared via .mcp.json)', user: 'User config (available in all your projects)' };
const [a, b, name] = argv;
if (a === 'mcp' && b === 'get') {
  const scope = ['local', 'project', 'user'].find((s) => reg[s] && reg[s][name]);
  if (!scope) { console.error('No MCP server named "' + name + '". Run \`claude mcp add\` to add one.'); process.exit(1); }
  const e = reg[scope][name];
  console.log(name + ':\\n  Scope: ' + TITLE[scope] + '\\n  Status: Connected\\n  Type: stdio\\n  Command: ' + e.command + '\\n  Args: ' + e.args.join(' '));
} else if (a === 'mcp' && b === 'add') {
  const si = argv.indexOf('--scope');
  const scope = si < 0 ? 'local' : argv[si + 1];
  const rest = argv.slice(argv.indexOf('--') + 1);
  const n = argv.slice(2, argv.indexOf('--')).filter((x, i, l) => x !== '--scope' && l[i - 1] !== '--scope')[0];
  reg[scope] = reg[scope] || {};
  if (reg[scope][n]) { console.error('MCP server ' + n + ' already exists in ' + scope + ' config'); process.exit(1); }
  reg[scope][n] = { command: rest[0], args: rest.slice(1) };
  fs.writeFileSync(state, JSON.stringify(reg));
  console.log('Added stdio MCP server ' + n + ' with command: ' + rest.join(' ') + ' to ' + scope + ' config');
} else { console.error('unexpected: ' + argv.join(' ')); process.exit(2); }
`);
  const read = () => (existsSync(state) ? JSON.parse(readFileSync(state, 'utf8')) : {});
  return {
    calls: () => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []),
    /** { user: { grove: { command, args } }, local: ... } */
    byScope: read,
    /** The grove entry that `mcp get` would show, with its scope. */
    registry() {
      const r = read();
      const scope = ['local', 'project', 'user'].find((s) => r[s]?.grove);
      return scope ? { grove: { ...r[scope].grove, scope } } : {};
    },
  };
}
