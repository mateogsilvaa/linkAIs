# Compatibility

LinkAIs reads the output of two programs that it does not control. This is what it expects from them.

| Program | Version tried | Where the version comes from |
|---|---|---|
| Claude Code | 2.1.358 | Fixed in `package.json` when running from source. The installed app uses yours. |
| Codex CLI | 0.180.0 | Always yours. |
| Ollama, LM Studio | Any that answers on its default port | Optional. |

Other versions may work. We have not tried them.

## What it needs

- **Claude Code:** `-p --output-format stream-json`, `--json-schema`, `--strict-mcp-config`, `--settings`, and the `get_usage` control request to read your quota.
- **Codex:** `exec --json`, `--output-schema`, `--ignore-user-config`, `--effort`, `--no-subagents`, and `app-server` with `account/rateLimits/read` and `model/list`.

## When something changes

| What changes | What happens |
|---|---|
| The quota cannot be read | LinkAIs stops using that AI after 15 minutes without a reading, and says why. It never guesses. |
| An answer does not have the expected format | That task fails with a message. The engine and the other tasks go on, and the work already done is kept. |
| An option no longer exists | The task fails and the panel shows the program's own message. |
| Hooks are not supported | Codex works without them: agents read the board themselves and the review runs afterwards. |
| A model disappears | The plan uses the default model of that AI. |

Automatic tests use simulated AIs, so they do not catch a change in the real programs. If yours fails, open an issue with the versions: `claude --version` and `codex --version`.

## Your subscriptions

LinkAIs works within the limits of your plans and the terms of Anthropic and OpenAI, which you accept with them and which can change. It does not share accounts, get around limits or avoid signing in. If you add several accounts, they must be yours and allowed by their terms. By default it stops at 80 % of each limit, and you can change that.
