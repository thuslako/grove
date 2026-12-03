#!/usr/bin/env node
// CLI adapter: parses argv, calls the core, formats output, sets the exit code.
import { parseArgs } from 'node:util';
import { configPath } from './core/config.js';
import { GroveError, toGroveError } from './core/errors.js';
import { basename } from 'node:path';
import { readFileSync } from 'node:fs';
import { createWorktree } from './core/create.js';
import { findPath, listAll, scan, setup, Worktree } from './core/grove.js';
import { removeWorktree } from './core/remove.js';
import { setupRun } from './core/steps.js';
import { mainCheckout } from './core/root.js';
import { initScript } from './shell.js';
import type { CommandName } from './commands.js';
import { agentHelpData, agentHelpText, commandHelp } from './help.js';
import { growTree } from './art.js';
import { askSetup, isPerson, pick, rcHint } from './person.js';

// Exit codes: 0 success, 1 error, 2 many matches, 3 no match.
const EXIT: Record<string, number> = { many_matches: 2, no_match: 3 };

const env = { configPath: configPath(), cwd: process.cwd() };

interface Output {
  data: object;
  text: string;
  /** Short note for stderr in text mode (stdout stays the path for the shell function). */
  notice?: string;
}

function parseFlags(argv: string[]) {
  try {
    return parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        projects: { type: 'string' }, root: { type: 'string' }, json: { type: 'boolean' },
        print: { type: 'boolean' }, repo: { type: 'string' }, 'no-fetch': { type: 'boolean' },
        force: { type: 'boolean' }, 'delete-branch': { type: 'boolean' }, help: { type: 'boolean' }, version: { type: 'boolean', short: 'v' },
      },
    });
  } catch (e) {
    throw new GroveError('usage', (e as Error).message);
  }
}

async function run(argv: string[]): Promise<Output> {
  const { values, positionals } = parseFlags(argv);
  const [command, arg] = positionals;
  if (values.version) return versionOutput();
  const usage = values.help ? commandHelp(command) : undefined;
  if (usage) return { data: { usage }, text: usage };
  const handler = command && Object.hasOwn(handlers, command) ? handlers[command as Handled] : undefined;
  return handler ? handler({ values, arg }) : bareQuery(values, command);
}

// package.json sits one folder above dist/. Read only when asked, so the jump path pays nothing.
function versionOutput(): Output {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  return { data: { grove: pkg.version }, text: pkg.version };
}

type Values = ReturnType<typeof parseFlags>['values'];
interface Ctx { values: Values; arg: string | undefined }
// `mcp` is served by cliMain below, before `run`.
type Handled = Exclude<CommandName, 'mcp'>;

// One handler per command in the table (src/commands.ts); the type makes a missing one a compile error.
const handlers: Record<Handled, (c: Ctx) => Output | Promise<Output>> = {
  setup({ values }) {
    const person = isPerson(Boolean(values.json));
    const input = person ? askSetup(values) : values;
    const r = person ? growTree(() => setup(env, input)) : setup(env, input);
    if (!values.json) for (const w of r.warnings) console.error(`grove: warning: ${w}`);
    return { data: r, text: `Saved config to ${r.configPath}\nFound ${r.repos.length} repos\n${rcHint()}` };
  },
  scan() {
    const r = scan(env);
    return { data: r, text: `Found ${r.repos.length} repos` };
  },
  async path({ values, arg }) {
    const r = await findPath(env, arg, { repo: values.repo });
    return { data: r, text: r.path };
  },
  async ls({ values, arg }) {
    const worktrees = await listAll(env, arg, { repo: values.repo });
    return { data: { worktrees }, text: formatList(worktrees) };
  },
  async create({ values, arg }) {
    const r = await createWorktree(env, arg, { repo: values.repo, fetch: !values['no-fetch'] });
    return { data: r, text: r.path, notice: r.note };
  },
  async 'setup-run'({ values, arg }) {
    const r = await setupRun(env, arg, { repo: values.repo });
    return { data: r, text: r.path };
  },
  async rm({ values, arg }) {
    const r = await removeWorktree(env, arg, {
      repo: values.repo, force: values.force, deleteBranch: values['delete-branch'],
    });
    const text = [`Removed ${r.removed.path}`, r.branchDeleted ? `Deleted branch ${r.removed.branch}` : r.note]
      .filter(Boolean).join('\n');
    return { data: r, text };
  },
  'agent-help': () => ({ data: agentHelpData(), text: agentHelpText() }),
  init({ arg }) {
    const script = initScript(arg);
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
