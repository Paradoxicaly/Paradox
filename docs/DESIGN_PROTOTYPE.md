# Design prototype and approval

**Proposed · December 25, 2026, revised December 26 after an [independent review](research/architecture-review.md).** Not started. The owner wants to see, use and approve the design before full implementation begins. This page says what gets built for that, with which data, and what approval means.

[Layout and behavior](UI_UX.md) · [Tokens and components](DESIGN_SYSTEM.md) · [Milestone M0](ROADMAP.md#m0--design-and-sourcing)

## The gate

No feature code is written before the owner approves a working prototype. Component trials run at the same time, because they change no screen.

The prototype is a real interface on invented data, in a plain Electron window. It makes no network requests, starts no agent and reads no project files.

## Round 1 · choose a direction

Two directions, each built to win, on the same five screens with the same data in light and dark. A key switches between them instantly, so the comparison is about design and nothing else.

| Direction | Feels like | Main moves | Risk |
|---|---|---|---|
| **Instrument** · recommended start | A precise native Mac tool with a good reading page inside | White or graphite surfaces, system type, hairline dividers, a serif for notes and plans. No color except proof and decisions. | Looks plain if spacing and type are not excellent |
| **Console** | A calm cockpit | Dense rows, more panes in view, monospace accents, dark by default | Closest to existing tools. Harder for newcomers. |

| Screen | It has to answer |
|---|---|
| 1 · A Codex conversation beside its changes | Can you read both? |
| 2 · Claude Code beside its changes | Does Claude's own terminal look like part of the same app? |
| 3 · Four agents in two projects, one of them waiting | Is it calm, and do you see at once who needs you? |
| 4 · A plan with one criterion whose proof has broken | Do you know what to do next? |
| 5 · A note whose code has changed since | Do notes feel like a place to think, not a side panel? |

**One thing works for real in round 1.** Edit a line, watch the proof line break at that spot, run the check and see it return. If this does not feel good, the main idea of the design is wrong, and it is cheap to find out now.

**Round 1 ends** when the owner picks one direction, or names what to combine.

## Round 2 · make it work

The chosen direction becomes one connected prototype with the seven flows of a working day, across all three spaces. Each can be clicked and typed through from start to end.

| # | Flow | It must show |
|---|---|---|
| 1 | Come back to work | One session waiting, one working, one finished. The first look says which is which. |
| 2 | Answer an agent | A Codex approval answered in place, and a jump from the Inbox to a waiting Claude terminal |
| 3 | Review and fix | Comment on two lines, send them, fix a third in the editor, see the proof break, run the check again |
| 5 | Plan and start | Write a goal, edit a drafted plan, do one task with Codex and the next with Claude Code, see what lacks evidence |
| 6 | Write and link | Live and source editing, `[[` links, backlinks, history, a conflict with another editor |
| 7 | Follow evidence | Save a line of a diff to a note, then follow it back after the code has changed |
| 12 | Close and quit | Close the window while agents work, find them in the menu bar, then quit and be asked |

Five more flows are approved the same way shortly before they are built, on the real components: **4** preview a result, **8** find anything, **9** arrange a grid, **10** a second computer that is asleep, and **11** first run. Approving them now would freeze guesses.

Every screen in round 2 also exists in these states: empty, loading, very long content, error, offline, out of date and conflict. A state that is missing from the prototype has not been approved.

## Realistic mock data

Written from scratch for Paradox. No real project, person or conversation, and nothing taken from another product's screenshots or demos.

**The main project is Ferrywell**, an invented ticketing app for small ferry operators. Its problems are easy to understand and hard enough to be real: seats that stay blocked, crossings that leave after midnight, fares that depend on the vehicle. **Potting Shed** is a small garden journal. **Lighthouse Logbook Import and Archive Tools** exists for its long name and is a folder the user has not trusted yet.

| Item | Amount | Awkward cases to include |
|---|---|---|
| Projects | 3 | A long name, one offline, one untrusted |
| Sessions | 24, with a switch to 200 | Every state, a two-line title, a session idle for three weeks |
| Conversations | 4 complete | A long answer, a failed command, an approval, an interrupted turn |
| Terminal screens | 3 recordings | Working, asking for permission, finished |
| Diffs | 5 | One line, a rename, a binary file, a 10,000-line file, 1,000 changed files |
| Plans | 2 | One draft, one in progress with a broken criterion |
| Notes | 40, with a switch to 5,000 | Tables, code, a broken link, two notes with the same title |
| Streaming | Simulated | Fast output, a pause, a dropped connection |

Terminal recordings are written by hand in the style of a command-line agent. They do not copy Claude Code's logo or artwork. The real CLI appears in the app from M1.

## Built with

React, Base UI, CodeMirror, Pierre diffs and xterm.js on Paradox's own tokens. These are the [stack's](TECH_STACK.md#component-decisions) own choices, so the prototype also shows whether they can look right together.

It is written as the first version of the real `ui` package. The screens talk to a small typed client, and in the prototype that client answers with mock data. In M1 the host answers instead, and the screens do not change.

| Carries into the app | Thrown away |
|---|---|
| Tokens, type, spacing and icons | Mock data and simulated streaming |
| Shared components and their state gallery | The losing direction |
| Pair, grid and keyboard map | Any shortcut taken for speed |

Proposed location: `prototype/` at the root of this repository, outside `docs/`. It needs the owner's go-ahead, because current work is limited to planning documents, and it needs open-source packages installed from npm. Neither costs money.

## Approval

The owner uses the round 2 prototype for at least two separate sittings, in both themes, on their own screen.

| Try this | Approve when |
|---|---|
| Open it cold | You can say within three seconds what needs you |
| Review a change across 20 files | You would rather do it here than in the tool you use now |
| Leave for 20 minutes and come back | You know what happened without opening a session |
| Look at a finished session after an edit | You can say what is still proven, and why not more |
| Work with Claude Code for a while | It feels like the same app, not a terminal inside one |
| Let four agents work at once | Nothing pulls your eye unless it needs you |
| Do flows 1, 3 and 6 without the mouse | They complete |
| Use long names, huge diffs and errors | They still look deliberate |
| Show someone cropped screenshots of Paradox, T3 Code, Orca and Obsidian without logos | They can tell which one is different |

Approval is a written note in the [open questions](OPEN_QUESTIONS.md). It freezes the tokens and the anatomy of a pane, because everything else is built on those. Screens can still improve. A change updates the state gallery and records why.

If neither round produces something the owner wants to use, change the layout idea and repeat. Do not start features to make progress visible.

## After approval

Each feature is built against its approved screen. A task that touches a screen ends with its states in the gallery and a comparison with the prototype. [Design checks](TESTING.md#design-checks) explain how, and scenario [A23](PRODUCT_REQUIREMENTS.md#acceptance-scenarios) repeats them at every milestone exit.
