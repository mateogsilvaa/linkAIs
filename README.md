<div align="center">

<a href="https://mateogsilvaa.github.io/linkAIs/">
<picture>
<source media="(prefers-color-scheme: dark)" srcset="docs/img/hero-dark.webp">
<img src="docs/img/hero-light.webp" width="880" alt="LinkAIs. Claude and Codex on the same team">
</picture>
</a>

<br>

[![Tests](https://img.shields.io/github/actions/workflow/status/mateogsilvaa/linkAIs/tests.yml?branch=main&style=flat-square&label=tests)](https://github.com/mateogsilvaa/linkAIs/actions/workflows/tests.yml)
[![Licence](https://img.shields.io/badge/licence-MIT-4d7cff?style=flat-square)](LICENSE)
![Platforms](https://img.shields.io/badge/Windows%20%C2%B7%20macOS%20%C2%B7%20Linux-4d7cff?style=flat-square)

**[Website](https://mateogsilvaa.github.io/linkAIs/)** · **[Guide](docs/guide.md)** · **[Security](#security)** · **[Contributing](CONTRIBUTING.md)** · **[Español](README.es.md)**

</div>

LinkAIs turns the Claude and ChatGPT subscriptions you already pay for into one team. Ask for what you want: one builds it and the other reviews it. If it is big, they agree on how to split it and work in parallel. Your folder does not change until you say so.

## Install

```powershell
irm https://mateogsilvaa.github.io/linkAIs/instalar.ps1 | iex            # Windows
```
```sh
curl -fsSL https://mateogsilvaa.github.io/linkAIs/instalar.sh | sh       # macOS and Linux
```

No administrator rights and no API keys. You need [git](https://git-scm.com), [Claude Code](https://claude.com/claude-code) and the [Codex CLI](https://github.com/openai/codex), signed in (`claude auth login` and `codex login`). The interface is in Spanish for now.

## See it work

<div align="center">
<img src="web/img/demo.webp" width="880" alt="Asking for a feature, approving the plan, watching Claude and Codex work, and merging the result">
<br><sub>The real app, with simulated AIs so the waiting is shorter.</sub>
</div>

## Why LinkAIs

| By hand | With LinkAIs |
|---|---|
| Two windows, and you copy from one to the other | One request. One builds and the other reviews; if it is big, they split it and talk on a shared board |
| One AI writes and marks its own homework | The one that did not write it reviews it |
| Two agents step on each other's files | Each has its own copy, and LinkAIs joins the results |
| The quota runs out halfway | Work moves to the plan with more room, and stops at your limit |
| You sit there waiting | You get a notification when it needs you or it is done |

## Highlights

<table>
<tr>
<td width="50%" valign="top"><img src="web/img/plan-claro.webp" alt="A plan waiting for approval"><h3>You approve the plan</h3>Every task says who does it, with which model and why. Hand it to the other AI if you disagree.</td>
<td width="50%" valign="top"><img src="web/img/tablon-claro.webp" alt="The board, with messages between Claude 1, Codex 1 and Codex 2"><h3>They talk to each other</h3>They debate who does what, ask each other questions as they work and, when they disagree, settle on a solution. You can read it and join in.</td>
</tr>
<tr>
<td valign="top"><img src="web/img/cambios-claro.webp" alt="The changed lines of a finished job"><h3>You decide what gets in</h3>They work in a copy. See every changed line, then merge it, discard it or ask for more.</td>
<td valign="top"><img src="web/img/consumo-claro.webp" alt="Quota left in Claude and Codex"><h3>Your quota lasts</h3>It reads the real usage of both plans and respects the limit you set. Local AIs do the small stuff for free, and long output is trimmed before an AI reads it.</td>
</tr>
</table>

**And also:** goals they pursue until done · your MCP connectors · several accounts · photos and files · dictation that stays on your computer (Windows only) · any folder, with or without git. [Everything it does](docs/guide.md#everything-it-does).

**Is it better than one AI alone?** Not faster. What you get is a second opinion. In our larger test, one run of each:

| | Codex alone | LinkAIs: one builds, one reviews |
|---|---|---|
| Time | **9.3 min** | 16.6 min |
| New tokens | **36,608** | 89,551 |
| Hidden tests | 33 of 34 | **34 of 34** |
| Publishes your `.env` and `.git` files? | Yes | **No** |

For something small and quick, one AI alone is the better choice. [How we measured it](docs/benchmark.md).

## In your terminal too

Type `linkais` in your project. Same engine: what you do there shows in the app and on your phone.

<div align="center"><img src="docs/img/terminal.webp" width="760" alt="LinkAIs in the terminal, with three agents working at the same time"></div>

## And on your phone

Your computer is the server and your phone connects to it, encrypted, through your own Tailscale network. Follow the work, approve it, and get notified when it needs you. What you write while the computer is off is sent when it comes back. [Connect your phone](docs/guide.md#connect-your-phone).

## Meet the locals

After five hours together an egg appears. One of these seven comes out, and moves in.

<div align="center"><img src="docs/img/pets.png" width="760" alt="Seven creatures made from the two drops of the logo"></div>

## How it works

```mermaid
flowchart LR
  A[You ask] --> B[One AI proposes a plan]
  B --> D{You approve}
  B -->|if it is big| C[They debate the split]
  C --> D
  D --> E[They build in a copy]
  E --> F[The other AI reviews]
  F -->|problems| E
  F --> G{You merge}
  G --> H[Your folder]
```

The engine is plain Node with SQLite, and the interface is plain JavaScript with no build step. One dependency. [The architecture guide](docs/arquitectura.md) has the details, in Spanish.

## Security

Letting AIs loose on your code deserves a straight answer.

| | |
|---|---|
| **What you run** | The source in this repository. You can build the window yourself. The website's download has the same code, built and with Node included. The install line only brings this code and Node, signed by its foundation. The `.exe` installer is not signed, so Windows or your antivirus may stop it. |
| **Dependencies** | The installed app uses the Claude Code and Codex you already have. From source, one: the official [`@anthropic-ai/claude-code`](https://www.npmjs.com/package/@anthropic-ai/claude-code) package. If you turn on dictation, it also downloads whisper.cpp from GitHub and its model from Hugging Face. |
| **Your passwords** | Never requested. You sign in to the official Claude and Codex programs, and LinkAIs runs them. |
| **Who gets your code** | Anthropic and OpenAI, as when you use Claude or Codex directly. You choose which one can see each project. Local AIs and dictation send nothing out. |
| **Telemetry** | None in LinkAIs. There is no LinkAIs account or server. |
| **Network** | It listens only on your own computer and rejects requests from other websites. Phone access is off until you turn it on. Even then it goes through your private Tailscale network, and only the phones you link get in. If you turn on phone notifications, they go through Apple or Google, encrypted so that only your phone can read them. |
| **Your files** | The AIs edit a separate copy. Your folder changes when you merge. |
| **What it leaves on your PC** | The app's folder and `.aiplatform` in your user folder. The installer also adds the `linkais` command, a shortcut and, on Windows, an entry in Installed apps. It starts with Windows only if you turn that on. |

<details>
<summary><b>The real risk, and how to uninstall</b></summary>
<br>

**The real risk:** on Windows, Claude has no sandbox. It runs programs on your PC with Claude Code's automatic mode, which blocks what it considers dangerous but can get it wrong. In each project's settings you can limit it to a short list of commands; tests and scripts would still run. Use LinkAIs with projects you trust. If you enable an MCP connection, whatever it changes outside the project is not undone when you discard a job.

**To uninstall,** turn off phone access and automatic start in LinkAIs, if you used them. Close it. On Windows, uninstall it from **Settings → Apps**. On macOS and Linux, run `curl -fsSL https://mateogsilvaa.github.io/linkAIs/instalar.sh | sh -s -- --quitar`. If you used the ZIP or the source, delete that folder. Then delete `.aiplatform` in your user folder, which also deletes your history and any work you have not merged.

More in [SECURITY.md](SECURITY.md) and the [threat model](docs/threat-model.md).

</details>

## Run it from the code

```sh
git clone https://github.com/mateogsilvaa/linkAIs.git && cd linkAIs
npm install && npm start        # http://localhost:4317
npm test                        # simulated AIs, no quota spent
```

You need [Node 24+](https://nodejs.org). Ideas, bug reports and pull requests are welcome, in English or Spanish: start with [CONTRIBUTING.md](CONTRIBUTING.md). Also worth reading: [design decisions](docs/decisions.md) and [compatibility](docs/compatibility.md), with the versions tried and what happens when a program changes.

---

<div align="center">

If LinkAIs saves you an afternoon, a ⭐ helps others find it.

<sub>[MIT](LICENSE) · Archivo typeface under the [OFL](public/archivo-LICENSE.txt) · Not affiliated with Anthropic or OpenAI</sub>

</div>
