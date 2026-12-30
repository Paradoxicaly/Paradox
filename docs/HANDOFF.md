# Paradox handoff · December 30, 2026 PT

## Status

**The design prototype is ready and waits for the owner.** The plan is complete and reviewed, and the riskiest technical questions have [measured answers](TECH_STACK.md#measured-in-experiments). The app itself is not started. Both decision records are still Proposed. Start at the [index](README.md).

**Next step:** the owner tries the [simple start with its tutorial](DESIGN_PROTOTYPE.md#a-simple-start) and the [orchestrator](DESIGN_PROTOTYPE.md#the-orchestrator) in the prototype. The great rulers of history are approved as the look, and the Blend layout stays. The [finish](DESIGN_PROTOTYPE.md#a-better-finish) was redone on December 30 and waits for the owner's judgment ([Q29](OPEN_QUESTIONS.md#for-the-owner)). Agents start with [all permissions open](SECURITY.md#all-permissions-open), as the owner decided on December 30. Two answers are needed before the real app starts: whether this layout is right, and when orchestration arrives ([Q33](OPEN_QUESTIONS.md#for-the-owner)).

## Rules still in force

- **No application code before the design is approved.** Since December 26 `prototype/` and `experiments/` are allowed beside `docs/` ([Q27](OPEN_QUESTIONS.md#settled)). Commit only when the owner asks, as on December 30.
- **No additional paid APIs, usage credits or overage** without the owner's approval. Use the included subscription.
- **Live provider tests** are allowed once the implementation reaches them. The owner signs in, and tests use officially supported interfaces only. Codex has run [short test turns](../experiments/providers/RESULTS.md). Claude Code was [started without a prompt](../experiments/providers/claude/RESULTS.md).
- **No external communication.** The [repository](https://github.com/Paradoxicaly/Paradox) is public since December 30, as the owner asked. Keep the owner's name, address and local paths out of it, and out of requests to outside services. The questions for [Anthropic and OpenAI](OPEN_QUESTIONS.md#for-outside-parties) are written down and have not been sent.
- Preserve existing work. Cite primary sources for new factual claims, and separate proposed targets from verified evidence.

## User decisions from two rounds of discovery

The owner added [later decisions](VISION.md#decisions-from-discovery) on December 25, 2026. Where they differ from this list, the later ones win. That includes live tests, which the owner has since allowed.

- Open-source, local-first premium AI development environment. Replace T3 Code and Orca for daily running and reviewing agents across projects first. A cohesive environment, no dashboard. T3-like project and thread history + conversation + adjustable diff, Orca-like persistent, customizable multiple agents, terminal, editor and preview splits. Restrained dense light/dark design.
- Three independently useful spaces. Workspace for development, Intelligence for the flagship engineering manager, Knowledge as a native standalone Obsidian-like system with or without code or agents. See VISION, UI_UX and MEMORY_SYSTEM for details. Application-managed local Markdown vault with database-backed indexing, relations, metadata and retrieval from day one. Full vision includes live Markdown, graph, backlinks, canvas, history, semantic/hybrid search, automatic connections, scope controls and synchronization.
- Codex and Claude Code both first-class. Preserve eligible users' existing subscription paths, native Claude terminal plus separate, explicit opt-in structured API chat. No billing fallback. Respect eligibility and auth restrictions. No live account tests. macOS daily driver first then Windows and Linux. No account required. Design from day one for live access to an awake host next, optional accounts, offline data sync, remote and always-on environments later.
- Default manager approves a plan once then executes scoped isolated edits and tests, with integration gated. Configurable, including later fully autonomous trusted projects. Direct bypass essential. One solo developer with agents. Challenge assumptions, high-quality concise decisions over filler.

## What happened, in order

| When | Work |
|---|---|
| Before this handoff | Earlier agents wrote 14 of the root documents, four research pages and ADR 0002. |
| December 25, first pass | Added the index, requirements, MVP, stack, ADR 0001, database, sync, diagrams, roadmap, implementation plan and open questions. |
| December 25, second pass | Applied the owner's decisions. Editor and preview moved into the first release, "should Paradox exist" became "where do its parts come from", and design became a gate before any feature code. Added the [prototype plan](DESIGN_PROTOTYPE.md) and [reuse evidence](research/reuse-evidence.md). |
| December 26 | [Independent review](research/architecture-review.md) with eight reviewers, then changes to almost every document. |
| December 26, later | The owner allowed the prototype. It was built in three looks, and experiments on terminals, diffs, worktrees, notes, Codex and Claude Code ran beside it. Then the owner paused the project. |
| December 29 | Resumed. The last 8 findings in the prototype were settled: 4 faults in the app, 4 in the checking script. The Mac window got a check of its own. The terminal results were checked independently, and the experiments were written into these documents. |
| December 29, later | The owner approved the ruler look and asked for the Blend layout around one orchestrator, with project tabs, files at hand and an inbox. It was built into the prototype. The check found one real fault on the way: xterm spreads the letters of rows it draws while hidden. `prototype/src/views/Term.tsx` holds the fix, and the app needs it too. |
| December 30 | The owner found the window too full and too hard for people new to AI, and wants agents to work without asking by default. The prototype now starts empty, teaches the first task on a practice page, hides developer tools behind a switch, and has a setting for permissions. |
| December 30, later | The owner liked it but found its finish and the practice page too plain, and showed Orca's dialogs as the level to reach. Type, colors, corners, dialogs and the bakery page were redone. The layout is the same. |
| December 30, night | The owner asked to commit everything, to make it open source, and for a browser inside Paradox. Local paths were removed from the results, and a license, a front page and a [list of borrowed parts](../THIRD_PARTY.md) were added. Then the [browser](DESIGN_PROTOTYPE.md#the-browser) was built into the prototype, with pointing at a part of a page. It is the first piece that really works, and [its rules](SECURITY.md#trusted-direct-sessions-and-unattended-execution) apply to the app as well. |
| December 30, later still | The owner asked for issues and for people to join. There are [14 issues](https://github.com/Paradoxicaly/Paradox/issues), a [guide for contributors](../CONTRIBUTING.md) and a clip on the front page. Read new comments there before you change something they are about. |

## What the review changed

| Topic | Now |
|---|---|
| [Stack](TECH_STACK.md), [ADR 0001](decisions/0001-technology-stack.md), [architecture](ARCHITECTURE.md) | The host lives inside the app. No separate background program, and no socket for commands before M3. Agents survive closed windows in M1 and crashes in M2. |
| [Database](DATABASE.md), [diagrams](diagrams/runtime.md) | Row versions and notices instead of an event journal. Project files are saved in place. Checks run where the agent worked. |
| [Requirements](PRODUCT_REQUIREMENTS.md), [MVP](MVP.md), [roadmap](ROADMAP.md), [plan](IMPLEMENTATION_PLAN.md) | Smaller M1 with an exit that can fail. M2 in three usable releases. A table that says which rules apply when. |
| [Interface](UI_UX.md), [design system](DESIGN_SYSTEM.md), [prototype](DESIGN_PROTOTYPE.md) | Rewritten. One layout rule, one Inbox, proof drawn beside the code, one reserved color, original sample content. |
| [Providers](PROVIDER_INTEGRATIONS.md), [security](SECURITY.md) | Codex sign-in with fallbacks. What Claude's hooks really report. A trust question before the first agent. Which route is paid. |
| [Open questions](OPEN_QUESTIONS.md) | Q15 settled. Q12 widened. Q30 and Q31 added. |

## Findings worth remembering

1. **Only running agents have to outlive the app.** Everything else can live inside it, which removes a second program.
2. **Starting an agent can trust a repository without asking.** Codex saves that trust by itself, and Claude Code extends it to every worktree.
3. **A native Claude session can say it is waiting**, through a documented terminal protocol and hooks. Both [worked in the real program](../experiments/providers/claude/RESULTS.md) at the start and end of a session.
4. **Opening an untrusted repository is riskier than it looks.** In a probe, `git status` ran a program chosen by the repository.
5. **Provider terms are not settled.** OpenAI recommends a newer sign-in and does not say whether a new app may start with the one planned here. Anthropic's terms leave open how they apply to a workbench like this. Both need written answers before anyone else gets a build.
6. **Combined-branch checks are not unique.** mergetrain already does this and works with Orca. E12 decides whether to use it.
7. **SSH socket forwarding cannot create a limited device.** Remote access uses a bridge command, and starts with the owner's own trusted computers.
8. **Keeping a program alive is easy, keeping its screen is not.** That is why node-pty in our own helper won over Orca's finished host.
9. **Something that moves costs more memory than something that is open.** [Numbers](PERFORMANCE.md#first-numbers)
10. **Stopping a Codex turn can leave its command running.** Paradox has to look and end it.

## Checks run on these documents

| Check | Result on December 26, 2026, unless dated otherwise |
|---|---|
| Internal links, anchors and table shape | December 29: 34 documents, and 533 links together with the experiment pages. No problems. |
| External sources | All 347 pages responded on December 26, 2026. This shows that they exist, not that every older claim still matches them. |
| Traceability | All 85 requirements have a proof, and a task in their milestone. No unknown or circular dependency among 79 tasks. On December 30 two requirements and one task were added for the browser. |
| Mermaid diagrams | All 18 render in the Mermaid copy bundled with VS Code, checked by eye. Not checked on GitHub. |
| Colors | Contrast and color-blindness distances calculated for both themes. [Values](DESIGN_SYSTEM.md#color-roles) |
| Privacy | No personal name, address or local path in any file |
| Small probes | SQLite, Git snapshots and untrusted Git configuration, on one Mac. [Results](TECH_STACK.md#observed-in-small-probes) |

Everything is committed and public since December 30. The source of T3 Code was read and never run. From Orca only the terminal host was built and run, for the trial.

## Remaining limits

- **Nobody has used it.** The prototype runs on invented data, and only its builders have tried it. Agents surviving a crash were tested with stand-ins and unsigned builds.
- **Every threshold is a proposal.** Milestones have relative complexity and no dates, because there is no pace to measure.
- **All reviewers were Claude models.** [How much the review is worth](research/architecture-review.md#how-much-this-is-worth)
- **Outside help is still missing** for provider terms, trademark, isolation and relay review.
- **M5 and M6 are deliberately coarse.** Plan them again when the milestone before each one ends.
- **Team allowance.** This work called no additional paid API. A usage limit interrupted the review once, and it continued after the reset. The session cannot see how much allowance remains.

The full list is in [limits of this research](OPEN_QUESTIONS.md#limits-of-this-research).

## For whoever continues

1. Read the [index](README.md), then this page. Do not start anything the owner has not asked for.
2. After a change to the prototype, run `npm run check` and `npm run check:window` in `prototype/`. Both must end without a finding.
3. Take the owner's remarks on the prototype, change it and show it again. Use no real project in it and nothing from another product.
4. Write the owner's approval into Q29. Only then does [M1](IMPLEMENTATION_PLAN.md#m1--first-slice) start. [What is still open in each experiment](IMPLEMENTATION_PLAN.md#experiments) is listed in the plan.
5. Still with the owner: the five-day log (M0-01), and about ten minutes of real work in Claude Code for E3.

## Sources already investigated

- https://www.electronjs.org/docs/latest/tutorial/process-model and https://www.electronjs.org/docs/latest/tutorial/security and https://v2.tauri.app/concept/process-model/ and https://v2.tauri.app/security/capabilities/
- https://react.dev/reference/react/useSyncExternalStore and https://svelte.dev/docs/svelte/svelte-reactivity and https://codemirror.net/docs/guide/ and https://microsoft.github.io/monaco-editor/typedoc/modules/editor_editor_api.worker.html
- https://nodejs.org/api/child_process.html and https://nodejs.org/api/net.html and https://github.com/microsoft/node-pty and https://github.com/xtermjs/xterm.js and https://learn.microsoft.com/en-us/windows/win32/procthread/job-objects
- https://git-scm.com/docs/git-worktree and https://docs.docker.com/engine/security/ and https://sqlite.org/wal.html (require WAL reset fix 3.51.3 or patched backport) and https://sqlite.org/backup.html and https://sqlite.org/fts5.html
- https://www.inkandswitch.com/essay/local-first/ and https://automerge.org/docs/reference/documents/conflicts/ and https://help.obsidian.md/sync/troubleshoot and https://code.visualstudio.com/docs/remote/remote-overview and https://docs.github.com/en/codespaces/about-codespaces/understanding-the-codespace-lifecycle and https://man.openbsd.org/ssh
- https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API and https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html and RFCs in SECURITY.
- Added on December 25: https://code.claude.com/docs/en/terminal-config and https://www.superlogical.com/rex/docs/build/program-status and https://iterm2.com/documentation-escape-codes.html and https://xtermjs.org/docs/guides/hooks/ and https://github.com/yongjip/mergetrain and https://man.openbsd.org/sshd_config and https://code.claude.com/docs/en/sandboxing
- Added during the review: https://developers.openai.com/siwc/token-sharing-open-source and https://code.claude.com/docs/en/hooks and https://code.claude.com/docs/en/permissions and https://code.claude.com/docs/en/authentication and https://code.claude.com/docs/en/legal-and-compliance and https://www.anthropic.com/legal/commercial-terms and https://www.anthropic.com/legal/consumer-terms
- https://www.electronjs.org/docs/latest/api/utility-process and https://www.electronjs.org/docs/latest/tutorial/fuses and https://www.electronjs.org/docs/latest/tutorial/message-ports and https://releases.electronjs.org/releases.json and https://developer.apple.com/documentation/technotes/tn3127-inside-code-signing-requirements
