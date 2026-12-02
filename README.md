# grove

grove finds, jumps between and makes git worktrees across many repos. People and agents both use it.

## Install

You need Node 20 or newer and git.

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

Add this line to your `~/.zshrc` or `~/.bashrc`. It lets `grove` change your folder.

```sh
eval "$(grove init zsh)"   # or: grove init bash
```

## Daily use

| Command | What it does |
| --- | --- |
| `grove work-234` | Jump to the worktree that matches. grove searches the current repo first, then all repos. |
| `grove` | Pick a worktree from a list. |
| `grove root` | Jump to the main checkout. |
| `grove create work-234` | Make a worktree, run the setup steps and jump in. |
| `grove ls [query]` | List worktrees. No jump. |
| `grove path <query>` | Print only the path. No jump. |
| `grove rm <query>` | Remove a worktree. |

`--repo <path>` limits a command to one repo.

`grove rm` refuses when the worktree has uncommitted changes. Add `--force` to override. It keeps the branch. Add `--delete-branch` to delete it, if it is merged. It never removes a main checkout.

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

### Claude Code skill

The repo has a Claude Code skill in `skills/grove`. It tells Claude to run `grove agent-help`. To install it for yourself:

```sh
mkdir -p ~/.claude/skills
cp -R skills/grove ~/.claude/skills/grove
```

For one project, copy it to `.claude/skills/grove` in that project instead.

## MCP server

Run `grove mcp` to start the server. Setup notes are coming.
