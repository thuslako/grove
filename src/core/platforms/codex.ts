// Codex CLI. Skills live in ~/.agents/skills (HOME-relative; CODEX_HOME does not move them).
// Checked against @openai/codex 0.173.0 with a temp HOME and CODEX_HOME:
// - `codex mcp get grove --json` prints the entry and exits 0, or prints "Error: No MCP server named
//   'grove' found." on stderr and exits 1.
// - `codex mcp add grove -- grove mcp` on an existing name overwrites it and exits 0, so grove only adds
//   after `get` says absent.
// - A CODEX_HOME that is set but is not a folder makes every call exit 1, which looks like "absent" to
//   `get`. So grove checks it first and never creates it.
import { statSync } from 'node:fs';
import { join } from 'node:path';
import type { Env } from '../env.js';
import { GroveError } from '../errors.js';
import type { Platform } from './types.js';
import { onPath, run } from './spawn.js';

/** Throws when CODEX_HOME is set but is not a folder. The child process inherits the same variable. */
function checkCodexHome(env: Env): void {
  const dir = env.codexHome;
  if (!dir) return;
  let ok = false;
  try { ok = statSync(dir).isDirectory(); } catch { /* missing */ }
  if (!ok) throw new GroveError('integration_failed', `CODEX_HOME is set to ${dir}, which is not a folder; create it or unset CODEX_HOME (grove does not create it)`);
}

export const codex: Platform = {
  id: 'codex',
  label: 'Codex',
  detect: (env) => onPath(env, 'codex'),
  skillDir: (env) => join(env.home, '.agents', 'skills', 'grove'),
  mcpState(env) {
    checkCodexHome(env);
    const r = run(env, 'codex', ['mcp', 'get', 'grove', '--json']);
    if (r.error) throw new GroveError('integration_failed', `codex mcp get grove failed: ${r.error.message}`);
    if (r.status !== 0) return { state: 'absent' };
    let t: { command?: unknown; args?: unknown } = {};
    try { t = JSON.parse(r.stdout).transport ?? {}; } catch { /* unreadable: reported as different */ }
    const args = Array.isArray(t.args) ? t.args.join(' ') : '';
    const found = `${typeof t.command === 'string' ? t.command : ''} ${args}`.trim();
    return found === 'grove mcp' ? { state: 'present' } : { state: 'different', found: found || 'an unreadable entry' };
  },
  addMcp(env) {
    checkCodexHome(env);
    const r = run(env, 'codex', ['mcp', 'add', 'grove', '--', 'grove', 'mcp']);
    if (r.error || r.status !== 0) {
      throw new GroveError('integration_failed', (r.error?.message ?? r.stderr.trim()) || `codex mcp add exited ${r.status}`);
    }
    return 'added';
  },
};
