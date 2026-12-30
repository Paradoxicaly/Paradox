# Runtime contract for managed work

**Applies from M4. Build none of it earlier**, unless the owner decides otherwise in [Q33](OPEN_QUESTIONS.md#for-the-owner). The first release starts every task by hand and needs no scheduler, claim, lease, fence or budget. This page exists so that the first release does nothing that would have to be undone. [What arrives when](ENGINEERING_MANAGER.md#what-arrives-when)

One scheduler per host. One execution host per objective version initially. A direct session uses the same process supervision, storage and policy primitives without a plan or a planner. The scheduler is deterministic given recorded inputs including time, random jitter, approvals and model outputs. Replaying history must never invoke a tool.

## Lifecycle and invariants

An objective has a current plan version (draft, awaiting approval, approved, superseded, closed). Execution can be paused independently. An editable draft never changes the approved graph in place. Tasks describe outcomes. Attempts bind an outcome to one runner and one set of inputs. Session, task and attempt are distinct. A retry produces another attempt.

| Task state | Permitted exit and condition |
|---|---|
| planned | blocked until plan approval, or cancelled |
| blocked | ready when prerequisites have current accepted checkpoints and required grants exist. Explicit reason for unmet budget, isolation, dependency or provider. Failed dependency never silently skips a check. |
| ready | running after atomic claim, reservation and effect intent. Return to blocked if conditions changed. |
| running | waiting for input, verifying, retry_wait, failed, uncertain or cancelling. A launching attempt is already reserved. |
| waiting | running after valid reply, blocked if an unstarted action loses eligibility, uncertain if connection lost during effect, cancelling or failed on expiry |
| verifying | accepted for the declared artifact, failed, retry_wait for approved repair, uncertain on verifier loss or cancelling |
| accepted | historical checkpoint. Mark validity stale separately when dependencies change. Rework creates a replacement task revision. |
| retry_wait | ready after timer and fresh checks, blocked or cancelled |
| uncertain | reconcile into running, verifying, failed or cancelled only after determining outcome. Otherwise quarantine and ask. |
| cancelling | cancelled after termination confirmed, uncertain if unconfirmed, or record a completed effect that won the race |
| failed / cancelled | terminal for this revision. User restart creates a linked revision. |

Unstarted tasks can cancel immediately. Pause freezes dispatch, retries and new grants. Running work may finish its current authorized unit. Offer hard stop separately. Objective status derives from current required tasks, verification and integration record. “Ready for review” never means “integrated.” A rejected candidate remains inspectable.

### Dispatch pseudocode

~~~text
on change, startup, or reconciliation deadline
  reconcile owned processes, pending effects, quotas and input versions
  for eligible task in stable order (explicit priority, age, critical path, id)
    resolve current runner and policy; skip with reason if unavailable
    form snapshot of plan, predecessor artifacts, grants and target
    in one short transaction
      compare versions again, require no live claim and no unknown prior effect
      reserve shared budget and host capacity; issue increasing fence
      save attempt, intent, task transition and journal entry
    worker validates fence, expiry, policy and cancellation again
    submit once, record native handle or ambiguous delivery
on result
  match attempt, fence and input identity before changing current state
  retain late results as historical; settle actual usage even for stale attempts
~~~

A database transaction cannot cover starting a process, so a crash between the two leaves an unknown outcome. Use the provider's operation IDs where they exist. An expired lease keeps an old worker from saving results. It does not stop that worker. Before starting a replacement, confirm that the old process is gone, or retire its whole environment.

## Selecting and feeding workers

Start with one generalist. Split only for disjoint ownership, stable inputs and a plausible reduction in elapsed time after startup, review and merge. Two concurrent workers is an initial maximum, configurable after measurement. Reserve capacity for the UI, verifier and terminal. Queue when memory pressure, file watchers, disk or provider rate budgets are high. Avoid starvation by aging queues per project and capping per-project concurrency.

Filter profiles by data location, effective policy, tool permissions, cancellation, isolation, context, budget and verified availability. Prefer the user's pinned profile, then demonstrated task fit, then lower expected total cost including retries. No learned router until enough comparable outcomes exist. A substitute with changed billing or disclosure requires consent. Native children count against the same cap or disable delegation when their bounds cannot be enforced.

Construct a packet containing goal and exclusions, current criterion IDs, dependency receipts, allowed paths, relevant symbols and notes, known failed approach, tool restrictions, stop rule and result format. Content is cited and untrusted. Preserve the latest user instruction and reserve output/tool space before memory. On pressure, drop low-ranked snippets, substitute references and checkpoint work before compaction. If required material cannot fit, split or stop. Share status events and artifact IDs instead of full peer transcripts. No model on heartbeats. One planner call, optional clarification, targeted worker turns and one independent review are the initial call budget outline.

## Expenditure

Hold budgets at objective, provider and host levels. Reserve estimated upper bounds for startup, tool output, review and verification before launch. Count outstanding reservations alongside settled usage. Use a hard monetary label only when the entire route has enforceable bounds, including child activity and in-flight usage. Otherwise offer turn, elapsed time and concurrency ceilings plus estimated warnings. Strict money policies reject routes with unknown exposure. Unknown usage holds its reservation pending reconciliation. No automatic switch from subscription to key.

Illustrative units, independent of currency. With 100 authorized, reserve 20 for review and 10 for integration. Two workers at 35 exhaust capacity. A third task cannot start. If one settles at 24, 11 become free. A 15-unit retry still waits. Reducing the cap stops new dispatch and asks whether to interrupt running work.

## Conflicts and integration

- Resolve common repository and base identity, paths, manifests, generated artifacts, port needs, lockfiles, databases and migration order. Treat a shared lockfile or API contract as an explicit serial task. Separate build output, temp directories, ports, test data and caches that can be poisoned. Worktrees share Git metadata and the host.
- Monitor tracked and untracked changes, deletions, renames, modes, submodules and out-of-scope writes. File watchers are hints. Re-scan at barriers. Out-of-scope writes pause the task. Enforcement requires an isolated filesystem. Overlap is a warning even if different hunks merge.
- Capture immutable input manifests, including selected dirty content, untracked inputs and toolchain identity. Exclude secrets and disclose omissions. Unreproducible inputs weaken evidence. Only include a dirty base after explicit selection. Trial merge committed checkpoints in topological order using [merge-tree](https://git-scm.com/docs/git-merge-tree) in trusted isolation. Distinguish clean, conflict and command failure. Validate the actual resulting tree. Semantic conflicts need tests.
- Create an integration candidate in a disposable checkout. Use a clean verifier with separate writable output and no worker credentials. Pin check definitions, fixtures and environment. Flag changes to tests and snapshots. Store exit status, discovered test count, skipped tests, stdout digest, duration and artifacts. Zero tests, unavailable checks or flaky retries stay visible. Browser proof uses a fresh profile and synthetic fixtures, assertions on state and a redacted trace on failure. [Playwright traces](https://playwright.dev/docs/trace-viewer) can include sensitive data.
- Independent reviewer receives the original objective, criteria, combined change, risks and evidence. Require file-specific findings and unresolved uncertainty. Separate model/context helps but cannot guarantee independence. Critical work requires a human.
- Integration grant binds plan, target repo/ref, old target OID, candidate tree/commit, check configuration, evidence set and policy version. Compare again after acquiring a per-repo writer lock. Prefer a new review branch. For an authorized non-checked-out ref use [conditional update-ref](https://git-scm.com/docs/git-update-ref). Never move a checked-out user's branch behind their working tree. Provide a guided clean fast-forward or handoff. Push and PR remain distinct effects. Changed base or edits invalidate the decision and require a fresh candidate.
- Preserve checkpoints after failure. Review rollback as a new revert or recovery branch. Never force a reset of a user's checkout. Remove worktrees only after confirming ownership, no live processes, no unique unpreserved changes and explicit cleanup policy. No check sees everything: [in a test](../experiments/repos/worktrees/RESULTS.md) edits hidden by `skip-worktree` and an ignored draft got past ours. So Paradox moves the folder to the Trash and never deletes it, and recovery after a crash never deletes a branch.

## Recovery table

| Observation | Action |
|---|---|
| Heartbeat missing | Distinguish host sleep, slow build, provider wait and idle worker. Probe process identity and last progress. Surface an overdue state, then interrupt by deadline. |
| Three identical tool/result signatures with no new evidence | Stop further spend where controllable, show loop, allow one budgeted strategy change. Ignore legitimate polling with declared deadlines. |
| Rate limited before acceptance | Honor retry-after, otherwise bounded exponential delay with jitter. Two transport retries maximum within deadline. No parallel fallback. |
| Login expired, quota exhausted or permission denied | Block for explicit action. Never retry a denial as another identity. |
| Crash during submission, external write or verification | Reconcile operation ID, provider history, process identity, Git refs and receipts. Repeat only provably safe reads or disposable checks. Unknowns stay uncertain. |
| Stop requested | Fence dispatch and grant issuance, cancel descendants, ask native runtime to interrupt, allow grace, terminate owned process group or job, verify exit. Report remote uncertainty, retained patches, expenses and external effects. |
| Corrupt or stale event | Reject version mismatch, rebuild authorized snapshot, preserve diagnostic metadata. Late data cannot promote a replacement attempt. |
| Disk full or journal unavailable | Refuse new effects, stop controllable work safely, surface recovery. Reconcile before releasing reservations. |

[Data relationships](DATABASE.md) · [diagram set](diagrams/runtime.md) · [fault tests](TESTING.md)
