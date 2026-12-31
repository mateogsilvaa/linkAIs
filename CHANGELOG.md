# Changelog

What changes in each version of LinkAIs. In English, like the rest of the repository's front page.

## 0.2.0 · 31 December 2026

### New
- **Notifications** when a plan needs your approval, a job ends or something gets stuck. On Windows, macOS and Linux, and on your phone, encrypted end to end. Nothing is sent for what you are already looking at.
- **A new terminal.** The team works live at the bottom, choices are made with the arrows, `/` opens the commands that make sense now, and you can paste, recall and write several lines. `linkais --parar` closes the engine.
- **New creatures**, drawn only with the two drops of the logo. They hatch, follow the pointer, sleep and juggle.
- **Installers** for Windows, macOS and Linux, with one command each.

### Fixed
- On macOS and Linux, a hung test or a paused job is now stopped with everything it had opened. It used to go on until it ended by itself.
- Personal git settings (`diff.noprefix`, `color.ui`, external diff tools) and file names with accents no longer break the view of the changes or the review.
- A change too large to show in full is cut instead of failing.
- Closing the terminal no longer stops the AIs while they are answering or planning towards a goal.
- **Settings** opens at once instead of waiting for Codex to list its connectors.
- A sleeping phone can no longer fill the memory of the engine, and a full disk while downloading dictation no longer closes it.
- The panel and its lists read the history faster in projects with many jobs.

## 0.1.0 · December 2026

First version: shared plans, cross-review, up to five agents at once with a board, goals, quota limits, local AIs, several accounts, MCP connectors, files, dictation and phone access.
