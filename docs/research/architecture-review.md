# Independent architecture review · December 25 and 26, 2026

**Result.** The direction held and the architecture got smaller. Paradox stays an Electron app with its own host, data model and interface, built around reused parts. The separate background program, the event journal and the general command socket are gone from the first release. Several security gaps and wrong facts were found and corrected in the plan. Nothing was built or measured, so this review tested the reasoning and not the product.

[Who reviewed](#who-reviewed) · [What changed](#what-changed) · [What the critic changed](#what-the-critic-changed) · [What I did not adopt](#suggestions-not-adopted) · [Opportunities](#overlooked-opportunities) · [Corrected facts](#facts-corrected) · [Limits](#how-much-this-is-worth)

## Who reviewed

Seven reviewers worked separately, each with one angle and without seeing each other's results. Every proposed change then went to an eighth, whose only job was to refute it. They worked from the plan, saved copies of the provider documentation, and the source of T3 Code 0.1.18 and Orca 1.4.323.

| Angle | Model | Most useful finding |
|---|---|---|
| Design the smallest architecture that works | Opus 5.6 | A separate host is not needed to keep agents alive. Only the agents need to outlive the app. |
| Delete a third of the concepts | Sonnet 5.5 | Contracts for unattended work outranked the roadmap, so an implementing agent would have built them in M1. |
| Check the reuse claims in the source | Sonnet 5.5 | The line count for Orca's terminal host was wrong, and most of the terminal work lies outside the part we would copy. |
| Judge it as a demanding Mac designer | Opus 5.6 | The layout had three owners. The plan's evidence came from code that nobody had combined. |
| Attack it, and read the provider terms | Opus 5.6 | Opening a stranger's repository was safe. Starting an agent in it was not. |
| Find where one person would stall | Sonnet 5.5 | The second milestone was about five products behind one final test. |
| Read everything as a newcomer | Haiku 5.5 | Superseded decisions were still stated as current in several places. |
| Refute the eleven changes below | Sonnet 5.5 | Moving the host into the app broke four requirements promised for the first slice. |

## What changed

| # | Before | After | Reason |
|---|---|---|---|
| 1 | The host was a separate background program with its own Node runtime. | [The host is a module inside the app](../TECH_STACK.md#host--a-module-that-could-leave-the-app), in its own process. CI also runs it under plain Node, so it can move out in M6. | Two programs meant a second runtime, version negotiation and stale processes, for a need that arrives in M6. |
| 2 | Agents had to survive a crash from the first slice. | [M1 survives closed windows. M2 survives crashes and new builds](../TECH_STACK.md#staying-alive--closed-windows-first-crashes-second), tested for each agent separately. | A smaller promise that can be kept. If one half fails, that agent keeps its provider's own resume. |
| 3 | A local socket accepted commands from any program of the same user. | No socket accepts a Paradox command before M3. | An agent's own shell is such a program. It could have approved its own request. |
| 4 | Event journal, receipts, cursors and epochs. | [Row versions and "this changed" notices](../DATABASE.md#ground-rules). | They solve catching up over a network. A window on the same Mac can reload. |
| 5 | Checks ran in a fresh copy of the project. | Checks run where the agent worked, and [count only if nothing changed meanwhile](../DATABASE.md#snapshots-and-evidence). | A fresh copy has no installed packages and no `.env`. |
| 6 | Saving a project file put a temporary file beside it. | [Saved in place](../DATABASE.md#project-files) after a comparison, with both texts stored first. | An agent's `git add -A` could have committed the temporary file. |
| 7 | One worktree per task. | [One worktree per plan](../ENGINEERING_MANAGER.md#what-arrives-when), with tasks in order. | The second task started without the first one's code. |
| 8 | The first slice had no way to fail. | It passes only if the owner uses it for real work on three of five days. | An exit that always passes decides nothing. |
| 9 | M2 was one block with a trial at the end. | [Three usable releases](../IMPLEMENTATION_PLAN.md#m2--daily-switch), then the trial. | Daily value comes earlier, and problems show before the end. |
| 10 | Nothing was asked before an agent started in a new repository. | [A trust question](../SECURITY.md#trusted-direct-sessions-and-unattended-execution), asked again when agent settings change. | Codex records trust by itself, and Claude Code extends it to worktrees. |
| 11 | Codex's sign-in was taken for granted. | The same sign-in, [two fallbacks and a written question to OpenAI](../PROVIDER_INTEGRATIONS.md#codex-sign-in). | OpenAI recommends a newer route, and does not say whether a new app may start with this one. |

**Design changed as much as architecture.**

- One rule replaces three owners of the layout: [the sidebar fills the main pane and the companion follows](../UI_UX.md#one-window-a-sidebar-and-a-pair).
- The Inbox is the only list of what needs you. The Overview page is deleted.
- [Proof is drawn beside the code](../UI_UX.md#proof-you-can-see) in a color used for nothing else. Green had meant both "proven" and "added".
- The prototype tests [five hard screens and one live interaction](../DESIGN_PROTOTYPE.md#round-1--choose-a-direction) instead of three calm ones. Approval freezes less.
- The wireframes use original sample content. Mine had borrowed names from T3 Code's own screenshot.

## What the critic changed

The critic confirmed all eleven and attached conditions to three. All of these were adopted.

- **Honest levels.** HO-1, WS-3, A2 and A22 promised that agents survive a crash in M1. That promise moved to HO-7 and A25 in M2.
- **Approvals fail closed.** A request that was open during a crash is expired. A late click does nothing, and the provider has to ask again.
- **The Codex socket** lives in a folder only the user can open. Codex documents no access check of its own for it.
- **Storage gets its own thread from the start**, since `node:sqlite` blocks the thread it runs on.
- **The host never touches Electron's message port directly.** Without that rule, moving it out later would be a rewrite.
- **A test with no window open.** macOS may slow down such an app, so A2 runs agents for 30 minutes that way.

## Suggestions not adopted

| Suggestion | From | Why not |
|---|---|---|
| Codex as a plain terminal and notes as a plain text editor in M1 | Delivery | The owner made design and all three pillars core requirements. The first slice has to show whether the hard versions work, and E4 and E9 each have a fallback. |
| node-pty first, Orca's Rust host as the fallback | Reuse | node-pty terminals end with the process that holds them, so Claude sessions could never survive a crash. E18 decides with both at hand. **Later adopted after all:** the [trial](../../experiments/terminals/RESULTS.md) kept node-pty in a detached helper, and sessions survived. |
| A two-day trial of T3's server behind our own interface | Reuse | Two sources of truth for sessions, and its Claude route is the one the owner postponed. It is the [first thing to compare again](../decisions/0002-build-or-fork.md#what-would-change-this) if our provider work stalls. |
| `better-sqlite3` from the start | Reuse | It is a native part to rebuild with each Electron upgrade. It stays the fallback behind the storage interface. |
| Skip the component trials | Deletion | They give the only memory number we get before the design is fixed on Electron. |
| Apple Developer ID signing in M1 | Smallest architecture | One stable local identity is enough on the owner's own Mac. The paid membership waits for M3. |
| A search tool for agents over a project's notes | Design | An opened folder does most of this with no new tool. The search tool can follow. |
| Separate documents for the first two milestones | Deletion | One table now says [which rules apply when](../IMPLEMENTATION_PLAN.md#which-rules-apply-when). |

## Overlooked opportunities

**Taken into the first release**

- **Since you last looked.** A diff of everything that changed while you were away, whichever turn did it.
- **While you were away.** One line per finished session in the Inbox, built from records and without a model.
- **A second opinion.** A read-only Codex turn judges each criterion of a plan. It is an opinion and never counts as proof.
- **Notes that agents can read.** One folder per project, off until the user opens it.
- **Worktrees that are ready to use.** Paradox copies the ignored files a project lists in `.worktreeinclude`, a file that Claude Code and Orca already use.
- **Claude Code in matching colors**, and review comments pasted at its prompt with one click.

**Kept for later:** allowance left beside the agent picker, pointing at an element in the preview, and a second window, all from M3. Copying worktrees almost instantly with the Mac's own file cloning, once creating them feels slow. The broken proof line as the app icon, once the name is settled.

## Facts corrected

| The plan said | Correct |
|---|---|
| Orca's terminal host has about 5,800 lines of Rust | 8,649 lines, plus 2,193 lines of tests. The first count was my mistake. [Details](reuse-evidence.md) |
| Claude's hooks report every turn, edit and ending | `Stop` does not run when the user interrupts, edits by shell command are missed, and `SessionEnd` also runs on `/clear` |
| No secret ever reaches the database | True for raw terminal output and Paradox's own credentials. Codex conversations and check output can contain what an agent printed. |
| Updates arrive in M2, signing in M3 | Both arrive in M3. Electron updates only signed Mac apps. |
| A paid key is never used | Claude Code uses a key the user once approved. Paradox now [checks and asks first](../PROVIDER_INTEGRATIONS.md#which-route-is-paid). |

## How much this is worth

- **All eight reviewers were Claude models**, chosen by another one. When they agree, that is weak evidence. A review by a person or by another vendor's model would add more than a ninth Claude.
- **Nobody ran anything.** Provider behavior comes from documentation and published source, and macOS behavior partly from Orca's notes.
- **The critic judged six decisions from a summary**, without opening the sources: changes 3, 5, 6, 7, 9 and 11.
- **Severity and confidence are judgments.** The provider quotes and code references behind these changes were read again in the source before they went into the plan.
- **One reviewer broke the read-only rule.** It tried to write to and delete a scratch path outside this repository. The command failed, and nothing was written or removed.

**What stays most uncertain** is listed as [limits](../OPEN_QUESTIONS.md#limits-of-this-research) and as [assumptions that would change the plan](../ROADMAP.md#what-would-change-this-plan). The first ones to settle are the provider terms, the memory number and Claude Code inside our own terminal.
