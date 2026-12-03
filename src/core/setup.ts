import { resolve } from 'node:path';
import { saveConfig } from './config.js';
import type { Config } from './config.js';
import type { Env } from './env.js';
import { GroveError } from './errors.js';
import { findRepos, realFolder } from './repos.js';

export interface SetupInput {
  projects?: string;
  root?: string;
}

export interface SetupResult {
  configPath: string;
  projectsFolder: string;
  groveRoot: string;
  repos: string[];
  warnings: string[];
}

/** Folders that iCloud Drive syncs. Git worktrees do not belong there. */
function icloudWarnings(groveRoot: string): string[] {
  if (!/\/Library\/Mobile Documents\/|\/com~apple~CloudDocs(\/|$)/.test(groveRoot + '/')) return [];
  return [`The grove root ${groveRoot} is in an iCloud-synced folder. Syncing worktrees can corrupt them; pick a folder iCloud does not sync.`];
}

export function setup(env: Env, input: SetupInput): SetupResult {
  if (!input.projects || !input.root) {
    throw new GroveError(
      'usage',
      'grove setup needs --projects <dir> and --root <dir> when there is no terminal to ask in.',
    );
  }
  const projectsFolder = realFolder(input.projects);
  const groveRoot = resolve(input.root);
  const repos = findRepos(projectsFolder);
  const cfg: Config = { version: 1, projectsFolder, groveRoot, repos };
  saveConfig(env.configPath, cfg);
  return { configPath: env.configPath, projectsFolder, groveRoot, repos, warnings: icloudWarnings(groveRoot) };
}
