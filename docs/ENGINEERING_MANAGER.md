# Intelligence · engineering manager

**Product contract** — Turn an objective into a reviewable change, preserve the user's authority over what counts as done, and stop when the plan or evidence breaks down. No manager call when a user starts a direct session. Intelligence can also plan without launching anything.

## What arrives when

**The owner asked on December 29 for one orchestrator at the center**: name a project, say what should get done, and hear only about decisions. The [prototype](DESIGN_PROTOTYPE.md#the-orchestrator) shows it. [Q33](OPEN_QUESTIONS.md#for-the-owner) asks how much of it moves to M2. Until then this table stands.

Intelligence starts useful and supervised, then earns independence. The same plan page grows through all of it. Only the M2 column is built for the first release. Everything after this section describes M4.

| | First release, M2 | M3 | M4 |
|---|---|---|---|
| **Plan** | Written by hand, or drafted by Codex in a [read-only run with a fixed output shape](https://developers.openai.com/codex/noninteractive) | Same | Graph checks and a cost range |
| **Start** | The user starts each task | Same | One approval starts every task in scope |
| **Run** | Ordinary supervised sessions, with Codex or Claude Code. The plan has one worktree and its tasks run there in order. | A task may run beside another in a worktree of its own, and counts once the branches are combined | Isolated attempts, two at most |
| **Prove** | Named checks. Each criterion shows its evidence or says it has none. A second opinion on request. | Checks on the combined branches | An independent checker and reviewer |
| **Integrate** | The user, in Git | Commit, push and pull request with a preview | A separate decision, bound to one tested candidate |

The first release never decides that a task is finished and never starts one. It removes the bookkeeping: which agent has which task, what changed, and what nobody has checked.

**One worktree per plan** lets the second task build on the first without a merge, and one check covers everything so far.

**A second opinion** is one click. A read-only Codex turn compares the changes with each criterion and answers met, not met or cannot tell, with its reason and the lines it looked at. The page labels it as an opinion, names the model and marks it outdated after the next change. It never counts as evidence. It is most useful for finding what a passing check does not cover.

## A worked run

This is the full manager of M4.

A user asks, “Let me export the filtered issue list as CSV.” On initial inspection there are 50 visible rows of 8,240, some private fields and an existing permission-aware JSON exporter. The planner cites the files it inspected and asks one consequential question about current page versus all filtered rows. It proposes reusing the existing field allowlist and excluding inaccessible rows. The user chooses all filtered rows. This is saved as criterion C1. A styling detail follows project conventions without interruption.

| Task | Inputs and ownership | Acceptance evidence |
|---|---|---|
| A. Define contract | Read existing JSON path, confirm auth, column order and escaping. Own contract fixture. | C1 spans pages, C2 excludes inaccessible rows/columns, C3 preserves Unicode, escapes commas and handles spreadsheet-sensitive fields per approved policy. Human confirms fixture. |
| B. Implement endpoint | From A's checkpoint. Own server exporter and unit tests. | Fixture and denial tests, resource cap on a large dataset. |
| C. Add action | From A's checkpoint. Own list UI, client and UI tests. | Keyboard action, busy/error state, correct filters sent, no duplicate submit. |
| D. Integrate and verify | Combine A, B, C on fresh candidate. No worker owns proof storage. | Run frozen contract and existing suites. Browser selects a filter, exports, parses download and compares contents with a known allowed set. Check failed requests too. |
| E. Independent review | Read the combined diff against C1–C3 and the UI requirements without worker conclusions. | Locate omissions, test edits, permission regressions and contradictory evidence. Return findings or explicit residual risk. |

~~~mermaid
flowchart LR
  A[Approved contract A] --> B[Endpoint B]
  A --> C[Interface C]
  B --> D[Candidate D]
  C --> D
  D --> E[Independent review E]
  E --> G{Current checks and policy}
  G -->|yes| H[Integration decision]
  G -->|no| I[Repair request or amended plan]
~~~

If B changes the shared contract, invalidate C's dependency snapshot. Stop downstream dispatch, compare the change, propose a revision and preserve C's work for rebase. If integration tests show C requests only page 1, show the failing interaction. Ask for a targeted correction against the same contract. If the planner misunderstood which rows were intended, version the plan and request new consent. More workers cannot repair the wrong acceptance criteria.

## From objective to permission

1. Capture intended outcome, exclusions, target host/repo/base, permitted data destinations, user constraints, time and cost ceiling. Unknowns remain visible. Inspect only trusted, selected paths and authorized tools. Read manifests, tests, dirty status, related symbols and relevant verified notes before drafting. Skip ignored secrets, generated bundles and unrelated history.
2. Ask when answers change scope, reversibility, data exposure, billing, compatibility or the definition of success. Bundle independent questions. Show a proposed default and the affected task. Continue harmless independent analysis. Never infer permission from silence.
3. Show an editable plan with assumptions, criteria, task inputs, dependencies, write areas, verification commands, runner profiles, budget ranges including review, isolation and expected outputs. Dragging an edge reruns cycle and conflict checks. Compare **one worker** with planned concurrency and explain the trade. Permit manual assignment, direct takeover or saving a plan without execution.
4. On approval freeze a plan version. Resolve runner, policy, environment and dependency identities at dispatch. The user can narrow permissions immediately. Expanded scope, new billable route, changed external destination, relaxed evidence, different base or larger ceiling requires new authority. Retain unaffected evidence only if its input identity still matches.
5. Present one live row per task. Surface blocked reason, last meaningful progress, changed files, usage quality and next decision. Connect to raw permitted evidence on demand. Offer Pause dispatch, Stop running, Revise plan, Inspect and Take over as distinct actions.
6. Return a review package with criteria, outcomes, changed paths, unresolved risks, costs including failed attempts, artifact links, integration target and optional knowledge proposals. A user can archive unfinished work. Record waivers separately from passes.

## Responsibility assignment

| Decision | Model contribution | Enforced by software or human |
|---|---|---|
| Intent and code understanding | Suggest interpretation, affected symbols, missing constraints | Human resolves high-impact ambiguity. Host validates references and current revision. |
| Plan | Propose tasks, dependencies, expected writes, checks and estimates | Validate graph, inputs, cost exposure and evidence coverage. Reject unverifiable “looks complete.” |
| Routing | Suggest role and required capabilities | Filter by grants, supported controls, location, privacy, cost and health. Show the selected route. |
| Progress | Diagnose a novel failure from a bounded excerpt | Scheduler owns attempts, deadlines, quotas, leases, cancellation and backoff. |
| Quality | Review for omissions and unintended behavior | Independent runner records actual checks. Human or preconfigured policy controls integration. |
| Memory | Draft a cited lesson or detect contradiction | Host limits destinations. User controls promotion, expiry, deletion and reuse. |

### Autonomy profiles

| Profile | Allowed by default | Stop conditions |
|---|---|---|
| Plan only, from M2 | Approved read set, no project commands or writes | Any execution |
| Supervised, from M2 | Per-task start, provider's own approvals, named checks | Next task, scope change, integration |
| **Approved plan**, from M4 | After one approval, bounded isolated tasks, named checks, one budgeted repair when specified | Scope or cost expansion, unknown effects, missing proof, integration |
| Trusted autonomous, later | Explicit project, runner, branch, action, destination, budget and expiry allowlist. May plan through local integration unattended. | Outside policy, unverifiable effect, conflict, stale or failed check, exhausted cap or revocation |

Full autonomy is possible inside a declared envelope. Default-off publish, push, PR creation, deployment, destructive operations and secret access each need a separate grant. No model can issue or widen one. Trust binds to a particular local installation and repository identity. A cloned policy file never grants execution. A user-controlled Claude Code terminal can be a manual task with explicit result submission. It cannot receive concealed manager keystrokes or inherit an unattended execution label.

## When the manager is wrong

- **Wrong goal, correct code.** Keep the original request next to the criteria and ask a reviewer to find missing requirements before checking implementation. Use an example and counterexample supplied by the user. Freeze required checks outside the writable tree.
- **Wrong decomposition.** Compare predicted and actual changes after each checkpoint. Collapse coupled tasks into one new attempt. Show sunk cost. A cycle or missing criterion is rejected before any worker starts.
- **Wrong recovery.** Allow one bounded diagnosis for a new failure signature. A second equivalent failure goes to the user. A failed review cannot recursively spawn reviewers. Planner crash leaves a draft. An approved graph continues only within its existing envelope.
- **Compromised plan or reviewer.** Treat all generated instructions, repo files and notes as data. No generated test result satisfies a runner requirement. A reviewer can flag issues, never change policy. A policy violation pauses the affected branch and records what may already have happened.
- **User disagrees.** Fork the plan, withdraw pending approvals and stop affected work. Show preserved patches and irreversible effects. Compare before discarding. Local undo is a new operation on a recovery branch.

See [runtime semantics](AGENT_ORCHESTRATION.md), [primary research and experiment](research/coordination.md), [security gates](SECURITY.md).
