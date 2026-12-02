# Research: `grove mcp` (stdio MCP server)

Researched 2026-12-01. Status: findings only, no decision made. Items marked **(guess)** are not verified from a primary source.

## Summary

- The current MCP spec is **2026-07-28**. It is stateless: no `initialize` handshake. Real clients still use the older handshake era (2025-11-25 and before), so a server must handle both.
- A zero-dep, dual-era, tools-only server is feasible: a 42-line prototype worked (see 3).
- The official SDK works, but adds `zod` plus ~16-26 MB of `node_modules`. It is only loaded by `grove mcp` if we use a dynamic `import()`.
- **Recommendation: (a) hand-written handler.** See the end.

## 1. Spec version and stdio rules

- Current revision is **2026-07-28**. Source: https://modelcontextprotocol.io/specification/versioning ("The current protocol version is 2026-07-28").
- Two eras (https://modelcontextprotocol.io/specification/2026-07-28/basic/versioning.md):
  - **Modern** (2026-07-28 and later): no handshake. Every request carries version and client capabilities in `params._meta`. The server accepts or rejects each request on its own.
  - **Legacy** (2025-11-25 and earlier): `initialize` request, then `notifications/initialized`.
- A server may be **dual-era**. It picks the era per message: a request with modern `_meta` is served modern; an `initialize` request selects legacy for that process (same page, "A dual-era server selects its behavior...").
- Claude Code speaks both eras to stdio servers. Its docs say it supports "protocol revision 2026-07-28" and "earlier protocol revisions, 2025-11-25 and older, to the stdio, sse, http, and ws servers" (https://code.claude.com/docs/en/mcp). The docs name v2.1.287 as the minimum for one elicitation detail; the minimum version for the legacy path is unclear **(guess)**. Codex and Cursor eras: not verified.

stdio framing (https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/stdio.md; same text in 2025-11-25 transports):
- Client launches the server as a subprocess. Server reads JSON-RPC from stdin, writes to stdout.
- One message per line. Messages are delimited by newlines and **MUST NOT contain embedded newlines**. So use `JSON.stringify(m) + '\n'` (no pretty-print). Messages are UTF-8.
- Server **MUST NOT** write anything to stdout that is not a valid MCP message. Never `console.log` in the server path.
- Server **MAY** write UTF-8 text to stderr for logs. Clients should not treat stderr as an error.
- Shutdown: client closes stdin, waits, then SIGTERM, then SIGKILL. Servers **SHOULD** exit promptly on stdin EOF. A readline `close` event ending the loop does this naturally.
- Modern era: server **MUST NOT** send JSON-RPC requests to stdout (no sampling, roots, or elicitation requests from server). Fine for us.
- Modern cancellation is `notifications/cancelled`. Ignoring it is safe for our fast tools **(guess)**; the spec says servers SHOULD stop work.

## 2. Minimum messages and exact response shapes

### Legacy era (2025-11-25), https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle.md
- `initialize` request params: `protocolVersion`, `capabilities`, `clientInfo`.
- `initialize` result (required): `protocolVersion`, `capabilities`, `serverInfo` (`name`, `version`). `instructions` is optional.
  - Version negotiation: if the server supports the requested version it **MUST** echo it. Otherwise it **MUST** return another version it supports, **SHOULD** be its latest. The client disconnects if it does not like it. (The spec's error example uses `-32602`, but the text says to respond with a version.)
- `notifications/initialized`: a notification (no `id`). The server sends no response.
- `ping`: request `{"method":"ping"}`; response `result: {}` (https://modelcontextprotocol.io/specification/2025-11-25/basic/utilities/ping.md). The ping page calls the mechanism "optional", but the receiver "MUST respond promptly". Cheap to implement, so do it.

### Modern era (2026-07-28)
- Every request **MUST** carry `params._meta` with `io.modelcontextprotocol/protocolVersion` (string, required) and `io.modelcontextprotocol/clientCapabilities` (object, required). `clientInfo` is optional. A request missing a required field **MUST** be rejected with `-32602` (https://modelcontextprotocol.io/specification/2026-07-28/basic/index.md, section `_meta`).
- Servers **MUST** implement `server/discover`. Result: `supportedVersions`, `capabilities`, and `_meta["io.modelcontextprotocol/serverInfo"]` (SHOULD). `instructions` is optional (https://modelcontextprotocol.io/specification/2026-07-28/server/discover.md).
- Every result **MUST** include `resultType` (`"complete"` for us). Clients treat an absent `resultType` as `complete`, so the field matters only for modern clients.
- Unsupported version: error `-32022` with `data: { supported: [...], requested }` (versioning.md).
- Other codes: standard JSON-RPC `-32700`, `-32600` to `-32603`. `-32020` to `-32099` are reserved for MCP. Do not invent codes there (basic/index.md, "Error Codes").
- Whether `ping` still exists in 2026-07-28: I did not find it in the pages I read. Keep answering it; it is harmless **(guess)**.

### Capabilities
A tools-only server declares `{"tools": {}}` (https://modelcontextprotocol.io/specification/2026-07-28/server/tools.md, "Servers that support tools MUST declare the tools capability"). `listChanged` is not needed; our tool list is static.

### tools/list
Result: `tools: Tool[]`. Optional `nextCursor`. A `Tool` has:
- `name` (required). Allowed chars: A-Z a-z 0-9 `_` `-` `.`; 1-128 chars.
- `inputSchema` (required, a JSON Schema object, never null). For no params use `{"type":"object","additionalProperties":false}`.
- Optional: `title`, `description`, `icons`, `outputSchema`, `annotations`.
- Servers SHOULD return tools in a deterministic order.

### tools/call
Result: `content: ContentBlock[]` (text blocks are `{type:"text", text}`), optional `structuredContent` (any JSON value), optional `isError`.
- With an `outputSchema`, the server **MUST** return `structuredContent` that conforms to it. A tool that returns structured content **SHOULD** also put the serialized JSON in a text block (tools.md, "Structured Content").
- Two error channels (tools.md, "Error Handling"):
  - Protocol error (JSON-RPC `error`): unknown tool, malformed request. Example uses `-32602` for "Unknown tool".
  - Tool execution error: result with `isError: true` and a text block. Use this for "no worktree matches that query" so the model can retry.

## 3. Option (a): hand-written, zero deps

Feasible. I wrote a throwaway dual-era prototype: 42 lines, one tool, in the session scratchpad (not in the repo). I ran it two ways:
- Piped raw JSON-RPC: `initialize`, `initialized`, `tools/list`, `tools/call`, `ping`, modern `server/discover`, unknown tool, unsupported version. All answered as the spec shows.
- Connected the official v1 SDK client (`@modelcontextprotocol/sdk` 1.32.2) over stdio. It listed the tool and called it, with `structuredContent` returned.

Estimate for the real thing: about 120-180 lines for 5 tools **(guess)**. Most of that is the tool table (schemas + handlers), not protocol code. Protocol code is about 40 lines.

Pitfalls:
- **Era detection.** Detect modern by `params._meta["io.modelcontextprotocol/protocolVersion"]`. Detect legacy by `method === "initialize"`. Add `resultType` only in modern replies.
- **Version negotiation.** Legacy: echo the client's version if known, else reply with ours. Modern: `-32022` plus `supported`.
- **Notifications** (no `id`) get no reply. Responding to one breaks some clients **(guess)**.
- **Framing.** One line per message. Do not pretty-print. Nothing but JSON on stdout. Imported code that prints to stdout will corrupt the stream. Route grove's own logs to stderr.
- **Concurrency.** Handle each line without blocking the loop if a tool shells out to git (`create_worktree` can be slow). Reply by `id`, in any order.
- **Parse error.** Return `-32700` with `id: null` for bad JSON.
- **Spec drift.** The spec is moving (2026-07-28 changed the handshake). We own the upkeep. Mitigation: test with the Inspector and the SDK client (section 6).
- **Input validation.** The spec says servers MUST validate tool inputs. Without zod or ajv we hand-check a few string args. Small for 5 tools.

## 4. Option (b): official SDK

- Two lines exist (https://github.com/modelcontextprotocol/typescript-sdk):
  - **v2 (current, `main`)**: `@modelcontextprotocol/server` 2.4.0 (and `/client`). Implements the 2026-07-28 spec. Stdio via `@modelcontextprotocol/server/stdio` (`StdioServerTransport`). Schemas use Standard Schema (Zod v4, Valibot, ArkType).
  - **v1 (legacy)**: `@modelcontextprotocol/sdk` 1.32.2, npm `latest` dist-tag. Maintenance only: "bug fixes and security updates for at least six months after the v2 release (2026-07-27)".
- Dependencies (from `npm view`, 2026-12-01):
  - `@modelcontextprotocol/server` 2.4.0: `zod ^4.2.0`, `@modelcontextprotocol/core 2.4.0` (itself needs `zod`). Node >= 20. Unpacked 7.0 MB + core 1.4 MB.
  - `@modelcontextprotocol/sdk` 1.32.2: 17 deps (ajv, zod, express, hono, jose, cors, cross-spawn, eventsource, ...). Unpacked 4.5 MB. Node >= 18.
- Measured install size, fresh `npm i` in an empty dir: v2 server = **16 MB, 2 packages** (`zod` + the scoped packages); v1 sdk = **26 MB, 91 packages**.
- Measured import time on this machine (Node 26): bare `node -e 0` is about 60 ms; importing v2 server + stdio adds **about 47 ms**; v1 adds **about 60 ms**. Both would break the 100 ms budget for `grove mcp` itself. Not a problem for other commands.
- Lazy loading works: `await import('@modelcontextprotocol/server')` inside the `grove mcp` command only. Normal commands never load it. But "zero runtime dependencies" (ADR 0003) would no longer be true. Options: make it an `optionalDependency`/peer, or accept one dep (zod is transitive).
- The 100 ms budget in ADR 0003 is per jump; a long-lived `grove mcp` process pays the import once at startup. Claude Code also warns about slow-starting stdio servers (over 3 s) (https://code.claude.com/docs/en/mcp). Codex default startup timeout is 10 s.
- Cost of v2: a major version that is about 5 months old (v2 released 2026-07-27); API churn risk **(guess)**.

## 5. How users register a stdio server

Assume the binary is `grove` and the server command is `grove mcp`.

**Claude Code** (https://code.claude.com/docs/en/mcp)
```bash
claude mcp add --transport stdio grove -- grove mcp
claude mcp add --transport stdio grove --scope user -- grove mcp
```
- Syntax: `claude mcp add [options] <name> -- <command> [args...]`. `--` is required so server flags are not parsed as Claude flags. `--env KEY=val`, `--scope`/`-s`, `--transport`/`-t`.
- Scopes: `local` (default; this project only, stored in `~/.claude.json`), `project` (shared in `.mcp.json` at project root), `user` (all projects, `~/.claude.json`). Precedence: local, then project, then user.
- Project `.mcp.json`:
```json
{ "mcpServers": { "grove": { "command": "grove", "args": ["mcp"], "env": {} } } }
```
- `${VAR}` and `${VAR:-default}` expand in `command`, `args`, `env`. Project servers need user approval in interactive sessions (`claude mcp reset-project-choices` resets). `claude -p` loads them without a prompt.
- Manage: `claude mcp list|get <name>|remove <name>`; `/mcp` in a session.
- Other docs facts that matter to us: tool results over 50,000 characters are saved to a file; `MAX_MCP_OUTPUT_TOKENS` raises the token limit. Tool and server-instruction text is cut at 4,096 chars.

**Codex CLI** (https://learn.chatgpt.com/docs/extend/mcp.md, redirect target of developers.openai.com/codex/mcp)
```bash
codex mcp add grove -- grove mcp
```
```toml
# ~/.codex/config.toml (project: .codex/config.toml, trusted projects only)
[mcp_servers.grove]
command = "grove"
args = ["mcp"]
```
Keys: `command` (required), `args`, `env`, `env_vars`, `cwd`. `startup_timeout_sec` default 10.

**Cursor** (https://cursor.com/docs/mcp redirects to a "Grok Build" doc page, https://docs.grok.com/build/agents-window/mcp.md; the redirect is odd and I could not confirm how it relates to Cursor. Treat as medium confidence.)
- Files: `.cursor/mcp.json` (project) and `~/.cursor/mcp.json` (global).
```json
{ "mcpServers": { "grove": { "type": "stdio", "command": "grove", "args": ["mcp"] } } }
```
Stdio keys: `type` (listed as required), `command`, `args`, `env`, `envFile`. Cursor-style `${env:NAME}` and `${workspaceFolder}` interpolation (from a search snippet, not a page I read).

Note: the same `{ mcpServers: { name: { command, args } } }` shape works in Claude Code and Cursor. A `grove mcp --print-config` helper could print it **(idea, not researched)**.

## 6. Testing

**Black box over stdin/stdout** (no extra deps; fits `node:test`):
1. Spawn `grove mcp` with `child_process.spawn`, stdio piped.
2. Write one JSON line per message, `\n`-terminated.
3. Read stdout lines; match by `id`. Assert every stdout line parses as JSON (catches stray prints).
4. Cover both eras: `initialize` then `notifications/initialized`, then `tools/list` and `tools/call`; and a modern run with `_meta` plus `server/discover`.
5. Assert: `capabilities.tools`; `inputSchema` is an object; `structuredContent` matches `outputSchema`; no-match gives `isError: true`; unknown tool gives `-32602`; unsupported modern version gives `-32022`; closing stdin makes the process exit.

The quick check I used: `printf '<json>\n<json>\n' | node server.js`. Output arrives on stdout; stderr is separate.

**Second opinion with the official client** (dev-only dependency, optional): the v1 `Client` + `StdioClientTransport` connected to my prototype and listed and called the tool. A v2 client (`@modelcontextprotocol/client`) was not tried.

**MCP Inspector** (https://modelcontextprotocol.io/docs/tools/inspector): `@modelcontextprotocol/inspector` 2.17.0. Needs Node 22.23.4+, 24.22.1+ or 26.12.1+ (higher than grove's Node 20 floor, fine for a dev tool). Not installed here; run via `npx`.
- Web UI: `npx @modelcontextprotocol/inspector node path/to/server.js` (prints a URL with a token).
- CLI: `npx @modelcontextprotocol/inspector --cli node path/to/server.js --method tools/list`; call with `--method tools/call --tool-name <n> --tool-arg k=v`.
- Same core negotiates both eras ("protocol-eras" page), so it also checks our dual-era handling.

## Recommendation: (a), hand-written handler

Why:
1. **Fits the project rules.** ADR 0003 sets zero runtime deps and a 100 ms budget. The SDK adds `zod` and 16-26 MB, and ~50-60 ms of import time for the `grove mcp` process.
2. **The surface is tiny.** 5 tools, no resources, prompts, sampling, or auth. Protocol code is about 40 lines; I ran it against the official SDK client.
3. **Core returns data; CLI and MCP are thin adapters.** A hand-written adapter is a table of `{ name, inputSchema, outputSchema, run }` over the core functions.
4. **The SDK is mid-migration.** v1 is maintenance-only; v2 is five months old (guess: churn).

Risks we accept: we track spec changes ourselves, and the dual-era logic is ours. Cheap guard: keep the black-box test and run the Inspector CLI in CI or before release.

Switch to (b) if we later add resources, prompts, subscriptions, HTTP transport, or OAuth. Those are much more protocol than we want to own.

Open questions for Felix:
- Which eras do Codex and Cursor speak today? Verified only for Claude Code (both). The dual-era server covers every case anyway.
- Do we hand-validate inputs, or ship small checks per tool? Validation is required by the spec ("Servers MUST validate all tool inputs").
