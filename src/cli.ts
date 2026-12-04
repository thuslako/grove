#!/usr/bin/env node
// CLI adapter: parses argv, calls the core, formats output, sets the exit code.
import { parseArgs } from 'node:util';
import { configPath } from './core/config.js';
import { GroveError, toGroveError } from './core/errors.js';
import { homedir } from 'node:os';
import { basename } from 'node:path';
import { readFileSync } from 'node:fs';
import { createWorktree } from './core/create.js';
import { findPath, listAll, planSetup, savedFolders, scan, setup, validateIntegrationOptions, Worktree } from './core/grove.js';
import { label } from './core/integrations.js';
import type { SetupResult } from './core/grove.js';
import { removeMany, removeMerged, removeWorktree } from './core/remove.js';
import { setupRun } from './core/steps.js';
import { mainCheckout } from './core/root.js';
import { initScript } from './shell.js';
import type { RemoveManyResult } from './core/remove.js';
import type { CommandName } from './commands.js';
import { agentHelpData, agentHelpText, commandHelp } from './help.js';
import { growTree } from './art.js';
import { askSetup, confirm, isPerson, pick, rcHint } from './person.js';

// Exit codes: 0 success, 1 error, 2 many matches, 3 no match.
const EXIT: Record<string, number> = { many_matches: 2, no_match: 3 };

const env = {
  configPath: configPath(), cwd: process.cwd(), home: homedir(), shell: process.env.SHELL, zdotdir: process.env.ZDOTDIR || undefined,
  path: process.env.PATH, claudeConfigDir: process.env.CLAUDE_CONFIG_DIR || undefined,
  codexHome: process.env.CODEX_HOME || undefined, os: process.platform,
};

interface Output {
  data: object;
  text: string;
  /** Short note for stderr in text mode (stdout stays the path for the shell function). */
  notice?: string;
  /** Exit code when not 0. */
  exitCode?: number;
}

function parseFlags(argv: string[]) {
  try {
    return parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        projects: { type: 'string' }, root: { type: 'string' }, json: { type: 'boolean' },
        print: { type: 'boolean' }, repo: { type: 'string' }, 'no-fetch': { type: 'boolean' },
        force: { type: 'boolean' }, shell: { type: 'string' }, platform: { type: 'string' },
        'no-shell': { type: 'boolean' }, 'no-skill': { type: 'boolean' }, 'no-mcp': { type: 'boolean' }, merged: { type: 'boolean' }, yes: { type: 'boolean' }, 'dry-run': { type: 'boolean' }, 'delete-branch': { type: 'boolean' }, help: { type: 'boolean' }, version: { type: 'boolean', short: 'v' },
      },
    });
  } catch (e) {
    throw new GroveError('usage', (e as Error).message);
  }
}

async function run(argv: string[]): Promise<Output> {
  const { values, positionals } = parseFlags(argv);
  const [command] = positionals;
  const args = positionals.slice(1);
  if (values.version) return versionOutput();
  const usage = values.help ? commandHelp(command) : undefined;
  if (usage) return { data: { usage }, text: usage };
  const handler = command && Object.hasOwn(handlers, command) ? handlers[command as Handled] : undefined;
  return handler ? handler({ values, args }) : bareQuery(values, command);
}

// package.json sits one folder above dist/. Read only when asked, so the jump path pays nothing.
function versionOutput(): Output {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  return { data: { grove: pkg.version }, text: pkg.version };
}

type Values = ReturnType<typeof parseFlags>['values'];
interface Ctx { values: Values; args: string[] }
// `mcp` is served by cliMain below, before `run`.
type Handled = Exclude<CommandName, 'mcp'>;

