# What do terminals cost, and can they outlive the app?

Measured on December 26, 2026 with Electron 45.8.2, xterm.js 6.0.0, node-pty 1.1.0 and Orca's terminal host from v1.4.323, on an Apple M3 Max (36 GB, macOS 26.6.2, 120 Hz). The Mac was in use and on battery, so times and CPU figures are noisy. Small programs that print like an agent stood in for agents. This feeds E2, E3 and E18.

## Answer

1. **Many terminals are affordable if only the visible ones are drawn.** Eight idle terminals bring the test app to 368 MB. With seven of them disposed it needs 185 MB, and a disposed one is back on screen in about 50 ms.
2. **A terminal can outlive the app and come back exactly right.** With node-pty in a small detached helper, all 100 screens compared after 20 SIGKILLs, 4 quits and a long absence were identical. The programs kept their process IDs, and no byte was lost or doubled.
3. **node-pty in a detached helper should be the first choice, Orca's Rust host the fallback.** The Rust host keeps programs alive just as well, but it knows nothing about screens. Even with a patch of ours, it lost the exact screen when programs printed more than the 1 MB our patch lets it keep while the app was away. [A larger limit moves that point](#second-look-december-29).
4. **"Stop all" is not complete in either route.** Five of six deliberately stubborn kinds of process end. A program that belongs to macOS and has detached itself stays.

## Cost

Physical footprint of the whole test app in MB, helper included, median of three. CPU is in percent of one core. A terminal has 100 × 30 characters, 5,000 lines of scrollback and the WebGL renderer, unless the row says otherwise.

| | Idle | While printing | After 100,000 lines each | CPU while printing |
|---|---:|---:|---:|---:|
| Empty window | 76 | | | |
| Window, utility process and helper, no terminal | 111 | | | |
| 1 terminal | 161 | 541 | 267 | 5 |
| 2 terminals | 192 | 570 | 338 | 7 |
| 4 terminals | 251 | 671 | 568 | 11 |
| **8 terminals** | **368** | **827** | **891** | **14** |
| 16 terminals | 597 | 951 | 1,393 | 25 |
| 8, seven of them disposed | 185 | 561 | 376 | 6 |
| 8, seven of them hidden but mounted | 329 | 714 | 731 | 8 |
| 8, each with four times the area | 809 | 1,219 | 1,648 | 17 |
| 8, DOM renderer | 144 | 585 | 739 | 21 |
| 8, DOM renderer, GPU rasterization off | 137 | 297 | 721 | 30 |
| 8, scrollback 1,000 / 10,000 | 367 / 369 | 811 / 824 | 715 / 1,135 | 14 / 14 |
| 8, node-pty inside the app | 352 | 780 | 825 | 14 |
| 8, Rust host with our patch | 354 | 772 | 855 | 14 |

- **What matters, in this order:** disposing invisible terminals, the area of the visible ones, the renderer, then scrollback. Which process owns the terminals hardly matters. Idle CPU stayed below 1 % in every run.
- **The GPU process is the largest part**, 240 of the 368 MB. An idle WebGL terminal of 700 × 420 points takes about 27 MB there, and one with four times the area about 82 MB. Hiding one gives back little.
- **Anything that moves lifts the GPU process to about 420 MB**, even with one terminal. About two seconds after the last change that is gone.
- **Disposing needs one extra line.** The WebGL addon does not release its context. Released by hand, the memory was free after about 5 seconds, otherwise after 20 to 40.
- **Invisible copies grow with their output.** Eight full ones hold 63 MB of screens, but the helper kept 181 MB. V8's `--optimize-for-size` brought that to 100 MB.
- **RSS cannot measure this.** The sum from `app.getAppMetrics()` was 562 MB with one terminal and 552 MB with sixteen.

## Rendering

