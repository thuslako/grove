// Claude Code. `claude mcp get <name>` exits 1 when nothing is registered, and otherwise shows the one
// entry that wins (local, then project, then user) with a line `Scope: User config (...)`. A duplicate
// `mcp add` in the same scope exits 1 with "already exists". CLAUDE_CONFIG_DIR moves the skills folder.
// All checked against claude 2.1.332 with a temp CLAUDE_CONFIG_DIR and HOME.
import { join } from 'node:path';
import { GroveError } from '../errors.js';
import type { Platform } from './types.js';
import { onPath, run } from './spawn.js';

export const claude: Platform = {
  id: 'claude',
  label: 'Claude Code',
  detect: (env) => onPath(env, 'claude'),
  skillDir: (env) => join(env.claudeConfigDir || join(env.home, '.claude'), 'skills', 'grove'),
  mcpState(env) {
    const r = run(env, 'claude', ['mcp', 'get', 'grove']);
    if (r.error) throw new GroveError('integration_failed', `claude mcp get grove failed: ${r.error.message}`);
    if (r.status !== 0) return { state: 'absent' };
    // grove registers per user. An entry that only exists at local or project scope does not count:
    // it is private to one folder, so grove adds the user one.
    if (!/^\s*Scope:\s*User config/m.test(r.stdout)) return { state: 'absent' };
    const command = /^\s*Command:\s*(.*)$/m.exec(r.stdout)?.[1]?.trim() ?? '';
    const args = /^\s*Args:\s*(.*)$/m.exec(r.stdout)?.[1]?.trim() ?? '';
    const found = `${command} ${args}`.trim();
    return found === 'grove mcp' ? { state: 'present' } : { state: 'different', found };
  },
  addMcp(env) {
    const r = run(env, 'claude', ['mcp', 'add', '--scope', 'user', 'grove', '--', 'grove', 'mcp']);
    if (r.error) throw new GroveError('integration_failed', r.error.message);
    // A local entry hides the user one from `get`, so "already exists" here means it is in place.
    if (r.status !== 0 && /already exists/.test(r.stdout + r.stderr)) return 'present';
    if (r.status !== 0) throw new GroveError('integration_failed', r.stderr.trim() || `claude mcp add exited ${r.status}`);
    return 'added';
  },
};