// One handler per command in the table (src/commands.ts); the type makes a missing one a compile error.
const handlers: Record<Handled, (c: Ctx) => Output | Promise<Output>> = {
  setup({ values }) {
    const person = isPerson(Boolean(values.json));
    const options = { shell: values.shell, noShell: values['no-shell'], noSkill: values['no-skill'], noMcp: values['no-mcp'], platform: values.platform };
    // A bad --shell or --platform is a usage error before any question or work.
    validateIntegrationOptions(options);
    // A rerun that names neither folder reuses the saved config.
    const saved = !values.projects && !values.root ? savedFolders(env) : undefined;
    const folders = saved ?? (person ? askSetup(values) : values);
    const input = { projects: folders.projects, root: folders.root, ...options };
    // Plan once: nothing is changed until the user has agreed to every edit, and setup applies these plans.
    const plans = planSetup(env, input);
    const changes = plans.filter((p) => p.action === 'add');
    let approve = true;
    let unapprovedReason: string | undefined;
    if (changes.length && !values.yes) {
      if (person) approve = changes.every((p) => confirm(`Add the grove function to ${p.target}?`));
      else {
        // No terminal to ask in: change nothing, but still save the config.
        approve = false;
        unapprovedReason = 'needs --yes';
        if (!values.json) console.error(`grove: not editing ${changes.map((p) => p.target).join(', ')}: pass --yes to allow it.`);
      }
    }
    const apply = () => setup(env, { ...input, approve, unapprovedReason }, plans);
    try {
      const r = person ? growTree(apply) : apply();
      if (!values.json) for (const w of r.warnings) console.error(`grove: warning: ${w}`);
      return { data: r, text: setupText(r, values.shell) };
    } catch (e) {
      // Config is saved and every integration ran; show the whole result along with the error.
      if (!(e instanceof GroveError) || e.code !== 'setup_incomplete') throw e;
      const r = e.data as unknown as SetupResult;
      if (!values.json) for (const w of r.warnings) console.error(`grove: warning: ${w}`);
      return { data: { code: e.code, message: e.message, ...r }, text: setupText(r, values.shell), notice: e.message, exitCode: 1 };
    }
  },
  scan() {
    const r = scan(env);
    return { data: r, text: `Found ${r.repos.length} repos` };
  },
  async path({ values, args }) {
    const r = await findPath(env, args[0], { repo: values.repo });
    return { data: r, text: r.path };
  },
  async ls({ values, args }) {
    const worktrees = await listAll(env, args[0], { repo: values.repo });
    return { data: { worktrees }, text: formatList(worktrees) };
  },
  async create({ values, args }) {
    const r = await createWorktree(env, args[0], { repo: values.repo, fetch: !values['no-fetch'] });
    return { data: r, text: r.path, notice: r.note };
  },
  async 'setup-run'({ values, args }) {
    const r = await setupRun(env, args[0], { repo: values.repo });
    return { data: r, text: r.path };
  },
  async rm({ values, args }) {
    const opts = { repo: values.repo, force: values.force, deleteBranch: values['delete-branch'], dryRun: values['dry-run'] };
    if (values.merged) {
      if (args.length) throw new GroveError('usage', 'grove rm --merged takes no query.');
      // --merged removes only with --yes; without it, it lists.
      return manyOutput(await removeMerged(env, { ...opts, yes: values.yes }), !values.yes && !values['dry-run']);
    }
    // --dry-run reports through the many shape, for one query too.
    if (args.length > 1 || values['dry-run']) return manyOutput(await removeMany(env, args, opts), false);
    const r = await removeWorktree(env, args[0], opts);
    const text = [`Removed ${r.removed.path}`, r.branchDeleted ? `Deleted branch ${r.removed.branch}` : r.note]
      .filter(Boolean).join('\n');
    return { data: r, text };
  },
  'agent-help': () => ({ data: agentHelpData(), text: agentHelpText() }),
  init({ args }) {
    const script = initScript(args[0]);
    return { data: { script }, text: script };
  },
  version: versionOutput,
  help() {
    const usage = commandHelp(undefined)!;
    return { data: { usage }, text: usage };
  },
  async root() {
    // Prints the path and never jumps; the shell function does the cd (ADR 0003).
    const r = await mainCheckout(env, process.cwd());
    return { data: r, text: r.path };
  },
};