| | Result |
|---|---|
| Key to painted echo, p50 / p95 | quiet 9 / 17 ms, four others printing 10 / 17 ms, another one flooding 15 / 19 ms (Rust route 23 / 35 ms) |
| Frames while four terminals print | p95 9 ms, no late frame in 1,799 |
| Reading log output | about 60 MB a second |
| 100,000 lines, from program to painted | 0.25 s in one terminal, 2.0 s in eight at once (Rust route 0.8 s and 4.8 s) |
| Bringing back a disposed terminal | 29, 48 and 83 ms with 1,000, 5,000 and 10,000 lines |
| More WebGL terminals than allowed | Chromium allows 16. Each further one takes the context of the oldest, whose text vanishes at once. After more output it is a [white area with a broken-image icon](results/webgl-context-lost.png). xterm.js notices after 3 seconds, then the DOM renderer can take over. The switch `max-active-webgl-contexts` raises the limit. |
| Works in both renderers | Alternate screen, truecolor, Chinese, Japanese and Korean, simple emoji, links, bracketed paste, mouse reports. Text wraps again on resize, except the line with the cursor, which xterm.js cuts off. |
| Does not | An emoji with a skin tone takes 4 cells instead of 2, a joined family 6, a heart in emoji style 1. A flag has the right width but [shows as two letters](results/features-webgl.png). The kitty keyboard protocol is missing. |

## Staying alive

Four programs printed numbered, seeded output without a pause, about 50 times as much as an agent-like stream. After every restart each terminal was compared with a reference that had received the full stream: characters, colors, cursor, both screens, scrollback and modes.

| | node-pty in a helper | Rust host, our patch | Rust host as shipped |
|---|---:|---:|---:|
| Identical after 20 SIGKILLs | **80 of 80** | **80 of 80** | 4 of 80 |
| Identical after 4 ordinary quits | **16 of 16** | 0 of 16 | 0 of 16 |
| Identical after the app froze for two seconds | 4 of 4 | 4 of 4 | 0 of 4 |
| Identical after 5 MB printed without the app | **4 of 4** | 0 of 4 | 0 of 4 |
| Lost, doubled or changed bytes; changed process IDs | none | none | none |
| Identical after the app was replaced by another build | 3 of 3 | 2 of 3 | not tested |
| New terminals after the user moves the app | fail, node-pty no longer finds its `spawn-helper` | work | not tested |
| Two copies at once, 100 pairs of bare clients | one winner, one helper | not run | one winner, but 6 times two hosts alive |
| Two copies at once, 5 pairs of whole apps | one winner | one winner | not run |

- **Why the Rust route fails after quits.** On the busy Mac the first quit took 6 seconds instead of 0.2, for a reason I did not find. The programs printed at least 1.5 MB meanwhile. What the host forgets never returns, so all later screens were wrong too. Up to 430 KB printed while the app was away always came back exactly. An agent-like stream printed 4.6 KB a second, so 1 MB lasts three to four minutes.
- **As shipped, the host replays the last 512 KB** and cannot say where they begin. Modes that a program sets once at its start are lost.
- **The helper also works inside an Electron without a window**, without `ELECTRON_RUN_AS_NODE`: 28 of 28 screens identical.
- **Closing a terminal does not end what it started.** Of six stubborn processes, node-pty leaves all and the Rust host four. Our sweep by parents, groups, terminal and a mark in the environment leaves one, because macOS hides the environment of its own programs. It takes about 2 seconds, and took 12 at the busiest moment. A private macOS call, which Orca's host uses too, found the last one in a single trial.

| | node-pty in a helper | Rust host |
|---|---|---|
| Owns | The terminal and its program | The same, plus a socket with token and user check, takeover by a new app, flow control, a 512 KB replay, and an end for its programs when a crashed app does not return |
| Leaves to us | The process around it | Screens and scrollback, a lock against a second host, answers to programs while the app is away. Its README rules out screens. |
| Our code | 115 lines | 88 lines and a patch of 52 changed lines |
| Shared by both | 294 lines: snapshots, flow control, messages, "Stop all" | the same |
| Footprint | 17 MB, or 45 MB inside a windowless Electron | 3 MB |
| Weak spot | Screens and terminals share a process. If it crashes, all terminals end. | A Rust build, a second binary and a private patch to maintain |

Both routes need three things. **Own snapshots:** xterm's SerializeAddon was exact in 0 of 230 comparisons, ours in 2,300 of 2,300, apart from [one kind of empty cell](#second-look-december-29) that the comparison did not cover. **Text, not bytes:** xterm.js 6.0.0 loses characters such as “ — … • when a chunk of bytes ends inside them. This is not reported yet. **A copy that answers:** without a visible terminal, a program that asks for the cursor position otherwise gets no reply.

