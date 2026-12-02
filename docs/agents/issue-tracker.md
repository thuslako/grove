# Issue tracker: Linear

Issues and specs for this repo live in Linear.

- **Team:** AllTrk (key `ALL`)
- **Project:** grove (https://linear.app/alltrk/project/grove-2c1453f9fbe5)

Use the Linear MCP tools (`mcp__plugin_linear_linear__*`). Every issue you create goes in this team and this project.

## Operations

- **Create an issue**: `save_issue` with `team`, `project`, `title` and `description` (Markdown, real newlines).
- **Read an issue**: `get_issue` with the identifier (for example `ALL-12`). It does not include comments: call `list_comments` for the discussion.
- **List issues**: `list_issues` with `project` and, when needed, `label`, `state` or `query`. Follow `cursor` while `hasNextPage` is true.
- **Make a sub-issue**: `save_issue` with `parentId` set to the parent identifier.
- **Comment**: `save_comment` on the issue.
- **Add or remove labels**: `save_issue` with `addLabels` or `removeLabels`. Do not use `labels`: it replaces the whole set.
- **Blocking**: `save_issue` with `blockedBy` (or `blocks`). Linear shows these as native relations.
- **Close**: post the reason with `save_comment`, then `save_issue` with `state: "Done"` (or `"Canceled"` for work that will not be done).
- **Check for a duplicate**: `list_issues` with `query` before you create an issue.

## Labels

| Label             | Meaning                                  |
| ----------------- | ---------------------------------------- |
| `ready-for-agent` | Fully specified. An agent can build it.  |
| `ready-for-human` | Needs a human to build or decide.        |

## When a skill says "publish to the issue tracker"

Create a Linear issue in the project above.

## When a skill says "fetch the relevant ticket"

Read it as in **Read an issue**, then read its comments.

## Wayfinding operations

Used by `felix:wayfinder`. The **map** is one issue. Its **tickets** are sub-issues of the map.

- **Map**: one issue with the label `wayfinder:map`. Its description holds the Destination, Notes, Decisions so far, Not yet specified and Out of scope sections.
- **Child ticket**: a sub-issue of the map (`parentId`), with one label `wayfinder:<type>` (`research`, `prototype`, `grilling` or `task`).
- **Blocking**: `blockedBy` relations. A ticket is unblocked when every blocker is Done or Canceled.
- **Frontier query**: `list_issues` with `parentId` set to the map, open states only. Drop tickets with an open blocker or an assignee. The first in map order wins.
- **Claim**: `save_issue` with `assignee: "me"`. This is the session's first write.
- **Resolve**: `save_comment` with the answer, then set the state to Done, then add a line (gist and link) to the map's Decisions so far with `patch`.
