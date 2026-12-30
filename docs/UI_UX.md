# Paradox: interface and interaction proposal

**Proposed · December 25, 2026, revised December 26 after an [independent review](research/architecture-review.md).** No screen here exists yet. The owner approves the design in a [working prototype](DESIGN_PROTOTYPE.md) before any feature code is written. Color, type and components are in the [design system](DESIGN_SYSTEM.md). Observations about other products are in the [visual reference study](research/visual-references.md).

[The window](#one-window-a-sidebar-and-a-pair) · [Proof](#proof-you-can-see) · [Inbox](#inbox) · [Sessions](#agent-sessions) · [Plans](#plans) · [Review](#review-files-and-git) · [Knowledge](#knowledge) · [Search](#search-and-commands) · [First run](#first-run) · [Accessibility](#accessibility-and-acceptance) · [What arrives when](#what-arrives-when)

## What the interface has to do

Paradox is for someone who moves between several projects, directs agents, reviews what they did and keeps what they learned. At any moment the interface answers three questions: **what needs me, what changed, and what is still proven.**

- Direct Codex and Claude Code sessions work without a plan. Notes work without a project, an account or a provider.
- A task, conversation, process, worktree, file and note stay separate objects, even when they share a screen.
- Status comes from the runtime. Progress is never simulated.
- Every screen is finished when it ships, including its empty, loading, error, offline, stale and conflict states.

## One window: a sidebar and a pair

**December 29:** the [prototype](DESIGN_PROTOTYPE.md#the-orchestrator) now opens on the orchestrator, a view this page does not describe yet. The pair of a session and its changes is unchanged. The files in the corner, the row for the orchestrator and the coin that changes the look are new in the sidebar. This page follows once the owner has judged them. Since December 30 the prototype also starts [empty and simple](DESIGN_PROTOTYPE.md#a-simple-start): the sidebar shows projects, files, help and settings, and everything else on this page appears with “Show more tools”.

There is no title bar and no status bar. The sidebar carries everything that belongs to the whole window: search, the Inbox and the three spaces. Beside it, panes start at the top edge and give their full height to the work.

| Part | What it holds |
|---|---|
| **Sidebar** | Search, Inbox, the three spaces, then the list for the chosen space. Workspace lists sessions by project, Intelligence lists plans by state, Knowledge lists folders and tags. |
| **Main pane** | What you chose in the sidebar: a session, a plan or a note |
| **Companion** | What belongs to it. A session brings its changes, a plan its selected task or criterion, a note its linked work. |
| **Foot** | One line under the pair that says [what is proven](#proof-you-can-see), with one action. A note has no foot, since its links carry their own proof. |

Five rules, and nothing else to learn:

1. **The sidebar fills the main pane, and the companion follows.** Choose another session and its changes come with it.
2. **A link opens in the companion.** Back returns what was there. A note opened from a diff appears beside the conversation, and you stay where you are.
3. **A space changes only the sidebar.** What you are working on stays on screen.
4. **A grid stays put.** Split a pane and you have a grid: sessions, terminals, files, diffs, previews and notes, in any arrangement and from any project. Nothing in it follows the sidebar. Choosing a session moves to its pane, or opens it in the pane you are in. Each project remembers one arrangement, a pair or a grid.
5. **Closing is not stopping.** Closing a pane or the last window leaves the work running. Stopping an agent is a separate action, confirmed by the host.

### Workspace

```text
┌───────────────────────┬──────────────────────────────────┬─────────────────────────────────┐
│ ● ● ●                 │ Free expired seats         Codex │ Changes               last turn │
│ Search or run…     ⌘K ├──────────────────────────────────┼─────────────────────────────────┤
│ Inbox               2 │ You                              │ holds.ts                 +14 −3 │
│                       │ Seats stay blocked when someone  │ ┆ 40   const now = clock()      │
│ [Workspace]           │ closes the tab. Free them after  │ ┆ 41 − const left = TEN - age   │
│  Intelligence         │ ten minutes.                     │ ┆ 41 + const left = end - now   │
│  Knowledge            │                                  │   42 + if (left <= 0) free(id)  │
│                       │ Codex                            │ ┆ 43   return left              │
│ FERRYWELL             │ The server now owns the clock.   │                                 │
│ [Free expired seats]  │ The page only counts down.       │   You: what if two tabs pay?    │
│ ! Midnight crossings  │                                  │                                 │
│ ◐ Fare table          │ ▸ Edited 3 files, ran a command  │ seat-map.tsx              +6 −1 │
│                       │                                  │ holds.test.ts               +22 │
│ POTTING SHED          │                                  │                                 │
│ ● Frost alerts        │ [ Message Codex…              ]  │ 1 comment         Send to Codex │
│                       ├──────────────────────────────────┴─────────────────────────────────┤
│ New session           │ ┆ Tests passed before you edited holds.ts, line 42.      Run again │
└───────────────────────┴────────────────────────────────────────────────────────────────────┘
```

### Workspace, reviewing a Claude Code session

```text
┌─────────────────────────────────────────────┬──────────────────────────────────────────────┐
│ ● ● ●  Midnight crossings       Claude Code │ Changes                            last turn │
├─────────────────────────────────────────────┼──────────────────────────────────────────────┤
│                                             │ crossings.ts                           +9 −4 │
│   Claude Code, in its own terminal.         │ ┃ 118   const day = zone.startOfDay(at)      │
│                                             │ ┃ 119 − const next = day + 24 * HOUR         │
│   Its keys, its approvals and its prompt    │ ┃ 119 + const next = zone.addDays(day, 1)    │
│   stay exactly as they are. Paradox adds    │ ┃ 120   return { day, next }                 │
│   the header above, the line below and      │                                              │
│   the changes beside it.                    │ crossings.test.ts                        +18 │
│                                             │ ┃ 40  + it('a 00:10 boat keeps its day')     │
│                                             │                                              │
│                                             │                                              │
│ Reports editing 2 files                     │ 1 comment                  Paste into Claude │
├─────────────────────────────────────────────┴──────────────────────────────────────────────┤
│ ┃ Tests passed on this version, 14:31.                                           Run again │
└────────────────────────────────────────────────────────────────────────────────────────────┘
```

### Intelligence

```text
┌───────────────────────┬──────────────────────────────────┬─────────────────────────────────┐
│ ● ● ●                 │ Seat holds          2 of 4 tasks │ Paying late is refused          │
│ Search or run…     ⌘K ├──────────────────────────────────┼─────────────────────────────────┤
│ Inbox               2 │ A held seat frees itself after   │ No evidence for this version.   │
│                       │ ten minutes, and nobody can pay  │                                 │
│  Workspace            │ for a seat that is gone.         │ The check passed, and then task │
│ [Intelligence]        │                                  │ 2 changed checkout.ts.          │
│  Knowledge            │ ✓ 1  Expiry on the server  Codex │                                 │
│                       │ ✓ 2  Countdown       Claude Code │ Checks                          │
│ IN PROGRESS           │ ○ 3  Two tabs, one seat    Start │ ┆ Payment after expiry      Run │
│ [Seat holds]          │ ○ 4  Note for operators          │                                 │
│                       │                                  │ Second opinion        Ask Codex │
│ DRAFTS                │ Done when                        │                                 │
│  Winter timetable     │ ┃ A hold ends after ten minutes  │ Uses                            │
│                       │ ┆ Paying late is refused         │ Refund rules               note │
│ DONE                  │ ○ Two tabs cannot both pay       │                                 │
│  Fare table import    ├──────────────────────────────────┴─────────────────────────────────┤
│ New goal              │ 1 of 3 criteria has evidence on this version.       Run the checks │
└───────────────────────┴────────────────────────────────────────────────────────────────────┘
```

### Knowledge

```text
┌───────────────────────┬──────────────────────────────────┬─────────────────────────────────┐
│ ● ● ●                 │ Seat holds           Saved 14:10 │ Linked work                     │
│ Search or run…     ⌘K ├──────────────────────────────────┼─────────────────────────────────┤
│ Inbox               2 │ The server owns the clock        │ ┆ holds.ts, lines 41 to 43      │
│                       │                                  │   The code changed after you    │
│  Workspace            │ A seat is held for ten minutes.  │   wrote this.         Compare → │
│  Intelligence         │ The page counts down, and only   │                                 │
│ [Knowledge]           │ the server decides when the hold │ ┃ Payment after expiry · check  │
│                       │ is over. See [[Refund rules]].   │   Free expired seats · session  │
│ Ferrywell           ◇ │                                  │                                 │
│   [Seat holds]        │ Why not trust the page?          │ Backlinks                       │
│    Refund rules       │ A laptop that slept for an hour  │   Refund rules                  │
│    Time zones         │ still shows nine minutes.        │   Winter timetable              │
│ Potting shed          │                                  │   Week 51                       │
│ Reading               │ Still open                       │                                 │
│                       │ Can staff extend a hold?         │                                 │
│ #checkout #decisions  │                                  │ Agents may read this folder ◇   │
│ New note              │                                  │                                 │
└───────────────────────┴──────────────────────────────────┴─────────────────────────────────┘
```

The pictures show structure only. Spacing, type and color are decided in the prototype. Brackets mark what is selected. `!` needs you, `◐` is working and `●` finished since you last looked. A finished session never gets a check mark, because finished does not mean correct. In a plan, `✓` is the mark you set yourself. `┃` and `┆` are explained next. `◇` marks a folder that agents may read.

### Room to talk, room to review

A conversation and a diff cannot both be wide on a laptop, so the pair has two proportions and one key to switch between them.

| At 1440 px | Talk | Review |
|---|---|---|
| Codex | Conversation takes what the diff does not need, at least 480 px | Diff at least 640 px, conversation 400 px |
| Claude Code | Terminal at least 80 columns, about 640 px | Diff at least 640 px. The sidebar hides, because a terminal does not get narrower than 80 columns. It returns with the same key. |

- Opening finished work from the Inbox starts in Review.
- Nothing moves by itself while you read, type or select. A divider you set by hand stays where you put it.
- At 1024 px the sidebar becomes an overlay. When a width cannot give both panes their minimum, the pair shows one at a time with a switch. That happens sooner for Claude Code, whose terminal needs more room. 200% zoom counts as a narrower window.
- Starting sizes: sidebar 240 px, pane header 44 px, foot 28 px. Dividers move by pointer or keyboard.

A pane header always says what the object is, which project and place it belongs to, and its state. Labels such as "Unreachable since 14:02" appear only when they matter.

## Proof you can see

This is the signature of the design. A check result belongs to an exact version of the files, and the interface shows whether you are still looking at that version.

| State | Beside the diff and in the foot | Words |
|---|---|---|
| **Applies** | A solid line in the one color used for nothing else | "Tests passed on this version, 14:02." |
| **Out of date** | The line loses its color, turns to dashes and breaks at the edit that caused it | "Tests passed before you edited holds.ts, line 42." |
| **Failed** | No line. A cross in the foot, with the first failing test. | "2 of 214 tests failed on this version." |
| **Does not count** | No line | "The check changed 3 files while it ran." |
| **Not checked** | Nothing | Nothing, until you look for it |

- The line runs the whole length of a diff. A check proves a version, never single lines, and the wording says so.
- **Quiet while an agent works.** Its edits make every result out of date many times a minute, so the foot says only "Working". The verdict comes when the turn ends.
- **One cause.** The sentence names the first change that broke the proof. The rest is one click away.
- **Fewer clicks.** In a project you trust, a check can be set to run when a turn ends.
- The same mark appears on a criterion in a plan and on a link in a note, with the same meaning.
- Every result can say what it does not cover, such as installed packages and `.env` files.

## Inbox

The Inbox is the only place that collects things for you, and the number beside it counts decisions, never events.

- **Needs you.** An approval, a question, a failed check or a crashed session. Each appears once, across all projects, and opens in place.
- **While you were away.** One line per session that finished since you last looked: what it changed and whether that is proven.

Reading an item does not resolve it. A request that was answered or has expired says so and cannot be answered again. A Claude Code approval is answered in Claude's own prompt, one click away. When nobody needs you, the Inbox says so and stops there. Local notifications reveal no project content unless you allow it.

There is no dashboard, score or activity feed.

## Agent sessions

Codex and Claude Code have equal prominence and the same frame: header, companion, foot, comments and history. What is inside the main pane differs, because the providers offer different things.

**Codex** is drawn by Paradox. User messages are set apart without a bubble around every answer. Tool activity folds into one labeled line with a result and a count. Approvals sit in the conversation with the exact action, its scope and its effect. Reading back does not stop the agent, scrolling away stops the automatic scroll, and `Latest` returns to the end. The composer takes several lines, attachments and file mentions, and a draft survives everything short of deleting it.

**Claude Code** is its own interface, unchanged, in a terminal that belongs to Paradox. [Its status report and session hooks](PROVIDER_INTEGRATIONS.md#what-a-native-claude-session-can-report) tell the frame around it whether it works, waits or is done, and which files it reports editing. Two things make it feel at home:

- **Matching colors.** The terminal's palette comes from Paradox's tokens. Claude Code's own `auto` theme [follows a terminal's light or dark background](https://code.claude.com/docs/en/terminal-config), and Paradox can add a matching custom theme after a click. The user picks it in Claude with `/theme`. Paradox never changes Claude's settings by itself.
- **Paste into Claude.** One click puts your review comments or a chosen excerpt at Claude's prompt, exactly as if you had pasted it. You read it there and press Return.

For both:

- Before the first message, the header names the agent, model, billing route, folder and permission mode. Changing provider starts a new session.
- State words are fixed in the [design system](DESIGN_SYSTEM.md#states). An unknown state is called unknown and never finished.
- An agent's own claim that tests passed is shown as a claim. Only a check that Paradox ran draws the line.
- After a quit or a crash, a session offers its provider's own resume. Paradox never claims that a dead process came back.
- From M3, a handoff to another agent shows an editable summary, what is left out, the files, the base commit and open checks before the new session starts.

## Plans

A plan is a page you can read, edit and argue with. It holds the goal, the tasks, what counts as done and the checks. You start each task as an ordinary Codex or Claude Code session. The page then fills in what happened: which session, what changed, what was checked, and which criteria still have no evidence.

Tasks run in order in one worktree, so the second builds on the first. The page says so, and offers a separate worktree for a task that should run beside another.

**Second opinion.** "Ask Codex" on a criterion starts a read-only turn that answers met, not met or cannot tell, with its reasons. It is labeled as an opinion, names the model and never draws the proof line.

The first release shows a list. From M4, managed runs add a board, a dependency view with a list alternative, progress reports from the manager, and pause, stop and take over as separate actions. An edit proposed by the manager stays a proposal until it is applied under the rules you set.

## Review, files and Git

**Changes** shows one of four scopes: the last turn, everything since you last looked, uncommitted files or the whole branch. "Since you last looked" is what you want after an hour away.

- Unified or side by side, with line numbers, `+` and `−`, and a clear fallback for large or binary files.
- Click a line to comment. Comments go to the agent together, as one message. An edit that moves a commented line marks the comment as outdated.
- Edit any line in place. The file opens in the editor at that line, beside the diff.
- When a file changes while you review it, the diff says so and keeps your place.

**Files.** A tree with keyboard navigation and quick open reach everything in the project, with ignored files on request. The editor is light on purpose, and [its exact scope](MVP.md#how-light-is-the-editor) is part of the first release. When an agent changed the file you are editing, both versions stay visible and nothing is overwritten. Any file also opens at the right line in your own editor.

**Terminal.** A real shell in a named folder, with copy, search and scrollback. Ended and running look different. A restored layout shows the old terminal's folder and never repeats its commands.

**Browser.** A tab beside your work, with back, forward, reload and one field for an address or a few words to search for. It starts with your own pages. A server that is not running shows an error you can act on. It also shows Markdown, images and HTML files. Links stay in the pane, and one button opens the page in your own browser. Its sign-ins are its own, and Settings forgets all of them at once.

**Point.** Press Point and move over the page. The part under the pointer gets an outline and a name in plain words, such as Heading “Every morning”. A click puts it into your next message as a chip, and the cursor waits in the message box. Arrow keys and Return do the same, and Esc stops. Nobody has to describe where something is. The part goes to the orchestrator, or to the session the browser stands beside. [How it looks](DESIGN_PROTOTYPE.md#the-browser)

**Git, from M3.** A commit lists its files first. A push or pull request names the remote, branch and destination before anything leaves. Paradox does not say that a pull request exists until the provider confirms it.

## Knowledge

Knowledge works with no project, account, agent or AI provider. Notes are ordinary Markdown files in a folder you can open elsewhere.

- **Writing.** Live formatting edits the Markdown source underneath. Source view shows the same text with the same undo history. "Saved" appears only when the file is on disk.
- **Linking.** `[[` completes links, tags and headings. Backlinks sit in the companion. A missing link is labeled and can become a new note. A rename lists every link it will change.
- **Linked work.** A message, a line in a diff or a check can be saved to a note. The link leads back to exactly that version, and says so when the code has changed since.
- **History.** Compare or restore any version. Text from another program arrives as its own version. A conflict shows both texts.
- **Notes for agents.** Each project can open one folder for its agents to read, marked `◇`. Everything else stays private unless you pick an excerpt and send it. [How this works](MEMORY_SYSTEM.md#notes-that-agents-can-use-from-the-start)

From M3: a graph with a list alternative, and a timeline. From M4: canvases with a keyboard-friendly outline, claims with sources, and suggested excerpts that explain why they matched. From M5: semantic search and notes on several machines. An AI suggestion is always labeled, reviewable before it is accepted, and optional.

## Search and commands

One field finds sessions, files, notes, messages and commands. Empty, it shows recent work and common actions. Each result names its type and project. Arrows move, Enter opens, and a second key lists other actions with their shortcuts. A command with consequences opens its normal confirmation. When an index is behind, the results say so.

Inside a terminal, keys go to the program by default. One reserved shortcut leaves it, and every shortcut can be changed.

## Devices, models and settings

**Devices, from M3.** Each computer shows its name, whether it can be reached and when it was last seen. A sleeping Mac is never "running". A message written while it is away stays a draft. Pairing names both computers and what the new one may do, and revoking says what it cannot undo. From M5 a browser can show status, diffs and results and answer approvals.

**Providers.** Settings list each agent with its version, sign-in and what it supports. Costs and limits appear only when the provider reports them. An unavailable choice says why and leaves the working one in place.

**Settings** are searchable and show whether they apply to this computer, a project or everything. They include how much space Paradox uses and what it stores. No telemetry.

## First run

**For everyone, also without experience with AI.** The owner's wish of December 30. The window starts empty, with one button that leads through a first task and one that adds a project. The [prototype](DESIGN_PROTOTYPE.md#a-simple-start) shows it. Words such as worktree, orchestration or context do not appear there. The steps below stay valid for the app and follow after that screen.

1. **Open a folder**, **clone a repository** or **open Knowledge**. No sign-in. All three spaces work before a provider exists.
2. A chosen folder shows its path and Git state. Nothing from it runs.
3. Paradox looks for installed agents and shows their sign-in state. This step can be skipped.
4. **The trust question** comes before the first agent, not before browsing. It lists the files in this repository that can run commands or change what an agent may do, such as `.claude/`, `.codex/` and `.mcp.json`, and says in plain words that the agent works with your own permissions and, [unless you change it](SECURITY.md#all-permissions-open), without asking. It asks again when those files change.
5. A new session waits with one line: "What do you want to change?", next to the choice of agent.

An error keeps what you entered and names the next step. A missing Git, a failed sign-in and a denied permission each have their own screen.

## Accessibility and acceptance

- Every action has a visible label or accessible name, a keyboard path, a logical focus order and a visible focus ring. Color is never the only signal. Reduced motion, system contrast and text size are respected.
- Long lists, large diffs, 200% zoom, VoiceOver and keyboard-only use are prototype test cases, not a later pass.
- A failed, stale or offline operation keeps what you typed and explains the next step.
- Motion only shows where something went, in 100 to 150 ms. Nothing pulses while an agent works.
- Before M1, watch the owner and, if possible, a few other people do four things without help: answer a waiting agent, explain why a check is out of date, find a note from the code it describes, and return after an interruption. Count errors and time.

## What arrives when

| | Interface |
|---|---|
| **Prototype, M0** | All three spaces on mock data, with [seven connected flows](DESIGN_PROTOTYPE.md#round-2--make-it-work) |
| **First slice, M1** | The pair on live data. Codex conversation, Claude Code terminal, uncommitted diff, quick edit, one note |
| **First release, M2** | Grid, Inbox, file tree, editor, browser, checks with the proof line, plans with supervised tasks, notes with links, tags, search and history |
| **M3** | A second computer with all three spaces, a second window, combined branches, handoff, commit and push, local graph, timeline |
| **M4** | Managed runs with board and dependency views, canvas, structured Claude chat where officially supported |
| **M5 and later** | Windows and Linux, browser client, offline notes on several machines |

The [first release](MVP.md) and the [roadmap](ROADMAP.md) fix the scope. Direct sessions keep working without a plan or a manager in every version.
