import { dirname } from 'node:path';
import { loadConfig, saveConfig } from './config.js';
import type { Env } from './env.js';
import { findRepos } from './repos.js';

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
