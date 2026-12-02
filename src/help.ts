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

const JSON_SHAPES = {
  rule: 'Every --json result is one object with "version": 1. Errors are JSON too, on stdout, with "code" and "message".',
  path: '{"version":1,"path":"...","branch":"...","repo":"..."}',
  ls: '{"version":1,"worktrees":[{"path":"...","branch":"..."|null,"repo":"..."}]}',
  create: '{"version":1,"path":"...","branch":"...","repo":"...","created":true,"steps":[...]}',
  rm: '{"version":1,"removed":{"path":"...","branch":"...","repo":"..."},"branchDeleted":false,"note":"..."}',
  root: '{"version":1,"path":"...","inRepo":true}',
  error: '{"version":1,"code":"no_match","message":"..."}',
  errorCodes: [...ERROR_CODES],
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
