import { loadConfig } from './config.js';
import { gitOk, listWorktrees } from './git.js';
import type { Env } from './grove.js';

export interface RootResult {
  path: string;
  /** True when `from` is inside a repo; false when the projects folder was returned. */
  inRepo: boolean;
}

/** Main checkout of the repo that holds `from`; else the projects folder. */
export async function mainCheckout(env: Env, from: string): Promise<RootResult> {
  if (await gitOk(from, ['rev-parse', '--is-inside-work-tree'])) return { path: (await listWorktrees(from))[0].path, inRepo: true };
  return { path: loadConfig(env.configPath).projectsFolder, inRepo: false };
}
