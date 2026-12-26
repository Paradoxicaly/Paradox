# Open questions

**December 25, 2026, updated December 26 after an [independent review](research/architecture-review.md).** Planning continues on the working assumption in each row. When an answer arrives, record it in the document that owns the topic, then mark the row settled. Numbers are never reused.

**Q27 is the only one that blocks the next step.** The rest have working assumptions that are safe to plan with.

## Settled

| # | Question | Answer | Recorded in |
|---|---|---|---|
| Q1 | Who runs the live Codex and Claude tests? | **Owner, December 25.** The owner signs in with existing accounts. The implementing agent runs the tests through officially supported interfaces. No additional API charges without approval. | [Testing](TESTING.md#evidence-levels-and-release-gates) |
| Q2 | Can the in-app editor and preview wait until M3? | **Owner, December 25.** No. A light editor and a preview belong to the first release. A full IDE can wait. | [MVP](MVP.md#how-light-is-the-editor) |
| Q3 | Can structured Claude chat wait? | **Owner, December 25.** Yes. Native Claude Code on the subscription comes first. | [MVP](MVP.md#what-is-left-out) |
| Q15 | Does a separate background host earn its cost? | **Review, December 26.** Not before Paradox has to run with nobody at the computer, which is M6. The host lives in the app, and only running agents get a helper outside it. | [Stack](TECH_STACK.md#host--a-module-that-could-leave-the-app) |

## For the owner

| # | Question | Working assumption | Answer needed before |
|---|---|---|---|
| Q27 | May the design prototype be built in `prototype/` in this repository? It needs open-source packages from npm and costs nothing. | Not yet. So far only planning files in `docs/` are allowed. | M0-02 |
| Q28 | Which two or three apps do you enjoy looking at all day, and what would you hate to see here? | The [visual references](research/visual-references.md) and your description so far. | M0-02, helpful but not blocking |
| Q29 | Do you approve the design? | Not yet asked. Approval is a dated note in this row. | M1 starts |
| Q4 | What should happen when you quit with work running? | Paradox names it and asks. Quitting ends it, and closing the windows keeps it going in the menu bar. | M1-06 |
| Q5 | Where should the vault live by default? | `~/Paradox`, visible in Finder. It avoids Desktop and Documents, which macOS [can store in iCloud Drive](https://support.apple.com/en-us/109344). | M1-11 |
| Q6 | Which macOS versions must the first release support? | The version on your Mac. Unattended work will need macOS 26 and Apple silicon either way, if [E11](IMPLEMENTATION_PLAN.md#first-in-m4) passes with Apple's `container`. | M1-01 |
| Q7 | Which license? | Apache-2.0 for original code, after a dependency review. | Any outside contribution, and M4 |
| Q8 | Is "Paradox" the public name? | It is a working name. A [game publisher](https://www.paradoxinteractive.com/) and a [database product](https://www.wordperfect.com/en/product/professional-edition/) already use it, so a qualified trademark search comes first. | The first build for others, M3-02 |
| Q31 | May Paradox pay for Apple's developer membership? | [99 USD a year](https://developer.apple.com/programs/enroll/), needed to sign and notarize builds for other people. Your own builds do not need it. | M3-02 |
| Q9 | May the app ever report usage? | No telemetry. Diagnostics are a file the user reads and sends by hand. | M3-10 |
| Q10 | Who should try it after you? | Five developers you know, invited in pairs. | M3 |
| Q11 | How is the project paid for? | It is not. Local software stays complete. Optional hosting might fund it later. | M6 |

## For outside parties

Paradox has contacted nobody. The owner decides when and how to ask.

| # | Question | Working assumption | Answer needed before |
|---|---|---|---|
| Q12 | Will Anthropic confirm in writing that an open-source local app may start the user's own, unmodified Claude Code? Three details matter: a first message the user has read, text the user pastes with one click, and whether the terms on competing products or on automated access apply, also to building such an app with Claude's help. | Allowed, under the [documented conditions](PROVIDER_INTEGRATIONS.md#the-two-subscriptions-that-decide-the-release). The user sends every message. | Other people receive a build, M3. Asking sooner is better, because the answer could change the plan. |
| Q30 | Which sign-in should an open-source desktop app use for Codex on a ChatGPT plan? OpenAI's page lets existing local and open-source apps keep the app-server sign-in, recommends Sign in with ChatGPT, and does not mention new apps. | [Codex's own sign-in](PROVIDER_INTEGRATIONS.md#codex-sign-in), with two fallbacks ready. | Other people receive a build, M3 |
| Q13 | How stable is the Codex app-server interface? | Support a tested version range. Outside it, open Codex in its own terminal interface. | E4, then every Codex update |
| Q14 | Who reviews the isolation and local IPC design, and later the relay? | Someone outside the project, not yet found. | M4 exit, and M6-03 |

## For experiments

| # | Question | Working assumption | Settled by |
|---|---|---|---|
| Q16 | Are Claude's status reports and hooks reliable enough for the Inbox? | The status report says whether it works, waits or is done. Hooks add the session and its edited files. Without either, show "status not reported". | E3 |
| Q17 | Is `node:sqlite` ready? | Good enough to start with, at release-candidate stability. It sits behind a small storage interface, with `better-sqlite3` as the fallback. | E5, E8 and Node's release notes |
| Q18 | Does the terminal process need Rust? | Try Orca's finished Rust host first. node-pty is the fallback. | E18, E2 |
| Q19 | Does saving a note safely need a native helper? | Probably. | E6 |
| Q20 | Can a check know everything it depends on? | No. A result names the ignored files it did not cover. | E7 |
| Q21 | Should Paradox drive mergetrain or build its own runner? | Drive it, unless E12 finds a blocker. | E12 |
| Q22 | Should the agent's harness run inside or outside the isolation boundary? | Outside for Codex. Inside for the Claude API, with the credential kept outside. | E11 |
| Q23 | Can work that needs macOS tools run unattended? | No. It stays supervised. | A macOS guest experiment, not yet designed |
| Q24 | What isolates unattended work on Windows and Linux? | Nothing qualified yet. It stays supervised there. | An addition to E15, before that claim |
| Q25 | How does a browser hold a device key? | A key the page cannot export, with a short expiry. | A design review before M5-05 |
| Q26 | What may a relay read? | Routing data only. | An outside design review before M6-03 |

## Limits of this research

- **Nothing is built or benchmarked.** The [probes](TECH_STACK.md#observed-in-small-probes) ran on one Mac and answer narrow questions. The design's contrast figures are calculated, not measured on a screen.
- **No provider account was used.** Sign-in, billing, approval, resume, hook, socket and status-report behavior come from documentation and published source. Earlier work only started provider tools without sending a request.
- **Sources have a date.** Documentation, terms and prices were read on December 25 and 26, 2026. Recheck them before relying on them, above all provider terms, support windows and the status protocol.
- **Statements about competitors apply to the cited versions.** A feature missing from a manual may still exist.
- **User reports describe symptoms.** Their causes are unconfirmed.
- **The need comes from one owner.** Nobody else has been interviewed.
- **All of this was written and reviewed by Claude models.** Eight reviewers on three different Claude models still share training and blind spots. [How the review worked](research/architecture-review.md)
- **Security and legal conclusions need qualified review.** That includes provider terms, trademarks and licenses.
- **Windows and Linux statements come from documentation only.**
