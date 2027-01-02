# Security

LinkAIs runs agents that can edit files and execute commands on your computer, so security reports matter.

**Please do not open a public issue.** Use [Report a vulnerability](https://github.com/mateogsilvaa/linkAIs/security/advisories/new) in the Security tab. Include the steps to reproduce it and what an attacker could achieve.

Only the latest version of `main` gets fixes.

Each threat, what stops it and what is left is in the [threat model](docs/threat-model.md).

## Known limits

- Claude has no sandbox on Windows. By default, tasks and reviews use Claude Code's `auto` permission mode: it runs programs without asking and blocks what it considers risky, but it can be wrong, and nothing confines it to the working copy. Turn off **Claude puede ejecutar programas** in a project to go back to a short list of allowed commands. Even then, `npm run`, `npm install` and tests execute project code.
- **Aprobar todo solo** (off by default, per project) removes both approvals: plans start, use the connectors turned on in that project, and are merged when the review passes. If only one AI is available, it reviews its own work. **No parar hasta el objetivo** also starts plans without asking. A linked phone can turn on both.
- Planning is read-only: Claude Code only allows git commands that read, and Codex runs in its read-only sandbox.
- **Arreglar permisos** asks for administrator rights through the Windows prompt. It resets the owner and permissions of the project files that Windows will not let you read, and nothing else.
- **Añadir conector** saves the connector in your own Claude Code settings, keys included. It only works from the PC, not from a phone.
- MCP servers you enable can change data outside the project.
- The panel has no password. It only listens on your computer, but any program or user account **on that computer** can reach it, and so can the agents when they run programs. Do not run LinkAIs on a machine you share with people you do not trust.
- Phone access is off by default. When you turn it on, Tailscale publishes the panel over HTTPS inside your private network only, and each phone has to be linked with a single-use code. A linked phone is trusted almost like the PC: it can ask for jobs, approve and merge them, list folder names, add any folder as a project, turn on connectors, web search, running programs and automatic approval, and raise the quota limits. It cannot add accounts or connectors, or link other phones. The PC shows a notice when a phone is linked, unless you turned its notices off. Unlink a lost one from **Ajustes → Móvil**; it deletes the conversations it kept the next time it connects.
- Turning it on puts your PC's Tailscale name in the public log of HTTPS certificates. The name does not give access.
- Phone notifications are off by default. They contain the project name and a short text, travel through Apple's, Google's, Mozilla's or Microsoft's push service, and are encrypted for that phone (RFC 8291). LinkAIs sends them to those hosts only. Computer notifications never leave the computer, but Windows may show them on the lock screen.
- Dictation is off until you download it. LinkAIs only runs files whose SHA-256 matches the ones in `src/voice.js`. Recordings are transcribed on the PC and deleted straight away. It can only be installed from the PC, not from a phone.
- Local AIs are reached at `127.0.0.1` only. Ollama's cloud models are ignored.
- A linked phone keeps your latest conversations and unsent messages in its browser storage.
