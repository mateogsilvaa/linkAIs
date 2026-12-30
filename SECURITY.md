# Security

LinkAIs runs agents that can edit files and execute commands on your computer, so security reports matter.

**Please do not open a public issue.** Use [Report a vulnerability](https://github.com/mateogsilvaa/linkAIs/security/advisories/new) in the Security tab. Include the steps to reproduce it and what an attacker could achieve.

Only the latest version of `main` gets fixes.

## Known limits

- Claude has no sandbox on Windows. It has a list of allowed commands, but `npm run`, `npm install` and tests execute project code.
- MCP servers you enable can change data outside the project.
- Anyone who can use your Windows account can use the panel.
- Phone access is off by default. When you turn it on, Tailscale publishes the panel over HTTPS inside your private network only, and each phone has to be linked with a single-use code. A linked phone can ask for jobs, approve them and merge them, so unlink a lost one from **Ajustes → Móvil**.
- Turning it on puts your PC's Tailscale name in the public log of HTTPS certificates. The name does not give access.
- A linked phone keeps your latest conversations and unsent messages in its browser storage.
