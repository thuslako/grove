// Text for `grove agent-help` and `grove <command> --help`. One table feeds both
// the text and the JSON form, so they cannot drift.

interface Command { name: string; usage: string; summary: string }

export const COMMANDS: Command[] = [
  { name: 'path', usage: 'grove path <query> [--repo <path>]', summary: 'Print only the path of the matching worktree. Does not jump.' },
  { name: 'ls', usage: 'grove ls [query] [--repo <path>]', summary: 'List worktrees: repo, branch, path.' },
  { name: 'create', usage: 'grove create <name> [--repo <path>] [--no-fetch]', summary: 'Make a worktree and run the repo setup steps. Prints its path. Reuses an existing worktree for the branch.' },
  { name: 'setup-run', usage: 'grove setup-run <query> [--repo <path>]', summary: 'Run the setup steps again in an existing worktree.' },
  { name: 'rm', usage: 'grove rm <query> [--repo <path>] [--force] [--delete-branch]', summary: 'Remove a worktree. Refuses a main checkout and uncommitted changes unless --force. Keeps the branch unless --delete-branch (merged only).' },
  { name: 'root', usage: 'grove root [--print]', summary: 'Print the path of the main checkout, or the projects folder outside a repo.' },
  { name: 'scan', usage: 'grove scan', summary: 'Find repos cloned since setup.' },
  { name: 'setup', usage: 'grove setup --projects <dir> --root <dir>', summary: 'Save the projects folder and grove root. Pass both flags: without a TTY it never asks.' },
  { name: 'init', usage: 'grove init zsh|bash', summary: 'Print the shell function that makes a bare `grove <query>` jump. For people.' },
  { name: 'mcp', usage: 'grove mcp', summary: 'Run an MCP server on stdio. An option for agents that prefer tools over a shell.' },
  { name: 'agent-help', usage: 'grove agent-help [--json]', summary: 'Print this help.' },
];

export const EXIT_CODES = [
  { code: 0, meaning: 'success' },
  { code: 1, meaning: 'error (see the code field with --json)' },
  { code: 2, meaning: 'more than one match; the list is on stdout' },
  { code: 3, meaning: 'no match' },
];

const PATTERN = 'cd "$(grove path <query>)"';

const JSON_SHAPES = {
  rule: 'Every --json result is one object with "version": 1. Errors are JSON too, on stdout, with "code" and "message".',
  path: '{"version":1,"path":"...","branch":"...","repo":"..."}',
  ls: '{"version":1,"worktrees":[{"path":"...","branch":"..."|null,"repo":"..."}]}',
  create: '{"version":1,"path":"...","branch":"...","repo":"...","created":true,"steps":[...]}',
  rm: '{"version":1,"removed":{"path":"...","branch":"...","repo":"..."},"branchDeleted":false,"note":"..."}',
  root: '{"version":1,"path":"...","inRepo":true}',
  error: '{"version":1,"code":"no_match","message":"..."}',
  errorCodes: ['no_match', 'many_matches', 'dirty', 'main_checkout', 'step_failed', 'usage', 'no_config', 'bad_config', 'not_a_folder', 'git_failed', 'cancelled'],
  manyMatches: 'Exit 2 adds "matches": [{path, branch, repo}].',
};

const NOTES = [
  'Never prompt without a TTY. Agent mode fails at once instead of asking.',
  'Your shell may not keep a cd between commands. Use grove path, not a bare `grove <query>`.',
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
    'Move into a worktree:',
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
    `  path:   ${JSON_SHAPES.path}`,
    `  ls:     ${JSON_SHAPES.ls}`,
    `  create: ${JSON_SHAPES.create}`,
    `  rm:     ${JSON_SHAPES.rm}`,
    `  root:   ${JSON_SHAPES.root}`,
    `  error:  ${JSON_SHAPES.error}`,
    `  error codes: ${JSON_SHAPES.errorCodes.join(', ')}`,
    `  ${JSON_SHAPES.manyMatches}`,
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
