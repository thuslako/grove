import { execFileSync } from 'node:child_process';
import { loadConfig } from './config.js';
import { listWorktrees } from './git.js';
import type { Env } from './grove.js';

export interface RootResult {
  path: string;
  /** True when `from` is inside a repo; false when the projects folder was returned. */
  inRepo: boolean;
}

function insideRepo(from: string): boolean {
  try {
    execFileSync('git', ['-C', from, 'rev-parse', '--is-inside-work-tree'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

/** Main checkout of the repo that holds `from`; else the projects folder. */
export function mainCheckout(env: Env, from: string): RootResult {
  if (insideRepo(from)) return { path: listWorktrees(from)[0].path, inRepo: true };
  return { path: loadConfig(env.configPath).projectsFolder, inRepo: false };
}

