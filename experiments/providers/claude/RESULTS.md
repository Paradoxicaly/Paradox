# What can Paradox learn from Claude Code in its own terminal?

Measured on December 26, 2026 with Claude Code 2.1.334 and a signed-in plan. This is experiment E3 of the implementation plan. No prompt was sent and no question was answered, so it cost nothing. The part that needs a person is still open.

**So far yes.** The unmodified program runs in a terminal of ours, says by itself whether it works or waits, and accepts hooks for a single start without a change to anybody's settings.

## Seen in the real program

| Start | Status report | Hooks |
|---|---|---|
| Folder it has never seen | "waiting for permission" after 0.24 to 0.57 s, together with the trust question on the screen | none before the answer |
| Folder the person trusts | "idle" after 0.5 to 1.3 s | `SessionStart` after 0.4 to 0.7 s |
| Hook with a name this version does not know | none | none |
| Terminal closed | none | `SessionEnd`, and no process stays behind |

- Claude Code asks once whether the terminal understands status reports (OSC 7501). We answered yes every time, so we do not know what it sends without an answer.
- The person's settings file is the same before and after, and the unknown folder was not remembered.
- It redraws after a change of size.

## What this changes

**1. A hook that is too new stops the start.** Claude Code opens a "Settings Warning" and waits for a key. It sends no report and starts no hook, so from outside it looks as if nothing happens. `Interrupt` exists only [from 2.1.335](https://code.claude.com/docs/en/hooks#interrupt). Paradox has to ask for the version first and offer only the hooks which that version knows.

**2. No hook runs before the folder is trusted.** The status report is then the only sign that somebody is needed. If neither a report nor `SessionStart` arrives within a few seconds, Paradox should say "Look at the terminal" and not "Working".

**3. Hooks do not see everything.** A file that a shell command changes appears in no edit hook. Git has to be the source for the list of changes, and hooks only say who made one.

**4. The helper is cheap.** A hook that passes on one line takes about 40 ms, also when nobody listens. When the listener hangs, it gives up after one second. It prints nothing and passes on names and states, never text.

## Tested with a stand-in

Reports cut at every possible point, damaged or oversized reports, control characters in every field, and a full session with an edit, a change by a shell command and an end. All 11 tests pass.

## Still open

E3 asks for real work: typing, pasting, approvals, Esc, resuming, and how early each report comes. Paradox must not type into Claude Code for anybody, so this needs a person for about ten minutes. The [README](README.md) says what to try.
