# Reuse evidence

**Read December 25, 2026, Pacific time. Corrected and extended December 26.** Source was read at the release tags [T3 Code 0.1.18](https://github.com/pingdotgg/t3code/releases/tag/v0.1.18) and [Orca 1.4.323](https://github.com/stablyai/orca/releases/tag/v1.4.323). Nothing was built, installed or run. This page holds facts. [ADR 0002](../decisions/0002-build-or-fork.md) draws the conclusion.

## Size and speed of change

| | T3 Code 0.1.18 | Orca 1.4.323 |
|---|---|---|
| Application TypeScript | About 1.2 million lines | About 4.6 million lines |
| Largest parts | Server 467,000, web client 437,000, client runtime 159,000 | Main process 2,153,000, interface 1,817,000, shared code 503,000 |
| Largest hand-written files | [`Orchestrator.ts`](https://github.com/pingdotgg/t3code/blob/v0.1.18/apps/server/src/orchestration-v2/Orchestrator.ts) 21,707 lines, [`ClaudeAdapter.ts`](https://github.com/pingdotgg/t3code/blob/v0.1.18/apps/server/src/orchestration-v2/Adapters/ClaudeAdapter.ts) 19,682 | Mostly small files. More than 34,000 of them in the three largest parts. |
| Commits in the last two weeks counted | 2,645 and 2,420 | 3,315 and 4,604 |
| Repository created | February 8, 2026 | March 17, 2026 |
| Source license | [MIT](https://github.com/pingdotgg/t3code/blob/v0.1.18/LICENSE) | [MIT](https://github.com/stablyai/orca/blob/v1.4.323/LICENSE) |
| Name and look | A [trademark policy](https://github.com/pingdotgg/t3code/blob/v0.1.18/TRADEMARK.md) reserves the name, logos, icons and visual trade dress | No separate policy found |
| Interface libraries | React, Base UI, Tailwind, Pierre diffs and trees, its own terminal on Ghostty | React, Radix, Tailwind, Monaco, xterm.js, TipTap, Pierre diffs |

**Method.** Lines in tracked TypeScript files, with comments and blank lines, without tests, fixtures, generated code, translations or vendored code. For T3 this covers the server, web client, desktop shell, client runtime, contracts and shared packages. For Orca it covers `src/main`, `src/renderer`, `src/shared`, `src/cli` and `src/preload`. Commit counts come from GitHub's public participation statistics. The last week may be partial.

## Parts that could be lifted

### Orca's terminal host

[`orca-terminal-host`](https://github.com/stablyai/orca/blob/v1.4.323/native/orca-terminal-host/README.md) is a separate Rust program that owns terminal handles and child processes "and nothing else". Orca's desktop app uses it by default and falls back to node-pty.

- **What it covers.** macOS, Linux and Windows. A private socket with a token and a check of the connecting user. Slow readers, stuck writes and process groups. Terminals stay alive while the program that controls them is replaced.
- **How separate it is.** Three direct dependencies: `serde`, `serde_json` and `libc`. About 8,650 lines of Rust, 930 lines of tests in the same files and 1,260 lines of separate tests. The first version of this page said 5,800, which was wrong. Orca's name appears in about 20 places, mostly the program's own name.
- **How it runs.** Either as a child process over standard streams, where terminals end with the parent, or detached behind its socket. Detached, it [ends its terminals 60 seconds after the controlling program crashes](https://github.com/stablyai/orca/blob/v1.4.323/native/orca-terminal-host/src/main.rs#L31) unless told otherwise, and replays the last 512 KB of each one.
- **What it leaves to us.** Screen state, scrollback, session identity and launch rules. Orca's own TypeScript client for it is about 2,900 lines.
- **What it costs.** A Rust toolchain, one more signed binary, and responsibility for a pinned copy.

### T3's Codex client

[`effect-codex-app-server`](https://github.com/pingdotgg/t3code/tree/v0.1.18/packages/effect-codex-app-server) has about 2,200 hand-written lines of runtime code, plus generated protocol types. It depends only on [Effect](https://github.com/Effect-TS/effect), a framework that shapes all code around it. Codex can [generate the same types](https://developers.openai.com/codex/app-server) for the installed version. The client is most useful as a reference for error cases and as a source of test ideas.

### Pierre diffs

[`@pierre/diffs`](https://diffs.com/docs) renders files and diffs. Both T3 Code and Orca use it. Its documentation describes split and stacked views, line comments, accept and reject controls, line selection, highlighting in background workers, themes, a virtualized list across many files, and an edit mode with undo and find. The edit mode and the conflict view are marked beta. It is [Apache-2.0](https://github.com/pierrecomputer/pierre/blob/main/LICENSE.md).

### Smaller parts worth reading

None of these is planned for copying. Each solves something Paradox will meet.

| Part | What it solves | When it matters |
|---|---|---|
| Orca [`worktree-cow-clone`](https://github.com/stablyai/orca/blob/v1.4.323/native/worktree-cow-clone/main.c), 1,454 lines of C | Creates a worktree by cloning files on APFS instead of copying them | Worktrees that are ready quickly |
| Orca [`process-query-macos`](https://github.com/stablyai/orca/blob/v1.4.323/native/process-query-macos/main.c) | Reads the process list in a separate program, so a stalled network drive cannot freeze the app | Finding out whether an agent still runs |
| Orca's [note on macOS permissions](https://github.com/stablyai/orca/blob/v1.4.323/docs/agents-md-refs/macos-daemon-tcc-attribution.md) | Keeps folder permissions when an update replaces the app | Agents that outlive the app |
| T3's [worktree settings](https://github.com/pingdotgg/t3code/blob/v0.1.18/docs/user/project-settings.md) | Rules for which worktrees may be cleaned up, and what is kept | Cleanup that never loses work |
| T3 [`terminal-ghostty`](https://github.com/pingdotgg/t3code/tree/v0.1.18/packages/terminal-ghostty) | A terminal drawn from Ghostty's state library | If xterm.js disappoints |
| T3 [`effect-acp`](https://github.com/pingdotgg/t3code/tree/v0.1.18/packages/effect-acp) and [`provider-acp`](https://github.com/pingdotgg/t3code/tree/v0.1.18/packages/provider-acp) | A client for the Agent Client Protocol | More agents in M4 |

## How they treat the user's files

Both save an edited file in place and compare it with what was opened first. T3 [says why](https://github.com/pingdotgg/t3code/blob/v0.1.18/apps/server/src/workspace/WorkspaceFileSystem.ts#L234): hard links and permissions stay, and a full disk still takes a save that does not grow the file. It never empties the file first, refuses a symbolic link swapped in after the check, and puts the old text back if a write fails partway. Orca [does the comparison and then an ordinary write](https://github.com/stablyai/orca/blob/v1.4.323/src/main/filesystem/local-file-io/local-disk-write-precondition.ts#L177).

T3 runs background Git with `GIT_OPTIONAL_LOCKS=0`, and notes that an ordinary `git diff` [rewrites the index even so](https://github.com/pingdotgg/t3code/blob/v0.1.18/apps/server/src/vcs/GitVcsDriverCore.ts#L5187).

## Libraries considered

Versions and dates come from the public npm registry on the same day.

| Package | License | Latest stable | Note |
|---|---|---|---|
| `@pierre/diffs`, `@pierre/trees` | Apache-2.0 | 1.7.3, 1.5.0 · December 2026 | Diff and file tree |
| [`@base-ui/react`](https://base-ui.com/react/overview/about) | MIT | 1.10.0 · December 2026 | Unstyled, accessible controls |
| `@codemirror/view` | MIT | 6.44.5 · December 2026 | Editor |
| `monaco-editor` | MIT | 0.58.0 · November 2026 | 78 MB unpacked |
| `@xterm/xterm` | MIT | 6.0.0 · December 2025 | Betas continue. Orca ships a 6.1 beta. |
| `node-pty` | MIT | 1.1.0 · December 2025 | Betas continue. T3 ships a 1.2 beta. |
| [`libghostty-vt`](https://libghostty.tip.ghostty.org/vt/) | MIT | 1.1.0 | Terminal state as a C or WebAssembly library. Its C interface is stable from 1.0. |
| `react-resizable-panels`, `dockview` | MIT | 4.28.1, 8.11.1 · December 2026 | Pane layout |
| `@tanstack/react-virtual` | MIT | 3.15.4 · December 2026 | Long lists |
| `lucide-react` | ISC | 1.96.0 · December 2026 | Icons |
| `sigma`, `@xyflow/react` | MIT | 4.1.4, 13.1.0 · December 2026 | Graph and canvas, needed later |

## Not checked

When this page was written, no candidate had been compiled or measured. Since then the [terminal](../../experiments/terminals/RESULTS.md) and [diff](../../experiments/repos/diffs/RESULTS.md) candidates have been. None was reviewed for security. Licenses of indirect dependencies were not traced. Popularity and release dates show activity, not quality. [E18](../IMPLEMENTATION_PLAN.md#before-m1) covers what matters for the ones Paradox would ship.
