// Claude Code. `claude mcp get <name>` exits 1 when nothing is registered; a duplicate `mcp add` exits 1.
// CLAUDE_CONFIG_DIR moves the skills folder (checked against claude 2.1.332 with a temp config dir).
import { join } from 'node:path';
import { GroveError } from '../errors.js';
import type { Platform } from './types.js';
import { onPath, run } from './spawn.js';

export const claude: Platform = {
  id: 'claude',
  label: 'Claude Code',
  detect: (env) => onPath(env, 'claude'),
  skillDir: (env) => join(env.claudeConfigDir || join(env.home, '.claude'), 'skills', 'grove'),
  mcpState() {
    const r = run('claude', ['mcp', 'get', 'grove']);
    if (r.error) throw new GroveError('internal', `claude mcp get grove failed: ${r.error.message}`);
    if (r.status !== 0) return { state: 'absent' };
    const command = /^\s*Command:\s*(.*)$/m.exec(r.stdout)?.[1]?.trim() ?? '';
    const args = /^\s*Args:\s*(.*)$/m.exec(r.stdout)?.[1]?.trim() ?? '';
    const found = `${command} ${args}`.trim();
    return found === 'grove mcp' ? { state: 'present' } : { state: 'different', found };
  },
  addMcp() {
    const r = run('claude', ['mcp', 'add', '--scope', 'user', 'grove', '--', 'grove', 'mcp']);
    if (r.error || r.status !== 0) {
      throw new GroveError('internal', (r.error?.message ?? r.stderr.trim()) || `claude mcp add exited ${r.status}`);
    }
  },
};
