# Market evidence and research limits

[Comparison](../COMPETITIVE_RESEARCH.md) · [Matrix](../FEATURE_MATRIX.md)

Checked December 25, 2026 PT. Public GitHub issue dates below use UTC, so the final evening in California includes some December 26 filings. Open means the repository still listed the thread as open at inspection. It does not establish current reproduction, prevalence or lack of a fix. The sample targets failures that would affect the proposed workflow. It is unsuitable for ranking satisfaction or reliability.

## What users and maintainers reported

| Source and date filed | Status at inspection and scope | Reproduction to add to a product trial |
|---|---|---|
| [Orca #8377](https://github.com/stablyai/orca/issues/8377) · Jul 12 | Open consolidated request for viewing multiple worktrees side by side. Splitting within a worktree solves a narrower problem. | Watch a long test in project A while reviewing B. Count switches required to answer a question about A. |
| [Orca #14832](https://github.com/stablyai/orca/issues/14832) · Aug 16 | Open with documented partial fixes. Automated mailbox delivery could interact with a human draft. | Type a multiline draft and leave it idle during a worker notification. Verify the text never changes or sends. |
| [Orca #52547](https://github.com/stablyai/orca/issues/52547) · Nov 29 | Open request from a user running 1.4.281 on two desktops. Same remote conversations, different open tabs. | Connect two desktops. Check which tabs, focus, drafts and unread markers follow the user. |
| [Orca #76221](https://github.com/stablyai/orca/issues/76221) · Dec 21 | Open Windows 1.4.316 report of high idle CPU, memory growth and a hang after a long native Codex chat. | Repeat a large transcript resume and measure both foreground and idle time. Keep the OS and build in the record. |
| [Orca #77861](https://github.com/stablyai/orca/issues/77861) · Dec 22 | Open request for ongoing replication of separately hosted bot memory and skills. | Edit the same decision on two independent hosts. Document conflicts separately from remote control of one host. |
| [T3 #15579](https://github.com/pingdotgg/t3code/issues/15579) · Oct 4 | Open report of roughly 2.7 GB across 13 hidden browser previews. No current reproduction established. | Leave previews open, switch threads, settle and archive them. Count surviving renderer processes at each step. |
| [T3 #42123](https://github.com/pingdotgg/t3code/issues/42123) · Nov 24 | Open report of a 20–60 second first turn after idle release on a long Codex conversation. | Separate time to first visible transcript, provider ready and first model response. Compare warm and cold cases. |
| [T3 #55883](https://github.com/pingdotgg/t3code/issues/55883) · Dec 14 | Open Linux headless 0.1.16 report of V8 heap exhaustion after 37 hours. Cause unconfirmed. | Record process memory, active sessions, polling and abandoned subscriptions during a long host run. |
| [T3 #64425](https://github.com/pingdotgg/t3code/issues/64425) · Dec 24 | Open maintainer-side scenario derived from a PR. The filing explicitly says it was not rerun. | Stop after restoring files, edit one externally, then restart. A repeated recovery must preserve the intervening edit. |
| [T3 #66071](https://github.com/pingdotgg/t3code/issues/66071) · Dec 26 UTC | Open report that a disconnected machine still appeared selectable. | Drop host B with the destination picker open. Verify that a draft cannot silently move to a different machine. |
| [Cursor forum, posts 8–11 and 21](https://forum.cursor.com/t/cursor-3-agents-window/156509) · Apr 2–3 | Historical launch discussion. A user praised the new window while missing theme continuity. Others questioned discoverability and SSH workspace switching. Current status unknown. | Ask a new user to find the manager, switch projects and return to the existing editor with shortcuts intact. |

## Resource evidence

- [T3 regression suite](https://github.com/pingdotgg/t3code/blob/v0.1.18/docs/internals/16_performance-regressions.md) measures startup, wire transfer, server, web and mobile separately, alternating reference builds to reduce drift. The [transfer fixture](https://github.com/pingdotgg/t3code/blob/v0.1.18/apps/server/benchmarks/fixtures/transferBudget.ts#L1-L7) includes ten historical turns with five tools each and a 1.1 MB measured MCP result. These are input sizes. They do not predict a laptop's memory usage. [0.1.18](https://github.com/pingdotgg/t3code/releases/tag/v0.1.18) defers command-based MCP server startup until first use.
- [Orca's resource manager](https://github.com/stablyai/orca/blob/v1.4.224/docs/site/content/docs/settings.mdx) surfaces CPU, memory and disk scans. Its [experimental hibernation](https://github.com/stablyai/orca/blob/v1.4.224/docs/site/content/docs/agents/hibernation.mdx) defaults off. The default idle interval when enabled is thirty minutes. It excludes active typing, mobile control and unsettled dispatches. Compare against T3’s reported cost of resuming after release before choosing a timeout.
- [OpenCode 2.6.0](https://opencode.ai/changelog/v2.6.0) reports Windows Task Manager lows of 40 MB CPU-side and 90 MB GPU-side memory after the move to Rune. These vendor figures and the individual reports above have different measurement boundaries. Neither gives a cross-product speed ranking.
- A fair trial would replay the same local worktree, fixtures and revisions on one machine with one and several active projects. Record time to useful input, switching latency, background CPU, memory by process group, worktree disk growth, transferred bytes and recovery outcomes. Measure provider/network latency separately. Report cold and warm runs with medians, tail latency, sample counts and machine details. No such measurements were run here.

## Reuse boundaries

| Component | License evidence | Practical handling |
|---|---|---|
| [T3 Code](https://github.com/pingdotgg/t3code/blob/v0.1.18/LICENSE) and [Orca](https://github.com/stablyai/orca/blob/v1.4.323/LICENSE) | MIT at the pinned tags. [T3 trademark policy](https://github.com/pingdotgg/t3code/blob/v0.1.18/TRADEMARK.md) separately covers branding and trade dress. | Keep required notices with reused source. Use original identity and visuals. Audit bundled dependencies separately. |
| [OpenCode](https://github.com/anomalyco/opencode), [Paradev](https://github.com/ParadevAI/Paradev), [mergetrain](https://github.com/yongjip/mergetrain) | Repositories identify MIT. | Check the actual package, assets and revision before extracting code. |
| [Codex](https://github.com/openai/codex) and [Vibe Kanban](https://github.com/BloopAI/vibe-kanban) | Apache-2.0 repositories. | Track notices, license text and changes. Hosted services and account access are separate. |
| [Zed](https://github.com/zed-industries/zed), [Warp](https://github.com/warpdotdev/warp), [cmux](https://github.com/manaflow-ai/cmux) | Zed primarily GPL-3.0-or-later with marked Apache components. Warp names two MIT UI crates, with the remainder AGPLv3. cmux describes its GPL license. | Treat as design references pending component-specific license review. |
| Other product surfaces | No general code or asset reuse grant established by the linked docs. [Claude Code](https://code.claude.com/docs/en/legal-and-compliance) has product-specific conditions. | Prefer supported integration surfaces and original implementation. Product screenshots and logos are separate from code licensing. |

No third-party implementation was imported into the project in this research pass.

## Demonstrations to compare side by side

| Public demonstration | Behavior to look for | What the demo cannot establish |
|---|---|---|
| [T3 product gallery](https://t3.codes/) and [release tour](https://github.com/pingdotgg/t3code/blob/v0.1.18/README.md) | Parent and child threads, attention on a phone, selection across computers | How quickly a disconnected provider resumes |
| [Orca terminal splits](https://github.com/stablyai/orca/blob/v1.4.224/resources/onboarding/feature-wall/tile-02.gif) and [mobile companion](https://github.com/stablyai/orca/blob/v1.4.224/docs/assets/feature-wall/mobile-companion-app-showcase.gif) | Pane organization and steering existing host work | Survival after reboot or availability while the host sleeps |
| [Conductor walkthrough](https://www.conductor.build/docs/concepts/workflow) | Trace an inline comment into the next iteration, then through checks and archive | Whether a local test still covers a later edit |
| [Cursor Projects scenarios](https://cursor.com/blog/projects) and [computer-use examples](https://cursor.com/changelog/02-24-26) | Local test delegation and artifacts produced by a cloud worker | Whether two locally authenticated providers receive the same context |
| [mergetrain CLI demonstration](https://github.com/yongjip/mergetrain) | Combined validation, operator approval, push and verification | Real provider reliability. The example deliberately scripts agent changes. |

