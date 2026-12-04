// Text for `grove agent-help` and `grove <command> --help`. One table (commands.ts) feeds both
// the text and the JSON form, so they cannot drift.
import { COMMANDS } from './commands.js';
import { ERROR_CODES } from './core/errors.js';

export const EXIT_CODES = [
  { code: 0, meaning: 'success' },
  { code: 1, meaning: 'error (see the code field with --json)' },
  { code: 2, meaning: 'more than one match; the list is on stdout' },
  { code: 3, meaning: 'no match' },
];

const PATTERN = 'cd "$(grove path <query>)"';

const WT = { path: '...', branch: '...', repo: '...' };
const COPY_STEP = { type: 'copy', pattern: '.env*', ok: true, files: ['.env'] };
const RUN_STEP = { type: 'run', command: 'npm install', ok: true, exitCode: 0 };

/** Example values, one per documented result. A test compares their keys with live output. */
export const SHAPES = {
  path: { version: 1, ...WT },
  ls: { version: 1, worktrees: [{ ...WT, branch: null }] },
  create: { version: 1, ...WT, created: true, steps: [COPY_STEP, RUN_STEP] },
  createExisting: { version: 1, ...WT, created: false, steps: [], note: 'Branch ... already has a worktree.' },
  setupRun: { version: 1, ...WT, steps: [COPY_STEP, RUN_STEP] },
  rm: { version: 1, removed: WT, branchDeleted: false, note: 'Branch ... kept: not merged into main.' },
  rmMany: {
    version: 1, dryRun: false, aborted: false,
    removed: [{ query: '...', ...WT, branchDeleted: false, note: null }],
    failed: [{ query: '...', code: 'no_match', message: '...', matches: [WT] }],
  },
  root: { version: 1, path: '...', inRepo: true },
  scan: { version: 1, repos: ['...'] },
  setup: { version: 1, configPath: '...', projectsFolder: '...', groveRoot: '...', repos: ['...'], warnings: [],
    platforms: ['claude'],
    integrations: [{ name: 'shell', status: 'added', target: '...', reason: '...' }, { name: 'skill', platform: 'claude', status: 'updated', target: '...' }] },
  setupIncomplete: { version: 1, code: 'setup_incomplete', message: '...', configPath: '...', projectsFolder: '...', groveRoot: '...', repos: ['...'], warnings: [],
    platforms: ['claude'], integrations: [{ name: 'mcp', platform: 'claude', status: 'failed', target: 'claude', reason: '...' }] },
  init: { version: 1, script: '...' },
  version: { version: 1, grove: '0.2.0' },
  error: { version: 1, code: 'no_match', message: '...' },
  manyMatches: { version: 1, code: 'many_matches', message: '...', matches: [WT] },
  mcpFindWorktree: { version: 1, worktree: WT },
};

const JSON_SHAPES = {
  rule: 'Every --json result is one object with "version": 1. Errors are JSON too, on stdout, with "code" and "message".',
  shapes: SHAPES,
  errorCodes: [...ERROR_CODES],
  manyMatches: 'Exit 2 is code many_matches and adds "matches": a list of {path, branch, repo}.',
  rmMany: 'rm with several queries, or --merged, prints the rmMany shape. Every query is resolved first: if any is no_match or many_matches, nothing is removed (aborted: true) and failed lists every problem. A dirty worktree or main checkout is a failed entry; the others are still removed. A failed entry is exit 1, except when nothing was removed and every failed entry has the same code: all no_match is exit 3, all many_matches is exit 2 (this holds even if some other query matched). With --merged, "query" is the worktree path. matches is set only for many_matches. A single query keeps the rm shape. --dry-run works with every rm form, one query too: it prints this shape with dryRun true and removes nothing. --merged also lists only until you add --yes, and skips a fresh worktree (a branch that never got a commit of its own: with a reflog, only the creation entry; without one, a tip equal to the default tip). A branch with commits fast-forwarded into the default branch is selected.',
  setup: 'setup prints the setup shape: "platforms" lists the platform ids the skill and MCP entry went to; "integrations" has one entry per shell, and per platform one skill and one mcp, each with status added, updated, present, skipped or failed (and "reason" when skipped or failed). If any integration failed, the config is still saved and every other integration still ran, but the result is the setupIncomplete shape (code setup_incomplete, exit 1, the setup fields alongside code and message).',
  note: 'rm: with --delete-branch, a kept branch is still success: branchDeleted is false and note says why. create: note is set only when the worktree already existed. MCP: find_worktree nests the worktree under "worktree"; the CLI path result is flat. Other MCP tools return the CLI shapes.',
};

