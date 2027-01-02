# Changelog

What changes in each version of LinkAIs. In English, like the rest of the repository's front page.

## 0.3.1 · 2 January 2027

### Fixed
- **The window no longer keeps a processor core busy when nothing is happening.** The pet never stopped moving, and on a fast screen every frame repainted the glass panels. Now it moves for a few seconds and rests, or when you point at it. On a 144 Hz screen, the idle window went from 126% of a core to between 2% and 8%.
- The signs that the AIs are working use fewer frames, and the light of a plan waiting for you blinks for a while and then stays on.

## 0.3.0 · 2 January 2027

We compared LinkAIs with one AI alone. It was slower and used more tokens, so this version changes how it works. [The results](docs/benchmark.md).

### Changed
- **One AI builds and the other reviews, by default.** A team is for when you ask for it, for several large and separate parts, or when one AI has no quota left.
- **Less reading and writing.** Plans are shorter, debates only write what changes, the whole job is reviewed once, and a second look reads only the fixes.
- **The local AI has its own turn**, so it no longer makes Claude or Codex wait.

### New
- **The board works like a conversation.** AIs ask each other questions while they work. Questions and disagreements stay open until someone answers or they settle on a solution.
- **Long command output is trimmed** before the AI reads it. Usage shows roughly how many tokens that saved.
- **Looking up code by name** in large projects, without opening whole files.
- Documents on [design decisions](docs/decisions.md), [compatibility](docs/compatibility.md) and the [threat model](docs/threat-model.md), and the benchmark with its tests so that you can repeat it.

## 0.2.2 · 1 January 2027

### Changed
- **The Windows install line no longer uses an unsigned program**, which some antivirus hold for hours. It brings the code and Node, signed by its foundation, and opens LinkAIs in its own browser window. The `.exe` installer is still there for those who want the separate program.
- The website no longer puts install commands on your clipboard: you select the line and copy it. Some ad blockers stopped it, with good reason.

### New
- `linkais --abrir` opens the panel in a window.

## 0.2.1 · 31 December 2026

A full review of the engine, the panel, the terminal and the documentation.

### Fixed
- **Opening LinkAIs twice** no longer pauses the job that is running in the first one.
- **Work that could be lost.** A git repository created by an AI inside the working copy is now merged with its files; links to folders outside the copy are never touched. A plan approved just as another job ends is no longer skipped. Your ignored files are not overwritten when an AI renames something onto them.
- **Jobs that got stuck.** Project git hooks, a copy left half made, a program that leaves another one running, or a folder open in another program no longer block a job.
- What a reviewer leaves behind no longer ends up in the work, and two agents no longer share the same large file.
- **Codex installed with npm** is found on Windows.
- **Settings** only saves what you touched, so it no longer turns **Aprobar todo solo** back on, and it keeps what you were writing when you add a connector. That switch and goals always apply to the project named in the window.
- Sending a message no longer clears the draft of another project. Pressing Enter while they answer now queues the message instead of cancelling the answer.
- On the phone, a rejected message goes back to the box, Settings and Usage fill in when the PC comes back, and an update can no longer mix files of two versions.
- **Terminal.** Common emoji no longer break the drawing, a message sent while the engine restarts is not lost or shown twice, answers can be piped, a mistyped option is not sent as a request, and deleting a job starts on "No". Very large changes say which files are missing.
- Switches and sliders always show the real value. Dialogs with text are not closed by a click outside. Screen readers announce the answers.
- Connectors that need different keys under the same name give an error instead of mixing them.

### New
- The PC shows a notice when a phone is linked, and an unlinked phone deletes the conversations it kept.
- The terminal finds the project from any folder inside it, and `/tareas` shows the model, the effort and why.
- If neither AI can be reached, the chat says so and has the button to fix it.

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
