import { dirname, resolve } from 'node:path';
import { loadConfig, saveConfig } from './config.js';
import type { Config } from './config.js';
import type { Env } from './env.js';
import { GroveError } from './errors.js';
import { mainCheckoutOf } from './git.js';
import { findRepos, realFolder } from './repos.js';

export interface ScanResult {
  repos: string[];
}

/** Rescan the projects folder. Repos added by path (outside it) are kept. */
export function scan(env: Env): ScanResult {
  const cfg = loadConfig(env.configPath);
  const added = cfg.repos.filter((r) => dirname(r) !== cfg.projectsFolder);
  const repos = [...findRepos(cfg.projectsFolder), ...added];
  saveConfig(env.configPath, { ...cfg, repos });
  return { repos };
}

/** `--repo`: resolve to a main checkout and add it to the known repos. */
export async function addRepo(env: Env, cfg: Config, path: string): Promise<string> {
  const main = await mainCheckoutOf(realFolder(resolve(env.cwd, path)));
  if (!main) throw new GroveError('git_failed', `Not a git repo: ${path}`);
  if (!cfg.repos.includes(main)) {
    cfg.repos = [...cfg.repos, main];
    saveConfig(env.configPath, cfg);
  }
  return main;
}
