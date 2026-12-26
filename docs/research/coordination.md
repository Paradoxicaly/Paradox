# What warrants a second agent?

Evidence reviewed December 25, 2026. These sources answer different questions. Vendor engineering reports are useful for mechanisms. Their throughput is a poor estimate for one developer on a laptop.

| Observation | What transfers | Where the analogy breaks |
|---|---|---|
| [Scaling agent systems](https://arxiv.org/abs/2512.08296) reports a large positive effect on decomposable financial reasoning and a large negative effect on sequential planning in the same study. | Predict independence before spending on another worker. Measure against a single agent with the same budget. | Neither effect size predicts repository success. A shared build system couples apparently separate edits. |
| [MAST](https://arxiv.org/abs/2503.13657) groups 14 failure modes into design, alignment and verification problems. | Record plan errors, handoff errors and false completion independently. Test the planner too. | A retrospective classification does not detect a bad run in real time. |
| [Anthropic research system](https://www.anthropic.com/research/multi-agent-research-system) reports roughly 15× chat token use for multi-agent research and 4× for agents in its setting. | Use isolated context for broad search, send compact outputs and set a shared cap. | Search benefits from independent evidence gathering. Editing one function often does not. The ratios are not pricing multipliers. |
| [Cursor's long runs](https://cursor.com/blog/scaling-agents) ran into bottlenecks with peer-managed shared locks, tried planner/worker separation and periodic judging. [Projects](https://cursor.com/changelog/projects) productizes coordination. | Centralize scheduling, give the planner explicit stopping conditions. | Recursive planning at that scale is an unnecessary source of latency here. |
| [Magentic-One controller source](https://github.com/microsoft/autogen/blob/main/python/packages/autogen-agentchat/src/autogen_agentchat/teams/_group_chat/_magentic_one/_magentic_one_orchestrator.py) tracks progress and stalls, replans. | Explicit progress records and a stall budget. | Asking a model to adjudicate each tick spends even on healthy runs. |
| [Symphony specification](https://github.com/openai/symphony/blob/main/SPEC.md) defines eligibility, workspace lifecycle, reconciliation, continuation and retries. | Own one dispatch authority, reconcile before spawning, keep issue state separate from attempts. | A tracker status is insufficient proof of a local edit or test. Do not execute repository hooks by default. |
| [Anthropic long-running harnesses](https://www.anthropic.com/research/effective-harnesses-for-long-running-agents) use incremental progress, version control and end-to-end checks. [Claude workflows](https://code.claude.com/docs/en/workflows) document replay constraints. | Write a checkpoint against a known base. Verify the actual interaction. | A worker able to edit its own proof can weaken it. Pin the acceptance contract outside the workspace. |
| [Temporal event history](https://docs.temporal.io/workflow-execution/event) separates replay from effects. [T3 portable handoffs](https://github.com/pingdotgg/t3code/blob/v0.1.18/docs/user/portable-handoffs.md) document omitted context. | Persist intent and result independently. Always show omitted material. | A session transcript cannot reconstruct a live terminal or confer permission to retry. |

## Design contest

| Control pattern | Strongest case | Failure under this workload | Verdict |
|---|---|---|---|
| Single manager LLM with tools | Ambiguous research and adaptive sequencing | Loses constraints on compaction, can approve its own mistake | Planner only |
| Recursive hierarchy | Independent repositories with stable APIs | Cost, duplication, unclear cancellation tree | Later, one bounded level only if measured |
| Deterministic queue | Repetitive, known steps | No dependency semantics | Direct tasks, retry timers |
| Frozen DAG | Auditable ready sets, critical path | Unknown work emerges | Immutable versions, explicit amendments |
| Events alone | Reactive clients, historical inspection | Event storms, implicit loops, two writers | Wake one scheduler on changes and reconcile periodically |
| Shared blackboard | Common facts and artifacts without pairwise chatter | Poisoning, overwrite, stale state | Append scoped evidence references with readership controls |
| Peer debate | Competing hypotheses on a difficult diagnosis | Correlated mistakes and chatter | Optional compare action, independent reports, no automatic debate |
| Hybrid | Mixed known constraints and uncertain implementation | More policy logic to test | One author proposes, deterministic host disposes, independent checks constrain both |

## Falsifiable experiment

Pre-register 24 tasks split evenly between independent changes, serial changes, cross-cutting migrations and under-specified requests. Cover at least three repository shapes. Freeze initial commits, dependency caches, prompts, tool grants, hidden checks, time and spend ceilings. Randomize order within task. Compare a direct worker, planner plus one worker, and planner plus up to two workers. Repeat three times with fresh state, record model versions, include failures/timeouts. Replays test plumbing only. Live runs require explicit spend authorization.

Blind review the final tree and check whether a necessary clarification was asked. Count incorrect green results first, then accepted outcomes per dollar, intervention minutes, elapsed time to accepted result and total review burden. Publish paired per-task deltas, medians, ranges and bootstrap uncertainty by task, not by repeated turn. An exploratory small panel cannot establish general superiority. Keep the parallel default off unless the independent stratum improves materially without a correctness regression. Keep serial work serial regardless of aggregate wins.
