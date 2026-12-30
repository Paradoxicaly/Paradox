# Paradox · planning documents

Paradox is a proposed open-source, local-first desktop app for running and reviewing coding agents. It has three spaces that each work alone and share one design: **Workspace** for development, **Intelligence** for planned and managed work and **Knowledge** for notes. It starts on macOS with Codex and Claude Code. [Vision](VISION.md)

## Status

**Design prototype ready, app not started, as of December 29, 2026.** The plan has been through an [independent review](research/architecture-review.md). Beside this directory, [`prototype/`](../prototype/README.md) shows the design on invented data, and `experiments/` holds [measured answers](TECH_STACK.md#measured-in-experiments) to the riskiest technical questions. There is no application code and no release.

These documents do not authorize implementation. Do not scaffold, install dependencies, contact anyone or use a provider account because a plan mentions it. The next step belongs to the owner: try the [prototype](DESIGN_PROTOTYPE.md#state) and approve a design ([Q29](OPEN_QUESTIONS.md#for-the-owner)). Only then does [M1](ROADMAP.md#m1--first-slice) start.

## Where to start

| You want to | Read, in order |
|---|---|
| Get the whole picture | [Vision](VISION.md) → [Interface](UI_UX.md) → [Roadmap](ROADMAP.md) → [First release](MVP.md) → [Open questions](OPEN_QUESTIONS.md) |
| Build the design prototype | [Prototype and approval](DESIGN_PROTOTYPE.md) → [Interface](UI_UX.md) → [Design system](DESIGN_SYSTEM.md) |
| Build the first slice | [M1 scope and tasks](IMPLEMENTATION_PLAN.md#m1--first-slice) → [ADR 0002](decisions/0002-build-or-fork.md) → [Architecture](ARCHITECTURE.md) |
| Work on the host or storage | [Architecture](ARCHITECTURE.md) → [Database](DATABASE.md) → [Security](SECURITY.md) → [Diagrams](diagrams/runtime.md) |
| Work on Codex or Claude | [Provider integrations](PROVIDER_INTEGRATIONS.md) → [Provider tests](TESTING.md#daily-workflow-and-provider-conformance) → [Provider evidence](research/providers-evidence.md) |
| Work on the interface | [Design system](DESIGN_SYSTEM.md) → [Design checks](TESTING.md#design-checks) → [Performance](PERFORMANCE.md) |
| Work on notes | [Memory system](MEMORY_SYSTEM.md) → [Saving notes safely](DATABASE.md#notes-files-and-database-together) → [Note sync](MULTI_DEVICE_SYNC.md#synchronized-data) |
| Work on managed agents | [Engineering manager](ENGINEERING_MANAGER.md) → [Runtime contract](AGENT_ORCHESTRATION.md) → [Coordination research](research/coordination.md) |
| Look for holes | [Architecture review](research/architecture-review.md) → [What would change this plan](ROADMAP.md#what-would-change-this-plan) → [Differentiation](DIFFERENTIATION.md) → [Limits](OPEN_QUESTIONS.md#limits-of-this-research) |

An implementing agent also needs its [task packet](IMPLEMENTATION_PLAN.md#what-to-give-an-implementing-agent) and only the contracts that packet names.

## Which document wins

When two documents disagree, the higher row wins. Fix the lower one in the same change.

**A high rank does not mean "build it now".** Several contracts describe features that arrive many milestones later. [Which rules apply when](IMPLEMENTATION_PLAN.md#which-rules-apply-when) says which sections bind in M1 and M2. Build nothing from the others early.

| Rank | Source | Holds |
|---|---|---|
| 1 | Owner's decisions in the [vision](VISION.md#decisions-from-discovery) and [handoff](HANDOFF.md#user-decisions-from-two-rounds-of-discovery). Later decisions win. | Direction and limits |
| 2 | Accepted decision records | Choices already made. **None is accepted yet.** |
| 3 | [Security](SECURITY.md) | Rules and gates no feature may skip |
| 4 | The contract that owns the topic (table below) | Exact behavior |
| 5 | [Requirements](PRODUCT_REQUIREMENTS.md) and [MVP](MVP.md) | What must be true, and when |
| 6 | [Roadmap](ROADMAP.md) and [implementation plan](IMPLEMENTATION_PLAN.md) | Order and work |
| 7 | Research, [feature matrix](FEATURE_MATRIX.md) and [differentiation](DIFFERENTIATION.md) | Evidence and hypotheses, never decisions |

## All documents

| Document | Owns |
|---|---|
| **Direction** | |
| [Vision](VISION.md) | Purpose, spaces, first user, owner's decisions |
| [Product requirements](PRODUCT_REQUIREMENTS.md) | Requirement IDs, priorities, acceptance scenarios |
| [MVP](MVP.md) | First release, exclusions, switch trial |
| [Design prototype](DESIGN_PROTOTYPE.md) | What the prototype shows, its mock data, and what approval means |
| [Roadmap](ROADMAP.md) | Milestones, exits, what would change the plan |
| [Implementation plan](IMPLEMENTATION_PLAN.md) | Experiments, tasks, tests, parallel lanes |
| [Open questions](OPEN_QUESTIONS.md) | Undecided items and limits |
| **Contracts** | |
| [Architecture](ARCHITECTURE.md) | Process boundaries, source tree, ports, messages, lifecycle |
| [Technology stack](TECH_STACK.md) | Comparison, component choices, version policy |
| [Database](DATABASE.md) | Schema, invariants, effects, saving, backup, migration |
| [Multi-device sync](MULTI_DEVICE_SYNC.md) | Remote view, synchronized data, execution transfer |
| [Security](SECURITY.md) | Trust boundaries, the trust question, grants, revocation, gates |
| [Provider integrations](PROVIDER_INTEGRATIONS.md) | Supported routes, sign-in, terms, adapter contract |
| [Engineering manager](ENGINEERING_MANAGER.md) | Planning, approval, autonomy levels |
| [Agent orchestration](AGENT_ORCHESTRATION.md) | Task states, dispatch, budgets, recovery |
| [Memory system](MEMORY_SYSTEM.md) | Vault, scopes, claims, retrieval |
| [Interface](UI_UX.md) and [design system](DESIGN_SYSTEM.md) | Layouts, interaction, visual rules |
| [Performance](PERFORMANCE.md) and [testing](TESTING.md) | Budgets, fixtures, evidence levels, release gates |
| [Runtime diagrams](diagrams/runtime.md) | Pictures of the contracts above |
| **Decision records** | |
| [ADR 0001](decisions/0001-technology-stack.md) | Technology stack. Proposed. |
| [ADR 0002](decisions/0002-build-or-fork.md) | Build, fork, reuse or combine. Proposed. |
| **Evidence** | |
| [Competitive research](COMPETITIVE_RESEARCH.md), [feature matrix](FEATURE_MATRIX.md), [differentiation](DIFFERENTIATION.md) | What exists and where a gap might be |
| [Market](research/market-evidence.md), [providers](research/providers-evidence.md), [coordination](research/coordination.md), [visual references](research/visual-references.md), [reuse](research/reuse-evidence.md) | Notes and sources |
| [Architecture review](research/architecture-review.md) | What independent reviewers challenged and what changed |
| [Handoff](HANDOFF.md) | What was done, checked and left open |

## Terms

| Term | Meaning here |
|---|---|
| Host | The part of the app that owns state, processes and files for one user on one machine. It runs in a process of its own and needs no window. |
| Environment | The particular place where a repository, session and its effects live |
| Pair, companion | The normal layout: a main pane, and beside it what belongs to it |
| Snapshot | An exact captured state of files, including uncommitted ones |
| Grant | A recorded, limited permission that can expire or be revoked. From M3 for devices, from M4 for managed work. |
| Receipt | From M4, proof that a step of managed work was accepted. It does not say the work succeeded. |
| Effect | An action outside the database, such as sending a message or pushing a branch |
| Evidence, proof | A check, diff or review tied to one exact snapshot. It goes out of date when the files change. |
| Candidate | Several changes combined and tested as one |
| Claim | A statement from a note, with its source and where it applies |
| M, E, A and Q numbers | [Milestones](ROADMAP.md), [experiments](IMPLEMENTATION_PLAN.md#experiments), [acceptance scenarios](PRODUCT_REQUIREMENTS.md#acceptance-scenarios) and [questions](OPEN_QUESTIONS.md) |

## Editing these documents

- Separate proposals from evidence. Cite a primary source for each new outside fact, and give its date if it can change.
- State each fact once, in the document that owns it, and link to it from elsewhere.
- Keep IDs stable. Mark a dropped item instead of deleting it.
- After an edit, check links and render any changed diagram.
