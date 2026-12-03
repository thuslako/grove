import { existsSync } from 'node:fs';
import { loadConfig } from './config.js';
import type { Env } from './env.js';
import { listWorktrees } from './git.js';
import { addRepo, findAll } from './search.js';
import type { SearchOptions } from './search.js';
import type { Worktree } from './worktree.js';

/** All worktrees (no query) or all matches in rank order (query). Never jumps. */
export async function listAll(env: Env, query: string | undefined, opts: SearchOptions = {}): Promise<Worktree[]> {
  if (query) return findAll(env, query, opts);
  const cfg = loadConfig(env.configPath);
  const repos = opts.repo ? [await addRepo(env, cfg, opts.repo)] : cfg.repos;
  const live = repos.filter((r) => existsSync(r));
  const lists = await Promise.all(live.map((r) => listWorktrees(r)));
  return live.flatMap((repo, i) => lists[i].map((w) => ({ path: w.path, branch: w.branch, repo })));
}
