# Roadmap

**Proposed · December 25, 2026, revised December 26 after an [independent review](research/architecture-review.md).** Nothing here has started. Thresholds are proposals to argue with. There are no dates, because no work has been done that could show a pace.

Paradox is being built as its own product. A milestone can change scope, order or a component. None of them asks whether Paradox should exist. Tasks, technical choices and tests are in the [implementation plan](IMPLEMENTATION_PLAN.md).

## At a glance

| Milestone | Question it answers | Done when | Complexity |
|---|---|---|---|
| [M0 Design and sourcing](#m0--design-and-sourcing) | What does Paradox look like, and which parts do we reuse? | The owner approves the prototype and the parts list | M |
| [M1 First slice](#m1--first-slice) | Do the design and both agents work together in a real app? | One change goes from an agent to a linked note, and the owner does real work in it on three of five days | L |
| [M2 Daily switch](#m2--daily-switch) | Will its owner really move? | Ten working days without going back | XL |
| [M3 Private alpha](#m3--private-alpha) | Does it work for other people, and from a second computer? | Invited developers keep using it | L |
| [M4 Public beta](#m4--public-beta) | Can the manager run work by itself, safely? | Bounded plans run without a false "ready" | XL |
| [M5 Version 1](#m5--version-1) | Can people depend on it? | Stable formats on three platforms | XL |
| [M6 Long term](#m6--long-term) | Must work continue when the main computer cannot? | Decided one feature at a time | XL |

Complexity is relative. **S** is one bounded package. **M** is several packages inside one trust boundary. **L** crosses a process or trust boundary. **XL** is several L packages, several platforms, or a service someone must operate.

```mermaid
flowchart LR
  m0["M0<br/>Design and<br/>sourcing"] -->|design approved,<br/>parts chosen| m1["M1<br/>First slice"]
  m1 -->|E3, E4, E9| m2["M2<br/>Daily switch"]
  m2 -->|E2, E5 to E8,<br/>ten-day trial| m3["M3<br/>Private alpha"]
  m3 -->|E11| m4["M4<br/>Public beta"]
  m4 -->|E13 to E16| m5["M5<br/>Version 1"]
  m5 -->|E17| m6["M6<br/>Long term"]
```

## Three pillars and what connects them

Every pillar is designed in M0. Workspace and Knowledge become real in M1, and Intelligence joins them in the first release. After that no milestone leaves a pillar behind.

| | Workspace | Intelligence | Knowledge | Continuity |
|---|---|---|---|---|
| **M0** | Designed | Designed | Designed | Designed |
| **M1** | One project. Codex, Claude Code, a diff and a quick edit | The manager reads, asks and proposes tasks. It starts nothing | One vault, live editing, a note linked to a change | Work goes on with every window closed |
| **M2** | Many projects, worktrees, review, checks, editor, preview | Write a plan, start its tasks, track the evidence, ask for a second opinion | Links, backlinks, tags, search, history, notes and excerpts for agents | Agents survive a crash. Backup and restore |
| **M3** | Combined branches, handoff, commit and push | A plan's branches are combined and checked together | Import, graph, timeline, export | All three spaces from a second computer |
| **M4** | More agents. Structured Claude chat where supported | One approval, then isolated work with independent checks | Claims, suggested context, canvas | Same |
| **M5** | Windows and Linux | Parallel work by default, only if proven | Semantic search, automatic context if proven | Notes offline on several machines, a browser client |
| **M6** | Outside extensions | Trusted projects run unattended | Team spaces, if wanted | Task transfer, an always-on host |

**Under review since December 29.** The owner wants the manager at the center of the app and working by itself, earlier than this table says. [Q33](OPEN_QUESTIONS.md#for-the-owner) proposes supervised orchestration in M2 and leaves unattended work in M4. The table changes when the owner has answered.

**Design is part of done.** A feature ships with its finished design or waits. It never ships as a placeholder to be made beautiful later.

## M0 · Design and sourcing

| | |
|---|---|
| **Objective** | Agree on how Paradox looks and feels, and on which parts to write and which to reuse. |
| **Delivers** | A [prototype in two rounds](DESIGN_PROTOTYPE.md) on realistic data, covering all three spaces. Component trials with a license record and a first memory number ([E18](IMPLEMENTATION_PLAN.md#before-m1)). A five-day log of the current workflow. |
| **Depends on** | The owner's go-ahead to create files outside `docs/`, given on December 26. |
| **Exit** | The owner approves the design in writing. [ADR 0002](decisions/0002-build-or-fork.md) is accepted. The log covers five working days. |
| **Main risk** | A prototype flatters. It hides slow output, long lists and odd data unless those are in it from the start. |
| **Changes the plan** | Two rounds without a design the owner wants to use. Then change the layout idea before any feature code. Or memory far above the budget. Then compare with a Tauri window before approving anything. |

## M1 · First slice

This is the first implementation milestone.

| | |
|---|---|
| **Objective** | Put the approved design into a real Mac app and carry one change from an agent to a linked note. |
| **Delivers** | One project, Claude Code in its own terminal, a Codex conversation, one diff with quick edits, one vault with a live editor, and a plan page on which the manager only reads and asks. Work goes on with every window closed. [Exact scope](IMPLEMENTATION_PLAN.md#m1--first-slice) |
| **Depends on** | M0 exit. The owner signs in to Codex and Claude Code for the live tests. |
| **Exit** | [A2, A22 and A23](PRODUCT_REQUIREMENTS.md#acceptance-scenarios) pass on a packaged build. E3, E4 and E9 have passed or their fallback is adopted. The owner has used it for real work on three of five working days. [ADR 0001](decisions/0001-technology-stack.md) is accepted. |
| **Main risk** | The slice grows into the release. One project, one diff, one vault, and nothing else. |
| **Changes the plan** | E3 fails and Claude runs in the user's own terminal. E4 fails and Codex runs in its own terminal interface. E9 fails and notes ship with a side preview. |

## M2 · Daily switch

| | |
|---|---|
| **Objective** | Replace the owner's daily tools, with plans and notes in the same app. |
| **Delivers** | The [first release](MVP.md#what-is-in-it), in [three steps](IMPLEMENTATION_PLAN.md#m2--daily-switch) that the owner uses one after the other: run and review, remember, plan. |
| **Depends on** | M1 exit. |
| **Exit** | All M2 [scenarios](PRODUCT_REQUIREMENTS.md#acceptance-scenarios) pass on a packaged build, the design review passes, and the [switch trial](MVP.md#the-switch-trial) passes. |
| **Main risk** | It is the largest milestone for one person, and the owner's time to review sets the pace. Each step is a complete app, and the [cut order](MVP.md#if-it-has-to-shrink) is agreed in advance. |
| **Changes the plan** | The trial fails twice. Keep what was used every day, fix what sent the owner back, and move the rest to M3. |

## M3 · Private alpha

| | |
|---|---|
| **Objective** | Show that someone else can depend on it, and that a second computer can reach the first. |
| **Delivers** | Signed builds with updates. All three spaces of an awake host, over SSH, from the owner's own trusted computers. Combined-branch checks for plans and hand-picked branches. Agent handoff. Commit and push. Import, graph, timeline and full export. |
| **Depends on** | M2 exit. E10 and E12 run first. Apple developer membership, 99 USD a year, with the owner's approval. [Written answers](OPEN_QUESTIONS.md#for-outside-parties) from Anthropic and OpenAI. |
| **Exit** | Five invited developers install it. Three still use it on eight of ten working days, by their own diary. A7, A8 and A17 pass. No open [release blocker](TESTING.md#triage-and-reporting). |
| **Main risk** | Support takes over one person's working time. Invite in pairs, and pause invitations while a blocker is open. |
| **Changes the plan** | People use one pillar and ignore another. Improve the weak one's place in daily work before adding to it. |

## M4 · Public beta

| | |
|---|---|
| **Objective** | Let the manager run approved work without weakening direct work. |
| **Delivers** | Single approval, isolated attempts, independent checks, a separate integration decision. More agents through ACP. Structured Claude chat, if an officially supported route exists and the owner accepts its billing. Claims, suggested excerpts, canvas. A compatibility table. The public repository and its license are there since December 30, 2026. |
| **Depends on** | M3 exit. E11 runs first and decides whether anything is unattended. An outside review of isolation and local IPC. A decision on the [name](OPEN_QUESTIONS.md#for-the-owner). |
| **Exit** | A16 passes. The isolation denial tests pass on the shipped build. Twenty planted bad candidates produce no "ready". Four of five first-time users reach a first session and a first note without help. The outside review has no open critical finding. |
| **Main risk** | Managing the manager costs more attention than doing the work. |
| **Changes the plan** | E11 fails and all managed work stays supervised. E14 shows no benefit, so parallel work stays opt-in. |

## M5 · Version 1

| | |
|---|---|
| **Objective** | Promise compatibility and keep the promise. |
| **Delivers** | Stable vault, export and protocol versions. Windows and Linux. Note sync. A browser client for reading and approving, the first limited device. Optional semantic search and local models. Automatic context if E13 passes. A published support policy. |
| **Depends on** | M4 exit with E13 and E14 settled. E15 and E16 run before their features are built. |
| **Exit** | Data from every public beta upgrades without loss. Each platform passes its own [gates](SECURITY.md#operational-gates-and-incident-handling). A18 passes. |
| **Main risk** | Three platforms and one maintainer. |
| **Changes the plan** | A platform cannot be kept healthy. Ship version 1 on macOS and label the other a preview. |

## M6 · Long term

| | |
|---|---|
| **Objective** | Let work continue when the main computer cannot. |
| **Delivers** | Checkpoint transfer, then an always-on host the owner runs. An optional encrypted relay with push and accounts. Trusted projects that run unattended. Outside extensions. Team spaces. Each one ships alone or not at all. |
| **Depends on** | E17. Requests from people who already use remote access. A funding decision. An outside review of the relay design. |
| **Exit** | Set per feature. Transfer needs A19. Any operated service needs a named owner, a cost ceiling and a passed recovery drill. |
| **Main risk** | Running a service becomes the job. |
| **Changes the plan** | Alpha and beta users do not ask for it. Then the owner's own always-on host is the last step. |

## What would change this plan

Paradox collects no telemetry, so this evidence comes from the owner's log, volunteered diaries and the experiments. A wrong assumption changes a part of the product. It does not end it.

| Assumption | Cheapest test | It is wrong if | Then |
|---|---|---|---|
| The approved design survives real work | A23 and the first slice | The owner keeps wanting to change it after a week of use | Reopen the design before M2 grows |
| Reused parts save time | E18 | A part needs more changes than it saves | Use its fallback |
| Agents must survive a crash of the app | Count crashes and restarts with an agent at work, in M1 and the first step of M2 | It hardly ever happens | Skip E2 and keep the provider's own resume |
| Claude's own terminal is good enough beside Codex chat | E3 and the trial | The owner avoids Claude sessions in Paradox | Show more around the terminal from its hooks, then look again at a supported chat |
| A plan helps before it can run itself | Count tasks started from a plan during the trial | Fewer than one task in five | Make plans lighter before building the scheduler |
| Tying checks to snapshots changes decisions | Count warnings that stopped a wrong accept during the trial | None did, and A6 works | Keep the label and drop further investment |
| Notes belong beside the work | Count notes opened from work during the trial | Fewer than five | Bring notes closer to the diff and the plan before adding vault features |
| One approval saves attention | E14 | Intervention time does not fall, or correctness does | Keep supervised plans, hold back dispatch |
| Suggested context helps | E13 | No gain over attaching by hand | Leave it manual |
| SSH is an acceptable first remote path | E10 | A technical user cannot set it up from the instructions | Test a paired listener on the local network |
| One person can maintain this | Share of finished tasks spent on provider and library changes | More than a third, in two milestones in a row | Drop a provider or a platform |