const NOTES = [
  'Never prompt without a TTY. Agent mode fails at once instead of asking.',
  'Your shell may not keep a cd between commands. Use grove path, not a bare `grove <query>`.',
  'A query with a slash, or starting with . or ~, is a worktree path (absolute, or relative to the cwd). Anything else is a name.',
  'Remove many: grove rm <q1> <q2> ..., or grove rm --merged --yes. --merged lists only until you add --yes. Never prompts.',
  'Dry run first: grove rm <query> --dry-run, or grove rm --merged (no --yes), lists what would go and removes nothing. --merged skips dirty, detached and fresh worktrees (a branch with no commits of its own). A branch with commits that was fast-forwarded into the default branch is selected. --delete-branch deletes the branch only when it is merged.',
  'Set up everything with one command: grove setup --projects <dir> --root <dir> --yes. It does the shell function, and for each agent platform found (claude, codex; or --platform) the skill and the MCP entry. Without --yes and without a TTY it leaves the rc file alone and reports shell skipped (needs --yes); the skill and MCP entry do not need --yes. Without a TTY, --projects and --root are required unless a saved config exists. Rerunning is safe. Opt out with --no-shell, --no-skill, --no-mcp. A failed integration gives code setup_incomplete (exit 1) after the others ran.',
  'Narrow a query with --repo <path>. A query is a branch or folder token, such as 234 or work-234.',
  'Setup step output goes to stderr. Stdout stays the path or the JSON.',
];

export function agentHelpData() {
  return {
    version: 1,
    commands: COMMANDS,
    exitCodes: EXIT_CODES,
    pattern: PATTERN,
    json: JSON_SHAPES,
    notes: NOTES,
  };
}

export function agentHelpText(): string {
  return [
    'grove: find, make and remove git worktrees across many repos.',
    '',
    'Jump to a worktree:',
    `  ${PATTERN}`,
    '',
    'Commands (add --json for machine output):',
    ...COMMANDS.map((c) => `  ${c.usage}\n      ${c.summary}`),
    '',
    'Exit codes:',
    ...EXIT_CODES.map((e) => `  exit ${e.code}: ${e.meaning}`),
    '',
    'JSON:',
    `  ${JSON_SHAPES.rule}`,
    ...Object.entries(SHAPES).map(([name, shape]) => `  ${name}: ${JSON.stringify(shape)}`),
    `  error codes: ${JSON_SHAPES.errorCodes.join(', ')}`,
    `  ${JSON_SHAPES.manyMatches}`,
    `  ${JSON_SHAPES.rmMany}`,
    `  ${JSON_SHAPES.setup}`,
    `  ${JSON_SHAPES.note}`,
    '',
    'Notes:',
    ...NOTES.map((n) => `  ${n}`),
  ].join('\n');
}

/** Usage for `grove <command> --help`; undefined if the command is unknown. */
export function commandHelp(name: string | undefined): string | undefined {
  if (!name) return ['Usage: grove <query> | grove <command>', ...COMMANDS.map((c) => `  ${c.usage}`)].join('\n');
  const c = COMMANDS.find((x) => x.name === name);
  return c && `Usage: ${c.usage}\n${c.summary}`;
}
