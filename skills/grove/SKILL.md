---
name: grove
description: Find, make or remove git worktrees across repos with the grove CLI, and set grove up. Use when a task names a worktree, a ticket branch such as WORK-234, asks to work on a branch in another folder, clean up merged worktrees, or set up grove.
---

Run `grove agent-help` and follow it. It has the commands, the JSON shapes and the error codes. Add `--json` to any command for data.

Find: `cd "$(grove path <query>)"`. Your shell may not keep a `cd`, so do not use a bare `grove <query>`. Exit 2 means many matches, exit 3 means no match.

Remove:

- `grove rm <q1> <q2> ...` removes many worktrees. A query is a branch or folder token, or a path (it has a slash or starts with `.` or `~`). If any query has no match or several, nothing is removed.
- `grove rm --merged` lists the clean worktrees whose branch is merged into the default branch. It skips fresh worktrees (a branch with no commits of its own: only a creation entry in its reflog; without a reflog, a tip equal to the default tip). A branch with commits that was fast-forwarded into the default branch counts as merged. Add `--yes` to remove them. `grove rm --merged` never prompts.
- Add `--dry-run` to any form to list and remove nothing. Run `git fetch` first if the local default branch may be behind.
- `grove rm` refuses a main checkout and a dirty worktree (`--force` overrides the dirty one). It keeps the branch unless you add `--delete-branch`, which deletes it only if merged.
- Several queries and `--merged` print the `rmMany` shape: read `removed` and `failed`.

Set up: `grove setup --projects <dir> --root <dir> --yes` does the shell function, and the skill and the MCP entry for each agent platform it finds (Claude Code, Codex). Without a terminal it needs `--projects` and `--root` (unless a config is saved) and `--yes` to edit the rc file. Opt out with `--no-shell`, `--no-skill`, `--no-mcp`. Choose platforms with `--platform claude,codex`. If an integration failed, the result is `setup_incomplete` (exit 1) and `integrations` shows which one. Ask the user before you run setup: it edits their rc file.
