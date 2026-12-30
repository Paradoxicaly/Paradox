# Architecture · one owner inside one app

**Proposed · December 25, 2026, revised December 26 after an [independent review](research/architecture-review.md).** To be confirmed by the trials in [milestone M1](IMPLEMENTATION_PLAN.md#m1--first-slice). Paradox is one Mac app with one part that owns everything: the **host**. It holds the state, runs the agents, touches Git and saves the notes. Windows only show and ask.

Words used below. A **project** is the user's grouping. An **environment** is the specific place where repositories, sessions and effects live, which is this Mac until M3. Two clones of one remote are two different targets.

[System and process diagrams](diagrams/runtime.md) · [Choices and reversals](TECH_STACK.md) · [State](DATABASE.md) · [Continuity](MULTI_DEVICE_SYNC.md) · [Security](SECURITY.md)

## Boundaries

| Owner | Owns | Must never assume |
|---|---|---|
| **App main process** | App lifecycle, windows, menu bar, system dialogs, link checks, a separate browser view for each preview | That a window or a link may ask for any file |
| **Window** (sandboxed) | Panes, keyboard focus, editing, drawing terminals and long lists, unsent drafts | That it owns an agent, that a write is saved before the host says so, or that it may see a credential |
| **Host** (own process inside the app) | Permission checks, every state change, Git and worktrees, agents and terminals, notes and search | A visible window, a reliable network or a trustworthy project |
| **Child processes** | Terminals, Codex's app-server, checks | That being separate makes them sandboxed |
| **Knowledge**, a part of the host | Vault files, revisions, links, the search index | That writing a note is consent to share it |
| **Later: remote access** | Transport, pairing, notifications | Permission to run commands or read content |

The host is one program with one writer, not a set of services. Storage and search have worker threads of their own. A separate process exists only where a crash, a trust boundary or heavy work calls for one. T3's [host model](https://github.com/pingdotgg/t3code/blob/v0.1.18/docs/internals/05_remote.md) and Orca's [architecture](https://github.com/stablyai/orca/blob/v1.4.323/docs/ARCHITECTURE.md) are useful precedents. Orca also keeps its runtime inside the app and detaches only its terminals.

## Proposed source tree

Four packages to begin with. Split one only when a second user of the code appears.

~~~text
apps/
  desktop/       main process, preload, signing, menu bar, transport adapter
packages/
  contracts/     types and runtime checks shared by window and host, with fixtures
  host/          everything the host owns, one folder per subject:
                 storage, workspace, providers, terminals, knowledge, plans
  ui/            tokens, components, panes and the three spaces
vendor/          copied source, each with its license, upstream commit and local changes
tests/
  fixtures/      artificial repositories and vaults, sanitized provider recordings
  scenarios/     crash, upgrade and workflow tests on a packaged app
docs/
~~~

| Rule, checked by lint | Why |
|---|---|
| `ui` imports only `contracts` | The same interface can later run in a browser, and it already ran on mock data in the prototype |
| `host` never imports Electron or its message port | CI runs it under plain Node, and it can move to an always-on computer |
| `contracts` imports nothing from the other two | Neither side can leak into the shared types |
| Provider names appear only in `host/providers` | An added agent stays a folder, not a rewrite |

A browser client, a separate host program, a policy package and a scheduler are created when their milestone starts.

## Port contracts

| Interface | Inputs → outputs | Invariant | From |
|---|---|---|---|
| **Command** | an ID made by the window, target, version the user saw, action → accepted, or refused with the current version | The same ID twice has one effect. Accepted never means done. | M1 |
| **Query and notices** | what is on screen → rows, then "these rows changed" | A window that missed a notice reloads. Nothing depends on having seen every notice. | M1 |
| **Terminal** | input, size, attach → screen snapshot, then live bytes | One writer. Terminal bytes never share a queue with commands. | M1 |
| **Provider** | task, working directory, permission mode → provider session and events | The adapter says what it supports. [Provider contract](PROVIDER_INTEGRATIONS.md#capability-contract) | M1 |
| **Workspace** | repository, base, owner → worktree, snapshot, list of excluded files | Every path is resolved again under the project root just before use | M1, worktrees in M2 |
| **Knowledge** | note, base revision, text → saved, or a conflict | No text is ever lost. A note's content grants no permission. | M1 |
| **Evidence** | worktree, check → result with the tree before and after | A result is current only for the same tree and check version | M2 |
| **Policy** | actor, action, exact inputs → refuse, ask or allow | Checked again at the moment of use. An approval covers one exact request. | M2, limits and budgets in M4 |

## Communication contract

### Inside the app, from M1

The window and the host exchange typed messages over Electron's [message port](https://www.electronjs.org/docs/latest/tutorial/message-ports). The host checks every message against the shared schema and decides for itself whether the action is allowed.

- **Commands** carry an ID and the version the user saw. If a session finished while the user reached for Stop, the host refuses and returns the finished state. It never stops the next turn by mistake.
- **Notices** say which rows changed. They carry no content.
- **Terminals** use their own port, with a limit on unacknowledged bytes, so a flood of output cannot delay an approval.

There is no journal, cursor or receipt. A window lives on the same machine as the host and can always reload.

**The app opens one socket, for hook reports.** Claude Code's [session hooks](PROVIDER_INTEGRATIONS.md#what-a-native-claude-session-can-report) are small programs that need somewhere to report to. The host opens a private socket for them, in a folder only the user can open. A report can change what is shown for one session. No other message is understood there, so an agent that finds the socket gains nothing from it. From M2 the two detached helpers have [sockets of their own](SECURITY.md#local-ipc-paired-devices-and-optional-accounts).

### Across computers, from M3

A second computer reaches the host through a command it starts over SSH. That needs what a local window does not: authentication, a protocol version, and a way to catch up after a lost connection.

| Exchange | Essential fields |
|---|---|
| Hello → welcome | Supported versions, required features, device → selected version, host, limits, what this device may do. Authenticate first and refuse an incompatible major version. |
| Command | As inside the app. The device's rights come from the connection, never from the message. |
| Result | Accepted, duplicate, or refused with a safe reason: `stale_version`, `forbidden`, `unavailable`, `expired`, `unsupported`, `busy`, `uncertain` |
| Views and changes | The rows this device may see, reloaded after each reconnect. If [E10](IMPLEMENTATION_PLAN.md#first-in-m3) finds that too slow, add numbered changes to catch up from. |
| Stream | Stream ID, offset, bytes, credit. A gap leads to a fresh screen snapshot. |

Frames are length-prefixed UTF-8 JSON of at most 1 MiB, with terminal data in chunks of 64 KB or less. Losing a connection never means that a command failed. The device asks for the outcome by ID before it sends again, and a repeated message never repeats a provider action.

## Lifecycle

1. **Start.** The app takes the lock on its data folder. A second copy hands over to the first and exits. The host backs up before a migration, then compares sessions, processes and Git with its records before it starts anything.
2. **Find the agents.** Look for the user's `codex` and `claude` without running their shell startup files. A missing one never blocks Knowledge.
3. **Close.** Closing a pane detaches its view. Closing the last window leaves the app in the menu bar, which shows what is running.
4. **Quit.** With work running, the app names it and asks. Quitting ends it and records that. The next launch offers each session its provider's own resume.
5. **Crash.** In M1 agents end with the app. From M2 a detached [terminal helper and app-server](TECH_STACK.md#staying-alive--closed-windows-first-crashes-second) keep them, and the next launch reconnects. An approval that was open at the crash is expired, and the provider has to ask again. Paradox never claims to have revived a process that ended.
6. **Update.** From M3 an update waits for running work or asks. An older app never writes to a newer store. It offers a read-only export.

## Workspace details

**Where work happens.** A session has one environment and one working directory. A direct session works in the folder the user opened, after Paradox names anyone already writing there. A plan gets [one worktree](ENGINEERING_MANAGER.md#what-arrives-when), and its tasks run in it in order. A task that should run beside another gets its own worktree, and its checks do not count for the plan until the branches are combined.

**A new worktree is ready to use.** Git starts one from a commit, so installed packages, `.env` files and uncommitted edits are missing. Paradox copies the ignored files that the project's [`.worktreeinclude`](https://code.claude.com/docs/en/worktrees) names, a file that Claude Code and Orca already use, and runs one setup command the user approved. It says what it left out. Submodules, sparse checkouts and LFS are detected first and named if they are not supported.

**Changes.** The diff shows the last turn, everything since the user last looked, uncommitted files or the whole branch. File watchers show that something changed and never who changed it. A Claude session's hooks name the files it reports editing, which is a claim to show and not proof. With several writers, changes stay unattributed.

**Comments** belong to a line in a snapshot. After an edit moves the line, the comment is marked outdated.

**Edits** are [saved in place](DATABASE.md#project-files) through the host. A file that an agent changed in the meantime opens a comparison. [Managed work](AGENT_ORCHESTRATION.md) has stricter proof requirements, from M4.

## Extension model

Built-in, reviewed adapters come first. The rest of this section applies from M6.

A manifest declares ID, publisher, version, protocol range, entry point, contributed commands and views, resource limits and exact rights. Nothing installs itself with a project. Third-party extensions run in a separate constrained process with scoped handles, a broker for storage and network, and declarative interface contributions. They get no direct access to the database, secrets, the preload script or an inherited shell. Consent is per project, and wider rights ask again. Pin artifacts, enforce time limits, quarantine repeated crashes and end the process on revocation. Call it sandboxed only once the operating system enforces the limits.

MCP tools and providers' own plugins are separate trust surfaces. Supporting MCP does not make arbitrary code safe.
