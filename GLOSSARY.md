# grove

grove finds, jumps between and makes git worktrees for many repos. People and agents both use it.

## Places

**Projects folder**:
The folder where the user clones repos, for example `~/sandbox`.
_Avoid_: workspace, code dir

**Grove root**:
The one folder that holds every worktree that grove makes, for example `~/sandbox/.grove`.
_Avoid_: worktree dir, worktree folder

**Main checkout**:
The first clone of a repo, which holds its `.git` folder. All other worktrees hang off it.
_Avoid_: root repo, primary worktree, main branch

## Things

**Repo**:
A git repository that grove knows, found in the projects folder or added by path.
_Avoid_: project

**Worktree**:
A checkout of one branch of a repo, as grove reports it: path, branch (null when detached) and the repo's main checkout. It can be in the grove root or anywhere else. Git's raw listing of it, before the repo is known, is `GitWorktree`.
_Avoid_: copy, clone, tree

**Ticket key**:
The tracker id in a branch name, for example `WORK-234` or `234`.
_Avoid_: issue number, ticket id

**Agent skill**:
The `skills/grove` folder, in the open Agent Skills format. It tells an agent to run `grove agent-help` and summarises `rm` and `setup`. It ships in the npm package, and `grove setup` copies it into each platform's skills folder.
_Avoid_: plugin, extension

**Platform**:
An agent client that `grove setup` wires the skill and the MCP entry into: Claude Code (`claude`) or Codex (`codex`). Found by its binary on PATH, or named with `--platform`. One adapter file each in `src/core/platforms/` (ADR 0004).
_Avoid_: agent, client, tool

**Integration**:
Something `grove setup` wires into the user's machine beyond grove's own config. One of shell, skill or mcp. The shell is once per machine; the skill and the MCP entry go to each platform. Each has a status: added, updated, present, skipped or failed. If one fails, setup still runs the rest and ends with `setup_incomplete`. Not the setup steps.
_Avoid_: setup steps, plugin, hook

## Actions

**Jump**:
Change the user's shell to the folder of a worktree or main checkout.
_Avoid_: switch, go, cd

**Query**:
The text the user gives to find a worktree, matched against branch and folder tokens.
_Avoid_: search term, filter

**Setup steps**:
The files to copy and commands to run in a new worktree, as a repo's `.grove.json` lists them. Not `grove setup`, and not an integration.
_Avoid_: hooks, bootstrap, post-create
