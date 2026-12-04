// Integrations: what `grove setup` wires into the user's machine beyond its own config.
// Today that is the shell function (ADR 0003). The agent skill and the MCP entry (ALL-50) get their
// planner beside `planShell` and one line in `planIntegrations`.
// Plan first (reads only), then apply (writes): the caller asks the user in between.
import { appendFileSync, existsSync, readFileSync, statSync } from 'node:fs';
import { basename, join } from 'node:path';
import type { Env } from './env.js';
import { GroveError } from './errors.js';

export const SHELLS = ['zsh', 'bash'] as const;
export type ShellName = (typeof SHELLS)[number];

export type IntegrationStatus = 'added' | 'present' | 'skipped' | 'failed';

/** One entry of the `integrations` list in the setup result. */
export interface Integration {
  name: 'shell';
  status: IntegrationStatus;
  target?: string;
  reason?: string;
}

export interface IntegrationOptions {
  /** Overrides the shell detected from $SHELL. */
  shell?: string;
  noShell?: boolean;
}

/** What setup would do, before it does it. `add` is the only plan that changes a file. */
export interface Plan {
  name: 'shell';
  action: 'add' | 'present' | 'skip' | 'fail';
  target?: string;
  reason?: string;
  /** The text to append, for `add`. */
  line?: string;
  warnings: string[];
}

export function parseShell(value: string): ShellName {
  if ((SHELLS as readonly string[]).includes(value)) return value as ShellName;
  throw new GroveError('usage', `--shell must be one of: ${SHELLS.join(', ')}.`);
}

export function planIntegrations(env: Env, opts: IntegrationOptions): Plan[] {
  return [planShell(env, opts)];
}

/** Apply the plans. An `add` is written only when `approved`; otherwise it is skipped. */
export function applyIntegrations(plans: Plan[], approved: boolean, whyNot = 'declined'): Integration[] {
  return plans.map((p) => {
    if (p.action === 'present') return { name: p.name, status: 'present', target: p.target };
    if (p.action === 'fail') return { name: p.name, status: 'failed', target: p.target, reason: p.reason };
    if (p.action === 'skip') return { name: p.name, status: 'skipped', ...(p.target && { target: p.target }), reason: p.reason };
    if (!approved) return { name: p.name, status: 'skipped', target: p.target, reason: whyNot };
    try {
      appendFileSync(p.target!, p.line!);
      return { name: p.name, status: 'added', target: p.target };
    } catch (e) {
      return { name: p.name, status: 'failed', target: p.target, reason: (e as Error).message };
    }
  });
}

export function planWarnings(plans: Plan[]): string[] {
  return plans.flatMap((p) => p.warnings);
}

/** An uncommented line that runs `grove init` or `gv init`, however it is wrapped (eval, source, $(), <()). */
const INIT_LINE = /\b(grove|gv)\s+init\b/;

function hasInitLine(text: string): boolean {
  return text.split('\n').some((l) => !l.trimStart().startsWith('#') && INIT_LINE.test(l));
}

function detectShell(env: Env): ShellName | undefined {
  const name = basename(env.shell ?? '');
  return (SHELLS as readonly string[]).includes(name) ? (name as ShellName) : undefined;
}

function planShell(env: Env, opts: IntegrationOptions): Plan {
  const forced = opts.shell === undefined ? undefined : parseShell(opts.shell);
  if (opts.noShell) return { name: 'shell', action: 'skip', reason: 'skipped by --no-shell', warnings: [] };
  const shell = forced ?? detectShell(env);
  if (!shell) {
    return {
      name: 'shell', action: 'skip', warnings: [],
      reason: `cannot tell the shell from $SHELL (${env.shell ?? 'unset'}); pass --shell zsh or --shell bash`,
    };
  }
  const dir = shell === 'zsh' && env.zdotdir ? env.zdotdir : env.home;
  const target = join(dir, `.${shell}rc`);
  const warnings = shell === 'bash' && env.os === 'darwin' ? bashProfileWarnings(env.home) : [];
  let text = '';
  try {
    if (existsSync(target)) text = readFileSync(target, 'utf8');
  } catch (e) {
    return { name: 'shell', action: 'fail', target, reason: (e as Error).message, warnings };
  }
  if (hasInitLine(text)) return { name: 'shell', action: 'present', target, warnings };
  const line = `${text === '' || text.endsWith('\n') ? '' : '\n'}\n# grove: jump between worktrees\neval "$(grove init ${shell})"\n`;
  return { name: 'shell', action: 'add', target, line, warnings };
}

/** macOS terminals start bash as a login shell, which reads ~/.bash_profile and not ~/.bashrc. */
function bashProfileWarnings(home: string): string[] {
  const profile = join(home, '.bash_profile');
  const sources = existsSync(profile) && statSync(profile).isFile() &&
    readFileSync(profile, 'utf8').split('\n').some((l) => !l.trimStart().startsWith('#') && /\.bashrc\b/.test(l));
  return sources ? [] : [
    `~/.bash_profile does not source ~/.bashrc, so macOS terminals will not load the grove function. Add this line to ~/.bash_profile: [ -f ~/.bashrc ] && . ~/.bashrc`,
  ];
}
