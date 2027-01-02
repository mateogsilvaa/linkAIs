# LinkAIs guide

Everything beyond the [README](../README.md). [En español](guia.md).

- [The terminal](#the-terminal)
- [Connect your phone](#connect-your-phone)
- [Notifications](#notifications)
- [Let them work without asking you](#let-them-work-without-asking-you)
- [Add another account of the same AI](#add-another-account-of-the-same-ai)
- [Connect your tools (MCP)](#connect-your-tools-mcp)
- [Connect LM Studio or Ollama](#connect-lm-studio-or-ollama)
- [Talk instead of typing](#talk-instead-of-typing)
- [If a job cannot be merged](#if-a-job-cannot-be-merged)
- [Use it as a Windows app, with its own window](#use-it-as-a-windows-app-with-its-own-window)
- [Everything it does](#everything-it-does)

## The terminal

Type `linkais` in your project folder. `linkais "add coupons"` opens it and asks for that.

- Plans, reviews and merges are picked with the arrows and Enter. There is nothing to memorise.
- `/` shows the commands that make sense right now. `/cambios todo` shows every changed line, `/decir` writes to the agents that are working and `/objetivo` gives them a goal.
- Alt+Enter adds a line, Esc stops the answer, Ctrl+C twice leaves. If the AIs are working, they carry on.
- It also works in pipes: `echo "/cuota" | linkais`.

## Connect your phone

1. Install [Tailscale](https://tailscale.com/download) on your PC and your phone, with the same account. It is free for personal use.
2. In LinkAIs, open **Ajustes → Móvil → Conectar el móvil** and turn it on.
3. Scan the code. It works once, for 10 minutes.
4. Add LinkAIs to your home screen when it suggests it.

The address never changes. If the PC is off you can still read your latest conversations and write; the messages wait on the phone and are sent, once each, when LinkAIs is open again. Approving and merging need the PC to be on.

## Notifications

LinkAIs tells you when it needs your approval, when a job ends and when something gets stuck. If you are already looking at that project, it stays quiet.

- **On your computer** they are normal system notifications, and arrive even with the window closed. Turn them off in **Ajustes → Avisos**.
- **On your phone**, open the installed app and turn them on in **Ajustes → Avisos**. On an iPhone they only work once LinkAIs is on the home screen.

Phone notifications travel through Apple's or Google's push service, as on any app. They are encrypted on your computer for that phone, so neither can read them.

## Let them work without asking you

Click the logo next to the message box.

- **Aprobar todo solo.** Plans start on their own, and jobs are merged into your folder when they pass review. If the review finds problems, the job waits for you. Connectors turned on in the project can be used too, and what they change outside is not undone.
- **No parar hasta el objetivo.** Write what you want and how to tell that it is done. The AIs work in rounds, always in a copy. They stop when both agree it is done, at the limits you set in **Consumo**, after two rounds without changes, or when they need something from you. The bar above the message box shows the round and lets you stop.

A goal can use a lot of quota: check your limits first. If you close LinkAIs, it stays paused until you click **Seguir**.

## Add another account of the same AI

1. Open **Qué puedes hacer → Varias cuentas**, choose the AI and give the account a name.
2. Sign in, in the official program's window. If the browser goes straight into your usual account, switch there first.
3. In **Ajustes**, choose which account each project uses.

LinkAIs never moves a project from one account to another by itself.

## Connect your tools (MCP)

What you already use in Claude Code or Codex appears in **Ajustes → Conexiones**. Turn it on for each project.

For a new one, click **Añadir conector** and paste what the service gives you: an `https://` address, a command such as `npx -y …`, or a JSON block. LinkAIs saves it in Claude Code. Connectors that need you to sign in on a web page may not work; look for one that takes a key.

Plans tell you which task will use each connector before you approve.

## Connect LM Studio or Ollama

With Ollama there is nothing to do: if it is running, LinkAIs uses it. With LM Studio:

1. Download a model. With 16 GB of memory, one of 4 to 6 GB works well.
2. Open the **Developer** tab and turn on **Start server**.
3. In LinkAIs, click **IA local**. Your models appear by themselves, and you can choose which one does each job.

To talk to the local AI, click the logo next to the message box and choose **IA local** or **Preparar contexto**.

## Talk instead of typing

For now, only if your PC runs Windows. Click the microphone on your PC and accept the download, once: 199 MB. It is [whisper.cpp](https://github.com/ggml-org/whisper.cpp) with its small model, from their official pages, and LinkAIs checks both files before using them. From then on the microphone also works on your phone. You always see the text before sending it.

## If a job cannot be merged

Nothing is lost: your folder stays as it was, and the job says what happened.

- **You changed the same lines.** Click **Que lo junten las IAs**. They join both versions in the copy, and you review it before merging.
- **Windows will not let you read a file.** It can happen with files made by Codex's sandbox. Click **Arreglar permisos** and accept the Windows prompt. Only the affected files get their normal permissions back.
- **You have your own version of a file git did not know about.** Rename it or move it, and merge again.

## Use it as a Windows app, with its own window

Install [Rust](https://rustup.rs) and run:

```powershell
npm run app:build
```

This leaves `LinkAIs.exe` in the project folder, where it has to stay. Without Visual Studio you also need these two, once:

```powershell
rustup target add x86_64-pc-windows-gnullvm
winget install MartinStorsjo.LLVM-MinGW.UCRT
```

## Everything it does

- **You approve the plan.** Every task says which AI does it, with which model and why. Swipe a task to give it to the other one.
- **They review each other.** Delicate changes and the final result are reviewed by the AI that did not write them. If only one AI is available, LinkAIs tells you there was no cross-review.
- **They work in a copy.** See every changed line, then merge it, discard it or ask for more.
- **Your quota lasts.** It reads the real usage of both plans, gives more work to the AI with more room and stops at the cap you set. Tasks move to the other AI, or the job pauses.
- **They can really work.** They run tests and programs and read the git history, as in Claude Code and Codex.
- **A team when it pays off.** Normally one AI builds and the other reviews. If the job is large and can be divided, or if you ask for it, several share it.
- **A team at the same time.** Up to five Claude and Codex agents write at once, each in its own copy, and LinkAIs joins their work. If you ask for something else halfway, it joins in.
- **They talk on a board.** They debate who does what before starting. While working they ask, warn each other and, when they disagree, propose another solution until they settle it. None finishes with a question unanswered. You can read it and write too: it reaches them right away.
- **They spend less.** A map of the project saves each one from exploring it all, long conversations are summarised, LinkAIs runs the tests without using quota and the local AI does the small stuff.
- **Give them a goal and leave.** They plan, work, check what is missing and go again until it is done, your quota limit is reached or they need you. Your folder waits for you.
- **Skip the approvals, if you want.** Per project: plans start by themselves and whatever passes review is merged. Off by default.
- **Several accounts of the same AI.** Personal and work, Claude and Codex. You choose which one each project uses.
- **Your connectors.** The MCP servers you have in Claude Code and Codex are already there. For a new one, paste its address or command.
- **Merging that explains itself.** If a job clashes with your own changes, LinkAIs says why, and one button asks the AIs to join both versions. You can also just write "merge it" in the chat.
- **It shows you how.** One illustrated screen has everything LinkAIs can do, what is already connected, and the button for the rest.
- **A pet.** After 5 hours of use an egg shows up, and out comes one of seven creatures. Name it and it wanders around the screen.
- **Attach files.** Photos, documents, data or a ZIP, from the PC or the phone. Click, drop or paste. Every AI on the job can open them.
- **Talk instead of typing.** On the PC and on the phone. Your voice becomes text on your own computer and is never sent out.
- **Follow it from your phone.** Your PC is the server. Messages you write while it is off are sent when it comes back.
- **Any folder works.** Git repositories and plain folders, large files included.
- **It learns.** It remembers your decisions and which AI gets each kind of task right.
- **Local AIs, if you want them.** Open [LM Studio](https://lmstudio.ai) or [Ollama](https://ollama.com) and LinkAIs finds your models. Chat with them for free, or ask them for a Markdown brief that Claude and Codex will read. Claude and Codex hand them small chores while they work, such as summing up a long log, to save quota. They also search your code and tidy up your requests.
