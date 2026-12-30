# Implementation plan

**Proposed · December 25, 2026, revised December 26 after an [independent review](research/architecture-review.md).** A plan for later work. The design prototype and several experiments exist since December 26. The app's own code does not, and this document does not authorize it. Thresholds are proposals. The [roadmap](ROADMAP.md) holds each milestone's objective, exit, risk and complexity. This page holds the rules, experiments, technical choices, tasks, tests and parallel lanes.

[Working rules](#working-rules) · [Which rules apply when](#which-rules-apply-when) · [Experiments](#experiments) · [M0](#m0--design-and-sourcing) · [M1](#m1--first-slice) · [M2](#m2--daily-switch) · [M3](#m3--private-alpha) · [M4](#m4--public-beta) · [M5](#m5--version-1) · [M6](#m6--long-term)

## Working rules

1. **Contracts first.** Change schemas and their fixtures in a separate change, before any code that uses them.
2. **One task, one branch, one owner.** The owner's review time sets the pace. Start a second lane only when nothing is waiting for review, and never a third before M2 ends. Short experiments in throwaway folders do not count.
3. **Show it.** A task ends with behavior a person can see, or a test that fails without the change.
4. **Finished or absent.** A task that touches a screen ends with every state in the gallery and a comparison with the [approved prototype](DESIGN_PROTOTYPE.md#after-approval). There is no later pass that makes it beautiful. The [five flows left out of the prototype](DESIGN_PROTOTYPE.md#round-2--make-it-work) need the owner's approval before their first task starts.
5. **Break it in the same change.** Each task tests its main failure, not only its success.
6. **Live provider tests.** The owner signs in. The implementing agent then runs them through officially supported interfaces, within a written limit on turns. The owner types into Claude Code. Nothing uses an API key, usage credits or another paid route without the owner's approval. CI never makes a live call.
7. **Fix the document too.** If code and contract disagree, stop and decide which is wrong.
8. **Experiments are disposable.** Keep the question, fixture and result. Delete the code. The approved prototype's `ui` package is the one exception.
9. **Weigh each dependency.** Check its license, upkeep and install scripts before adding it. Follow the [rules for reused code](decisions/0002-build-or-fork.md#rules-for-reused-code).
10. **Read the risky parts.** The owner reviews every change to contracts, storage, security and provider adapters. An agent's report of success is not evidence.
11. **Keep up with the providers.** Once a week, compare the installed Codex and Claude Code versions with the tested range, run the recordings and the short live test, and move the range or open a task. Plan time for it. It never ends.

### What to give an implementing agent

- The goal in one sentence, with its requirement IDs.
- A link to the exact contract section it must satisfy, and to the approved screen if there is one.
- The files it may change and the files it may not.
- The test or visible behavior that proves the task is done, and the commands to run.
- Reasons to stop and ask: a contract change, a new dependency, a schema migration, a wider permission, a change to an approved screen, or anything that leaves the machine.
- What to return: a summary of the change, test output, screenshots of changed states and open risks.

## Which rules apply when

The contracts describe the whole product. Build only what the current milestone needs, and never add a table, message or setting because a later section mentions it.

| Document | M1 | M2 | Not before |
|---|---|---|---|
| [Architecture](ARCHITECTURE.md) | Boundaries, four packages, messages inside the app, lifecycle | Worktrees, reconnecting to agents | Across computers in M3, extensions in M6 |
| [Database](DATABASE.md) | Ground rules, both save methods, the tables its slice uses | The whole first-release schema | "Added later" |
| [Security](SECURITY.md) | Window sandbox, message checks, hook reports, Codex never trusts a folder silently | Untrusted folders, trust question, preview, backup gate | Pairing and revocation in M3, grants and isolation in M4 |
| [Providers](PROVIDER_INTEGRATIONS.md) | Codex and Claude Code | Same | Other agents and structured Claude chat in M4 |
| [Knowledge](MEMORY_SYSTEM.md) | One vault, live editor | Links, tags, search, history, the two ways to give notes to agents | Graph and timeline in M3, claims and retrieval in M4 |
| [Manager](ENGINEERING_MANAGER.md) | Nothing | The M2 column of its first table | Everything else in M4 |
| [Managed runtime](AGENT_ORCHESTRATION.md) | Nothing | Nothing | All of it in M4 |
| [Continuity](MULTI_DEVICE_SYNC.md) | Nothing | Nothing | Remote view in M3, notes in M5, tasks in M6 |
| [Performance](PERFORMANCE.md) | Measured and written down | A gate | |

## Experiments

Each one starts with the case most likely to fail and ends in a short written result.

| Experiment | State on December 29, 2026 |
|---|---|
| E18 | Terminals and diffs decided, [first memory numbers](PERFORMANCE.md#first-numbers) written down. Open: the license record for parts other than the terminal, and written update paths. |
| E2 | [Terminal half tried](../experiments/terminals/RESULTS.md) with stand-ins and unsigned builds. It passed kills, quits and new builds. Open: Codex's half, a signed build, folder access, logout, reboot, and one kind of program that "Stop all" misses. |
| E3 | [Start, trust question, hooks and end seen](../experiments/providers/claude/RESULTS.md). Real work needs the owner for about ten minutes. |
| E4 | [Passed](../experiments/providers/RESULTS.md) |
| E6 | [First trials](../experiments/notes/RESULTS.md) favor the atomic swap: 0 of 300 texts missed in each case, against 20 to 22% with a comparison and an ordinary rename. The 10,000 saves, moves and a missing vault are open. |
| E8 | Not started. It needs the real app. |
| E9 | [Generated edits passed](../experiments/notes/RESULTS.md), 1,000 files with no byte changed outside the edit, and typing at about 3 ms. Open: input methods, tables and notes with many links on screen. |
| Others | Not started |

### Before M1

| Experiment | Method | Pass | If it fails |
|---|---|---|---|
| **E18** Which parts can we reuse, and what do they cost in memory? | Build each [first choice](decisions/0002-build-or-fork.md#what-to-reuse) from a pinned version outside its home project and put them all in one Electron window: two terminals, a long conversation, a 1,000-file diff, an editor and a note. Record licenses down to indirect dependencies. | Each part works without the rest of its project, looks right in both themes and has a written update path. The window stays usable. The memory total is written down before the design is approved. | Use the fallback listed beside the part. If memory is far above 700 MB, build the same window in Tauri and compare. |

### First in M1

| Experiment | Method | Pass | If it fails |
|---|---|---|---|
| **E3** Is Claude Code good in an owned terminal? | The unmodified CLI on the owner's account. The owner tries resize, paste, input methods, full-screen mode, native approval, closing and reopening the window, and native resume. Start with a first message. Add [session hooks](PROVIDER_INTEGRATIONS.md#what-a-native-claude-session-can-report) beside the user's own, then stop the host while Claude works. Try a matching color theme. | Twenty reopened windows show the right screen. Every key arrives. Status and edited files are right in 20 runs, including one interrupted by the user, and a missing host never slows Claude. The user's own hooks still run and no settings file changes. The owner would use it daily. | Hooks fail: rely on the terminal's status report. The terminal fails: open Claude in the user's own terminal and keep the project and diff around it. |
| **E4** Can the Codex adapter be trusted? | A pinned app-server. Stream, deny a tool, interrupt, kill the adapter during a turn, resume the thread. Start in a folder that Codex does not trust yet. Ask for a plan in a read-only turn with an output schema. Recordings in CI, live runs on the owner's account. | The denied action never ran. The same thread returns with its history. No turn is sent twice. Codex records no trust by itself. Unknown events are kept and cause no crash. The plan matches the schema. | Run Codex's own terminal interface, like Claude's, and write plans by hand. |
| **E9** Does live Markdown keep the source? | Random edits in live mode to 1,000 varied files with frontmatter, tables, callouts, comments, emoji and several scripts. | Bytes outside each edit are unchanged. The selection survives a mode switch. Input to paint is at most 50 ms at p95. | Ship source with a side preview. |

### Inside M2

| Experiment | Method | Pass | If it fails |
|---|---|---|---|
| **E2** Can agents outlive the app? | The terminal helper and Codex's app-server, each running detached from a signed build. With an agent at work and an approval open, crash the app, replace it with a new build, log out, reboot. Launch 100 pairs of copies at once. | Both agents continue through a crash and a new build, and the next launch reconnects. The old approval is expired and nothing runs twice. Two copies never own one agent. Folder access still works and prompts name Paradox. New terminals open after the user has moved the app. Nothing remains after Stop all, or Paradox names what does. | The agent that failed ends with the app and offers its own resume. Nothing else changes. |
| **E5** What happens at a crash? | Kill the host at each [crash point](DATABASE.md#transactions-and-the-effect-outbox) for each repeat class, 20 seeded runs per pair on every change and 200 before a release. | No once-only action repeats. No committed decision is lost. Every unsettled case shows unknown. | Run one effect at a time until it passes. No managed work before then. |
| **E6** Can two editors share a file? | 10,000 simultaneous saves by both [save methods](DATABASE.md#notes-files-and-database-together) and a second program. For notes, try a plain rename and an atomic swap. Add delete, move and a missing vault. | Every text that either program wrote still exists as a file, a revision or a stored copy. | If only the swap passes, ship its native helper in M2. If neither passes, redesign before notes hold real work. |
| **E7** Do results expire correctly? | On the Daily fixture, pass a check, then edit, delete, rename, change a mode, lockfile, check or toolchain. Run a check that writes files. | No old result shows as current. A result names the ignored files it did not cover. Snapshot p95 is at most 1 s with 1,000 changed files. The user's repository is unchanged, and an agent can commit while a snapshot runs. | Only clean commits may carry a current result. |
| **E8** Does it fit the budget? | The real app on the Daily fixture, [measured as planned](PERFORMANCE.md#measurement-contract) at the end of M1 and of every M2 release. | Interaction budgets hold. Idle total is at most 700 MB of footprint and 3% of one core. | Replace or unload the slow part. Record what the budget would cost the product before changing it. |

### First in M3

| Experiment | Method | Pass | If it fails |
|---|---|---|---|
| **E10** Is SSH a workable first path? | A second Mac, the system SSH client and the bridge command. 1,000 reconnects with loss, delay and sleep. Measure how long a full reload takes on a slow connection. One technical person sets it up from written steps. | The [M3 continuity tests](MULTI_DEVICE_SYNC.md#evidence-before-each-release) pass. Setup finishes without help. | Slow reloads: add numbered changes. Hard setup: test a paired listener on the local network. |
| **E12** Drive mergetrain or build a runner? | Use [mergetrain](https://github.com/yongjip/mergetrain) through its JSON interface for scenario A7 and for a target branch that moves. Its release checks cover Linux, Windows and Intel Macs, so test it on Apple silicon. Compare with the smallest runner of our own. | Both cases behave correctly on the reference Mac. Results link to a snapshot and criteria. A new user accepts the setup, which needs Python. **A pass means adopt it.** | Build a runner for local candidates only. |

### First in M4

| Experiment | Method | Pass | If it fails |
|---|---|---|---|
| **E11** Is there a real boundary? | Apple's `container` on macOS 26, then a plain virtual machine. Try both [credential shapes](TECH_STACK.md#execution-boundary--worktrees-for-files-a-vm-for-unattended-work). Reach for sibling folders, the vault, home, the host socket, credentials and unapproved addresses. | Every attempt is refused. A stop is confirmed. No credential is readable inside. An ordinary install, build and test cycle takes at most twice as long as on the host. | All managed work stays supervised. |

### Later features

E13 and E14 run during M4. E15, E16 and E17 each run before the feature they judge is built.

| Experiment | Method | Pass | If it fails |
|---|---|---|---|
| **E13** Does suggested context help? | The [held-out retrieval study](MEMORY_SYSTEM.md#acceptance-study), then the same tasks with excerpts attached by hand. | No unauthorized or silently stale excerpt. Results improve, or cost falls with equal results. | Context stays manual. |
| **E14** Does the manager help? | The [24-task, three-condition comparison](research/coordination.md), with a written spending limit. | No loss of correctness, and a material gain in accepted results or intervention time. | Parallel work stays opt-in. |
| **E15** Do Windows and Linux hold? | Repeat E2, E3, E5 and the local workspace gate with each platform's terminal, process groups, credential store and installer. | The same thresholds, on each platform separately. | Label that platform a preview. |
| **E16** Do notes merge safely? | Three replicas, offline and outside edits, 10,000 random histories. | All converge, every text survives, no deleted note returns, every restriction holds. At most 5% of non-overlapping merges ask the user. | Try block-level merging, or keep sync out of version 1. |
| **E17** Can a task change hosts? | Kill either host at every [transfer step](MULTI_DEVICE_SYNC.md#execution-transfer). | At most one owner. All work is on a branch. The checkpoint holds no credential, approval or ignored file. | Export and import a checkpoint by hand. |

### Dropped

| Experiment | Why |
|---|---|
| **E1** Is customizing T3 or Orca enough? | Dropped on December 25, 2026. The owner decided to build Paradox whatever the answer. E18 replaces it with the question of which parts to reuse. |

## M0 · Design and sourcing

| | |
|---|---|
| **Technical choices** | The prototype is the first version of the real `ui` package. It runs on [mock data](DESIGN_PROTOTYPE.md#realistic-mock-data) behind the same typed client that the host will later answer. Component trials are separate throwaway folders. |
| **Tests** | The [approval questions](DESIGN_PROTOTYPE.md#approval) for the design. The pass column of E18 for parts. |
| **Parallel work** | Two lanes: design (02 to 04) and component trials (05). The owner keeps the log (01) meanwhile. |

| Task | Result | Needs | Covers |
|---|---|---|---|
| M0-01 | Log format and five working days of baseline, kept by the owner | | |
| M0-02 | Round 1. Two directions on the same five screens, with one live interaction | | |
| M0-03 | Round 2. The chosen direction as one prototype with [seven connected flows](DESIGN_PROTOTYPE.md#round-2--make-it-work) | 02 | |
| M0-04 | The owner's written approval, with tokens and pane anatomy frozen | 03, 05 | UX-1 |
| M0-05 | E18 results, a license record for each part and the memory number | | |
| M0-06 | ADR 0002 accepted or changed | 04, 05 | |

## M1 · First slice

The first implementation milestone. It puts the approved design into a real app and proves both providers in one real job.

**In**

- One repository the owner trusts, opened in place.
- One Claude Code terminal and one Codex conversation. Either can be the main pane.
- One diff, the uncommitted changes, with quick edits that never overwrite an agent's work.
- One vault with a live Markdown editor, and "Save to note" from a line in the diff, with a link that leads back.
- A menu bar item for work that goes on with every window closed. After a quit or a crash, each session offers its own resume.

**Out.** Agents that survive a crash, worktrees, several projects, Inbox, checks, preview, file tree, links between notes, search, plans, scheduled backup, updates. The approved prototype already shows where they go.

**Done** when the three scenarios pass, the experiments have written results, and the owner has used the packaged app for real work on three of five working days. Having to resume an agent after a quit does not count against it. Wanting another app for the work in this slice does.

| | |
|---|---|
| **Technical choices** | Pinned versions from the [version policy](TECH_STACK.md#version-policy). The host runs in the app, and CI also runs it under plain Node. The slice implements only the tables and messages it uses. Builds are signed with one stable local identity, so macOS keeps folder permissions from build to build. |
| **Tests** | E3, E4 and E9, then A2, A22 and A23 on a packaged build. Interaction budgets measured for the first time. |
| **Parallel work** | Three short trials (02, 03, 04) in any order. After M1-07, sessions (08, 09) and notes (11) can run apart. |

| Task | Result | Needs | Covers |
|---|---|---|---|
| M1-01 | Repository, CI with import rules, fixture generator, measuring harness and a signed app that opens an empty window | M0 | |
| M1-02 | E3, with a written result | 01 | |
| M1-03 | E4, with sanitized recordings for CI | 01 | |
| M1-04 | E9 | 01 | |
| M1-05 | The `ui` package from the approved prototype, with its state gallery | 01 | UX-2, UX-3 |
| M1-06 | The host: storage worker, first tables, versions, change notices, once-only effects, a copy before every migration. Work goes on with no window, the menu bar shows it, and quitting asks. | 01 | HO-1, HO-3 |
| M1-07 | The shell on live data: sidebar, main pane, companion, keyboard map and both themes | 05, 06 | UX-3 |
| M1-08 | Claude Code in a pane, with status, edited files, the same screen after reopening, and native resume | 02, 07 | WS-3, PR-2, PR-8 |
| M1-09 | Codex conversation with streaming, approval, stop and resume | 03, 07 | Part of PR-1 and WS-2 |
| M1-10 | Uncommitted diff with quick edit | 07 | Part of WS-4 and WS-13 |
| M1-11 | Vault folder, live and source editor, and a note linked to a line in a diff | 04, 10 | KN-3, part of KN-7 |
| M1-13 | First plan page: a goal, the manager's questions, and tasks from one read-only Codex turn. Nothing starts from it. | 09 | Part of IN-2 |
| M1-12 | A2, A22, A23, measured budgets and the owner's five days. ADR 0001 accepted or replaced. | 08 to 11, 13 | UX-2 |

## M2 · Daily switch

| | |
|---|---|
| **Technical choices** | The [recommended stack](TECH_STACK.md#recommendation), as amended by M1. Hooks and status reports are hints and never approvals. The browser is a separate view with its own session and no bridge. An untrusted repository is read through separate Git metadata that borrows its objects and ignores its config, with submodules skipped. Turning off `fsmonitor` is [not enough](TECH_STACK.md#observed-in-small-probes). A plan is a document with records behind it, and it never starts anything by itself. |
| **Tests** | [Deterministic suites](TESTING.md#evidence-levels-and-release-gates) on every change. All M1 and M2 scenarios on a packaged build. Live runs for Codex and Claude. The local workspace, native terminal and backup [gates](SECURITY.md#operational-gates-and-incident-handling). |
| **Parallel work** | One main lane in the order below. Notes (10, 11) need only the vault from M1, so they are the best second lane. |

**Three releases, each used for real work before the next begins.** Every one leaves a complete app.

| Release | Tasks | The owner can |
|---|---|---|
| **1 · Run and review** | 01 to 09, 17, 22 | Move Codex and Claude Code work here: many projects, Inbox, diffs, checks, editor, preview |
| **2 · Remember** | 10 to 13, 18 | Move notes here, and connect them with the work |
| **3 · Plan** | 14 to 16, 23 | Turn a goal into tracked tasks |
| **Then harden** | 20, 21 | Pass every gate and live in it for ten working days |

```mermaid
flowchart LR
  m1["M1<br/>First slice"] --> run["Run and review<br/>projects, worktrees, Inbox,<br/>diffs, checks, editor, preview"]
  run --> remember["Remember<br/>safe saves, links, search,<br/>evidence in notes, backup"]
  remember --> plan["Plan<br/>goal, tasks, evidence,<br/>second opinion"]
  plan --> harden["Harden<br/>gates and<br/>ten-day trial"]
  m1 -.->|second lane, if review allows| remember
```

| Task | Result | Needs | Covers |
|---|---|---|---|
| M2-01 | Several projects. Add a folder, read its Git state without running anything, and answer the trust question before the first agent. | M1 | WS-1, SE-4, SE-8 |
| M2-02 | Worktrees that are ready to use, with ownership and refusal of unsafe cleanup | 01 | WS-7, WS-17 |
| M2-03 | E5, then once-only effects that hold at every crash point | M1 | HO-2, PR-1 |
| M2-04 | Inbox and local notifications for both agents | 01 | WS-6, CO-1 |
| M2-05 | E7, then snapshots and four diff scopes | 02 | WS-4 |
| M2-06 | Line comments sent as one message, and open in your own editor | 05 | WS-8, WS-9 |
| M2-07 | File tree, quick open and editor tabs with conflict protection | M1 | WS-13, WS-16 |
| M2-08 | Browser for local sites, web pages, Markdown, images and HTML, with pointing | M1 | WS-14, WS-18 |
| M2-09 | Named checks that expire with the next change, and how evidence looks everywhere | 05 | WS-10, UX-4 |
| M2-10 | E6, then both save methods in full, revisions and conflict view | M1 | KN-1, KN-2, KN-6 |
| M2-11 | Folders, links, backlinks, tags, rename preview and text index | 10 | KN-4, KN-5 |
| M2-12 | Save evidence to a note. Give an agent an excerpt with a preview and a record, or a project's notes folder. | 09, 11 | KN-7, KN-8, KN-16, SE-5 |
| M2-13 | One palette across sessions, files, notes and commands | 07, 11 | WS-1, KN-5 |
| M2-14 | Plan page. Write a goal, tasks, criteria and checks, or let Codex draft them. | 01 | IN-1, IN-2 |
| M2-15 | Start a task with Codex or Claude Code in the plan's worktree | 02, 03, 14 | IN-11 |
| M2-16 | Live state, changes, checks and missing evidence for every task | 09, 15 | IN-12, UX-4 |
| M2-17 | Full Codex sessions, drafts, remembered layouts and keep awake | 03, 04 | WS-2, WS-5 |
| M2-18 | Scheduled backup, verification, restore and read-only open | 10 | HO-4, HO-5 |
| M2-20 | Secret, hostile-folder, billing-route, budget, accessibility and design gates | All above, 22, 23 | SE-1, SE-2, SE-3, SE-4, SE-8, PR-3, PR-4, QU-1, QU-2 |
| M2-21 | The switch trial | 20 | |
| M2-22 | E2, then agents that outlive a crash and a new build | 03 | HO-7 |
| M2-23 | A second opinion on each criterion | 16 | IN-13 |

## M3 · Private alpha

| | |
|---|---|
| **Technical choices** | Per-device keys over an SSH bridge, with no network listener, for the owner's own trusted computers only. The remote client uses the same views as the local one, so all three spaces come with it. E12 decides who runs combined checks. |
| **Tests** | A7, A8 and A17. The remote pairing gate. A clean install and update on a Mac that has never run Paradox. |
| **Parallel work** | Three lanes: remote (03, 04), review and plans (05 to 07), notes and export (08, 09). M3-02 comes first because the others need a signed build to test. |

| Task | Result | Needs | Covers |
|---|---|---|---|
| M3-01 | E10 and E12 results and the decisions they settle | M2 | |
| M3-02 | Signed, notarized builds with verified updates that wait for running work | M2 | SE-7 |
| M3-03 | Device keys, pairing, scopes and revocation | 01, 02 | SE-6, CO-2 |
| M3-04 | SSH bridge for all three spaces, reconnect, honest host state and drafts | 03 | CO-2, CO-3, CO-4 |
| M3-05 | Combined candidate with checks, from a plan or from chosen branches | 01 | WS-11 |
| M3-06 | Editable handoff between providers | M2 | WS-12 |
| M3-07 | Commit, push and pull request with a destination preview | M2 | WS-15 |
| M3-08 | Import dry run, local graph and note timeline | M2 | KN-9, KN-10 |
| M3-09 | Export of notes, transcripts and patches | M2 | HO-6 |
| M3-10 | Install guide, known limits, security contact, diary form, and a diagnostic report the user reads before sharing | 02 | |
| M3-11 | A browser for agents, without the user's sign-ins, whose pictures the user sees. Only if [Q35](OPEN_QUESTIONS.md#for-the-owner) says yes. | M2 | WS-19 |

## M4 · Public beta

| | |
|---|---|
| **Technical choices** | The scheduler follows the [runtime contract](AGENT_ORCHESTRATION.md) and stays deterministic given its recorded inputs. Two workers at most. The checker runs apart from every worker. ACP profiles share one host and never share qualification. |
| **Tests** | A16. Every row of the [fault table](TESTING.md#scheduler-security-and-fault-injection). Twenty planted bad candidates. The unattended worker and integration gates. |
| **Parallel work** | Manager (02 to 07) and knowledge (10 to 12) are separate lanes. E11 runs first, because its result shapes the manager. |

| Task | Result | Needs | Covers |
|---|---|---|---|
| M4-01 | E11 result, and the passing profile packaged as a runner | M3 | IN-4 |
| M4-02 | Graph validation and cost range on the existing plan page | M3 | IN-3 |
| M4-03 | Grants, budgets and reservations | 02 | IN-3 |
| M4-04 | Scheduler with claims, fences, leases and recovery | 03 | IN-3, IN-7 |
| M4-05 | Separate checker and review package | 01, 04 | IN-5, IN-8 |
| M4-06 | Integration decision that rechecks the target | 05 | IN-6 |
| M4-07 | Manager views for running work, blockers and spending | 04 | IN-7, IN-8, IN-9 |
| M4-08 | ACP host with an OpenCode profile | M3 | PR-6 |
| M4-09 | Structured Claude chat, if a supported route exists and the owner approves its billing | M3 | PR-5 |
| M4-10 | Claims, sources and sharing rules | M3 | KN-12 |
| M4-11 | Suggested excerpts, then E13 | 10 | KN-13 |
| M4-12 | Canvas with an outline view | M3 | KN-11 |
| M4-13 | E14 on the owner's accounts, inside a written limit | 06, 07 | IN-9 |
| M4-14 | Public repository, license, security contact, compatibility table and outside review | 01 to 06 | QU-4 |

## M5 · Version 1

Plan this in detail at M4's exit. The tasks below fix the order.

| | |
|---|---|
| **Technical choices** | Per-platform host adapters behind the existing ports. WebSocket for the browser only. Note replication from [change records](MULTI_DEVICE_SYNC.md#change-records), never from the database file. |
| **Tests** | An upgrade from every public beta. E15 on each platform. A18. A four-hour [stress run](PERFORMANCE.md#stress-contention-and-longevity) per platform. |
| **Parallel work** | After M5-01, platforms (02, 03), sync (04) and browser (05) can proceed apart. |

| Task | Result | Needs | Covers |
|---|---|---|---|
| M5-01 | Frozen vault, export and protocol versions with upgrade tests | M4 | HO-5, HO-6 |
| M5-02 | Windows host and installer, through E15 | 01 | QU-3 |
| M5-03 | Linux host and packages, through E15 | 01 | QU-3 |
| M5-04 | E16, then note replication | 01 | CO-5 |
| M5-05 | Browser client for reading and approving, with limited device keys | 01 | CO-6 |
| M5-06 | Automatic context, only if E13 passed | M4 | KN-14 |
| M5-07 | Optional local semantic search | M4 | KN-15 |
| M5-08 | One local model through a qualified harness | M4 | PR-7 |
| M5-09 | Published support, upgrade and security update policy | 01 | |

## M6 · Long term

Each item needs its own go decision. None depends on all the others.

| | |
|---|---|
| **Technical choices** | Transfer uses Git bundles and separate branches. The host module runs as a service on an always-on computer. A relay carries records it cannot read, after an outside design review. |
| **Tests** | A19 for transfer. A denial suite and a recovery drill for anything operated. |
| **Parallel work** | Every item is independent except team spaces, which need accounts. |

| Task | Result | Needs | Covers |
|---|---|---|---|
| M6-01 | E17, then checkpoint transfer | M5 | CO-7 |
| M6-02 | An always-on host the owner runs | M5 | |
| M6-03 | Encrypted relay, optional account and push | M5 | CO-8 |
| M6-04 | Trusted unattended projects, with their own experiment | M5 | IN-10 |
| M6-05 | Outside extensions in a constrained process | M5 | |
| M6-06 | Team spaces with their own permissions | 03 | |

Several tasks changed on December 26, 2026, after the review, and M2-19 became part of M3-02. No task had started.
