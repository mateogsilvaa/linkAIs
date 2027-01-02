# LinkAIs against one AI alone

We gave the same request to Codex alone and to LinkAIs, each in an empty project, and marked the results with tests that neither of them saw.

**In short:** LinkAIs was slower and used more tokens every time. Splitting small projects among several AIs was a mistake, so LinkAIs no longer does it by default. Having one AI build and the other review got the best score in the larger project.

## Results

### Project 1: an expenses web app ([request](benchmark/cuentas-claras.md), in Spanish)

| | Codex alone | LinkAIs, team, first try | LinkAIs, team, improved |
|---|---|---|---|
| Time | **7.8 min** | 21.3 min | 13.6 min |
| Hidden tests | 18/20 | 18/20 | 18/20 |
| New input tokens | **33,631** | 376,461 | 202,444 |
| Cached input tokens | **771,998** | 3,509,828 | 1,427,137 |
| Output tokens | **17,276** | 84,277 | 52,017 |

### Project 2: a static site generator ([request](benchmark/apuntes.md), in Spanish)

| | Codex alone | LinkAIs, team | LinkAIs, one builds and the other reviews |
|---|---|---|---|
| Time | **9.3 min** | 18.1 min | 16.6 min |
| Hidden tests | 33/34 | 33/34 | **34/34** |
| New input tokens | **36,608** | 255,478 | 89,551 |
| Cached input tokens | **730,604** | 2,142,036 | 822,412 |
| Output tokens | **19,084** | 81,207 | 36,325 |

Tokens add Claude and Codex together. Those of the local AI are left out because they use no quota.

## What the review found

In the last run, Claude reviewed what Codex had built and asked for 14 fixes. We then tried seven cases, taken from the reviews, on all three results. Codex alone failed four of them. One matters: it copied `.env` and `.git` from the notes folder to the published site. The reviewed version passed all seven.

These cases favour LinkAIs, because they come from its own reviews. They show what a review catches, not a neutral score.

## What we changed

- One AI builds by default and the other reviews. A team is for when you ask for it, for several large and separate parts, or when one AI has no quota left.
- A single builder uses the default model instead of a cheaper one.
- Everyone reads the original request, so plans are short. In a debate they write only what changes.
- The whole job is reviewed once. A second look reads only the fixes.
- Long command output is trimmed before the AI reads it. In the last run nothing was long enough to trim, so it does not explain the result.

## Limits

- One run of each. The same request can give a different result another day.
- Both projects are small and start from nothing. Large existing projects, where a team should help most, are not measured.
- We wrote the hidden tests. Three of them used an empty address that the request did not allow, so we corrected them before marking any LinkAIs result in project 2.
- Other programs were running on the computer, and a disk search of ours ran during part of the 18.1 minutes. Times are approximate; tokens are not affected.
- Codex alone used `gpt-6.3-astra` at medium effort. The teams used `gpt-6.2-sol`, `gpt-6.1-terra` and Claude Sonnet. The last run used `gpt-6.3-astra` to build and Claude Sonnet to plan and review. All on 2 January 2027, on Windows 11.

## Try it yourself

Give the request to any AI in an empty folder whose `package.json` has `"type": "module"` and `"test": "node --test"`. Then mark the result:

```
DIR=/path/to/the/result node --test docs/benchmark/apuntes.test.mjs
```
