// The shared shape of a worktree grove reports (GLOSSARY: Worktree), and the checks on it.
import { realpathSync } from 'node:fs';
import { listWorktrees } from './git.js';

export interface Worktree {
  path: string;
  /** Null for a detached HEAD. */
  branch: string | null;
  /** Main checkout path of the repo. */
  repo: string;
}

export function realOrSame(p: string): string {
  try {
    return realpathSync(p);
  } catch {
    return p;
  }
}

/** The one "is this the main checkout of `repo`" test: real paths on both sides. */
export function isMainCheckout(repo: string, path: string): boolean {
  return realOrSame(repo) === realOrSame(path);
}

/** Main checkout of the git repo at `folder`, or undefined outside a repo. */
export async function mainCheckoutOf(folder: string): Promise<string | undefined> {
  try {
    return realOrSame((await listWorktrees(folder))[0].path);
  } catch {
    return undefined;
  }
}
