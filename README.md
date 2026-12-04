# grove

```
        ,@@@,
     ,@@\@@/@@,
    @@@@\|/@@@@
     '@@@|@@@'
         |
     ~~~~|~~~~  grove
```

grove finds, jumps between and makes git worktrees across many repos. People and agents both use it.

## Install

You need Node 22 or newer and git.

```sh
npm install -g @lukundu/grove
```

This gives you two commands: `grove` and `gv`. They are the same.

## Set up

```sh
grove setup
```

grove asks for your projects folder and a grove root. The grove root holds every worktree that grove makes. Then grove finds your repos. Run `grove scan` later to find repos you cloned since.

To skip the questions:

```sh
grove setup --projects ~/code --root ~/code/.grove
```

`grove setup` also adds this line to your `~/.zshrc` or `~/.bashrc`, so that `grove` can change your folder. It asks first. It never adds the line twice. Run `grove setup` again any time: without `--projects` and `--root` it reuses the saved config.

```sh
eval "$(grove init zsh)"   # or: grove init bash
```

| Flag | Effect |
| --- | --- |
| `--yes` | Edit the rc file without asking. Without a terminal and without `--yes`, grove still saves the config but leaves the rc file alone and reports the shell as skipped ("needs --yes"). |
| `--shell zsh\|bash` | Use this shell instead of the one in `$SHELL`. |
| `--no-shell` | Leave the rc files alone. |

With `$ZDOTDIR` set, zsh uses `$ZDOTDIR/.zshrc`.

On macOS, bash reads `~/.bash_profile`, not `~/.bashrc`. grove warns when `~/.bash_profile` does not source `~/.bashrc`.

## Daily use

| Command | What it does |
| --- | --- |
| `grove work-234` | Jump to the worktree that matches. grove searches the current repo first, then all repos. |
| `grove` | Pick a worktree from a list. |
| `grove root` | Jump to the main checkout. |
| `grove create work-234` | Make a worktree, run the setup steps and jump in. |
| `grove ls [query]` | List worktrees. No jump. |
| `grove path <query>` | Print only the path. No jump. |
| `grove rm <query>...` | Remove one or more worktrees. A query can be a branch or folder token, or a worktree path. |
| `grove rm --merged [--yes]` | Remove every clean worktree whose branch is merged into the default branch. Lists only until you add `--yes`. |
| `grove rm ... --dry-run` | Any form of `rm`: list what would be removed and remove nothing. |
| `grove --version` | Print the grove version. Also `-v`. |

`--repo <path>` limits a command to one repo.

`grove rm` refuses when the worktree has uncommitted changes. Add `--force` to override. It keeps the branch. Add `--delete-branch` to delete it, if it is merged. It never removes a main checkout.

"Merged" means the branch tip is an ancestor of the repo's default branch (`main` or `master`), or of its last-fetched `origin/` twin when the local one is behind. The branch checked out in the main checkout does not matter. If the repo has no `origin/HEAD` and no local `main` or `master`, nothing counts as merged. grove does not fetch: run `git fetch` first if the local default branch is behind.

A query is a path when it has a slash or starts with `.` or `~`: an absolute path, `./foo` or `../x/foo`. Then it matches the worktree at that path. Anything else, such as `foo`, is a name match.

With several queries, `grove rm a b c` resolves every query first. If any has no match or several, nothing is removed and every problem is reported. The exit code is 3 when every query had no match, 2 when every query had several matches, and 1 otherwise. A dirty worktree or a main checkout is refused on its own: the others are still removed, and the exit code is 1.

`--dry-run` works with every form of `grove rm`: it runs all the checks, prints `Would remove ...` and removes nothing. With `--json` it prints the several-queries shape with `"dryRun":true`, even for one query.

`grove rm --merged` takes no query. It covers the current repo, or every known repo outside one; `--repo <path>` narrows it. It skips dirty worktrees and detached ones, and never touches a main checkout. It skips a branch that never received a commit of its own, such as a fresh worktree: its reflog holds only the creation entry, or, without a reflog, its tip equals the default branch tip. It only lists until you pass `--yes`; `--dry-run` forces the list even with `--yes`. It never prompts. It works with `--delete-branch`.

If a query matches more than one worktree, grove shows a numbered list.

`grove setup-run <query>` runs the setup steps again in an existing worktree.

## Per-repo settings

Put a `.grove.json` in the repo and commit it.

```json
{
  "ticketPrefix": "WORK",
  "branchTemplate": "{ticket}",
  "copy": [".env*"],
  "run": ["npm install"]
}
```

- `ticketPrefix`: makes a bare `234` mean `WORK-234`.
- `branchTemplate`: the branch name. `{ticket}` is the name you gave to `grove create`.
- `copy`: files to copy from the main checkout into a new worktree.
- `run`: commands to run in the new worktree, in order.

If a step fails, grove keeps the worktree, names the step and exits with an error.

## User config

grove keeps its config in `~/.config/grove/config.json`. Set `GROVE_CONFIG` to use another file.

Add `overrides` to change the settings of one repo. The key is the path of the main checkout. Each key beats `.grove.json`. An empty list turns `copy` or `run` off.

```json
{
  "overrides": {
    "/Users/me/code/api": {
      "ticketPrefix": "API",
      "run": ["pnpm install"]
    }
  }
}
```

## Art

A small tree grows during `grove setup`. It shows only in a terminal. Turn it off with `GROVE_NO_ART=1`. It is also off when `CI` is set and with `--json`. grove follows `NO_COLOR`.

## For agents

Agents never get a prompt. Exit codes are fixed: 0 success, 1 error, 2 more than one match, 3 no match. Every `--json` result has `"version": 1`.

