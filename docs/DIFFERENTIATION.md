# Where a switch is worth it

**This page no longer asks whether to build Paradox.** The owner settled that on December 25, 2026. It asks where effort makes Paradox better than what people already have, and where effort only catches up.

[Orca bots](https://github.com/stablyai/orca/blob/v1.4.323/docs/site/content/docs/bots/index.mdx) offer persistent context and delegation. [T3](https://github.com/pingdotgg/t3code/blob/v0.1.18/docs/user/portable-handoffs.md) documents context transfer. [Cursor Projects](https://cursor.com/changelog/projects) coordinates longer efforts. [Copilot Memory](https://docs.github.com/en/copilot/concepts/prompting-and-context/copilot-memory) checks citations. [GitHub reviews](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches) can dismiss stale approvals. None of those primitives alone would make Paradox different.

**Test this interaction** — A task changed an API and a client. Both workers report success. Open the combined diff. A failed end-to-end check links to the mismatched field, a related decision and its source. Fix the field by hand. The previous review immediately becomes historical. Run the relevant check on a fresh combined snapshot, inspect the result, then accept. Send a selected, editable explanation to another harness. Follow the saved note back to the original evidence a week later.

The opportunity is continuity of evidence from dirty files through integration across harnesses, with a useful private knowledge tool attached. This is a hypothesis about quality of interaction, not a claim of category exclusivity.

## The strongest counterexample

[mergetrain](https://github.com/yongjip/mergetrain) already does the integration half. It is an MIT-licensed local merge queue for parallel coding agents and works with Codex, Claude Code, scripts and people. It accepts committed branches by exact commit and tests them as one combined tree. Its approval names those commits and the target base, so a changed branch or a moved base cannot reuse it. After an interrupted push it works out whether the push landed. It also publishes a guide for Orca worktrees. Someone who runs Orca with mergetrain, and has configured a test gate, gets combined checks and stale-approval protection today.

So "we catch a stale combined test" does not set Paradox apart. What its README leaves open is narrower.

| Left open | Why it could matter |
|---|---|
| Uncommitted edits made during review | It takes clean, committed branches. A hand fix halfway through a review sits outside its queue. |
| A place for a person to review | Its comparison table lists no code-review interface. |
| Evidence tied to criteria, decisions and notes | It describes records of trains, checks and pushes. It mentions no link to requirements, design decisions or notes. |
| Moving a half-finished task between agents | Its work begins when a branch is committed. |

[E12](IMPLEMENTATION_PLAN.md#first-in-m3) tests whether Paradox should drive mergetrain instead of rebuilding its queue. If the four rows above do not change a real decision during the [switch trial](MVP.md#the-switch-trial), combined-change evidence is a feature to integrate, and effort belongs in design, review, plans and notes.

## Investment screen

H/M/L are directional product judgments for a solo builder. Value is frequency × consequence for the first user. Feasibility is confidence with existing interfaces. Cost includes upkeep. Difference compares with closest products. Durability estimates how much advantage remains after competitors copy the UI.

| Bet | Value | Feasibility | Cost | Difference | Durability | Decision and falsifier |
|---|---|---|---|---|---|---|
| One coherent, beautiful app for sessions, plans and notes | H | M | H | M | M | First. The owner approves it as a prototype and again at each milestone. Wrong if people still keep a separate notes app and plan file open. |
| Persistent splits and project switching | H | H | M | L | L | Essential. Time three project switches against current tools. |
| Light editor and preview beside the work | H | H | M | L | L | Essential, to stay in one window. Keep it light. Count quick edits finished without another editor. |
| A plan that tracks Codex and Claude work and names missing evidence | H | H | M | M | M | First, supervised. Count tasks started from a plan. |
| Editable agent handoff with omissions | H | H | M | M | M | Early, in M3. Count repeated explanations and wrong assumptions. |
| Checks linked to exact combined change | H | M | H | M | M | First manual, then automatic. Reject if any stale pass looks current. mergetrain covers committed branches, so the difference is uncommitted edits, review and linked decisions. |
| Standalone linked notes with code provenance | H | H | M | M | H | First. Can a non-coder use it for a week? |
| Automatic context optimization | H | M | M | M | H | Compare ablations with no retrieval, including disclosure errors. |
| Execution timeline and recovery | H | H | M | M | M | Reopen historical evidence, separate restore branch. No reverse execution promise. |
| Predictive conflict warning | H | M | M | M | M | Start with paths and trial merges. Measure disruptive false alarms before semantic models. |
| Natural language project management | M | H | M | L | L | Plan drafts. Keep tracker sync one-way until reconciliation is clear. |
| Reusable agent workflows | M | H | M | L | M | Save a proven plan as data with grants removed. Require three repeats first. |
| Onboarding map and documentation | M | H | M | L | M | Generate cited drafts on request. Track accepted changes, detect drift. |
| Agent analytics | M | M | M | L | M | Local per-task usage and review burden. No raw universal model leaderboard. |
| Intelligent model routing | M | L | H | L | M | Filter by capability and budget. Require comparable task histories and consent before learning. |
| Cross-project intelligence | M | M | H | M | H | Explicit collections only. One cross-scope leak blocks release. |
| Proactive maintenance | L | M | H | L | L | Defer scheduling until idle spend, interruption and privilege are controlled. |
| Whole-vault graph and canvas | M | H | M | L | L | Provide for thinking and navigation. Measure whether users find prior work faster. |
| Always-on hosted execution | M | M | H | L | L | Validate with a user-controlled remote host before operating infrastructure. |

Potential long-term advantage comes from a reliable compatibility suite, trusted recovery behavior and user-curated links that grow more useful over time. The user must be free to take those links elsewhere. If tying evidence to snapshots shows no advantage in the trial, put that effort into switching, notes and plans before adding more agents.
