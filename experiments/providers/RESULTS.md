# Can Paradox build on `codex app-server`?

Measured on December 26, 2026 with codex-cli 0.180.0, a ChatGPT Plus sign-in and `gpt-6-luna` at low effort, in temporary repositories. This is experiment E4 of the implementation plan. Claude Code has [its own page](claude/RESULTS.md).

**Yes, with three things Paradox has to do itself:** keep the trust decision, keep its own record of what a command did, and end commands that outlive their turn.

## What E4 asked for

| Question | Result |
|---|---|
| A refused command or edit | Never ran. The file was absent or unchanged, and the item ends as `declined`. |
| An edit is shown before it happens | Yes. In the recording the difference comes before the question. |
| Stop, crash, resume | The same thread returned and remembered the conversation. Nothing started by itself in the six seconds we watched. |
| An open question when the server dies | It is gone and the command did not run. The server does not ask again. |
| A message while a turn runs | `turn/steer` accepted it. |
| A plan in a fixed form | A turn that can only read returned the requested JSON. We checked its main fields, not the whole schema. |
| The person's settings | Same digest before and after the ten turns. |

## What surprised us

**1. Trust.** A thread that may write makes Codex record the project as trusted, and the project's own `.codex` settings apply at once. A worktree records its main folder. The option `disableImplicitProjectTrust`, which our security page planned to use, is in Codex's public source but not in 0.180.0, **which ignores it without a word**.

| Start | Codex records | Project settings apply |
|---|---|---|
| Read-only, also with one turn that may write | nothing | no |
| May write | trusted | yes |
| May write, with `disableImplicitProjectTrust` | trusted | yes |
| May write, `config.projects` says untrusted | nothing | no |
| May write, `config.projects` says trusted | nothing | yes |
| Worktree, decision sent for it or for the main folder | nothing | no |

So Paradox asks the person, keeps the answer and sends it with each thread. **For a worktree it sends it for both folders:** a trust that was saved earlier for the worktree still applied when only the main folder was sent as untrusted.

**2. Stopping a turn may leave its command running.** `turn/interrupt` ended the turn within about 10 ms, and the command mostly went on until the server closed.

| Situation | Command still running after 6 s |
|---|---|
| Interrupted at once, or after 2.5 s | 8 of 8 |
| Interrupted, command had been approved | 4 of 4 |
| Interrupted, then `thread/backgroundTerminals/clean` | 0 of 4, gone after 40 ms |
| Server killed | 8 of 8, without a parent |

In one other try, with a message sent in between, the command ended with its turn. So Paradox has to look, not assume.

**3. The history forgets a command that was running.** After a crash the resumed turn lists the message and the agent's text, but not the command. Without its own record, Paradox could not even say that the outcome is unknown.

**4. One command can ask twice.** With approvals for everything, a command that the sandbox blocked asks again: "command failed; retry without sandbox?" The second question allows much more than the first and has to look different.

**5. "On request" does not always ask.** In one run the sandbox blocked a command, and the agent reported a refusal although nobody had been asked.

**6. Always send the sandbox.** When full access is the person's own default, a thread that names no sandbox gets full access, and Codex records the project as trusted.

**7. Loading the whole history with `thread/resume` is deprecated.** Use `excludeTurns` and read pages with `thread/turns/list`.

## Not tested

Other models than the cheapest, long threads, several clients on one thread, a server that outlives the app (E2), Linux and Windows, and a plan that needs more than one turn. The calls for leftover commands are experimental and may change.

## Repeat it

`npm run trust` needs no account. `npm run turns` (ten short turns) and `npm run stops` (24) use the signed-in plan, together about 0.4 credits. They delete only the threads they made and end only commands that carry this run's own number. A second reviewer repeated the trust cases and got the same twelve results.
