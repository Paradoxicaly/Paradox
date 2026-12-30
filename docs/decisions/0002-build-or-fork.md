# ADR 0002 · Build, fork, reuse or combine?

**Proposed · December 25, 2026, revised December 26 after an [independent review](../research/architecture-review.md), and December 29 after the terminal trial.** [Evidence](../research/reuse-evidence.md) · [Competitive research](../COMPETITIVE_RESEARCH.md)

## Question

Paradox will have its own identity, architecture, design language and direction. The owner has settled that. This record decides only where its parts come from.

## Decision

**Combine.** Write Paradox's own app, host, data model and interface. Use proven open-source components for the hard parts that have clear edges. Fork neither T3 Code nor Orca.

| Option | For it | Against it | Verdict |
|---|---|---|---|
| Everything from scratch | Full control and a small codebase | Repeats finished work on terminals, diffs and accessible controls | No |
| Fork T3 Code | Codex and Claude sessions, diff review and remote access from the first day | About 1.2 million lines built around threads. No independent notes. | No |
| Fork Orca | Mature terminals, splits, agents and delegation | About 4.6 million lines built around worktrees. No independent notes. | No |
| T3's server behind our own interface | A published package with sign-in tokens and a versioned contract. Provider plumbing that already works. | Two sources of truth for sessions. A 0.1 contract that changes often. A framework that shapes all code near it. Claude runs through the Agent SDK, which is the route the owner postponed. | No, and the first thing to compare again if our own provider work stalls |
| Reuse components | Saves the most work for each line owned | Needs an app to live in | Part of the decision |
| **Own app plus reused components** | Own center, borrowed edges | Integration work and license records | **Yes** |

## Why not a fork

1. **Upstream never stops.** In the latest week GitHub had counted, T3 Code received 2,420 commits and Orca 4,604. A fork that keeps merging lets another team's architecture decide what Paradox can be. A fork that stops merging leaves one person maintaining a million or more lines they did not write.
2. **The center is wrong.** T3 is organized around threads and Orca around worktrees. Paradox needs notes, plans and evidence as equal objects. Replacing the center of either product costs what the fork was meant to save.
3. **The design has to go anyway.** T3's [policy](https://github.com/pingdotgg/t3code/blob/v0.1.18/TRADEMARK.md) asks distributed forks to remove its name, logos, icons and branding. Paradox needs its own look regardless.

What a fork would really provide is speed in the first weeks. The component list below recovers part of that without taking on the rest.

## What to reuse

| Need | First choice | License | If its trial fails |
|---|---|---|---|
| Diff and review | CodeMirror's merge package and our own line comparison | MIT | Pierre diffs, Apache-2.0 |
| Owning terminals | node-pty in a detached helper of our own. [Chosen by its trial.](../../experiments/terminals/RESULTS.md) | MIT | Orca's terminal host, as a pinned copy with a patch of ours |
| Drawing terminals | xterm.js | MIT | libghostty-vt with our own drawing code |
| Accessible controls | Base UI | MIT | Radix |
| Pane dividers | `react-resizable-panels` under our own layout model | MIT | `dockview` |
| Code and note editing | CodeMirror | MIT | None needed. It is mature. |
| Codex connection | Our own client on generated types, with T3's as a reference | MIT for anything adapted | Adapt T3's client and keep its framework inside that one adapter |
| Combined-branch checks | [mergetrain](https://github.com/yongjip/mergetrain) as a separate tool | MIT | A small runner of our own |

Smaller parts of both projects are worth reading when their feature comes up. The [evidence page](../research/reuse-evidence.md#smaller-parts-worth-reading) lists them.

Paradox owns everything that makes it Paradox: the host and its records, the three spaces, the pane system, the design, the evidence rules, the vault and the manager.

## Rules for reused code

- Prefer a published package to copied source.
- Copied source lives in its own folder with its license, the exact upstream commit and a list of local changes.
- Copy a part only if it builds and passes our tests without the rest of its project.
- Learn from other products freely. Do not copy their branding, screens, sample content or text.
- Ship a notices file that covers every reused part and its dependencies.

[Provider terms and sign-in](../PROVIDER_INTEGRATIONS.md) are a separate matter. A source license grants no subscription, relay or update service.

## What would change this

- **A trial fails.** Use the fallback in the table. The decision stands.
- **The first slice stalls twice on terminals, diffs or provider plumbing.** Compare again with T3's server as a separate process behind our own interface.
- **Upstream publishes a stable, supported library.** Prefer it to a pinned copy.

[E18](../IMPLEMENTATION_PLAN.md#before-m1) runs the trials. Terminals and diffs are decided. The planned app contains no copied source. One copy of Orca's terminal host, with its license, commit and changes, lies in `experiments/terminals/vendor` for the trial.
