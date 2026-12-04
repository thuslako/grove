// Integrations: what `grove setup` wires into the user's machine beyond its own config.
// Today that is the shell function (ADR 0003), plus the agent skill and the MCP entry for each agent
// platform (ADR 0004). A platform is one file in ./platforms; the skill copy and compare live here.
// Plan first (reads only), then apply (writes): the caller asks the user in between.
import { appendFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Env } from './env.js';
import { GroveError } from './errors.js';
import { PLATFORMS, parsePlatforms } from './platforms/index.js';
import type { Platform } from './platforms/index.js';

export const SHELLS = ['zsh', 'bash'] as const;
export type ShellName = (typeof SHELLS)[number];

export type IntegrationName = 'shell' | 'skill' | 'mcp';

export type IntegrationStatus = 'added' | 'updated' | 'present' | 'skipped' | 'failed';

/** One entry of the `integrations` list in the setup result. */
export interface Integration {
  name: IntegrationName;
  /** The platform id, for skill and mcp. */
  platform?: string;
  status: IntegrationStatus;
  target?: string;
  reason?: string;
}

/** "shell", or "skill (claude)": how messages name an integration or a plan. */
export function label(i: { name: IntegrationName; platform?: string }): string {
  return `${i.name}${i.platform ? ` (${i.platform})` : ''}`;
}

export interface IntegrationOptions {
  /** Overrides the shell detected from $SHELL. */
  shell?: string;
  noShell?: boolean;
  noSkill?: boolean;
  noMcp?: boolean;
  /** `--platform claude,codex`: overrides detection. */
  platform?: string;
}

interface PlanBase {
  name: IntegrationName;
  platform?: string;
  warnings: string[];
}

/**
 * What setup would do, before it does it, by `action`. Only `add` changes a file the user owns, so it
 * is the only one that needs approval; `run` changes the machine through a command or a copy, without
 * asking: the skill copy and the MCP entry are grove's own.
 */
export type Plan = PlanBase & (
  | { action: 'add'; target: string; /** The text to append. */ line: string }
  | { action: 'run'; target?: string; /** Do the change and say which status it earned. */ run: () => { status: 'added' | 'updated' | 'present' } }
  | { action: 'present'; target?: string }
  | { action: 'skip'; target?: string; reason: string }
  | { action: 'fail'; target?: string; reason: string }
);

export function parseShell(value: string): ShellName {
  if ((SHELLS as readonly string[]).includes(value)) return value as ShellName;
  throw new GroveError('usage', `--shell must be one of: ${SHELLS.join(', ')}.`);
}

/** Throws a usage error for a bad `--shell` or `--platform`, so a caller can fail before any work. */
export function validateIntegrationOptions(opts: IntegrationOptions): void {
  if (opts.shell !== undefined) parseShell(opts.shell);
  if (opts.platform !== undefined) parsePlatforms(opts.platform);
}

/** Plan every integration, reading the machine once: each platform is detected once, and asked once. */
export function planIntegrations(env: Env, opts: IntegrationOptions): Plan[] {
  const shell = planShell(env, opts);
  const named = opts.platform === undefined ? undefined : parsePlatforms(opts.platform);
  const looked = (named ?? PLATFORMS).map((platform) => ({ platform, found: platform.detect(env) }));
  const chosen = named ? looked : looked.filter((l) => l.found);
  if (!chosen.length) {
    const reason = `no agent platform found (${PLATFORMS.map((p) => p.id).join(', ')}); pass --platform to choose one`;
    return [shell, ...(['skill', 'mcp'] as const).map((name): Plan => ({ name, action: 'skip', reason, warnings: [] }))];
  }
  return [shell, ...chosen.flatMap(({ platform, found }) => [planSkill(env, opts, platform, found), planMcp(env, opts, platform, found)])];
}

/** The platform ids the plans cover, in order. */
export function planPlatforms(plans: Plan[]): string[] {
  return [...new Set(plans.flatMap((p) => (p.platform ? [p.platform] : [])))];
}

