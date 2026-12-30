# Technology stack

**Proposed · December 25, 2026, revised December 26 after an [independent review](research/architecture-review.md).** Updated December 29 with the results of the [experiments](#measured-in-experiments). The app itself is not built. Ratings are engineering judgment for one developer working with agents. Items marked *observed* come from small probes on one machine. [ADR 0001](decisions/0001-technology-stack.md) records this decision. [ADR 0002](decisions/0002-build-or-fork.md) records which parts are written and which are reused.

## Recommendation

| Layer | Choice | Source |
|---|---|---|
| Desktop app | Electron, React, TypeScript, Vite | Own app on standard tools |
| Look and controls | Own tokens and components over Base UI, styled with Tailwind | Own design on an unstyled base |
| Panes | Own layout model with `react-resizable-panels` for the dividers | Own, small library |
| Notes and files | CodeMirror | Library |
| Diffs and review | CodeMirror, with our own line comparison | Library, small own part |
| Terminals on screen | xterm.js | Library |
| Host | A TypeScript module inside the app, in its own process | Own |
| Terminals underneath | node-pty in a small helper process, with Orca's Rust terminal host as the fallback | Library and own helper, [decided by a trial](../experiments/terminals/RESULTS.md) |
| Storage | SQLite for state, ordinary Markdown files for notes | Library and plain files |
| Codex | Its app-server, through our own small client | Own, on generated types |
| Claude Code | The user's own unmodified CLI in a terminal, with session hooks | Own |
| Reach | Nothing listens at first. SSH in M3, then WebSocket for a browser. | Own protocol |

Everything runs locally at first. There are no servers to operate before version 1.

**The host lives in the app.** An earlier version of this page proposed a separate background program with its own Node runtime. The review showed that only one thing has to outlive the app, which is a running agent. A [small helper](#staying-alive--closed-windows-first-crashes-second) can keep those, and it arrives in M2 once [E2](IMPLEMENTATION_PLAN.md#inside-m2) has proved it.

## Whole-stack comparison

| Criterion | A · Electron, host inside the app | B · Electron, separate background host | C · Tauri + Rust host | D · Native macOS | E · Fork T3 or Orca |
|---|---|---|---|---|---|
| Performance | Adequate. One engine to tune. Streams must bypass React. | Same, one process hop more | Strong host. Terminal and editor run on three system web engines. | Strongest | Set upstream |
| Memory | Chromium and one Node process | Weakest. A second Node runtime. | Better. A system web engine still costs memory. | Strongest | Same engine as A |
| Developer experience | Easiest to debug. One language, shared schemas. | Two programs to start, version and update | Two languages | A separate UI per platform | Fast start, upstream conventions |
| Security | Clear process boundaries, long hardening checklist. No socket accepts commands. | A command socket that any of the user's programs can reach, agents included | Memory-safe core and [capabilities](https://v2.tauri.app/security/capabilities/), which exclude flaws in the app's own Rust code | Least web surface, though previews still need a web view | Upstream's boundaries, across code we did not write |
| Maintenance | Electron and one native terminal part | Electron, Node and one native terminal part | Rust crates and engine differences | One codebase per platform | [A million or more lines, or thousands of upstream commits a week](research/reuse-evidence.md) |
| Portability | Same engine everywhere. Terminals and process control stay per platform. | Same, plus a service on each platform | [WebView2, WKWebView and webkit2gtk](https://v2.tauri.app/reference/webview-versions/) | macOS only | Whatever upstream ships |
| Reliability | Work survives closed windows from M1. Agents survive a crash or a new build from M2, if E2 passes. | The whole host survives, at the price of launch, upgrade and stale-process cases | Same as A or B | Same as A or B | Upstream's guarantees |
| Extensibility | CI also runs the host under plain Node, so it can move out for an always-on computer | One protocol for every client from the start | Same as A or B | Same as A or B | Bound to threads or worktrees as the center |
| Velocity | Fastest new build | Good | Slower | Slowest across three platforms | Fastest first weeks, then slower with every divergence |
| Operating cost | No servers. Signing membership and updates. | Same | Same | Same | Same |
| Own identity | Full | Full | Full | Full | Weakest. The center and the interface both have to be replaced. |
| Solo fit | Best | Acceptable | Poor without Rust fluency | Poor for three platforms | Poor |

**What decided it.** The separate host in B earns its cost only when Paradox has to run with nobody at the Mac. That is milestone M6. A is faster to build, easier to debug and offers less to attack. A also beats Tauri and native on speed and on having one web engine, and loses to both on memory. The [build or fork decision](decisions/0002-build-or-fork.md) closes E, which stays in the table as a record. Users of a comparable product report [heap exhaustion in a long-running headless host and high idle CPU after a long chat](research/market-evidence.md). Neither cause is confirmed, but both describe what to test.

## Component decisions

### Desktop shell · Electron over Tauri and native

Terminals, editors, diffs and previews are all web surfaces, so one engine means one set of rendering bugs. The cost is a permanent upgrade treadmill. Electron [ships a major every eight weeks and supports the latest three](https://www.electronjs.org/docs/latest/tutorial/electron-timelines), so a given major stays supported for about 24 weeks. Tauri [links the operating system's web view at run time](https://v2.tauri.app/concept/process-model/), which shrinks the bundle and leaves three engines to qualify. Native suits a Mac-only tool.

Electron can still feel like a Mac app. It supports [an inset title bar, placement of the window buttons and the system's window materials](https://www.electronjs.org/docs/latest/api/structures/base-window-options), native menus and the system font. The rest is discipline in the [design system](DESIGN_SYSTEM.md).

Memory is the weak point, so [E18](IMPLEMENTATION_PLAN.md#before-m1) measures it before the design is approved. That is the last cheap moment to choose another shell. Afterwards the answer to a missed budget is tuning. The [first numbers](PERFORMANCE.md#first-numbers) stay inside the budget and give no reason to compare with Tauri.

### Interface library · React over Svelte and others

Host data reaches the window as external, versioned snapshots. React's [`useSyncExternalStore`](https://react.dev/reference/react/useSyncExternalStore) fits that shape when snapshots are immutable and cached. Svelte's [`createSubscriber`](https://svelte.dev/docs/svelte/svelte-reactivity) does the same job with less code. React wins on reuse, since both closest open-source references [use it](COMPETITIVE_RESEARCH.md). Terminals and editors mount as framework-free widgets, and stream bytes never enter component state. Changing the library gets more expensive with every feature folder, so it is settled with the prototype.

### Look and controls · own components over Base UI

[Base UI](https://base-ui.com/react/overview/about) supplies behavior, focus handling and accessibility for menus, dialogs, tooltips and fields, without any styling. That leaves the whole look to Paradox. Tokens live in CSS variables. Tailwind utilities may use only those tokens, with its default palette removed, so a stray color cannot slip in. Radix does the same job and is the fallback.

The pane system is Paradox's own, because it carries the identity and must save, restore and follow sessions. A small library moves the dividers. [`dockview`](https://github.com/mathuo/dockview) offers complete docking and is the fallback if our own model takes too long.

### Host · a module that could leave the app

The host owns state, Git, notes and every running process. It runs in an Electron [utility process](https://www.electronjs.org/docs/latest/api/utility-process), which Electron [recommends for a standalone Node process such as a SQLite server](https://www.electronjs.org/docs/latest/tutorial/fuses). That needs no second runtime, and the `runAsNode` fuse can ship disabled.

Three rules keep the door open for an always-on host in M6:

1. The host module never imports Electron. A lint rule checks this.
2. It talks to the window through a small transport interface. Electron's message port is one adapter.
3. CI runs the same module and its tests under plain Node.

TypeScript wins over Go and Rust because provider protocols are JSON over standard streams, the domain is a set of state machines, and the window shares the schemas. Go's [creack/pty](https://github.com/creack/pty) package covers Unix pseudo-terminals only, and every contract would need a second implementation. Rust is the best choice for memory, and the slowest route to a first daily build. It is only needed if the terminal owner below falls back to Orca's host.

### Storage · SQLite over PostgreSQL

One file, no service to install, transactions and full-text search in the same library. PostgreSQL [runs as a server](https://www.postgresql.org/docs/current/tutorial-arch.html) that the app would have to install, supervise and upgrade on a personal computer. [PGlite](https://pglite.dev/docs/about) embeds it through WebAssembly, which adds a runtime without solving a problem this product has. Reserve PostgreSQL for a hosted relay if one is ever operated.

Start with Node's built-in [`node:sqlite`](https://nodejs.org/api/sqlite.html). It is a release candidate, which is the main risk, and it removes a native addon. [Electron 45 bundles Node 24.24](https://releases.electronjs.org/releases.json), which carries SQLite 3.54.1. Its calls block the thread they run on, so storage gets a worker thread of its own from the start. Keep `better-sqlite3` as the fallback behind the same storage port. Either way, refuse to start on an SQLite build with the [WAL-reset corruption bug](https://sqlite.org/wal.html#the_wal_reset_bug). The fix is in 3.51.3, with backports in 3.50.7 and 3.44.6. [Schema, durability and recovery](DATABASE.md)

### Text surfaces · CodeMirror for all of them

One engine for notes and files means one set of keyboard, input-method and accessibility work. CodeMirror [renders only the visible part of a large document](https://codemirror.net/docs/guide/) and can restyle Markdown through decorations without rewriting the source. Monaco brings richer language features and [does not support mobile browsers](https://github.com/microsoft/monaco-editor), which matters for a later remote client.

**Diffs use it too.** We first chose [Pierre diffs](https://diffs.com/docs), which T3 Code and Orca ship. [A comparison on 1,004 changed files](../experiments/repos/diffs/RESULTS.md) changed that. Fixing a line inside the diff is central to our design, and after a keystroke in a 10,000-line file CodeMirror was ready in 7 ms and Pierre in 522 ms. It also used less memory and needs no second set of colors.

The price is work of our own. CodeMirror's merge package compares characters and gave up on that large file, so the [prototype](../prototype/src/text/lines.ts) compares lines first. It has no list for many files, and its longest frame while scrolling was 108 ms against 25 ms. If our list cannot be made smooth, Pierre returns for reading and CodeMirror opens for editing.

### Terminal · xterm.js above, a small owner below

One small helper process owns the terminals and nothing else. It keeps a [headless xterm.js](https://github.com/xtermjs/xterm.js) copy of each screen, answers programs while no window is open, and restores the screen later. Raw terminal bytes are never stored. [A trial with both candidates](../experiments/terminals/RESULTS.md) turned our first choice around.

| Owner | For it | Against it |
|---|---|---|
| **[node-pty](https://github.com/microsoft/node-pty) in a helper of our own** · first choice | Every screen came back exactly after kills, quits and a long absence of the app. 115 lines of our own on one `npm` package. | Screens and terminals share a process, so a crash of the helper ends all terminals. Access checks on its socket are ours to write. |
| **[Orca's terminal host](https://github.com/stablyai/orca/blob/v1.4.323/native/orca-terminal-host/README.md)** · fallback | A finished Rust program with a checked socket and a small footprint, 3 MB instead of 17 | It keeps programs alive but knows nothing about screens. It needs a private patch, and a program that prints more than the host keeps while the app is away can lose its modes. A Rust build and a second binary. |

Either way the terminal owner sits behind one port. Windows needs version 1809 or later for ConPTY.

The trial also set four rules:

- **Draw only visible terminals.** Eight idle ones cost 368 MB with the test app and 185 MB with seven of them disposed. A disposed one returns in about 50 ms.
- **Write our own snapshots.** xterm.js's serializer never restored a screen exactly. Ours did, with [one small gap](../experiments/terminals/RESULTS.md#second-look-december-29) left to fix.
- **Pass text to xterm.js, not bytes.** Version 6.0.0 loses some characters when a chunk of bytes ends inside them.
- **Keep node-pty's files in a fixed place.** After the user moves the app, node-pty no longer finds its `spawn-helper` and cannot open new terminals. A copy outside the app should solve this and is not tested yet.

xterm.js also lets an app [handle its own control sequences](https://xtermjs.org/docs/guides/hooks/). That makes the [program status protocol](https://www.superlogical.com/rex/docs/build/program-status) usable, in which a program reports that it is working, blocked, done or failed. Claude Code [sends these reports](https://code.claude.com/docs/en/terminal-config#see-session-status-in-your-terminal) from version 2.1.295 with nothing to configure. They carry the session's status, and [session hooks](PROVIDER_INTEGRATIONS.md#what-a-native-claude-session-can-report) add which files it edited. The protocol is at revision 0.4 and dates from September 2026, so [E3](IMPLEMENTATION_PLAN.md#first-in-m1) has to qualify both.

### Staying alive · closed windows first, crashes second

| From | What survives | How |
|---|---|---|
| M1 | Closing every window | The app stays in the menu bar. Quitting names the running work and asks. After a quit or a crash, each session offers the provider's own resume. |
| M2 | An app crash, or replacing the app with a new build | The terminal helper runs detached and keeps Claude's terminals. This worked in the trial, with stand-ins for agents and unsigned builds. Codex's app-server runs detached on [its own Unix socket](https://developers.openai.com/codex/app-server). The next launch reconnects. |
| M6 | Nobody at the computer | The host module runs as a service |

Quitting always ends the work, after asking. That way nothing runs without a menu bar item to show it, except between a crash and the next launch.

E2 tests the M2 step for each agent on its own. If one half fails, that agent keeps the M1 behavior and nothing else changes. Five details need proof:

- The helper needs a JavaScript runtime. Two ways worked: Electron started as Node, which needs the `runAsNode` fuse, and an Electron without a window, which does not but takes 45 MB instead of 17. Paradox ships with the fuse off, so plan with the second and test it in a signed build.
- "Stop all" has to find programs that detached themselves. In the trial one kind stayed, a program that belongs to macOS. Finding it takes a private macOS call. Use that call or name what may stay.
- If a detached process first asks for a protected folder while an update is replacing the app, macOS refuses, and the refusal lasts. Orca [starts a private signed copy through `launchd`](https://github.com/stablyai/orca/blob/v1.4.323/docs/agents-md-refs/macos-daemon-tcc-attribution.md) for this reason.
- Codex documents no access check on its Unix socket. Put it in a folder only the user can open, never at Codex's default path, and refuse to connect if the folder's permissions are wrong.
- Nothing documents what Codex does with an ordinary approval when no client is connected. Until tested, treat a request from before the crash as expired.

macOS may also slow down an app that has no window. Electron can [ask the system not to suspend it](https://www.electronjs.org/docs/latest/api/power-save-blocker). Scenario A2 runs an agent for 30 minutes with every window closed.

### Transport · inside the app, then SSH, then WebSocket

The window and the host exchange typed messages over an Electron [message port](https://www.electronjs.org/docs/latest/tutorial/message-ports). Before M3 no socket accepts a Paradox command. The app opens one, for [reports from Claude Code's hooks](SECURITY.md#local-ipc-paired-devices-and-optional-accounts), which cannot start, approve or change anything. From M2 the two detached helpers have sockets of their own.

In M3 a second computer starts a small bridge command over SSH. It joins its standard streams to a private socket on the host and carries length-prefixed JSON. [Why a bridge instead of a forwarded socket](MULTI_DEVICE_SYNC.md#devices-pairing-and-revocation)

WebSockets arrive only with the browser client. The browser API [has no backpressure](https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API), so the stream contract needs a credit field. [OWASP guidance](https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html) adds an origin allowlist, authentication in the first message, no compression, and messages of about 64 KB or less. Reassess WebTransport, which does provide backpressure, when that client is scheduled.

### Execution boundary · worktrees for files, a VM for unattended work

The virtual machine matters from M4. Until then every agent is supervised, and none is sandboxed by Paradox.

| Level | What it separates | Use |
|---|---|---|
| Shared checkout | Nothing | Quick direct sessions, after showing existing writers |
| Git worktree | Working files. [Refs and repository config stay shared.](https://git-scm.com/docs/git-worktree) | Default for a plan, and for independent writers |
| Provider sandbox | Some writes and network access, by provider rules | Extra safety in supervised sessions. Codex [applies its sandbox to spawned commands](https://developers.openai.com/codex/concepts/sandboxing). Anthropic says Claude Code's Bash sandbox ["isn't a security boundary"](https://code.claude.com/docs/en/sandboxing) and points to a container or virtual machine. |
| Container | Namespaces on a shared kernel | Linux hosts later. Only trusted users should [control the Docker daemon](https://docs.docker.com/engine/security/), so no worker receives its socket. |
| Virtual machine | A separate kernel | First candidate for unattended work. Apple's [`container`](https://github.com/apple/container) gives each Linux container its own lightweight VM and targets Apple silicon on macOS 26 or later. |

Two consequences follow. A Linux guest cannot build macOS or iOS software, so those tasks stay supervised until a [macOS guest](https://developer.apple.com/documentation/virtualization) qualifies. And the agent needs to reach its model without a credential inside the VM. E11 tests two shapes.

- **Harness outside, commands inside.** Codex documents an experimental [`thread/environment/attach`](https://github.com/openai/codex/blob/f8cc658d4616a071489aa0d2d67a04b57cb20412/codex-rs/app-server/README.md) call that adds a prepared executor to a running thread.
- **Harness inside, credential outside.** Anthropic [recommends a proxy outside the boundary](https://code.claude.com/docs/en/agent-sdk/secure-deployment) that adds the key to requests. This fits the separately billed Claude API route. The Claude subscription terminal has no documented unattended equivalent.

### Extensions · built in first

Reviewed adapters ship in the app, and MCP servers stay configured in each provider's runtime. Third-party extensions wait for a stable version 1, then follow the [extension model](ARCHITECTURE.md#extension-model). Node's permission model cannot serve as the sandbox, because it [does not protect against malicious code](https://nodejs.org/api/permissions.html). Choose between an OS-restricted process and WebAssembly with a real extension in hand.

### Repository · one workspace

One pnpm workspace, one lockfile and four packages to begin with, as listed in the [architecture](ARCHITECTURE.md#proposed-source-tree). Add a build orchestrator only when a full check becomes slow enough to skip.

### Local or cloud · local until people use the remote path

Recurring cost starts at Apple's developer membership, [99 USD per year](https://developer.apple.com/programs/enroll/), for signing and notarization. It is needed before anyone else receives a build, so not before M3. M1 and M2 only need a stable signing identity on the owner's Mac, because macOS [cannot carry permissions from one ad hoc signed build to the next](https://developer.apple.com/documentation/technotes/tn3127-inside-code-signing-requirements). Standard GitHub-hosted runners are [free for public repositories](https://docs.github.com/en/billing/concepts/product-billing/github-actions). A relay, push gateway or hosted runner adds uptime, abuse handling and custody of user data. Each waits for evidence that people use awake-host access.

## Version policy

| Dependency | Floor and rule |
|---|---|
| Electron | Stay within the latest two majors, one inside the support window. Upgrade every cycle. |
| Node | Comes with Electron. CI runs the host module on the same major by itself. |
| SQLite | 3.51.3 or a patched backport. Check at startup and in CI. |
| Terminal owner, xterm.js, CodeMirror | Pin exact versions. Upgrade together with the terminal, editor and diff fixtures. |
| Copied source | Pin the upstream commit and list local changes, by the [rules for reused code](decisions/0002-build-or-fork.md#rules-for-reused-code). |
| Provider CLIs | User-installed. Record the version per session, and open the provider's own terminal interface outside the tested range. [Recheck the range every week.](IMPLEMENTATION_PLAN.md#working-rules) |

## Measured in experiments

All ran on the owner's Mac on December 26, 2026, in `experiments/`. Each page names its limits.

| Experiment | What it decided |
|---|---|
| [Terminals](../experiments/terminals/RESULTS.md), checked again December 29 | node-pty in a helper before Orca's Rust host. Only visible terminals are drawn. |
| [Diffs](../experiments/repos/diffs/RESULTS.md) | CodeMirror before Pierre |
| [Worktrees](../experiments/repos/worktrees/RESULTS.md) | Removing and recovering worktrees stays experimental. It deleted files that Git did not report. |
| [Notes](../experiments/notes/RESULTS.md) | `node:sqlite` in a worker is fast enough for 10,000 notes. [Search and saving rules](DATABASE.md#notes-files-and-database-together) |
| [Codex](../experiments/providers/RESULTS.md) and [Claude Code](../experiments/providers/claude/RESULTS.md) | Both routes work so far. Real work in Claude Code still needs a person. |

## Observed in small probes

One Apple M3 Max, macOS 26.6.2, Node 26.15.0, Git 2.55.0, December 25, 2026. These answer yes-or-no questions and order-of-magnitude ones. They are not product benchmarks. Electron brings an older Node, so M1 repeats the first three rows inside the app.

| Probe | Result | Used for |
|---|---|---|
| Features in `node:sqlite` | SQLite 3.55.0 with FTS5, trigram tokenizer, strict tables, partial indexes and a working online backup | Driver choice |
| Commit of three small rows, `synchronous=FULL` | Median 0.04 ms, p95 0.06 ms | Baseline |
| Same commit with `fullfsync` on | Median 4.0 ms, p95 5.0 ms | [Durability level and batching](DATABASE.md#ground-rules) |
| `git status` in a repository whose own config names an `fsmonitor` program and a clean filter | Both programs ran. With `core.fsmonitor=false` the filter still ran. | [Browsing an untrusted folder](SECURITY.md#trusted-direct-sessions-and-unattended-execution) |
| Same repository, read through separate Git metadata that borrows its objects and ignores its config | No program ran. The change was still visible. | Same |
| Capture dirty and untracked files as a tree in a separate object directory | User's objects, refs and index unchanged | [Snapshots](DATABASE.md#snapshots-and-evidence) |

## What would change this

| Result | Change |
|---|---|
| A part fails later than E18 | Use the fallback named beside it in [ADR 0002](decisions/0002-build-or-fork.md#what-to-reuse). |
| E18 shows memory far above the budget with every surface open | Compare a Tauri window with the same surfaces before the design is approved. |
| E2 fails for one agent | That agent ends with the app and offers its own resume. |
| The terminal helper crashes in daily use, or fails in a signed build | Orca's terminal host behind the same port, with our snapshots kept in the host module |
| `node:sqlite` breaks compatibility before it is stable | Switch the storage port to `better-sqlite3`. |
| Paradox has to run with nobody at the Mac | Start the host module as a service (M6). |
