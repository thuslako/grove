import { execFileSync } from 'node:child_process';
import { basename, join } from 'node:path';
import { loadConfig } from './config.js';
import type { Config } from './config.js';
import { GroveError } from './errors.js';
import { listWorktrees } from './git.js';
import { addRepo } from './grove.js';
import type { Env } from './grove.js';
import { repoSetting } from './settings.js';
import { runSteps } from './steps.js';
import type { StepResult } from './steps.js';

export interface CreateOptions {
  /** Limit to this repo (a path); default is the repo of `env.cwd`. */
  repo?: string;
  /** Run `git fetch` first (default true). */
  fetch?: boolean;
}

export interface CreateResult {
  path: string;
  branch: string;
  /** Main checkout path of the repo. */
  repo: string;
  /** True when this call made the worktree; false when it already existed. */
  created: boolean;
  /** Short human note, set when the worktree already existed. */
  note?: string;
  /** Setup step results, in order. Empty when the worktree already existed. */
  steps: StepResult[];
}

function git(cwd: string, args: string[]): string {
  try {
    return execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch (e) {
    const err = e as { stderr?: string; message: string };
    throw new GroveError('git_failed', `git ${args.join(' ')} failed: ${(err.stderr || err.message).trim()}`);
  }
}

function gitOk(cwd: string, args: string[]): boolean {
  try {
    execFileSync('git', ['-C', cwd, ...args], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

/** Owner from an origin URL: the segment before the repo name (`git@h:acme/api.git` -> `acme`). */
function ownerOf(repo: string): string | undefined {
  try {
    const url = git(repo, ['remote', 'get-url', 'origin']);
    const parts = url.split(/[/:]/).filter(Boolean);
    return parts.length >= 2 ? parts[parts.length - 2] : undefined;
  } catch {
    return undefined;
  }
}

/** Folder under the grove root. The first known repo of a name keeps it; later ones get the owner (ADR 0002). */
function repoFolder(cfg: Config, repo: string): string {
  const name = basename(repo);
  const first = cfg.repos.find((r) => basename(r) === name);
  if (!first || first === repo) return name;
  const owner = ownerOf(repo);
  return owner ? `${owner}-${name}` : name;
}

function hasRef(repo: string, ref: string): boolean {
  return gitOk(repo, ['rev-parse', '--verify', '--quiet', ref]);
}

/** Make a worktree for `name`, or return the one that already has the branch. */
export function createWorktree(env: Env, name: string | undefined, opts: CreateOptions = {}): CreateResult {
  if (!name) throw new GroveError('usage', 'Usage: grove create <name> [--repo <path>] [--no-fetch]');
  const cfg = loadConfig(env.configPath);
  let repo: string;
  try {
    repo = addRepo(env, cfg, opts.repo ?? env.cwd);
  } catch (e) {
    if (opts.repo || !(e instanceof GroveError)) throw e;
    throw new GroveError('usage', 'Not inside a repo. Run grove create in a repo or pass --repo <path>.');
  }
  const template = repoSetting(cfg, repo, 'branchTemplate') ?? '{ticket}';
  const branch = template.split('{ticket}').join(name);

  const existing = listWorktrees(repo).find((w) => w.branch === branch);
  if (existing) {
    return { path: existing.path, branch, repo, created: false, steps: [], note: `Branch ${branch} already has a worktree.` };
  }

  if (opts.fetch !== false && gitOk(repo, ['remote', 'get-url', 'origin'])) {
    git(repo, ['fetch', '--quiet', 'origin']);
    gitOk(repo, ['remote', 'set-head', 'origin', '--auto']);
  }

  const path = join(cfg.groveRoot, repoFolder(cfg, repo), name.replace(/[/\\]/g, '_'));
  if (hasRef(repo, `refs/heads/${branch}`)) {
    git(repo, ['worktree', 'add', '--quiet', path, branch]);
  } else if (hasRef(repo, `refs/remotes/origin/${branch}`)) {
    git(repo, ['worktree', 'add', '--quiet', '--track', '-b', branch, path, `origin/${branch}`]);
  } else {
    const base = hasRef(repo, 'refs/remotes/origin/HEAD') ? 'origin/HEAD' : 'HEAD';
    git(repo, ['worktree', 'add', '--quiet', '--no-track', '-b', branch, path, base]);
  }
  // A failed step throws `step_failed` and keeps the worktree.
  const steps = runSteps({ cfg, repo, path, branch });
  return { path, branch, repo, created: true, steps };
}
