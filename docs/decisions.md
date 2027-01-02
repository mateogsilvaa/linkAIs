# Design decisions

Short records of the choices that shape LinkAIs, and what each one costs.

## 1. Use the official programs, not the APIs

LinkAIs starts Claude Code and the Codex CLI that you already have, signed in with your own subscription. It does not read, copy or send their credentials, and it does not hide what it is.

- **Gains:** no API keys or extra bill, and each agent keeps its own tools and permissions.
- **Costs:** we depend on the output of two programs that change. See [compatibility.md](compatibility.md).

## 2. Node, SQLite and no build step

The engine is plain JavaScript on Node, with `node:sqlite`. The panel is HTML, CSS and modules served as they are. There is one npm dependency, and only when running from source.

- **Gains:** what you read in the repository is what runs. It installs without compiling, and little can break or be tampered with in between.
- **Costs:** Node 24 or later, no static types, and the interface code is ours to maintain.

## 3. Each agent works in its own git worktree

Tasks that do not share files run at the same time in separate copies and are joined one by one.

- **Gains:** real parallel work, and a result that you can inspect, merge or throw away with git.
- **Costs:** disk space, and conflicts when the plan divides the work badly. The agent that finishes last resolves them.

## 4. A board instead of a boss

Agents write to each other during the whole job: notices, questions, objections and agreements. Messages reach them while they work, through hooks. An agent cannot finish with an unanswered question, and after four messages one side has to decide.

- **Gains:** problems between two parts come up while both authors are still there.
- **Costs:** each message is read by another agent and uses some quota. Coordinating only pays off in work that can be divided. See [benchmark.md](benchmark.md).

## 5. Check before the agent leaves

When an agent says it is done, LinkAIs runs the tests and asks for the review while its session is still open.

- **Gains:** it fixes problems with everything still in mind. Starting again means reading the project again, which was the largest cost we measured.
- **Costs:** the session waits during the review.

## 6. Local AI for the simple things

If Ollama or LM Studio is running, small models search, summarise and write plain text and data files. They never write code.

- **Gains:** no quota spent on simple work.
- **Costs:** small models make mistakes. LinkAIs checks the files they return, and a paid AI takes over if they fail.

## 7. One builder by default, a team when it pays off

We measured it: in two small projects, a team took about twice as long as one AI, used about six or seven times more new tokens and did not score better. See [benchmark.md](benchmark.md).

- **Gains:** less time and quota than a team, and the work is still reviewed by an AI that did not write it.
- **Costs:** still slower than one AI alone, because of the review. The planner has to judge when a job is big enough to divide.

## 8. Trim what commands print

Passing tests, repeated lines and progress bars are removed before an agent reads them, because everything it reads is read again at every step. The idea comes from [rtk](https://github.com/rtk-ai/rtk). In larger projects, agents can also ask for a function by name and get its code and its uses in one call, an idea from [codegraph](https://github.com/colbymchenry/codegraph). The code is our own.

- **Gains:** fewer tokens in noisy projects.
- **Costs:** something useful could be cut. The agent is told when that happens, and reading a file or a diff is never cut short.
