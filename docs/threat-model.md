# Threat model

What LinkAIs defends against, how, and what it does not. Each control names the code that does it, so you can check it. Limits and reporting are in [SECURITY.md](../SECURITY.md).

LinkAIs runs coding agents with your user account. Treat it like any program that runs code from the projects you open: **use it with projects you trust.**

| Threat | What stops it | What is left |
|---|---|---|
| An agent breaks your project | It edits a copy on its own git branch. Your folder changes only when you merge (`src/git.js`). With **Aprobar todo solo** on, LinkAIs merges by itself if the review passes. | An agent that runs programs can write outside the copy. See the next row. |
| An agent runs something harmful | Codex writes inside its `workspace-write` sandbox. Claude uses its `auto` permission mode. With **Claude puede ejecutar programas** off, only npm, node, pytest and read-only git commands pass (`COMMANDS` in `src/providers/claude.js`). | Claude has no sandbox on Windows, and `npm run`, `npm install` and tests run project code in both modes. |
| Text in a file, a website or a connector gives orders to an agent (prompt injection) | Plans and local AI output are checked before use (`normalizePlan`, `jot`). Agents are told that content is data. Connectors and web search are off until you turn them on, and only the task that names a connector gets it. | This lowers the risk and does not remove it. Read the plan and the diff. |
| A connector (MCP server) does more than you wanted | Agents start with `--strict-mcp-config` (Claude) or `--ignore-user-config` (Codex), so your personal servers are not loaded. Planning and reviewing never get connectors. | What a connector changes outside the project is not undone by discarding the job. |
| One AI approves its own work | The other AI reviews delicate tasks and the closing one. If it is not available, the same one does, and the panel marks it as a self-review before you merge. | Reviews miss things. Tests are run by LinkAIs, not reported by the agent (`src/proof.js`). |
| A test command in a plan is used to run anything | Only `npm test`, `npm run <script>`, `node --test`, `python -m pytest`, `cargo test` and `go test ./...` are accepted, inside the copy (`SAFE` in `src/proof.js`). | Those commands run project code without a sandbox. |
| The agent hooks fail or are missing | LinkAIs listens to each step through Claude Code and Codex hooks. If a hook fails, the agent goes on, and the tests and the review run after it finishes instead of before. A failed hook never counts as an approval. | Messages from the board then arrive only when the agent reads it. |
| Another website talks to the panel | It listens on `127.0.0.1`, checks the host and origin of each request and only accepts JSON (`src/server.js`). | Any program or user on the same computer can reach it. It has no password. |
| Someone gets in from outside | Phone access is off by default. It uses your private Tailscale network and a single-use code for each phone. | A linked phone can approve and merge. Unlink it if you lose it. |
| Keys leak | API keys are removed from the environment of the agents. LinkAIs stores connector names, not their keys, and never asks for your passwords. | Agents can read the files of the project you give them, except where their own tool blocks it. Keep secrets out of it. |

## Codex hooks

To receive its steps, LinkAIs starts Codex with `--dangerously-bypass-hook-trust`. Codex needs it because these hooks are passed on the command line and nobody is there to accept them. In our test, hooks in the project's own `.codex/hooks.json` did not run, because Codex does not trust that folder when it ignores your configuration. We have not checked the hooks in your personal `~/.codex/hooks.json`: assume that they run.
