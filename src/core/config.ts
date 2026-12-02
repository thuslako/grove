import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { GroveError } from './errors.js';

export interface Config {
  version: 1;
  projectsFolder: string;
  groveRoot: string;
  /** Known repos: main checkout paths. Git owns the worktree list (ADR 0001). */
  repos: string[];
  /** Per-repo settings that win over the repo's `.grove.json`, keyed by main checkout path. */
  overrides?: Record<string, RepoSettings>;
}

export interface RepoSettings {
  ticketPrefix?: string;
  /** Branch name pattern; `{ticket}` becomes the name given to `grove create`. */
  branchTemplate?: string;
  /** Globs of files to copy from the main checkout into a new worktree. */
  copy?: string[];
  /** Shell commands to run in order in the new worktree. */
  run?: string[];
}

export function configPath(env: NodeJS.ProcessEnv = process.env): string {
  return env.GROVE_CONFIG || join(homedir(), '.config', 'grove', 'config.json');
}

export function loadConfig(path: string): Config {
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch {
    throw new GroveError('no_config', `No config at ${path}. Run: grove setup --projects <dir> --root <dir>`);
  }
  try {
    const cfg = JSON.parse(text) as Config;
    if (!cfg || !Array.isArray(cfg.repos)) throw new Error('bad shape');
    return cfg;
  } catch {
    throw new GroveError('bad_config', `Config at ${path} is not valid. Run grove setup again.`);
  }
}

export function saveConfig(path: string, cfg: Config): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(cfg, null, 2) + '\n');
}
