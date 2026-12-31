<div align="center">

<img src="public/icon.svg" width="96" alt="LinkAIs logo">

# LinkAIs

**Claude and Codex on the same team.**<br>
They share out the work, write at the same time and review each other. Your folder does not change until you say so.

[![Tests](https://github.com/mateogsilvaa/linkAIs/actions/workflows/tests.yml/badge.svg)](https://github.com/mateogsilvaa/linkAIs/actions/workflows/tests.yml)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-2bb673)](LICENSE)
![Mac · Linux](https://img.shields.io/badge/Mac%20%C2%B7%20Linux-terminal%20%2B%20web-4d7cff)
![Windows 10 and 11](https://img.shields.io/badge/Windows-10%20%7C%2011-4d7cff)
![Node 24+](https://img.shields.io/badge/Node-24%2B-ec5a34)

[Install](#install) · [Is it safe?](#is-it-safe) · [How it works](#how-it-works) · [Español](README.es.md)

<img src="web/img/demo.webp" width="860" alt="Asking for a feature, approving the plan, watching Claude and Codex work, and merging the result">

<sub>The real app with simulated AIs, so the waiting is shorter. The interface is in Spanish for now.</sub>

</div>

## Why

You pay for Claude and for ChatGPT. Each one is good at different things, each one runs out at a different time, and neither checks the other's work. LinkAIs makes them work together, using the subscriptions you already have and no API keys.

## Highlights

- 🧭 **You approve the plan.** Every task says which AI does it, with which model and why. Swipe a task to give it to the other one.
- 🔍 **They review each other.** Delicate changes and the final result are reviewed by the AI that did not write them. If only one AI is available, LinkAIs tells you there was no cross-review.
- 🧪 **They work in a copy.** See every changed line, then merge it, discard it or ask for more.
- 🔋 **Your quota lasts.** It reads the real usage of both plans, gives more work to the AI with more room and stops at the cap you set. Tasks move to the other AI, or the job pauses.
- 🛠️ **They can really work.** They run tests and programs and read the git history, as in Claude Code and Codex.
- ⚡ **A team at the same time.** Up to five Claude and Codex agents write at once, each in its own copy, and LinkAIs joins their work. If you ask for something else halfway, it joins in.
- 📌 **They talk on a board.** They debate who does what before starting. While working they post what affects the others, and you can read it and write too.
- 🪙 **They spend less.** A map of the project saves each one from exploring it all, long conversations are summarised, LinkAIs runs the tests without using quota and the local AI does the small stuff.
- 🎯 **Give them a goal and leave.** They plan, work, check what is missing and go again until it is done, your quota limit is reached or they need you. Your folder waits for you.
- ✅ **Skip the approvals, if you want.** Per project: plans start by themselves and whatever passes review is merged. Off by default.
- 👥 **Several accounts of the same AI.** Personal and work, Claude and Codex. You choose which one each project uses.
- 🔌 **Your connectors.** The MCP servers you have in Claude Code and Codex are already there. For a new one, paste its address or command.
- 🔀 **Merging that explains itself.** If a job clashes with your own changes, LinkAIs says why, and one button asks the AIs to join both versions. You can also just write "merge it" in the chat.
- 👋 **It shows you how.** One illustrated screen has everything LinkAIs can do, what is already connected, and the button for the rest.
- 🐣 **A pet.** After 5 hours of use an egg shows up, and out comes one of seven creatures. Name it and it wanders around the screen.
- 📎 **Attach files.** Photos, documents, data or a ZIP, from the PC or the phone. Click, drop or paste. Every AI on the job can open them.
- 🎙️ **Talk instead of typing.** On the PC and on the phone. Your voice becomes text on your own computer and is never sent out.
- 📱 **Follow it from your phone.** Your PC is the server. Messages you write while it is off are sent when it comes back.
- 📁 **Any folder works.** Git repositories and plain folders, large files included.
- 🧠 **It learns.** It remembers your decisions and which AI gets each kind of task right.
- 💻 **Local AIs, if you want them.** Open [LM Studio](https://lmstudio.ai) or [Ollama](https://ollama.com) and LinkAIs finds your models. Chat with them for free, or ask them for a Markdown brief that Claude and Codex will read. Claude and Codex hand them small chores while they work, such as summing up a long log, to save quota. They also search your code and tidy up your requests.

<table>
<tr>
<td width="50%"><img src="web/img/plan-claro.webp" alt="A plan waiting for approval"><br><b>Approve the plan</b></td>
<td width="50%"><img src="web/img/cambios-claro.webp" alt="The changed lines of a finished job"><br><b>Check every change</b></td>
</tr>
<tr>
<td><img src="web/img/consumo-claro.webp" alt="Quota left in Claude and Codex"><br><b>See what is left of each plan</b></td>
<td><img src="web/img/equipo-oscuro.webp" alt="Three Claude and Codex agents working at the same time, in dark mode"><br><b>Watch the team, light or dark</b></td>
</tr>
<tr>
<td colspan="2"><img src="web/img/tablon-claro.webp" alt="The board, with messages from Claude 1, Codex 1 and Codex 2 about the functions they share"><br><b>Read what they say on the board, and write to them</b></td>
</tr>
<tr>
<td colspan="2"><img src="web/img/guia-claro.webp" alt="An illustrated card for each thing LinkAIs can do"><br><b>See everything it can do</b></td>
</tr>
</table>

## Install

**Windows** (PowerShell):

```powershell
irm https://mateogsilvaa.github.io/linkAIs/instalar.ps1 | iex
```

**Mac and Linux** (Terminal):

```sh
curl -fsSL https://mateogsilvaa.github.io/linkAIs/instalar.sh | sh
```

You also need [git](https://git-scm.com), [Claude Code](https://claude.com/claude-code) and the [Codex CLI](https://github.com/openai/codex) with your session open. No administrator rights needed. On Mac and Linux it opens as an app in your browser.

### In the terminal

Type `linkais` in your project folder. Ask for things, approve the plan, watch the AIs and their board, review the changes and merge. `/ayuda` lists every command (the app is in Spanish for now). Same engine: what you do there shows in the app and on your phone.

### From the code

You need [Node 24+](https://nodejs.org).

```powershell
git clone https://github.com/mateogsilvaa/linkAIs.git
cd linkAIs
npm install
npm run claude:login
npm start
```

Open **http://localhost:4317**. A short tutorial shows you the rest, and **Qué puedes hacer**, in the sidebar, is always there.

<details>
<summary><b>Use it as a Windows app, with its own window</b></summary>
<br>

Install [Rust](https://rustup.rs) and run:

```powershell
npm run app:build
```

This leaves `LinkAIs.exe` in the project folder, where it has to stay. Without Visual Studio you also need these two, once:

```powershell
rustup target add x86_64-pc-windows-gnullvm
winget install MartinStorsjo.LLVM-MinGW.UCRT
```

</details>

<details>
<summary><b>Add another account of the same AI</b></summary>
<br>

1. Open **Qué puedes hacer → Varias cuentas**, choose the AI and give the account a name.
2. Sign in, in the official program's window. If the browser goes straight into your usual account, switch there first.
3. In **Ajustes**, choose which account each project uses.

LinkAIs never moves a project from one account to another by itself.

</details>

<details>
<summary><b>Connect your tools (MCP)</b></summary>
<br>

What you already use in Claude Code or Codex appears in **Ajustes → Conexiones**. Turn it on for each project.

For a new one, click **Añadir conector** and paste what the service gives you: an `https://` address, a command such as `npx -y …`, or a JSON block. LinkAIs saves it in Claude Code. Connectors that need you to sign in on a web page may not work; look for one that takes a key.

Plans tell you which task will use each connector before you approve.

</details>

<details>
<summary><b>Let them work without asking you</b></summary>
<br>

Click the logo next to the message box.

- **Aprobar todo solo.** Plans start on their own, and jobs are merged into your folder when they pass review. If the review finds problems, the job waits for you. Connectors turned on in the project can be used too, and what they change outside is not undone.
- **No parar hasta el objetivo.** Write what you want and how to tell that it is done. The AIs work in rounds, always in a copy. They stop when both agree it is done, at the limits you set in **Consumo**, after two rounds without changes, or when they need something from you. The bar above the message box shows the round and lets you stop.

A goal can use a lot of quota: check your limits first. If you close LinkAIs, it stays paused until you click **Seguir**.

</details>

<details>
<summary><b>If a job cannot be merged</b></summary>
<br>

Nothing is lost: your folder stays as it was, and the job says what happened.

- **You changed the same lines.** Click **Que lo junten las IAs**. They join both versions in the copy, and you review it before merging.
- **Windows will not let you read a file.** It can happen with files made by Codex's sandbox. Click **Arreglar permisos** and accept the Windows prompt. Only the affected files get their normal permissions back.
- **You have your own version of a file git did not know about.** Rename it or move it, and merge again.

</details>

<details>
<summary><b>Connect LM Studio or Ollama</b></summary>
<br>

With Ollama there is nothing to do: if it is running, LinkAIs uses it. With LM Studio:

1. Download a model. With 16 GB of memory, one of 4 to 6 GB works well.
2. Open the **Developer** tab and turn on **Start server**.
3. In LinkAIs, click **IA local**. Your models appear by themselves, and you can choose which one does each job.

To talk to the local AI, click the logo next to the message box and choose **IA local** or **Preparar contexto**.

</details>

<details>
<summary><b>Talk instead of typing</b></summary>
<br>

Click the microphone on your PC and accept the download, once: 199 MB. It is [whisper.cpp](https://github.com/ggml-org/whisper.cpp) with its small model, from their official pages, and LinkAIs checks both files before using them. From then on the microphone also works on your phone. You always see the text before sending it.

</details>

<details>
<summary><b>Connect your phone</b></summary>
<br>

1. Install [Tailscale](https://tailscale.com/download) on your PC and your phone, with the same account. It is free for personal use.
2. In LinkAIs, open **Ajustes → Móvil → Conectar el móvil** and turn it on.
3. Scan the code. It works once, for 10 minutes.
4. Add LinkAIs to your home screen when it suggests it.

The address never changes. If the PC is off you can still read your latest conversations and write; the messages wait on the phone and are sent, once each, when LinkAIs is open again. Approving and merging need the PC to be on.

</details>

## Is it safe?

Letting AIs loose on your code deserves a straight answer.

| | |
|---|---|
| **What you run** | The source in this repository. You can build the window yourself. The website's download has the same code, built and with Node included. The installer is not signed, so Windows or your antivirus may warn you. |
| **Dependencies** | One: the official [`@anthropic-ai/claude-code`](https://www.npmjs.com/package/@anthropic-ai/claude-code) package. If you turn on dictation, it also downloads whisper.cpp from GitHub and its model from Hugging Face. |
| **Your passwords** | Never requested. You sign in to the official Claude and Codex programs, and LinkAIs runs them. |
| **Who gets your code** | Anthropic and OpenAI, as when you use Claude or Codex directly. You choose which one can see each project. Local AIs and dictation send nothing out. |
| **Telemetry** | None in LinkAIs. There is no LinkAIs account or server. |
| **Network** | It listens only on your own computer and rejects requests from other websites. Phone access is off until you turn it on. Even then it goes through your private Tailscale network, and only the phones you link get in. |
| **Your files** | The AIs edit a separate copy. Your folder changes when you merge. |
| **What it leaves on your PC** | This folder and `.aiplatform` in your user folder. It starts with Windows only if you turn that on. |

**The real risk:** on Windows, Claude has no sandbox. It runs programs on your PC with Claude Code's automatic mode, which blocks what it considers dangerous but can get it wrong. In each project's settings you can limit it to a short list of commands; tests and scripts would still run. Use LinkAIs with projects you trust. If you enable an MCP connection, whatever it changes outside the project is not undone when you discard a job.

**To uninstall,** turn off phone access and automatic start in LinkAIs, if you used them. Close it, and delete this folder and `.aiplatform`. That also deletes your history and any work you have not merged.

More in [SECURITY.md](SECURITY.md).

## How it works

```mermaid
flowchart LR
  A[You ask] --> B[One AI proposes a plan]
  B --> C[The other gives its opinion]
  C --> D{You approve}
  D --> E[They write in a copy]
  E --> F[The other AI reviews]
  F -->|problems| E
  F --> G{You merge}
  G --> H[Your folder]
```

The engine is plain Node with SQLite. The interface is plain JavaScript with no build step. The window is a small Rust program. [The architecture guide](docs/arquitectura.md) has the details, in Spanish.

## Contributing

Ideas, bug reports and pull requests are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md). The tests use simulated AIs, so they spend no quota:

```powershell
npm test
```

## Licence

[MIT](LICENSE). The Archivo typeface uses the [OFL](public/archivo-LICENSE.txt). LinkAIs is not affiliated with Anthropic or OpenAI.