/** Apply the plans. An `add` is written only when `approved`; otherwise it is skipped. */
export function applyIntegrations(plans: Plan[], approved: boolean, whyNot = 'declined'): Integration[] {
  return plans.map((p): Integration => {
    const who = { name: p.name, ...(p.platform && { platform: p.platform }) };
    const failed = (e: unknown): Integration => ({ ...who, status: 'failed', target: p.target, reason: (e as Error).message });
    switch (p.action) {
      case 'present': return { ...who, status: 'present', target: p.target };
      case 'fail': return { ...who, status: 'failed', target: p.target, reason: p.reason };
      case 'skip': return { ...who, status: 'skipped', ...(p.target && { target: p.target }), reason: p.reason };
      case 'run':
        try {
          return { ...who, ...p.run(), target: p.target };
        } catch (e) {
          return failed(e);
        }
      case 'add':
        if (!approved) return { ...who, status: 'skipped', target: p.target, reason: whyNot };
        try {
          appendFileSync(p.target, p.line);
          return { ...who, status: 'added', target: p.target };
        } catch (e) {
          return failed(e);
        }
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

/** grove's shipped skill, found from this file so it works from npm (dist/core) and from the repo. */
const SHIPPED_SKILL = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'skills', 'grove');

/** Every file under `dir`, relative, sorted. */
function filesUnder(dir: string, rel = ''): string[] {
  return readdirSync(join(dir, rel), { withFileTypes: true })
    .flatMap((e) => (e.isDirectory() ? filesUnder(dir, join(rel, e.name)) : [join(rel, e.name)]))
    .sort();
}

function sameTree(a: string, b: string): boolean {
  const fa = filesUnder(a);
  const fb = filesUnder(b);
  return fa.length === fb.length && fa.every((f, i) => f === fb[i] && readFileSync(join(a, f)).equals(readFileSync(join(b, f))));
}

/** The platform is named with --platform but its binary is not on PATH. */
function notFound(base: PlanBase, platform: Platform): Plan {
  return { ...base, action: 'fail', reason: `${platform.id} not found` };
}

function planSkill(env: Env, opts: IntegrationOptions, platform: Platform, found: boolean): Plan {
  const base = { name: 'skill' as const, platform: platform.id, warnings: [] };
  if (opts.noSkill) return { ...base, action: 'skip', reason: 'skipped by --no-skill' };
  if (!found) return notFound(base, platform);
  const target = platform.skillDir(env);
  try {
    const exists = existsSync(target);
    if (exists && sameTree(SHIPPED_SKILL, target)) return { ...base, action: 'present', target };
    return {
      ...base, action: 'run', target,
      run() {
        rmSync(target, { recursive: true, force: true });
        mkdirSync(dirname(target), { recursive: true });
        cpSync(SHIPPED_SKILL, target, { recursive: true });
        return { status: exists ? 'updated' : 'added' };
      },
    };
  } catch (e) {
    return { ...base, action: 'fail', target, reason: (e as Error).message };
  }
}

function planMcp(env: Env, opts: IntegrationOptions, platform: Platform, found: boolean): Plan {
  const base = { name: 'mcp' as const, platform: platform.id, target: platform.id, warnings: [] };
  if (opts.noMcp) return { ...base, action: 'skip', reason: 'skipped by --no-mcp' };
  if (!found) return notFound({ name: base.name, platform: base.platform, warnings: [] }, platform);
  try {
    const { state, found: runs } = platform.mcpState(env);
    if (state === 'present') return { ...base, action: 'present' };
    if (state === 'different') {
      return {
        ...base, action: 'present',
        warnings: [`${platform.label} already has an MCP server named grove that runs "${runs}". grove left it alone; remove it with \`${platform.id} mcp remove grove\` and rerun setup to register \`grove mcp\`.`],
      };
    }
    return { ...base, action: 'run', run: () => ({ status: platform.addMcp(env) }) };
  } catch (e) {
    return { ...base, action: 'fail', reason: (e as Error).message };
  }
}
