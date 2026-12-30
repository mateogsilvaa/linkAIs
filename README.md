<p align="center"><img src="public/icon.svg" width="88" alt=""></p>
<h1 align="center">LinkAIs</h1>
<p align="center">Claude and Codex on the same team. You approve the plan and the result.</p>
<p align="center"><b>English</b> · <a href="README.es.md">Español</a></p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="web/img/equipo-oscuro.webp">
  <img src="web/img/equipo-claro.webp" alt="A job in progress with five tasks split between Claude and Codex">
</picture>

LinkAIs is a Windows app that splits big projects between Claude and Codex, using the subscriptions you already have. One writes, the other reviews, and your folder does not change until you say so.

The interface is in Spanish for now.

## What it does

- **Plans with you.** You ask in the chat. One AI reads the project and proposes tasks, each with an AI, a model and a reason. The other gives a second opinion. Nothing starts until you approve.
- **Works in a separate copy.** You see every change, then merge it, discard it or ask for more.
- **Cross-reviews.** Whoever did not write the change reviews it. If only one AI is available, LinkAIs says clearly that there was no cross-review.
- **Respects your quota.** It reads the real usage of both plans and stops at the cap you set. Tasks move to the other AI, or the job pauses.
- **Works with any folder.** Git repositories and plain local folders. In plain folders it creates nothing.
- **Remembers.** Your decisions reach both AIs in every task, and real results guide the next split.
- **Connects your MCP servers.** They are off by default, and a task only gets the ones named in the plan you approve.
- **Uses local AIs.** With [Ollama](https://ollama.com) they search your code, tidy up your requests and answer when you run out of quota.

| See your quota as remaining or used | Approve the plan |
|---|---|
| ![Quota screen](web/img/consumo-claro.webp) | ![A plan waiting for approval](web/img/plan-claro.webp) |

## Install

You need Windows 10 or 11, [Node](https://nodejs.org) 24 or later, git, and to be signed in to [Codex CLI](https://github.com/openai/codex) and Claude (`npm run claude:login`).

```powershell
git clone https://github.com/mateogsilvaa/linkAIs.git
cd linkAIs
npm install
npm start
```

Open http://localhost:4317.

For the app with its own window, install [Rust](https://rustup.rs) and run `npm run app:build`. Without Visual Studio you also need `rustup target add x86_64-pc-windows-gnullvm` and `winget install MartinStorsjo.LLVM-MinGW.UCRT`. This leaves `LinkAIs.exe` in the project folder, where it has to stay.

## Before you try it

- It is for personal use with your own subscriptions. It runs the official Claude and Codex programs with your session.
- Your code is sent to Anthropic and OpenAI when their AIs work on it. You choose which ones can see each project.
- **On Windows, Claude has no sandbox.** It can only use a short list of commands, but a project's tests and scripts do run on your PC. Use it with projects you trust.
- Whatever a connection changes outside the project is not undone when you discard a job.
- The server only listens on your computer and rejects requests from other websites.

## Development

```powershell
npm test
```

The tests use simulated AIs and spend no quota. The engine is plain Node with SQLite, the interface is plain JavaScript with no build step, and the window is Rust. [docs/arquitectura.md](docs/arquitectura.md) explains how it all fits together (in Spanish), and [CONTRIBUTING.md](CONTRIBUTING.md) explains how to help.

## Licence

[MIT](LICENSE). The Archivo typeface uses the [OFL](public/archivo-LICENSE.txt). LinkAIs is not affiliated with Anthropic or OpenAI.
