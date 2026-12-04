# Platform adapters for agent integrations

`grove setup` wires the agent skill and an MCP entry into each agent client (a platform: Claude Code and Codex). Each platform has its own binary, skills folder and MCP commands, so each is one adapter file in `src/core/platforms/` that implements `Platform` (`id`, `detect`, `skillDir`, `mcpState`, `addMcp`). `PLATFORMS` in `platforms/index.ts` lists them. Adding a platform is one file and one line. The skill copy and its byte compare stay in `integrations.ts`, because they are the same for every platform; an adapter only says where the skill goes.

Platforms are detected by finding their binary on PATH. `--platform claude,codex` overrides detection, and an unknown id is a usage error before any question or work. A named platform whose binary is not on PATH gets its skill and mcp reported `failed` with the reason `<id> not found`, and grove writes nothing into its skills folder. With no platform, skill and mcp are skipped and setup still exits 0.

## Consequences

- The MCP entry is registered per user (`claude mcp add --scope user grove -- grove mcp`), by asking the platform's own CLI rather than editing its config file. grove checks first (`claude mcp get grove`, exit 1 means absent), so a rerun changes nothing. `get` shows only the winning scope (local, then project, then user), so an entry counts as present only when `get` says `Scope: User config`; one at local or project scope gets the user entry added, and an "already exists" answer from `add` counts as present.
- grove never overwrites an MCP entry that runs something else. It reports `present` with a warning.
- A skill copy that differs from the shipped one is overwritten and reported `updated`, because grove owns that folder.
- The shipped skill is found relative to the installed package (`skills/grove`), so it works from npm and from a repo checkout.
- Claude's skills folder is `$CLAUDE_CONFIG_DIR/skills/grove`, or `~/.claude/skills/grove`. Checked with claude 2.1.332 and a temp config dir: a skill placed in `$CLAUDE_CONFIG_DIR/skills` was loaded with an empty HOME.
- Codex's skills folder is `~/.agents/skills/grove`; `CODEX_HOME` does not move it. The MCP entry is `codex mcp add grove -- grove mcp`, added only after `codex mcp get grove --json` says absent. Checked with @openai/codex 0.173.0 and a temp HOME and CODEX_HOME: `get` of a missing name exits 1, a second `add` of the same name overwrites and exits 0, and a missing CODEX_HOME makes every call exit 1.
- Setup plans once and applies those plans, so each platform CLI is asked about once. Failures of a platform CLI are `integration_failed`.
- A failed integration does not stop the others. Config is saved, every integration runs, then setup exits 1 with `setup_incomplete`.
- Only the rc edit needs consent (`--yes` or a prompt); the skill copy and MCP entry are grove's own and never ask.
- Every spawn has a timeout, because `claude mcp get` runs a health check and is slow.
