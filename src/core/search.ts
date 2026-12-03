import { homedir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { loadConfig } from './config.js';
import type { Config } from './config.js';
import type { Env } from './env.js';
import { GroveError } from './errors.js';
import { listWorktrees, listWorktreesIn } from './git.js';
import type { GitWorktree } from './git.js';
import { RANK, rankWorktree } from './match.js';
import { realOrSame } from './repos.js';
import { addRepo, scan } from './scan.js';
import { repoSetting } from './settings.js';
import type { Worktree } from './worktree.js';

export interface SearchOptions {
  /** Limit to this repo (a path). It is added to the known repos. */
  repo?: string;
}

interface Hit extends Worktree {
  rank: number;
}

/** A query is a path only when it has a slash or starts with `.` or `~`; `foo` stays a name. Resolved against the cwd. */
function asPath(env: Env, query: string): string | undefined {
  if (!/[/\\]/.test(query) && !/^[.~]/.test(query)) return undefined;
  const expanded = query === '~' || query.startsWith('~/') ? join(homedir(), query.slice(1)) : query;
  return realOrSame(resolve(env.cwd, expanded));
}

function rankHits(cfg: Config, repo: string, trees: GitWorktree[], query: string, abs: string | undefined): Hit[] {
  const prefix = repoSetting(cfg, repo, 'ticketPrefix');
  const q = prefix && /^\d+$/.test(query) ? `${prefix}-${query}` : query;
  const hits: Hit[] = [];
  for (const w of trees) {
    const names = w.branch ? [w.branch, basename(w.path)] : [basename(w.path)];
    // A query that is the worktree's own path (absolute, or relative to the cwd) beats any name match.
    const rank = abs !== undefined && realOrSame(w.path) === abs ? RANK.path : rankWorktree(names, q);
    if (rank !== null) hits.push({ path: w.path, branch: w.branch, repo, rank });
  }
  return hits;
}

async function matchesIn(cfg: Config, repos: string[], query: string, abs: string | undefined): Promise<Hit[]> {
  const lists = await listWorktreesIn(repos);
  return lists.flatMap(({ repo, trees }) => rankHits(cfg, repo, trees, query, abs)).sort((a, b) => a.rank - b.rank);
}

/** Search order: `--repo` only; else the current repo, then all known repos; outside a repo, all. */
async function search(env: Env, cfg: Config, query: string, only?: string): Promise<Hit[]> {
  const abs = asPath(env, query);
  if (only) return matchesIn(cfg, [only], query, abs);
  // One git call for the current repo: its list also names the main checkout.
  let trees: GitWorktree[] | undefined;
  try {
    trees = await listWorktrees(env.cwd);
  } catch {
    /* outside a repo */
  }
  const current = trees && realOrSame(trees[0].path);
  // The current repo comes first even when it is not in the config.
  if (trees && current) {
    const here = rankHits(cfg, current, trees, query, abs).sort((a, b) => a.rank - b.rank);
    if (here.length) return here;
  }
  return matchesIn(cfg, cfg.repos, query, abs);
}

/** Matches in rank order. No match: one rescan, then a `no_match` error. */
async function findMatches(env: Env, query: string, opts: SearchOptions): Promise<Hit[]> {
  let cfg = loadConfig(env.configPath);
  const only = opts.repo ? await addRepo(env, cfg, opts.repo) : undefined;
  let hits = await search(env, cfg, query, only);
  if (!hits.length) {
    scan(env);
    cfg = loadConfig(env.configPath);
    hits = await search(env, cfg, query, only);
  }
  if (!hits.length) throw new GroveError('no_match', `No worktree matches "${query}".`);
  return hits;
}

const plain = ({ path, branch, repo }: Hit): Worktree => ({ path, branch, repo });

/** All matches for `query` in rank order. Never jumps. */
export async function findAll(env: Env, query: string, opts: SearchOptions = {}): Promise<Worktree[]> {
  return (await findMatches(env, query, opts)).map(plain);
}

/** The one best match for `query`. A tie on the best rank is `many_matches`. */
export async function findPath(env: Env, query: string | undefined, opts: SearchOptions = {}): Promise<Worktree> {
  if (!query) throw new GroveError('usage', 'grove path needs a query.');
  const hits = await findMatches(env, query, opts);
  const best = hits.filter((h) => h.rank === hits[0].rank).map(plain);
  if (best.length > 1) {
    throw new GroveError('many_matches', `${best.length} worktrees match "${query}".`, { matches: best });
  }
  return best[0];
}
