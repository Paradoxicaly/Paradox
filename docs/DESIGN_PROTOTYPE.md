# Design prototype and approval

**Proposed · December 25, 2026, revised December 26 after an [independent review](research/architecture-review.md).** **Built and ready to try since December 29.** The owner wants to see, use and approve the design before full implementation begins. This page says what was planned for that, with which data, and what approval means.

[Layout and behavior](UI_UX.md) · [Tokens and components](DESIGN_SYSTEM.md) · [Milestone M0](ROADMAP.md#m0--design-and-sourcing)

## State

[`prototype/`](../prototype/README.md) holds one working prototype that covers both rounds. `npm start` opens the Mac window. The README lists what to try.

- **Three looks instead of two.** Besides Instrument and Console there is **Blend**: Instrument's look with Console's density, as the owner leaned before seeing it. ⌥⌘\ switches between them.
- **Checked by script** in all looks, both themes and three window sizes: 860 views and 18 tasks without a finding on December 30, with every ruler in light and dark on the Blend layout. That was before the [browser](#the-browser). Its own task passes, and the full run with its screens is still to be repeated. The Mac window passed 34 checks with the browser, among them the first start, the lesson, a folder, a file dropped from the Mac, a site that must not look around on this Mac, closing, coming back and quitting. A script finds clipped text, weak contrast and lost keyboard focus. It cannot say whether the design is good.
- **Not checked:** VoiceOver by ear, and use by anyone but its builders.
- **Rulers as the look.** Alexander, Qin Shi Huang, Caesar and Genghis Khan each bring an accent color and an engraving, in light and dark, to all three layouts. The first start asks for one, and “Something plainer” is an answer too. [Picture sources](../experiments/looks/rulers/SOURCES.md)
- **Empty and simple since December 30.** [A tutorial](#a-simple-start) leads through the first task. The invented work described on this page appears with one switch in Settings.
- **Next:** the owner tries the simple start, judges the orchestrator below and answers [Q29](OPEN_QUESTIONS.md#for-the-owner) and [Q33](OPEN_QUESTIONS.md#for-the-owner). The rulers are approved, and their new finish waits for the owner.

## A better finish

Changed on December 30. The owner liked the app but not its finish: flat boxes with maroon poured over them, plain type, and a practice page that “deters everyone”. As the level to reach they showed Orca's dialogs, to learn from and not to copy.

| Before | Now |
|---|---|
| System font, with typewriter letters for titles and labels in Console | Geist everywhere, and monospace only for code and paths |
| The ruler's color on every surface | Neutral layers. The ruler colors the wordmark, the engraving, focus, progress and switches. |
| Square corners and hairlines | Cards, a raised message box and dialogs with round corners and a fine edge |
| “Add a project” as a form with radio buttons | Three choices with an icon and one line each: choose a folder, start something new, practice first |
| Settings and help as plain lists | Groups with icons, switches and one line of explanation |
| A gray bakery page with a drawn loaf | A page with an idea of its own: the blue enamel sign with house number 12, lettering like a shop front, and a photograph of a loaf |
| A small preview that always showed the top of the page | A larger one that opens where the page has changed, and “Open large” |

[Colors, type and sizes](DESIGN_SYSTEM.md) · [Where the photo and the fonts come from](../prototype/src/mock/practice/SOURCES.md)

## A simple start

Added on December 30. The owner found a lot of things already on the screen, asked for a tutorial, and wants the app to be easy for people who do not know AI well.

| The owner asked for | In the prototype |
|---|---|
| Nothing there already | The window starts empty. There is one button to learn and one to add a project. |
| Not too much | The sidebar shows the orchestrator, the inbox, your projects, files, help and settings. Search, plans, notes, sessions, code and the terminal come with “Show more tools”. |
| A tutorial | Five steps on a practice web page for a bakery: write what you want, add a picture, send it, answer one question, keep the result. The user does each step, and a button does it for whoever is stuck. It can be skipped and repeated. |
| Easy words | No branch, worktree, diff or context on these screens. Help answers five questions, the first one being “What is an agent?” |
| Agents never ask for permission | All permissions are open from the start. “Agents work without asking” in Settings turns that off, and requests then wait in the inbox. [What this means](SECURITY.md#all-permissions-open) |

**Seeing instead of reading code.** A finished web page appears as a page, with Before and After. The user keeps it or not, and can undo that later without losing another result. “See every change” opens the diff for those who want it.

**What only use can show.** Nobody new to AI has tried it. That is the test that counts ([UX-5](PRODUCT_REQUIREMENTS.md#design)).

## The browser

Added on December 30 at the owner's request. In the Mac window it is real: it opens any site. Everything else in the prototype stays invented.

| Part | In the prototype |
|---|---|
| Where it is | “Browser” in the sidebar or ⌘L. It opens as a tab beside the orchestrator, or beside the session you are in. |
| What it opens | Your project's pages, an address, or a few words, which go to DuckDuckGo |
| Point | Click a part of the page, and it goes into your next message. “Make this bigger” is then enough. |
| Seeing it change | On the practice page this works to the end: point, say it, look at Before and After, keep it, and the browser shows the new page. A script can change size, color and words, or remove the part. |
| What a page can reach | Nothing of Paradox, no file, no camera and no download. A page from the internet cannot load from this Mac either. [The rules](SECURITY.md#trusted-direct-sessions-and-unattended-execution) |
| Your sign-ins | Apart from your own browser. “Forget all sites” in Settings removes them. |

Pointing at a page is not new. [Orca's Design Mode](https://orca.dev/docs/browser/design-mode) collects notes on several parts and sends them together. Here a part is a chip in the message you write anyway, so there is no second place to learn. The code is Paradox's own.

**Built with.** Electron [advises against its `webview` tag](https://www.electronjs.org/docs/latest/tutorial/web-embeds) and offers `WebContentsView` for the most control. Such a view lies above the whole window. While a menu or a dialog covers it, a picture of the page takes its place. `browser.cjs` holds the window's part, and `src/browser/point.js` the pointing.

**Not there yet:** more than one page at a time, a picture of the part in the message, agents that look at pages themselves, and passwords from the Mac's keychain. Some sites refuse sign-in inside other apps.

## The orchestrator

Added on December 29 at the owner's request, on top of the Blend layout. The app opens on it, and ⌘0 returns to it.

| The owner asked for | In the prototype |
|---|---|
| A dashboard with all projects | The right pane lists every project with what works there and what waits for you |
| Tell one AI which project to work on | One message box on the left. A message may name several projects. Without a name it asks which one is meant. |
| The project opens like a side tab | Each named project opens as a tab on the right, with its jobs and what each one waits for |
| Agents that finish without reporting every step | An order is split into jobs. A job starts when the ones it needs are done. Finished parts are marked read, and the last job brings all of them into one copy. |
| Work on a second project meanwhile | Orders run side by side, and each project has a box of its own for its lead |
| No copying of file paths | Files in the corner with ⌘U, `@` in a message, or a file dragged from the Finder. Each becomes a chip. |
| Approvals, questions and things to do in one inbox | Four groups: Allow or refuse, Answer, Do yourself, Look at. A finished result waits there until you keep it or not. |

**What still asks.** With permissions open, only questions that the agent cannot answer. With “Agents work without asking” turned off, a database migration waits for the user too. An order counts as done only after the check has passed on the files of the final copy. The user's own checkout stays as it is until they take the result over.

**What this does not show.** Scripts play the agents, and only two orders have one, besides three on the practice page. Any other order goes through honest steps that change nothing. Whether a real lead splits work well is open.

## The gate

No feature code is written before the owner approves a working prototype. Component trials run at the same time, because they change no screen.

The prototype is a real interface on invented data, in a plain Electron window. It starts no agent and reads no project files. Only the [browser](#the-browser) goes to the network, and only where the user sends it.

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

React, Base UI, CodeMirror and xterm.js on Paradox's own tokens. These are the [stack's](TECH_STACK.md#component-decisions) own choices, so the prototype also shows whether they can look right together.

It is written as the first version of the real `ui` package. The screens talk to a small typed client, and in the prototype that client answers with mock data. In M1 the host answers instead, and the screens do not change.

| Carries into the app | Thrown away |
|---|---|
| Tokens, type, spacing and icons | Mock data and simulated streaming |
| Shared components and their state gallery | The losing direction |
| Pair, grid and keyboard map | Any shortcut taken for speed |

It lives in `prototype/` at the root of this repository, with the owner's go-ahead of December 26 ([Q27](OPEN_QUESTIONS.md#settled)).

## Approval

The owner uses the round 2 prototype for at least two separate sittings, in both themes, on their own screen.

| Try this | Approve when |
|---|---|
| Open it cold | You can say within three seconds what needs you |
| Give it to someone who has never used an AI agent | They finish the lesson and a first task of their own without your help |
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
