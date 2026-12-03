// The shared shape of a worktree grove reports (GLOSSARY: Worktree), and the checks on it.
import { realOrSame } from './repos.js';

export interface Worktree {
  path: string;
  /** Null for a detached HEAD. */
  branch: string | null;
  /** Main checkout path of the repo. */
  repo: string;
}

/** The one "is this the main checkout of `repo`" test: real paths on both sides. */
export function isMainCheckout(repo: string, path: string): boolean {
  return realOrSame(repo) === realOrSame(path);
}
