import { dirname, resolve } from 'node:path';
import { Config, loadConfig, saveConfig } from './config.js';
import { GroveError } from './errors.js';
import { existsSync } from 'node:fs';
import { listWorktrees } from './git.js';
import { findRepos, realFolder } from './repos.js';

export interface Env {
  configPath: string;
}

export interface SetupInput {
  projects?: string;
  root?: string;
}

export interface SetupResult {
  configPath: string;
  projectsFolder: string;
  groveRoot: string;
  repos: string[];
}

export function setup(env: Env, input: SetupInput): SetupResult {
  if (!input.projects || !input.root) {
    throw new GroveError('usage', 'grove setup needs --projects <dir> and --root <dir>.');
  }
  const projectsFolder = realFolder(input.projects);
  const groveRoot = resolve(input.root);
  const repos = findRepos(projectsFolder);
  const cfg: Config = { version: 1, projectsFolder, groveRoot, repos };
  saveConfig(env.configPath, cfg);
  return { configPath: env.configPath, projectsFolder, groveRoot, repos };
}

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

export interface FoundWorktree {
  path: string;
  branch: string;
  repo: string;
}

/** The worktree whose branch name equals `branch`, in any known repo. */
export function findPath(env: Env, branch: string | undefined): FoundWorktree {
  if (!branch) throw new GroveError('usage', 'grove path needs a branch name.');
  const cfg = loadConfig(env.configPath);
  for (const repo of cfg.repos) {
    if (!existsSync(repo)) continue;
    const hit = listWorktrees(repo).find((w) => w.branch === branch);
    if (hit) return { path: hit.path, branch, repo };
  }
  throw new GroveError('no_match', `No worktree on branch "${branch}" in any known repo.`);
}
