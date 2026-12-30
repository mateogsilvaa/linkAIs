# Security

LinkAIs runs agents that can edit files and execute commands on your computer, so security reports matter.

**Please do not open a public issue.** Use [Report a vulnerability](https://github.com/mateogsilvaa/linkAIs/security/advisories/new) in the Security tab. Include the steps to reproduce it and what an attacker could achieve.

Only the latest version of `main` gets fixes.

## Known limits

- Claude has no sandbox on Windows. It has a list of allowed commands, but `npm run`, `npm install` and tests execute project code.
- MCP servers you enable can change data outside the project.
- Anyone who can use your Windows account can use the panel.
