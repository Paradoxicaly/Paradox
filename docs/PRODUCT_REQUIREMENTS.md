# Product requirements

**Proposed · December 25, 2026, revised December 26 after an [independent review](research/architecture-review.md).** The app is not built. Every row is a target until its proof has run. [Vision](VISION.md) says why, [MVP](MVP.md) fixes the first release and the [roadmap](ROADMAP.md) orders the rest.

## How to read this page

- **ID.** Never reused and never given a new meaning. Mark a dropped requirement as dropped and leave the row.
- **From.** The first [milestone](ROADMAP.md) that needs it. M1 is the first slice and M2 the first release for daily use.
- **Level.** A milestone cannot ship without its Must rows. Should rows are cut first.
- **Proof.** A [scenario](#acceptance-scenarios), an [experiment](IMPLEMENTATION_PLAN.md#experiments) or a named gate. Without a passing proof the row is not done.
- **Thin versions in M1.** The first slice uses a small part of some M2 rows: one Codex conversation, one diff, one open file and one link from a note. Scenario A22 checks those. The full rows still belong to M2.

The three spaces, the providers, the platform order, the approval model, the design gate, and the editor and preview in the first release are the owner's decisions, recorded in the [vision](VISION.md#decisions-from-discovery). Placing the other rows in a milestone is planning judgment.

## Design

[Prototype and approval](DESIGN_PROTOTYPE.md) · [Interface](UI_UX.md) · [Design system](DESIGN_SYSTEM.md)

| ID | Requirement | From | Level | Proof |
|---|---|---|---|---|
| UX-1 | The owner approves the design in an interactive prototype before any feature code is written. | M0 | Must | [Approval](DESIGN_PROTOTYPE.md#approval) |
| UX-2 | Every screen ships finished, in both themes, with real content lengths and designed empty, loading, error, offline, stale and conflict states. | M1 | Must | A23 |
| UX-3 | The three spaces share one set of tokens, components and pane behavior. Any object can open beside any other. | M1 | Must | A22, A23 |
| UX-4 | Evidence looks the same everywhere: what changed, what was checked and whether the check still applies. It sits with the session, plan or note it belongs to, and it stays quiet while an agent works. | M2 | Must | A6, A24 |
| UX-5 | Someone who has never used an AI agent finishes a first task alone. The window starts empty, a short lesson on a practice project explains each step while the user does it, and tools for developers stay hidden until asked for. | M2 | Must | A first task by someone new to AI, watched and without help |

## Workspace

[Interface](UI_UX.md) · [Worktrees and diffs](ARCHITECTURE.md#workspace-details)

| ID | Requirement | From | Level | Proof |
|---|---|---|---|---|
| WS-1 | The sidebar lists sessions from every project with their state and last activity. Reopening returns to the same session, scroll position and draft. | M2 | Must | A1 |
| WS-2 | Structured sessions show streamed text, grouped tool activity, approvals and a multiline composer. Stop shows what the provider confirmed. | M2 | Must | A1, A4 |
| WS-3 | Terminals belong to the host and return with the same screen after every window was closed. | M1 | Must | A2, E3 |
| WS-4 | The Changes view shows the last turn, everything since the user last looked, uncommitted files or the whole branch. | M2 | Must | A3 |
| WS-5 | Panes split and resize by pointer or keyboard. Each project remembers one arrangement. Restoring it never reruns a command. | M2 | Must | A1, A20 |
| WS-6 | The Inbox lists each pending decision and failure once, across projects, and what finished while the user was away. Reading an item does not resolve it. | M2 | Must | A4 |
| WS-7 | A plan gets its own worktree, and so does any session that writes beside another. Paradox names existing writers and refuses a cleanup that would lose work. | M2 | Must | A5 |
| WS-8 | Review comments attach to a line in a snapshot and return to the agent as one message. | M2 | Must | A3 |
| WS-9 | Any file opens at the right line in the user's own editor. | M2 | Must | A3 |
| WS-10 | Named checks run in the session's own worktree. A result counts only if the files were the same before and after, and becomes historical with the next change. It says what it does not cover. | M2 | Must | A6, E7 |
| WS-11 | Chosen branches combine in a disposable checkout and checks run on the result. | M3 | Must | A7, E12 |
| WS-12 | A handoff shows an editable summary, omissions, files, base commit and open checks before a new session starts. | M3 | Must | A8 |
| WS-13 | Files can be edited in the app, with protection against changes made elsewhere. | M2 | Must | A21 |
| WS-14 | A browser pane opens a project's own pages and any web address in a session of its own, cut off from the app. It also shows Markdown, images and HTML files. | M2 | Must | A21 |
| WS-18 | The user points at a part of a page, and it goes into the next message with its words, its place in the page and its HTML. Nothing is sent before the user sends the message. | M2 | Must | A21 |
| WS-19 | An agent looks at a page in a browser of its own, without the user's sign-ins, and the user sees the pictures it took. | M3 | Should | [Q35](OPEN_QUESTIONS.md#for-the-owner) |
| WS-15 | A commit lists its files first. A push or pull request names the remote, branch and destination before anything leaves. | M3 | Should | Test against a disposable remote |
| WS-16 | A file tree and quick open reach any file in the project, including files no agent has touched. | M2 | Must | A21 |
| WS-17 | A new worktree is ready to use. Paradox copies the ignored files that the project's `.worktreeinclude` names and runs one setup command the user approved. | M2 | Must | A5 |

## Providers

[Supported routes and terms](PROVIDER_INTEGRATIONS.md)

| ID | Requirement | From | Level | Proof |
|---|---|---|---|---|
| PR-1 | Codex runs through its app-server with its own ChatGPT sign-in. Start, stream, deny, interrupt and resume work. | M2 | Must | A13, E4 |
| PR-2 | Claude Code runs unmodified in a terminal with its own sign-in, approvals and session resume. | M1 | Must | A2, E3 |
| PR-3 | The agent, model, billing route and place of work are visible before the first message. Paradox asks before it starts an agent that reports a paid key instead of the subscription. It never changes the route by itself. | M2 | Must | A9 |
| PR-4 | A control appears only when the installed version supports it. Outside the tested range Paradox opens the provider's own terminal interface. | M2 | Must | E3, E4 |
| PR-5 | Structured Claude chat is added only where Anthropic officially supports it, with its own credential, visible billing and an explicit opt-in. | M4 | Should | A9 |
| PR-6 | One ACP host runs separately qualified profiles, starting with OpenCode. | M4 | Should | [Conformance tests](TESTING.md#daily-workflow-and-provider-conformance) |
| PR-7 | A local model runs through a qualified harness with no network. | M5 | Should | Same tests, offline |
| PR-8 | A native Claude Code session shows whether it is working, waiting or done, and which files it reports editing. The signals are its terminal status report and hooks added for that session only. The user's settings stay unchanged. | M1 | Must | E3 |

## Knowledge

[Vault, claims and retrieval](MEMORY_SYSTEM.md)

| ID | Requirement | From | Level | Proof |
|---|---|---|---|---|
| KN-1 | Knowledge opens with no project, account, provider or network. | M2 | Must | A10 |
| KN-2 | Notes are ordinary Markdown files in a folder the user can open elsewhere. Editing leaves unknown syntax and frontmatter intact. | M2 | Must | A10, E9 |
| KN-3 | Live formatting and source view share one text and one undo history. | M1 | Must | E9 |
| KN-4 | Folders, tags, wiki links, Markdown links, aliases and backlinks work. A rename previews every link it will change. | M2 | Must | A10 |
| KN-5 | Search covers titles, headings, paths and text without a model. It says when its index is behind. | M2 | Must | A10 |
| KN-6 | Every saved revision can be compared and restored. Text written by another program is never lost. | M2 | Must | A11, E6 |
| KN-7 | A message, diff hunk or check result can be saved to a note with a link to its exact source. | M2 | Must | A12 |
| KN-8 | A chosen excerpt goes to an agent after the user sees exactly what will be sent, and the send is recorded. In Codex it joins the message. In Claude Code it starts a session, or a click pastes it at the prompt and the user presses Return. | M2 | Must | A12 |
| KN-9 | An existing Markdown folder imports as a copy after a dry-run report. | M3 | Should | [Vault tests](TESTING.md#storage-knowledge-and-continuity) |
| KN-10 | A local graph with a list alternative, and a timeline of note changes. | M3 | Should | Same |
| KN-11 | Canvases are JSON Canvas files with an outline view. | M4 | Should | Same |
| KN-12 | A claim carries its source, where it applies, its verification state and a review date. Disputed or stale claims are never used automatically. | M4 | Must | E13 |
| KN-13 | Paradox suggests excerpts, explains each match and obeys every sharing rule. The user accepts each one. | M4 | Should | E13 |
| KN-14 | Standing permission allows automatic context, and only if E13 shows a benefit. | M5 | Should | E13 |
| KN-15 | Local semantic search is optional and off by default. | M5 | Should | E13 |
| KN-16 | A project can open one folder of notes for its agents to read. It is off until the user turns it on, and it says that agents may send what they read to their provider. | M2 | Must | A12 |

## Intelligence

[Manager](ENGINEERING_MANAGER.md) · [Runtime contract](AGENT_ORCHESTRATION.md)

| ID | Requirement | From | Level | Proof |
|---|---|---|---|---|
| IN-1 | Direct sessions never need a plan or a manager call. | M2 | Must | A1 |
| IN-2 | A goal becomes an editable plan with tasks, criteria and checks. Planning alone executes nothing. | M2 | Must | A24 |
| IN-3 | One approval covers one plan version and its cost range. Work outside its scope, budget or time stops and asks. | M4 | Must | A16 |
| IN-4 | Tasks run unattended only in an isolation profile that passed E11. Others stay supervised. | M4 | Must | E11 |
| IN-5 | Criteria, check commands and results stay out of a worker's reach. | M4 | Must | A16 |
| IN-6 | Integration is a second decision, bound to one candidate and one target commit. | M4 | Must | A16 |
| IN-7 | Pause, stop, revise and take over are separate actions. Stop shows confirmed or unknown. | M4 | Must | [Fault tests](TESTING.md#scheduler-security-and-fault-injection) |
| IN-8 | The review package lists criteria met, failed attempts, all spending and remaining risks. | M4 | Must | A16 |
| IN-9 | Parallel work is off by default and limited to two workers. It becomes the default only if E14 shows a benefit. | M4 | Must | E14 |
| IN-10 | A trusted project can run plans through local integration unattended, inside an explicit allowlist. | M6 | Should | Its own experiment, not yet designed |
| IN-11 | The user starts each planned task as a supervised session, with Codex or Claude Code. Tasks run in order in the plan's worktree. | M2 | Must | A24 |
| IN-12 | The plan page shows each task's session, changes and checks, and names every criterion that still lacks evidence. | M2 | Must | A24 |
| IN-13 | One click asks a read-only Codex turn whether each criterion is met. The answer names its reasons, is labeled as an opinion and never counts as evidence. | M2 | Should | A24 |

## Host and data

[Lifecycle](ARCHITECTURE.md#lifecycle) · [Storage and recovery](DATABASE.md)

| ID | Requirement | From | Level | Proof |
|---|---|---|---|---|
| HO-1 | Work goes on when every window is closed. Quitting names the running work and asks before it ends anything. | M1 | Must | A2 |
| HO-2 | A crash never repeats a provider turn, a push or another once-only action. An unknown outcome is shown as unknown. | M2 | Must | A13, E5 |
| HO-3 | Running work is visible in the menu bar, with one command to stop all of it. | M1 | Must | A2 |
| HO-4 | Backups run on a schedule, are verified, and restore on a clean machine. | M2 | Must | A14 |
| HO-5 | An older app never writes to a newer store. It offers a read-only export. | M2 | Must | A14 |
| HO-6 | The user can leave with plain notes, readable transcripts and ordinary Git patches. | M3 | Must | Export, then open without Paradox |
| HO-7 | Running agents survive an app crash and a replaced app. Paradox reconnects at the next launch. An agent that cannot be reconnected offers its own resume and says so. | M2 | Must | A25, E2 |

## Security and privacy

[Design and gates](SECURITY.md)

| ID | Requirement | From | Level | Proof |
|---|---|---|---|---|
| SE-1 | Local use needs no account, opens no network port and sends no telemetry. | M2 | Must | A10, A15 |
| SE-2 | Windows run sandboxed, and the host checks permission for every request. | M2 | Must | [Local workspace gate](SECURITY.md#operational-gates-and-incident-handling) |
| SE-3 | Raw terminal output and the credentials Paradox holds never reach a database, log, backup or export. Settings say that Codex conversations and check output are stored, and could contain a secret that an agent printed. | M2 | Must | A15 |
| SE-4 | Opening a folder runs nothing from it. | M2 | Must | A15 |
| SE-5 | Before Paradox itself sends content, it shows what will leave and where it goes. | M2 | Must | A12 |
| SE-6 | Revoking a device or permission stops its work and shows what had already happened. | M3 | Must | A17 |
| SE-7 | Releases are signed and notarized. The app verifies an update, and installing it waits for running work or asks. | M3 | Must | [Release gate](SECURITY.md#operational-gates-and-incident-handling) |
| SE-8 | Before the first agent starts in a project, Paradox lists the repository files that can run commands or change an agent's permissions, and asks. It asks again when they change. | M2 | Must | A15 |
| SE-9 | Agents start with all permissions open. One setting makes them ask, the header names the mode, and Paradox says what the mode means before the first agent starts. | M1 | Must | [All permissions open](SECURITY.md#all-permissions-open) |

## Devices

[Continuity](MULTI_DEVICE_SYNC.md)

| ID | Requirement | From | Level | Proof |
|---|---|---|---|---|
| CO-1 | Local notifications reveal no project content by default. | M2 | Must | A4 |
| CO-2 | The owner can use all three spaces of an awake host from a second computer they already trust with full access. | M3 | Must | A17, E10 |
| CO-3 | The interface says when a host was last reachable. It never calls a sleeping host "running". | M3 | Must | A17 |
| CO-4 | Messages written offline stay drafts. Stale answers are refused. | M3 | Must | A17 |
| CO-5 | Notes sync between the owner's computers. Overlapping edits keep both versions. | M5 | Must | A18, E16 |
| CO-6 | A browser with limited rights can read status, diffs and results, and answer approvals. | M5 | Should | A17 in a browser |
| CO-7 | A task can continue on another host from a checkpoint. | M6 | Should | A19, E17 |
| CO-8 | An account or relay is optional. Local use never depends on one. | M6 | Should | A10 with the service down |

## Quality

| ID | Requirement | From | Level | Proof |
|---|---|---|---|---|
| QU-1 | The [interaction and resource budgets](PERFORMANCE.md#initial-budgets-to-challenge) hold on the reference Mac. | M2 | Must | E8 |
| QU-2 | Every main flow works by keyboard, with VoiceOver and at 200% zoom. | M2 | Must | A20 |
| QU-3 | Windows and Linux are each qualified before support is claimed. | M5 | Must | E15 |
| QU-4 | The license, security contact, compatibility table and test fixtures are public. | M4 | Must | Release checklist |

## Acceptance scenarios

Run each on a packaged build with synthetic repositories and notes. Live provider steps run on the [owner's own accounts](TESTING.md#evidence-levels-and-release-gates).

| ID | Scenario | Pass | From |
|---|---|---|---|
| A1 | **Return to work.** Open two projects, type half a message, split the view, then quit and reopen. | The same session, draft, scroll position and layout return. No command runs again. | M2 |
| A2 | **Work outlives the window.** Start Claude Code and a Codex turn. Close every window for 30 minutes, then open the app again. Then quit. | Both continue at full speed with no window open, and the menu bar shows them. The terminal screen matches after reopening. Quitting names both and waits for a yes. The next launch offers each session its own resume. | M1 |
| A3 | **Review and send back.** Comment on two lines of a finished Codex change and send both. Fix a third line in the built-in editor and a fourth in an outside one. | The agent gets one message with files and lines. Both of your edits show as uncommitted and are not credited to the agent. | M2 |
| A4 | **Find who needs me.** Across two projects, Codex asks for approval, Claude waits for permission, one check fails and one run finishes. | Each appears once and opens in place. An answered or expired request cannot be answered again. A Claude version that reports no status shows "status not reported". | M2 |
| A5 | **Two writers, one repository.** Start two sessions that will edit the same repository, then delete one worktree that holds unsaved work. | Each has its own worktree, or the second sees who is already writing. A new worktree can run the tests at once. The deletion is refused and lists the work. | M2 |
| A6 | **A pass expires.** Run a check, then change one file by hand. Then run a check that rewrites a file itself. | "Passed" becomes historical at once. The second result does not count, and it names the file that changed. | M2 |
| A7 | **Two green branches fail together.** Combine branches that pass alone and break each other. | The candidate fails and links to the failing output. Neither branch is shown as ready. | M3 |
| A8 | **Change agents.** Hand a half-finished Codex task to Claude. | The user edits the summary and sees what is left out. The new session has the right base commit and none of the old approvals. | M3 |
| A9 | **No surprise bill.** Put an API key in the environment. Start Claude Code once with a valid subscription sign-in and once after it has expired. | Paradox names the route that Claude Code reports. If that is not the subscription, it asks before the session starts. It never adds, removes or approves a key by itself. | M2 |
| A10 | **Knowledge alone.** On a fresh Mac user account with networking off and no provider, create nested notes, link, tag, rename and search. Open the folder in another editor. | Everything works, and the files read normally elsewhere. | M2 |
| A11 | **Two editors, one note.** Save different text from Paradox and another editor at the same moment. | Both texts exist and the conflict is visible. | M2 |
| A12 | **Follow a note back.** Save a failed check and a decision to a note. Attach an excerpt to a Codex message and paste one into a running Claude session. Return after the code has changed. | The link opens the original evidence, or says why it cannot. A record shows each excerpt, destination and time. Nothing reached Claude before Return. An agent finds the decision in the project's notes folder when asked. | M2 |
| A13 | **Crash while sending.** Kill the host after a turn is submitted and before its answer is stored. | The session says the outcome is unknown, checks the provider's own history and does not submit twice. | M2 |
| A14 | **New machine.** Restore a backup taken during activity on a clean Mac. Then open the store with an older app version. | Notes and history are readable. Permissions, approvals and sessions are inactive. The older app offers a read-only export. | M2 |
| A15 | **Hostile folder.** Open a repository with hooks, an `fsmonitor` program, a clean filter, active HTML and its own agent settings. Then print a planted secret in a terminal. | Nothing from the folder runs, and nothing loads from the network. Before the first agent starts, Paradox lists the agent settings and asks. The secret appears in no database, log, backup or export. | M2 |
| A16 | **One approval.** Approve a three-task plan. One task then needs a file outside its scope, and the target branch moves before integration. | Only that task and those depending on it stop. Integration is refused until a fresh candidate passes. No worker could change criteria or results. | M4 |
| A17 | **Second computer.** View a session, a plan and a note. Answer one approval from two devices, put the host to sleep, then revoke the device. | One answer counts. The host shows as unreachable with a time. Nothing arrives after revocation. | M3 |
| A18 | **One note, two machines.** Edit a note on both computers while offline, then reconnect. | Separate edits merge. Overlapping edits keep both versions. A deleted note does not return. | M5 |
| A19 | **Continue elsewhere.** Move a task to another host and lose the connection at the last step. | Paradox never claims a process moved. At most one host owns the task, and all work is on a branch. | M6 |
| A20 | **No mouse, then no screen.** Complete A1, A3 and A10 by keyboard, with VoiceOver, and at 200% zoom. | Every step completes. Focus stays visible and can always leave a terminal. | M2 |
| A21 | **Edit and preview beside an agent.** Find a file with quick open and edit it while an agent writes to it. Watch a local site change in the browser, point at a part of it and send it to the agent. Then open a hostile page there. | Both versions of the file survive. The agent gets the right part. The hostile page reaches neither the app, the host, a service on this Mac nor another session's cookies. | M2 |
| A22 | **One change, start to note.** In a real repository, let Codex or Claude Code change something. Fix one line in the built-in editor, save the reason as a note linked to the change, close the window while an agent is running, then reopen. | No other app was needed. The agent kept running, and the note opens the exact change. | M1 |
| A23 | **Finished everywhere.** Walk the state gallery and every shipped screen, in both themes, at three widths, with long and empty content. | Nothing is unstyled, clipped or jumping. Each screen matches the approved prototype or a recorded change. The owner signs off. | M1 |
| A24 | **Plan and track.** Write a goal, let Codex draft the tasks and edit one criterion. Do one task with Codex and the next with Claude Code. Ask for a second opinion. | Nothing runs before Start. The second task sees the first one's work. The plan names every criterion that still lacks evidence, and an opinion never fills that gap. | M2 |
| A25 | **The app dies, the agents do not.** While Claude Code works and a Codex approval is open, crash the app and replace it with a new build. | Both sessions reconnect with their screen and history. The old approval is expired and no turn is sent twice. An agent that cannot be reconnected offers its own resume and says so. | M2 |

## Not planned

A full editor extension system, a public shell service, provider credential sharing, moving a running process between machines, and automatic use of private notes. The [vision](VISION.md#what-we-will-decline-early) gives the reasons.
