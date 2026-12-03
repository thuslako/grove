import { basename, join } from 'node:path';
import { loadConfig } from './config.js';
import type { Config } from './config.js';
import { GroveError } from './errors.js';
import { git, gitOk, listWorktrees } from './git.js';
import { addRepo } from './scan.js';
import type { Env } from './env.js';
import { repoSetting } from './settings.js';
import { runSteps } from './steps.js';
import type { StepResult } from './steps.js';
import type { Worktree } from './worktree.js';

export interface CreateOptions {
  /** Limit to this repo (a path); default is the repo of `env.cwd`. */
  repo?: string;
  /** Run `git fetch` first (default true). */
  fetch?: boolean;
}

export interface CreateResult extends Worktree {
  /** Narrowed from `string | null`: create always makes or finds a named branch. */
  branch: string;
  /** True when this call made the worktree; false when it already existed. */
  created: boolean;
  /** Short human note, set when the worktree already existed. */
  note?: string;
  /** Setup step results, in order. Empty when the worktree already existed. */
  steps: StepResult[];
}

/** Owner from an origin URL: the segment before the repo name (`git@h:acme/api.git` -> `acme`). */
async function ownerOf(repo: string): Promise<string | undefined> {
  try {
    const url = await git(repo, ['remote', 'get-url', 'origin']);
    const parts = url.split(/[/:]/).filter(Boolean);
    return parts.length >= 2 ? parts[parts.length - 2] : undefined;
  } catch {
    return undefined;
  }
}

/** Folder under the grove root. The first known repo of a name keeps it; later ones get the owner (ADR 0002). */
async function repoFolder(cfg: Config, repo: string): Promise<string> {
  const name = basename(repo);
  const first = cfg.repos.find((r) => basename(r) === name);
  if (!first || first === repo) return name;
  const owner = await ownerOf(repo);
  return owner ? `${owner}-${name}` : name;
}

function hasRef(repo: string, ref: string): Promise<boolean> {
  return gitOk(repo, ['rev-parse', '--verify', '--quiet', ref]);
}

/** Make a worktree for `name`, or return the one that already has the branch. */
export async function createWorktree(env: Env, name: string | undefined, opts: CreateOptions = {}): Promise<CreateResult> {
  if (!name) throw new GroveError('usage', 'Usage: grove create <name> [--repo <path>] [--no-fetch]');
  const cfg = loadConfig(env.configPath);
  let repo: string;
  try {
    repo = await addRepo(env, cfg, opts.repo ?? env.cwd);
  } catch (e) {
    if (opts.repo || !(e instanceof GroveError)) throw e;
    throw new GroveError('usage', 'Not inside a repo. Run grove create in a repo or pass --repo <path>.');
  }
  const template = repoSetting(cfg, repo, 'branchTemplate') ?? '{ticket}';
  const branch = template.split('{ticket}').join(name);

  const existing = (await listWorktrees(repo)).find((w) => w.branch === branch);
  if (existing) {
    return { path: existing.path, branch, repo, created: false, steps: [], note: `Branch ${branch} already has a worktree.` };
  }

  if (opts.fetch !== false && (await gitOk(repo, ['remote', 'get-url', 'origin']))) {
    await git(repo, ['fetch', '--quiet', 'origin']);
    await gitOk(repo, ['remote', 'set-head', 'origin', '--auto']);
  }

  const path = join(cfg.groveRoot, await repoFolder(cfg, repo), name.replace(/[/\\]/g, '_'));
  if (await hasRef(repo, `refs/heads/${branch}`)) {
    await git(repo, ['worktree', 'add', '--quiet', path, branch]);
  } else if (await hasRef(repo, `refs/remotes/origin/${branch}`)) {
    await git(repo, ['worktree', 'add', '--quiet', '--track', '-b', branch, path, `origin/${branch}`]);
  } else {
    const base = (await hasRef(repo, 'refs/remotes/origin/HEAD')) ? 'origin/HEAD' : 'HEAD';
    await git(repo, ['worktree', 'add', '--quiet', '--no-track', '-b', branch, path, base]);
  }
  // A failed step throws `step_failed` and keeps the worktree.
  const steps = await runSteps({ cfg, repo, path, branch });
  return { path, branch, repo, created: true, steps };
}
