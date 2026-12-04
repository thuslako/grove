// The one command table. The CLI handlers, the help text and the shell function all derive from it.
// Add a command here, then add its handler in cli.ts (the compiler asks for it).

export const COMMANDS = [
  { name: 'path', passThrough: true, usage: 'grove path <query> [--repo <path>]', summary: 'Print only the path of the matching worktree. Does not jump.' },
  { name: 'ls', passThrough: true, usage: 'grove ls [query] [--repo <path>]', summary: 'List worktrees: repo, branch, path.' },
  { name: 'create', passThrough: false, usage: 'grove create <name> [--repo <path>] [--no-fetch]', summary: 'Make a worktree and run the repo setup steps. Prints its path. Reuses an existing worktree for the branch.' },
  { name: 'setup-run', passThrough: true, usage: 'grove setup-run <query> [--repo <path>]', summary: 'Run the setup steps again in an existing worktree.' },
  { name: 'rm', passThrough: false, usage: 'grove rm <query>... | --merged [--yes] [--dry-run] [--repo <path>] [--force] [--delete-branch]', summary: 'Remove one or more worktrees. A query is a branch or folder token or a worktree path. Refuses a main checkout and uncommitted changes unless --force. Keeps the branch unless --delete-branch (merged into the default branch only). --merged selects every clean worktree merged into the default branch (local or last-fetched origin), skipping branches with no commits of their own; it only lists until you add --yes. --dry-run lists and removes nothing.' },
  { name: 'root', passThrough: false, usage: 'grove root [--print]', summary: 'Print the path of the main checkout, or the projects folder outside a repo.' },
  { name: 'scan', passThrough: true, usage: 'grove scan', summary: 'Find repos cloned since setup.' },
  { name: 'setup', passThrough: true, usage: 'grove setup [--projects <dir> --root <dir>] [--yes] [--shell zsh|bash] [--no-shell] [--no-skill] [--no-mcp] [--platform claude,codex]', summary: 'One command for the whole setup. Saves the projects folder and grove root, then sets up the integrations: the shell function (added to ~/.zshrc or ~/.bashrc) and, for each agent platform found on PATH (claude, codex) or named with --platform, the agent skill and the MCP entry. Only the rc edit needs consent: a person is asked, --yes skips the question, and without a TTY and without --yes the rc file is left alone and shell is reported skipped (needs --yes). The skill and MCP entry never need --yes. Without a TTY, --projects and --root are required unless a saved config exists; a rerun without them reuses the saved config. A skill copy that differs is overwritten (updated); an MCP entry that runs something else is left alone with a warning. A rerun changes nothing that is already in place (present). With $ZDOTDIR set, zsh uses $ZDOTDIR/.zshrc. Status per integration: added, updated, present, skipped or failed. If any integration fails, the rest still run, the config is saved, and the result is code setup_incomplete (exit 1).' },
  { name: 'init', passThrough: true, usage: 'grove init zsh|bash', summary: 'Print the shell function that makes a bare `grove <query>` jump. For people.' },
  { name: 'mcp', passThrough: true, usage: 'grove mcp', summary: 'Run an MCP server on stdio. An option for agents that prefer tools over a shell.' },
  { name: 'agent-help', passThrough: true, usage: 'grove agent-help [--json]', summary: 'Print this help.' },
  { name: 'version', passThrough: true, usage: 'grove --version [--json]', summary: 'Print the grove version. Also -v.' },
  { name: 'help', passThrough: true, usage: 'grove help', summary: 'Print the usage line of every command.' },
] as const;

export type CommandName = (typeof COMMANDS)[number]['name'];
