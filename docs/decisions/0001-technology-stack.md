# ADR 0001 · Technology stack

**Proposed · December 25, 2026, revised December 26 after an [independent review](../research/architecture-review.md), and December 29 with [measurements](../TECH_STACK.md#measured-in-experiments)** · Goes with [ADR 0002](0002-build-or-fork.md) · [Full comparison](../TECH_STACK.md)

## Context

One developer working with agents needs a macOS daily driver first, then Windows and Linux. The product shows terminals, editors, diffs and previews at the same time, and its design quality is a core requirement. Agents must keep running when every window is closed, and later when the app crashes. Notes must work with no provider, account or network. No user should have to operate a server.

## Decision

1. **Electron and React** for the desktop app, with Paradox's own tokens and components over an unstyled base.
2. **The host is a TypeScript module inside the app**, in an Electron utility process. It owns state, processes, Git effects and the vault. It never imports Electron, and CI runs it under plain Node, so it can move out later.
3. **Running agents are the only thing kept alive outside the app**, from M2. A small detached terminal helper keeps Claude Code, and Codex's app-server runs on its own socket.
4. **SQLite** through a storage port, starting with `node:sqlite`. Notes stay ordinary Markdown files.
5. **CodeMirror** for notes, files and [review](../TECH_STACK.md#text-surfaces--codemirror-for-all-of-them), **xterm.js** for terminals. One small helper process owns all terminals through node-pty and keeps their screens. Orca's Rust terminal host is the fallback, because [in the trial](../../experiments/terminals/RESULTS.md) it kept programs alive but not always their screens.
6. **No command socket before M3.** Then an SSH bridge, and WebSocket only when a browser client exists.
7. **Worktrees separate files. A virtual machine is the first candidate boundary for unattended work.** Provider sandboxes do not qualify.
8. **One repository and one release train.** No hosted infrastructure before version 1.

## Conditions

All items stay proposed until milestone M1 closes. [E18](../IMPLEMENTATION_PLAN.md#before-m1) has settled the parts in item 5 so far. If one fails later, its named fallback takes over. If [E2](../IMPLEMENTATION_PLAN.md#inside-m2) fails for one agent in item 3, that agent ends with the app and offers its own resume.

## Consequences

- One app to build, sign, debug and update.
- In M1 a crash or a quit ends running agents. The user resumes them.
- The app carries Chromium. The [first numbers](../PERFORMANCE.md#first-numbers) fit the memory budget. The finished app may not, so it is measured at every release.
- Electron majors leave support after about 24 weeks. Upgrades are scheduled work.
- An always-on computer needs the host to move out of the app. The three rules in the [stack document](../TECH_STACK.md#host--a-module-that-could-leave-the-app) keep that possible, and it is not free.
- Tasks that need macOS tools cannot run unattended in a Linux guest.

## Rejected for now

| Option | Reason | Reopen when |
|---|---|---|
| Separate background host | A second program to start, version, update and defend, for a need that arrives in M6 | Paradox has to run with nobody at the computer |
| Tauri and Rust | Three web engines and a second language for a solo developer | Memory turns out far above the budget. The first numbers are not. |
| Native macOS client | Three platforms would need three clients | The product narrows to macOS |
| PostgreSQL or PGlite | A server or extra runtime for a single-user store | A hosted relay is operated |
| Fork of T3 Code or Orca | [Size, upstream speed and a different center](0002-build-or-fork.md#why-not-a-fork) | The first slice stalls twice on plumbing |
| Monaco | Two editor engines, no mobile browser support | Language features become a daily need |
| Go host | Contracts implemented twice | The host needs one static binary more than shared schemas |

## Review

Revisit after M1, at every Electron major that breaks a used interface, and before Windows and Linux work begins.
