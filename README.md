## MCP server

`grove mcp` runs an MCP server on stdio. An agent client starts it. You do not run it by hand.

Tools:

| Tool | What it does |
| --- | --- |
| `find_worktree` | One worktree for a query. Returns its path. |
| `list_worktrees` | All worktrees, or the matches for a query. |
| `main_checkout` | Main checkout of the repo that holds a folder. |
| `create_worktree` | Same as `grove create`, with the repo setup steps. Args: `name`, `repo`, `no_fetch`. Returns `path`, `branch`, `repo`, `created`, `steps`. A failed setup step gives an error result with code `step_failed`. The worktree is kept. |
| `remove_worktree` | Same as `grove rm`. Args: `query`, `repo`, `force`, `delete_branch`. Refuses a main checkout. Refuses a dirty worktree unless `force`. Deletes the branch only if it is merged. |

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
