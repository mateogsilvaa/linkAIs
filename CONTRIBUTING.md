# Contributing

Thanks for helping. Issues and pull requests are welcome in English or Spanish.

1. Open an issue first if the change is large, so we can agree on the approach.
2. Fork, create a branch and run `npm install`.
3. Make the change. Add a test if it changes behaviour.
4. Run `npm test`. It uses simulated AIs and spends no quota.
5. Open the pull request and say what you checked. Add a screenshot if it changes the interface.

## How the code is written

- No frameworks and no build step in `src/` and `public/`. Think twice before adding a dependency.
- Text in the interface and comments are in Spanish: short and plain.
- Whatever an AI returns is checked before it is used. See `normalizePlan` in `src/orchestrator.js`.
- Nothing may write to the user's folder outside of a merge they have confirmed.
- Keys never reach the panel, the database or the command line.

[docs/arquitectura.md](docs/arquitectura.md) explains the structure. `AIP_HOME` and `AIP_PORT` let you run a second copy without touching your own data:

```powershell
$env:AIP_HOME="$env:TEMP\linkais"; $env:AIP_PORT=4400; npm start
```