## Second look, December 29

A separate check with its own program, its own comparison through xterm's public interface and plain Node processes. It shares only the two routes and the snapshots with the first measurement. `node recheck/run.mjs helper` or `rust <host binary>` repeats it.

| Screens identical | node-pty in a helper | Rust host, 1 MB kept | Rust host, 16 MB kept |
|---|---:|---:|---:|
| After kills, both runs together | 77 of 77 | 77 of 77 | 77 of 77 |
| After about 8 MB printed without the app, program repeats its modes | 5 of 5 | 5 of 5 | 5 of 5 |
| The same, program sets its modes once at the start | 2 of 2 | **0 of 2** | 2 of 2 |

- **The main result holds.** The helper restored every screen, and its byte streams matched by hash in 7 of 7. No program was left behind.
- **The Rust host's loss depends on a limit we chose.** The 1 MB comes from our patch. With 16 MB nothing was lost here. A larger limit only moves the point at which the screen is wrong, while the helper has no such point. In the two failures only the modes were wrong, such as bracketed paste, and the text was right.
- **Our snapshots have a gap.** Empty cells with inverse colors mostly come back without the inverse: 131 of 148 in the helper runs. An example is the last column when a wide character moves to the next line. The first comparison looked only at the background color of empty cells and could not see this. Not looked at on a screen, and to be fixed before M1-08.
- In 5 of 252 restored screens the oldest line of the scrollback lost the mark that it continues the line before. That line is already gone, so nothing visible changes.

Not repeated: memory, rendering, kills of a real Electron app, replacing the app, and "Stop all" with stubborn programs.

## Where this contradicted the documents

The documents were changed on December 29.

- `TECH_STACK.md` and decision 0002 say that with node-pty, Claude sessions end with the app. In a detached helper they do not.
- `TECH_STACK.md` says Orca's host runs detached without a JavaScript runtime. That keeps programs alive, but not their screens.
- `TECH_STACK.md` wants to ship with the `runAsNode` fuse off. That stays possible with the windowless Electron, or with a bundled Node.
- `PERFORMANCE.md` sets the 700 MB budget in combined RSS. An empty window with its host and helper already shows 446 MB that way, at 111 MB of footprint. The budget should use footprint, and say that nothing moves during the measurement.
- E2 expects that nothing remains after "Stop all". That needs the private macOS call or an accepted gap.

## Method and limits

`npm install && npm run measure` repeats everything in about 20 minutes and writes raw JSON and [tables](results/tables.txt) to `results/`. `-- --only=cost` (or `render`, `persist`, `snapshots`) runs one part, `-- --parallel=1` runs one app at a time. Windows of 740 × 470 points appear at the bottom right for about 15 minutes, then tiny ones. They let clicks through and never take the focus, but they cover what is below.

**Conclusions, not measurements:** the recommendation, the order of what matters, and that larger windows cost more. macOS's own window server is not counted.

**Single trials outside the command:** how fast GPU memory comes back, the 63 MB inside the copies, the rate of the agent-like stream, and the private macOS call.

**Different from the brief:** The run takes longer than a few minutes. The feature checks and the WebGL limit ran once per variant, because they answer yes or no. Four apps ran side by side for the cost part, and the persistence tests ran at the same time. I wrote the checkpoint patch and our own snapshots because neither the host nor the addon could restore a screen. The persistence table comes from a second run. In the first, the quits were mixed between the kills, and one slow quit spoiled every later Rust screen (20 of 96 identical, helper 96 of 96).

**Not tested:** real agents, signed builds and the fuse actually off, folder permissions, `launchd`, logout and restart, a crash of the helper itself, a new build with a changed protocol, large windows, input methods, and xterm.js's grapheme addon.

**Licenses:** the xterm.js packages, node-pty, Electron and Orca's host are MIT. Its crates are MIT or Apache-2.0, `memchr` also Unlicense, and `unicode-ident` adds Unicode-3.0. The host needed two small build changes for Rust 1.100, listed in [UPSTREAM.txt](vendor/UPSTREAM.txt).