Run `grove agent-help` for the full list. Add `--json` for data.

### JSON results

Every `--json` result looks like this. A test checks these shapes against the real output.

| Result | Shape |
| --- | --- |
| grove path | `{"version":1,"path":"...","branch":"...","repo":"..."}` |
| grove ls | `{"version":1,"worktrees":[{"path":"...","branch":null,"repo":"..."}]}` |
| grove create (new worktree) | `{"version":1,"path":"...","branch":"...","repo":"...","created":true,"steps":[{"type":"copy","pattern":".env*","ok":true,"files":[".env"]},{"type":"run","command":"npm install","ok":true,"exitCode":0}]}` |
| grove create (worktree existed) | `{"version":1,"path":"...","branch":"...","repo":"...","created":false,"steps":[],"note":"Branch ... already has a worktree."}` |
| grove setup-run | `{"version":1,"path":"...","branch":"...","repo":"...","steps":[{"type":"copy","pattern":".env*","ok":true,"files":[".env"]},{"type":"run","command":"npm install","ok":true,"exitCode":0}]}` |
| grove rm | `{"version":1,"removed":{"path":"...","branch":"...","repo":"..."},"branchDeleted":false,"note":"Branch ... kept: not merged into main."}` |
| grove rm (several queries, or --merged) | `{"version":1,"dryRun":false,"aborted":false,"removed":[{"query":"...","path":"...","branch":"...","repo":"...","branchDeleted":false,"note":null}],"failed":[{"query":"...","code":"no_match","message":"...","matches":[{"path":"...","branch":"...","repo":"..."}]}]}` |
| grove root | `{"version":1,"path":"...","inRepo":true}` |
| grove scan | `{"version":1,"repos":["..."]}` |
| grove setup | `{"version":1,"configPath":"...","projectsFolder":"...","groveRoot":"...","repos":["..."],"warnings":[],"platforms":["claude"],"integrations":[{"name":"shell","status":"added","target":"...","reason":"..."},{"name":"skill","platform":"claude","status":"updated","target":"..."}]}` |
| grove init | `{"version":1,"script":"..."}` |
| grove --version | `{"version":1,"grove":"0.2.0"}` |
| any error | `{"version":1,"code":"no_match","message":"..."}` |
| many matches (exit 2) | `{"version":1,"code":"many_matches","message":"...","matches":[{"path":"...","branch":"...","repo":"..."}]}` |
| MCP find_worktree | `{"version":1,"worktree":{"path":"...","branch":"...","repo":"..."}}` |

`grove create` adds `note` only when the worktree already existed. `grove rm --delete-branch` still succeeds when the branch is kept: `branchDeleted` is `false` and `note` says why. The MCP `find_worktree` tool nests the worktree under `worktree`. The CLI `path` result is flat. The other MCP tools return the CLI shapes.

### Agent skill

grove ships a skill in `skills/grove`. It uses the open Agent Skills format; agents that read `SKILL.md` folders can use it. It tells the agent to run `grove agent-help`. After an npm global install, the skill lives at `$(npm root -g)/@lukundu/grove/skills/grove`. With another package manager, find the package folder. To install it in Claude Code for yourself:

```sh
mkdir -p ~/.claude/skills/grove && cp -R "$(npm root -g)/@lukundu/grove/skills/grove/." ~/.claude/skills/grove/
```

For one project, copy it to `.claude/skills/grove` in that project instead. For other agents, copy the folder into that agent's skills folder. Copy it again after you upgrade grove.

## MCP server

`grove mcp` runs an MCP server on stdio. An agent client starts it. You do not run it by hand.

Tools:

| Tool | What it does |
| --- | --- |
| `find_worktree` | One worktree for a query. Returns its path. |
| `list_worktrees` | All worktrees, or the matches for a query. |
| `main_checkout` | Main checkout of the repo that holds a folder. |
| `create_worktree` | Same as `grove create`, with the repo setup steps. Args: `name`, `repo`, `no_fetch`. Returns `path`, `branch`, `repo`, `created`, `steps`. A failed setup step gives an error result with code `step_failed`. The worktree is kept. |
| `remove_worktree` | Same as `grove rm`. Args: one of `query`, `queries` (many) or `merged` (lists unless `yes`), plus `dry_run` (list only; works with all three), `repo`, `force`, `delete_branch`. The many forms return the several-queries shape and set `isError` when any entry failed. Refuses a main checkout. Refuses a dirty worktree unless `force`. Deletes the branch only if it is merged. |

Many matches and no match are error results, not protocol errors, so the model can retry. Setup step output goes to stderr only. Stdout carries protocol messages only.

`grove` must be on the `PATH` of the client.

### Claude Code

```sh
claude mcp add --transport stdio grove -- grove mcp
```

Add `--scope user` for all projects. For one shared project, put this in `.mcp.json` at the project root:

```json
{ "mcpServers": { "grove": { "command": "grove", "args": ["mcp"] } } }
```

### Codex

```sh
codex mcp add grove -- grove mcp
```

Or in `~/.codex/config.toml`:

```toml
[mcp_servers.grove]
command = "grove"
args = ["mcp"]
```

### Cursor

Not verified. The Cursor docs URL (`https://cursor.com/docs/mcp`) redirected to an unrelated page when we checked on 2026-12-01. The format below comes from secondary research. Check it against the current Cursor docs before you rely on it.

Put this in `.cursor/mcp.json` (project) or `~/.cursor/mcp.json` (all projects):

```json
{ "mcpServers": { "grove": { "type": "stdio", "command": "grove", "args": ["mcp"] } } }
```