// Text and exit code for a result with many worktrees. Problems go to stderr.
// Exit 1 on any failed entry; but when nothing was removed because every query was the same kind of
// problem, the single-query code: 2 for many_matches, 3 for no_match.
function manyOutput(r: RemoveManyResult, needsYes: boolean): Output {
  const verb = r.dryRun ? 'Would remove' : 'Removed';
  const text = r.removed.flatMap((x) => [
    `${verb} ${x.path}`,
    ...(x.branchDeleted ? [`Deleted branch ${x.branch}`] : x.note ? [x.note] : []),
  ]).join('\n');
  const problems = r.failed.map((f) => `${f.query}: ${f.message}`);
  if (r.aborted) problems.push('Nothing was removed.');
  if (needsYes) problems.push('Nothing was removed. Add --yes to remove these.');
  const notice = problems.join('\ngrove: ') || undefined;
  const codes = new Set(r.failed.map((f) => f.code));
  const same = r.aborted && codes.size === 1 ? EXIT[[...codes][0]] : undefined;
  return { data: r, text, notice, exitCode: r.failed.length ? same ?? 1 : 0 };
}

// A bare query: print the match path for the shell function to jump to.
// Person mode picks from a list; agent mode lists (no query) or exits 2.
async function bareQuery(values: Values, command: string | undefined): Promise<Output> {
  const person = isPerson(Boolean(values.json));
  if (!command) {
    const worktrees = await listAll(env, undefined, { repo: values.repo });
    if (!person) return { data: { worktrees }, text: formatList(worktrees) };
    const r = worktrees.length === 1 ? worktrees[0] : pick(worktrees);
    return { data: r, text: r.path };
  }
  try {
    const r = await findPath(env, command, { repo: values.repo });
    return { data: r, text: r.path };
  } catch (e) {
    if (!person || !(e instanceof GroveError) || e.code !== 'many_matches') throw e;
    const r = pick(e.data!.matches as Worktree[]);
    return { data: r, text: r.path };
  }
}

// The setup summary. Failed integrations are left out: the setup_incomplete message lists them once, with reasons.
function setupText(r: SetupResult, shellFlag?: string): string {
  const lines = r.integrations.filter((i) => i.status !== 'failed')
    .map((i) => `${label(i)}: ${i.status}${i.target ? ` ${i.target}` : ''}${i.reason ? ` (${i.reason})` : ''}`);
  const shell = r.integrations.find((i) => i.name === 'shell');
  const hint = shell?.status === 'added' ? 'Open a new terminal to use it.' : shell?.status === 'skipped' ? rcHint(shellFlag ?? env.shell) : '';
  return [`Saved config to ${r.configPath}`, `Found ${r.repos.length} repos`, ...lines, hint].filter(Boolean).join('\n');
}

// One line per worktree: repo, branch, path, tab-separated.
function formatList(list: Worktree[]): string {
  return list.map((w) => [basename(w.repo), w.branch ?? '(detached)', w.path].join('\t')).join('\n');
}

async function cliMain(): Promise<void> {
  const json = process.argv.includes('--json');
  try {
    const out = await run(process.argv.slice(2));
    if (out.notice && !json) console.error(`grove: ${out.notice}`);
    console.log(json ? JSON.stringify({ version: 1, ...out.data }) : out.text);
    if (out.exitCode) process.exitCode = out.exitCode;
  } catch (e) {
    const err = toGroveError(e);
    if (json) console.log(JSON.stringify({ version: 1, code: err.code, message: err.message, ...err.data }));
    else {
      console.error(`grove: ${err.message}`);
      // Exit 2: the list goes to stdout so agents can read it.
      if (err.code === 'many_matches') console.log(formatList(err.data!.matches as Worktree[]));
    }
    process.exitCode = EXIT[err.code] ?? 1;
  }
}

// `grove mcp` loads the MCP adapter on demand; other commands never import it.
if (process.argv[2] === 'mcp' && !process.argv.includes('--help')) {
  const { serve } = await import('./mcp.js');
  await serve(env);
} else {
  await cliMain();
}
