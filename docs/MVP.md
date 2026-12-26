# First release · the daily switch

**Proposed · December 25, 2026, revised December 26 after an [independent review](research/architecture-review.md).** This is milestone M2. It builds on the [approved design](DESIGN_PROTOTYPE.md) and the [first slice](ROADMAP.md#m1--first-slice), and reaches the owner in [three steps](IMPLEMENTATION_PLAN.md#m2--daily-switch).

**The test.** One developer on a Mac stops opening T3 Code or Orca for Codex and Claude Code work. They plan, edit, preview, review and keep notes in the same app, and they like looking at it. A longer feature list does not count as progress toward that.

## What is in it

| Job | Smallest version that counts | Requirements |
|---|---|---|
| **Workspace** | | |
| Come back to work | Sessions from every project, the last one open, drafts, the same layout, search and command palette | WS-1, WS-5, IN-1 |
| Talk to Codex | Structured chat on the user's ChatGPT plan, with approvals, stop and resume | WS-2, PR-1, PR-3, PR-4 |
| Use Claude Code | Claude's own interface on the user's own subscription, in a terminal that goes on when the window closes. Paradox shows whether it works, waits or is done, and what it edited. | WS-3, PR-2, PR-8, HO-1, HO-3 |
| Notice who is waiting | One Inbox and a discreet local notification, for both agents | WS-6, CO-1 |
| Keep agents apart | A worktree per plan or extra writer, ready to use, with safe cleanup | WS-7, WS-17 |
| Open and edit files | File tree, quick open and a light editor that never overwrites an agent's work | WS-13, WS-16 |
| See the result | A preview pane for a local site, Markdown, images and HTML | WS-14 |
| Review a change | Four diff scopes, line comments sent back as one message, or open in your own editor | WS-4, WS-8, WS-9 |
| Trust a result | Named checks that expire with the next change | WS-10 |
| **Intelligence** | | |
| Plan the work | A goal becomes tasks, criteria and checks, written by hand or drafted by Codex | IN-2 |
| Start and track it | Start each task with Codex or Claude Code. One page shows its session, diff, checks and missing evidence, and a second opinion on request. | IN-11 to IN-13 |
| **Knowledge** | | |
| Write and find notes | Vault, live and source views, links, backlinks, tags, history, text search | KN-1 to KN-6 |
| Connect notes and work | Save evidence into a note. Give an agent a chosen excerpt, or one folder of project notes. | KN-7, KN-8, KN-16, SE-5 |
| **All three** | | |
| Look and feel finished | One design system, every state designed, evidence that looks the same everywhere | UX-2, UX-3, UX-4 |
| Recover | Agents that survive a crash, nothing sent twice, verified backup and restore | HO-2, HO-4, HO-5, HO-7 |
| Hold the line | No account, port or telemetry. Untrusted folders stay inert, and a repository's agent settings are shown before an agent starts. Budgets and accessibility checks pass. | SE-1 to SE-4, SE-8, QU-1, QU-2 |

Every [scenario](PRODUCT_REQUIREMENTS.md#acceptance-scenarios) marked M1 or M2 must pass on a packaged build.

### How light is the editor?

| In the first release | Later, if missed |
|---|---|
| Open from the tree, quick open, a diff, a message or a terminal path | Language servers, go to definition, rename across files |
| Highlighting, find and replace, multiple cursors, undo, tabs, splits | Debugging, tasks, extensions |
| Compare and merge when the file changed on disk | Refactoring tools |
| Open the same line in your own editor | |

The [note editor](MEMORY_SYSTEM.md#the-writing-product) is a separate product surface with its own requirements, KN-1 to KN-8. It shares the text engine and nothing else.

## What is left out

| Left out | Reason | Until then | Arrives |
|---|---|---|---|
| Second computer | Pairing and revocation must work first | SSH and existing tools | M3 |
| Automatic updates | Nobody else has a build yet | Install a new build by hand | M3 |
| Combined-branch checks | [E12](IMPLEMENTATION_PLAN.md#first-in-m3) may show an existing tool already does this | Merge on a scratch branch and run the check there | M3 |
| Commit composer, push, pull requests | Git in a terminal already works | Use the terminal | M3 |
| Vault import, graph, timeline | Useful, and not what decides the switch | Copy Markdown files into the vault folder | M3 |
| Work that runs without you | Needs isolation that passes E11 | Start and approve each task yourself | M4 |
| Structured Claude chat | The owner's decision. Separate billing, and only where officially supported | Claude's own interface | M4 at the earliest |
| Canvas, claims, suggested context | Build on links and sources that must be reliable first | Attach excerpts by hand | M4 |
| Semantic search, note sync, browser client, Windows, Linux | Each multiplies what must be tested | Text search on one Mac | M5 |
| Accounts, relay, hosted runs, outside extensions | No evidence yet that they are needed | Nothing local depends on them | M6 |

## If it has to shrink

Cut in this order and record each cut.

1. The second opinion on criteria.
2. Rewriting links on rename. List the links that will break instead.
3. HTML and image preview. Keep local sites and Markdown.
4. Pasting into a running Claude session. Offer a copy instead.
5. Agents that survive a crash. Keep the provider's own resume.

The review already removed several saved layouts per project, comments that move with an edit, and a separate view for staged files.

Three things are never cut. **A whole pillar.** **The finished design of whatever remains.** Remove a feature before shipping it rough. **The trust basics:** saved work that survives a crash, external-edit protection, stale-check labels, billing-route display, backup, and opened folders that stay inert.

## The switch trial

1. **Baseline.** During M0, log five working days with the current tools. Record the time from "something needs me" to acting on it, lost drafts or terminals, repeated explanations, and results trusted after the code had changed.
2. **Trial.** Use Paradox for ten consecutive working days, for all Codex and Claude Code work on at least two projects.
3. **Compare.** Keep only counts and times. Private code, prompts and terminal text stay out of the log.

| Measure | Proposed pass |
|---|---|
| Returns to T3 Code or Orca | Two at most, and none in the last five days |
| Lost drafts, notes, commits or sessions | Zero. A session that had to be resumed is not lost. |
| Messages or actions sent twice | Zero |
| Old check results shown as current | Zero |
| Median time to return to waiting work | At most 10% above the baseline |
| Quick edits finished without another editor | At least seven in ten |
| Tasks started from a plan | At least one in five |
| Notes reopened from work, or used in it | Five or more |
| Restore drill on another machine or a clean account | Passed once |
| "I would rather look at this than at what I used before" | Yes, on the last day |

One person's ten days show that the owner switched. They say nothing about anyone else, which is what [M3](ROADMAP.md#m3--private-alpha) tests.

## When to change course

The trial can move work around. It does not decide whether Paradox continues.

- **Claude's terminal is what sends the owner back.** Show more of the session around the terminal. Never type into it on the user's behalf. Pasting takes the user's click and the user's Return.
- **A pillar goes unused.** Ask what kept the owner away before adding to it. A pillar that is hard to reach looks the same as one nobody needs.
- **Two rounds of fixes and the trial still fails.** Keep the parts used every day in the release and move the rest to M3.

## Words the first release may not use

"Autonomous" and "synced" describe things this release does not do. "Sandboxed" may describe a window, never an agent. "Verified" may describe a backup, never an agent's work. A check says which command passed on which snapshot. A plan says which criteria have evidence. A supervised terminal runs with the user's full permissions, and the interface says so.
