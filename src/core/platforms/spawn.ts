import { spawnSync } from 'node:child_process';
import { delimiter, join } from 'node:path';
import { accessSync, constants, statSync } from 'node:fs';
import type { Env } from '../env.js';

/** True when `name` is an executable file in a folder of PATH. */
export function onPath(env: Env, name: string): boolean {
  for (const dir of (env.path ?? '').split(delimiter)) {
    if (!dir) continue;
    const file = join(dir, name);
    try {
      if (statSync(file).isFile()) { accessSync(file, constants.X_OK); return true; }
    } catch { /* not here */ }
  }
  return false;
}

export interface Ran { status: number | null; stdout: string; stderr: string; error?: Error }

/** Runs a platform's CLI. `claude mcp get` runs a health check, so the default timeout is long. */
export function run(env: Env, cmd: string, args: string[], timeoutMs = 60_000): Ran {
  // The same PATH that detection searched, so the binary found is the binary run.
  const r = spawnSync(cmd, args, {
    encoding: 'utf8', timeout: timeoutMs, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PATH: env.path },
  });
  return { status: r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? '', error: r.error };
}
