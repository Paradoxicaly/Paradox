# Performance experiments and provisional budgets

Status: design targets, not release promises. The app is not built. [First numbers](#first-numbers) come from the design prototype and from experiments. These experiments target the proposed Electron + React app, whose host and SQLite store run in a process of their own, macOS first; Windows/Linux need their own qualification later. The objective is a responsive daily tool while agents, builds and indexing run, not a synthetic leaderboard. Resource-heavy provider inference and project builds are real user costs and must be reported separately from Paradox's own overhead.

## Measurement contract

Start with an Apple Silicon Mac with 16 GB RAM and SSD, record exact model, OS, display/scale, power mode, free RAM/storage, application and runtime versions. The reference machine is a test fixture, not a minimum supported spec. Measure both battery and plugged-in runs when available; note thermal throttling, other workloads, sleep, network and cache state. Include the Electron main process, all renderers, the host, and Paradox-owned helper processes; report each and the sum. Report agent CLIs, language servers, test/build subprocesses and browser previews separately and as an all-in total. Do not attribute their tokens or CPU to Paradox alone. Capture peak and steady-state physical footprint, CPU time, process count, disk writes and battery/energy impact if instruments support it. Never record raw terminal text, prompts, secrets or personal notes in benchmark artifacts.

Run release builds with deterministic synthetic fixtures, no telemetry and no live provider. Separate cold app launch (processes stopped, OS cache state reported, do not purge user caches), warm open (app in the menu bar with no window), first load and steady state. Use a monotonic clock; name start/end points and record every trial, failures and timeouts. For interaction latency report median and p95 from at least 100 eligible interactions over three independent runs; show sample size, range and raw distribution. For launch use at least 30 launches and show median, p95 and range; the tail is exploratory at that sample size. Measure on the same machine and fixture before/after changes, randomized or alternated where practical. A regression is repeatable only after checking measurement noise and background contention. Report time-to-first-visible separately from time-to-interactive and completion of asynchronous indexing. Network/provider response latency is excluded from local budgets and reported end-to-end in optional live tests.

**Memory means physical footprint**, as macOS's `footprint` tool and Activity Monitor report it, and not RSS. RSS counts shared pages once per process. In [one trial](../experiments/terminals/RESULTS.md#cost) its sum was 562 MB with one terminal and 552 MB with sixteen, so it cannot show a difference. Report the still state and the moving state apart, because Chromium's GPU process grows to about 400 MB as soon as anything on screen changes and gives that back a few seconds later.

## Reference workloads

| Fixture | Contents and exercise |
|---|---|
| Small | 1 synthetic repo, 100 files, 20 sessions, 500 Markdown notes; clean launch, switch session, open a note and a diff. |
| Daily | 5 repos × 5,000 files, 200 sessions, 10,000 notes averaging 2 KB, 20,000 explicit links; 2 concurrent synthetic agents, 4 PTYs, 1 preview and a 1,000-file changed-file list. Open, filter, search, split, type and review while a controlled build writes output. |
| Stress | 10 repos × 25,000 files, 1,000 sessions, 50,000 notes and 100,000 links, 10,000 changed paths and a 10 MB diff. Exercise recovery and bounded degradation; this is not a supported capacity claim. |

Generate fixtures deterministically with a seed and known ground truth. Include long filenames, Unicode, nested trees, deletions, binary files, symlinks and ignored directories; do not follow external symlinks into real data. Repo indexing counts exclude dependencies and ignored paths by default; record their size and selection. A semantic-index fixture uses a precomputed deterministic local vector dataset; benchmark the index separately from model load and embedding generation. No benchmark sends data to a provider.

## Initial budgets to challenge

| Operation / resource | Budget on reference machine | Start and end; qualification |
|---|---|---|
| Cold launch | p95 ≤ 3.0 s | Process launch to usable shell with navigation responsive; external provider login, repo scan and embeddings excluded and separately timed. |
| Warm open | p95 ≤ 1.0 s | Window request to interactive existing project with the app in the menu bar. |
| Project/session switch | p95 ≤ 150 ms | User action to correct selected view and usable input, daily fixture, warm state. PTY reconnection time reported separately. |
| Command palette | p95 ≤ 100 ms open; ≤ 200 ms local results | Key/click to focus; last keystroke to correct first results from warm index, daily fixture. |
| Local note or project file open/edit | p95 ≤ 150 ms open; p95 ≤ 50 ms input-to-paint | Warm 2 KB note or 2,000-line source file; preserve input under indexing/build pressure. Record durable-save latency separately. |
| Diff | p95 ≤ 500 ms first viewport; ≤ 2 s complete changed-file list | Daily fixture; scrolling remains usable. Large/stress diffs may virtualize, progressively load or fall back with a clear status. |
| UI interaction under load | p95 ≤ 100 ms input-to-next-paint; no main-thread task > 100 ms attributable to Paradox during 30 s scripted typing | Daily fixture with controlled terminal output, indexing and synthetic build; count missed frames and long tasks. |
| PTY stream | No lost or reordered bytes in an integrity fixture; p95 input echo ≤ 100 ms | Local controlled PTY, measure output generation to rendered sequence and input to echo. Slow consumers use bounded buffers and explicit truncation/backpressure; report both and never silently drop persisted output. |
| Idle overhead | ≤ 700 MB combined footprint; ≤ 3% of one logical CPU averaged over 60 s | Whole app with daily fixture open, nothing moving on screen, no agent/build/preview subprocess; report platform and all processes separately. This is a hypothesis, not an Electron guarantee. The [first numbers](#first-numbers) are well below it, so expect to tighten it when the real app has been measured. |
| Indexing | Foreground interaction budgets continue to hold; ≤ 500 MB extra peak host footprint | Daily fixture lexical index cold build and incremental change batch; report throughput, duration, bytes written and recovery. Semantic indexing is separate and opt-in. |

Memory and latency targets should be adjusted only with a recorded before/after measurement and a reason tied to actual user work. Correctness, safe interruption and explicit incomplete state take precedence over hitting a number. Battery results and all-in build costs are descriptive until a reference baseline exists; never present an invented savings percentage.

## First numbers

Apple M3 Max, 36 GB, macOS 26.6.2, Electron 45.8.2. The Mac was in use. These are not the reference machine, not the daily fixture and not a release build, so they judge no budget. They answer one question before the design is approved: is Electron far too heavy for this design? It is not.

**The design prototype**, median of three starts, December 29, before the simple start and the new finish. It has the real interface on mock data, without a host, a database or agents. `npm run memory` in `prototype/` repeats it.

| In the window | Footprint |
|---|---:|
| Orchestrator with its engraving and all projects | 249 MB |
| Conversation, changes and terminal | 287 MB |
| Conversation, file editor and terminal | 237 MB |
| Changes with 1,000 files | 208 MB |
| Note | 245 MB |
| The 1,000 files and a preview whose clock changes every second | 559 MB, of which 415 MB in the GPU process |
| Four agents, shortly after they printed | 454 MB, of which 287 MB in the GPU process |

Measured again after the ruler look and the orchestrator were added. Most rows grew by 6 to 18 MB. The first conversation grew by 63 MB, and the cause is not known. Before the change, four agents took 217 MB when still and 541 MB while they printed.

**What the prototype leaves out**, from the experiments:

| Part | Cost |
|---|---:|
| Utility process and terminal helper, without a terminal | 35 MB |
| Each further visible terminal of ordinary size, idle | about 30 MB |
| Building the index of 10,000 notes, once | 118 MB, measured as RSS |

Added up, a still window with everything open should need 300 to 400 MB. That sum is an estimate. [E8](IMPLEMENTATION_PLAN.md#inside-m2) measures the real app.

**A lesson for the design:** one clock that changes every second costs about 340 MB while it is visible, more than eight idle terminals. A page in the preview or an agent's own terminal may do that. Paradox's own interface should not: show elapsed time in minutes and use no endless animation.

## Stress, contention and longevity

Run a 4-hour synthetic session: cycle projects, edit notes, stream PTY output and change files while one index rebuild runs. Record the resource curve, GC pauses, descriptor/handle count, SQLite/WAL growth, task queue and responsiveness at 0, 1, 2 and 4 hours. After close/reopen, confirm memory/handles return near an independently measured idle baseline; investigate repeatable monotonic growth rather than calling any single high-water mark a leak. Restart during a large index and verify resumable or safely rebuildable state. Simulate disk-full and low memory in isolated fixtures: the host should stop accepting new effects when its database cannot save, retain drafts when possible, disclose incompleteness and avoid process-wide uncontrolled failure.

Test an awake paired host on the same LAN and an emulated 100 ms RTT/1% loss link; distinguish transport recovery, render latency and host execution. Record session reattach success and time from connectivity restoration, including a host unavailable case. No result should imply a sleeping host or an external cloud can run. Never benchmark a destructive command against a real repository.

## Release decisions

Start by measuring the small fixture and actual switching against the user's existing workflow. The budgets above gate a candidate only after the measurement harness itself has passed a repeatability check; publish baseline, hardware, fixture and exceptions. Run a short release-build smoke in CI; run full local resource, thermal and long-duration suites on a controlled machine before release and after architecture changes. Virtualized CI cannot establish laptop battery, GPU smoothness or native PTY behavior. Compare direct, one-worker and two-worker outcomes with the preregistered task design in [coordination research](research/coordination.md): report review burden, incorrect green results, total spend and elapsed time, not just model throughput. Stop enabling parallelism by default if correctness or acceptance quality regresses, even if the wall clock improves.
