// Person mode: prompts and pick lists. Prompts go to stderr so stdout stays clean for the path.
import { readSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { GroveError } from './core/errors.js';
import type { Worktree } from './core/grove.js';
import { leafHeader } from './art.js';

/** Person mode: TTY on stdin and stdout, no --json. GROVE_FORCE_TTY=1 forces it (tests, shell function). */
export function isPerson(json: boolean): boolean {
  if (json) return false;
  return process.env.GROVE_FORCE_TTY === '1' || Boolean(process.stdin.isTTY && process.stdout.isTTY);
}

/** One line from stdin, without the newline. Null at end of input. */
export function readLine(): string | null {
  const buf = Buffer.alloc(1);
  let line = '';
  for (;;) {
    let n: number;
    try {
      n = readSync(0, buf, 0, 1, null);
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      if (code === 'EAGAIN') continue;
      if (code === 'EOF') n = 0;
      else throw e;
    }
    if (n === 0) return line === '' ? null : line;
    if (buf[0] === 10) return line;
    line += String.fromCharCode(buf[0]);
  }
}

/** Ask on stderr. An empty answer gives the default; end of input cancels. */
export function ask(question: string, fallback?: string): string {
  process.stderr.write(fallback ? `${question} [${fallback}]: ` : `${question}: `);
  const line = readLine();
  if (line === null) throw new GroveError('cancelled', 'Cancelled: no answer.');
  return line.trim() || fallback || '';
}

/** Numbered pick list on stderr. Returns the chosen worktree; empty or bad input cancels. */
export function pick(list: Worktree[]): Worktree {
  const header = leafHeader(); // static leaf and title; empty when art is off
  if (header) process.stderr.write(header + '\n');
  list.forEach((w, i) => {
    process.stderr.write(`${i + 1}) ${basename(w.repo)}  ${w.branch ?? '(detached)'}  ${w.path}\n`);
  });
  process.stderr.write('Pick a number (empty to cancel): ');
  const answer = (readLine() ?? '').trim();
  if (!answer) throw new GroveError('cancelled', 'Cancelled.');
  const n = Number(answer);
  if (!Number.isInteger(n) || n < 1 || n > list.length) {
    throw new GroveError('cancelled', `"${answer}" is not a number from 1 to ${list.length}.`);
  }
  return list[n - 1];
}

/** Fill missing setup answers by asking (person mode only). Empty projects answer cancels. */
export function askSetup(input: { projects?: string; root?: string }): { projects?: string; root?: string } {
  const projects = input.projects ?? (ask('Projects folder (where you clone repos)', process.cwd()) || undefined);
  if (!projects) throw new GroveError('cancelled', 'Cancelled.');
  const root = input.root ?? ask('Grove root (where worktrees go)', join(resolve(projects), '.grove'));
  return { projects, root };
}

/** Yes/no on stderr. Empty means yes; anything but y/yes, and end of input, means no. */
export function confirm(question: string): boolean {
  process.stderr.write(`${question} [Y/n]: `);
  const answer = (readLine() ?? 'n').trim().toLowerCase();
  return answer === '' || answer === 'y' || answer === 'yes';
}

/** Where to add the shell function, by the user's login shell. */
export function rcHint(shellPath = process.env.SHELL ?? ''): string {
  const sh = basename(shellPath) === 'bash' ? 'bash' : 'zsh';
  return `Add this line to ~/.${sh}rc, then open a new terminal:\n  eval "$(grove init ${sh})"`;
}
