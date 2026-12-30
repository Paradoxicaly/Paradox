# Experiment 2 · diffs of large repositories

Apple M3 Max, 14 cores, macOS 26.6.2, Electron 45.8.2 (Chromium 156), Git 2.55.0, 120 Hz display. Repeat: `cd experiments/repos/diffs && npm install && npm run setup && npm run measure` (about 5 min, 6 Electron runs, 3 repos; raw JSON in `results/diffs.json` and `results/runs/`, screenshots in `results/runs/screens/`). `npm run setup` downloads the Electron binary, because npm no longer runs its install script unasked.

## Answer

**CodeMirror reached the first viewport proxy sooner and had a lower sampled footprint.** Pierre had shorter worst scroll frames and faster appends after the long line. The timer starts after loading both representations and painting the sidebar. These runs cannot certify the app budgets.

| 1,004 changed files (median of 3 runs, selected run maxima in brackets) | CodeMirror only | `@pierre/diffs` 1.7.3 |
|---|---|---|
| Init to any lines plus two animation frames | **52 ms** (56) | 144 ms (146) |
| Init to adapter list check (no-op in CodeMirror) | 52 ms | 154 ms |
| Scripted scroll, 1,004 files, 700 px per frame: frame median / p95 / max | 8.3 / 9.7 / 108 ms | 8.3 / 9.7 / 25 ms (58) |
| Frames over 33 ms | 2 | 0 (1) |
| Points outside container boxes | 3.8 % | 0.4 % |
| Synthetic update plus two frames, ordinary file (median of run medians) | **6.8 ms** (14) | 20 ms |
| Same, 10,000-line file | **7.2 ms** | **522 ms** |
| Same, after the 1 MB line’s newline | 25 ms | 17 ms |
| Jump to 10,000-line file, readiness proxy | 133 ms | 48 ms |
| Jump to 1 MB-line file / rename | 26 / 31 ms | 29 / 30 ms |
| Electron footprint with bundle, fixture and sidebar loaded | 531 MB | 556 MB |
| Footprint after first viewport / after full scroll | 654 / 659 MB | 742 / 770 MB |
| Footprint at the end, after editing the big files | 697 MB | **1,166 MB** (renderer 586 against 235) |
| JS heap after full scroll | 55 MB | 56 MB |
| Bundle, minified (gzip) | 437 KB (149) | **12.2 MB (2.2 MB)** |

Footprints are sums of process samples after requested GC. The first sample after init follows a jump to the last file and back. These are neither peak nor idle RSS. Pierre parsed the whole 5.6 MB patch (44 ms) and ran `setItems` (8 ms). Its jump check accepts any container. Its edit timer covers a full reparse, update and forced render, excluding the editor. CodeMirror uses incremental `Chunk.updateB`. The recorded adapters edited lines 5 and 6, and both appended after the 1 MB line’s final newline. Future runs target line 5 or offset 3 on the long line, check Pierre’s requested item and search for text from the patch. There were 21, 21 and 9 updates per engine.

## What each needs

| Need | CodeMirror (`@codemirror/merge` 6.13) | Pierre |
|---|---|---|
| Virtualised list of 1,000 files | **Not provided.** `unifiedMergeView` is one editor per file. I wrote about 60 lines: absolute positioning, mount near the viewport, heights estimated from `--numstat`, `ResizeObserver` correction with scroll anchoring. The sampler excludes headers, borders and gaps (roughly 3.6% of total height). | `CodeView` does it: `setItems`, `scrollTo`, sticky headers |
| Collapse unchanged lines | `collapseUnchanged` option of `unifiedMergeView` | Built in when the underlying lines are available. Patch-only input omits some context. |
| **Diff quality** | A separate state check with the default `{scanLimit: 500}` showed a single chunk on the 10,000-line fixture. With `diffConfig: {timeout: 1500}`: 50 chunks, 8,859 px, but 108–111 ms of main thread at mount (about 190 ms for the diff alone in Node). The diff runs on the UI thread and can time out into a coarse result. | Takes the patch Git made. The 522 ms at 10,000 lines included updating and rendering the item as well as re-diffing with jsdiff. |
| Custom gutter beside the code | `gutter()` extension: 17 markers on a changed file, per line. **Deleted lines are widgets and get no custom gutter.** | `renderGutterUtility` fills the number column of the hovered row only. A persistent per-line column is not offered; only `unsafeCSS` with `[data-line]` selectors. Not built. |
| Line comments | Block `Decoration.widget` in a `StateField`: one widget rendered, remapping untested | `annotations` + `renderAnnotation`: works (2 elements found). Keyed to line numbers, so the host remaps after an edit. |
| Side by side | A different component, `MergeView` (two editors). Renders, but our virtualiser must host both kinds. | `diffStyle: 'split'` on the same component; switch painted in 42 ms |
| Find in diff | `@codemirror/search` covers one editor's new text. Cross-file and deleted-line search would be ours. | One match. Replaying the search found `config7291` on line 5,561 of the edited 10k file. The target p0899 patch lacks it. |
| Editing in the diff | The same editor uses `Chunk.updateB`. Unmount destroys local edits in this harness. | Beta editor; Paradox plan opens CodeMirror instead |
| One theme | One highlighter, one theme | Shiki grammars against Lezer: two themes to match (E18) |
| Binary file | Custom placeholder | Header only in the saved screenshot |
| Licences | CodeMirror packages MIT, Electron MIT, esbuild MIT; **Pierre Apache-2.0** (its dependencies, Shiki and others, not audited here) | |

## Git side (1,000 changes: 800 modified, 100 deleted, 100 untracked; median / p95 ms, 3 reps)

| | 5,000 files | 25,000 files | 100,000 files |
|---|---|---|---|
| `status --porcelain=v2`, untracked cache off | 21 / 22 | 52 / 57 | 198 / 252 |
| same, `core.untrackedCache=true` (primed) | 15 / 15 | 38 / 39 | 118 / 133 |
| `diff --raw` | 58 / 65 | 87 / 134 | 212 / 2,637 (one outlier) |
| `diff --numstat` | 144 / 176 | 139 / 142 | 217 / 251 |
| Snapshot: copy index, `add -A`, `write-tree`, private object dir | 534 / 536 | 853 / 908 | 2,249 / 2,790 |
| same with cache on | 509 / 518 | 1,084 / 1,101 | 2,062 / 2,751 |
| same, `core.fsync=none` | 494 / 503 | 893 / 959 | 2,926 / 3,391 |
| Snapshot, cold (`read-tree HEAD` first, no copied index) | 827 / 829 | 3,284 / 4,300 | not run |

- Snapshot maxima at 5k, 25k and 100k were 0.54, 0.91 and 2.79 s with the cache off. Cold snapshots had two runs. The lower of two divided by the copied-index median was 1.55× at 5k and 3.85× at 25k. Only `add -A` got the fsync override and phase timing. Copying base blobs and validating exclusions were outside this test.
- Primed cache runs followed uncached runs. Default status medians fell 27–40%, but `-uall` at 25k rose from 52.65 to 58.33 ms. Reads used `GIT_OPTIONAL_LOCKS=0`.
- A shift from 458 to 534 ms is 16.6%. Two values cannot establish a noise threshold.

## Method and limits

Fixture: a real Git repository (old files committed, new ones in the working tree), 1,000 generated JavaScript files of 120-340 lines with about 5 % scattered edits, 20 added and 20 deleted, plus a 10,000-line file (1 % edited), a 1 MB single line (one token changed), a rename and a 20 KB binary. The file list, `--numstat` and patch come from Git. One Electron process per run, alternating engines, window shown with `showInactive()`, activation policy `accessory`, no focus taken. "Painted" means after two animation frames. Scroll is a fixed 700 px per frame; at 120 Hz frame times floor at 8.3 ms. Blank samples are 5 points per frame tested against the bounding boxes of rendered editors or diff items.

Not tested: Pierre's worker pool (the default main-thread highlighter ran), Pierre's beta editor, its `@pierre/patches` WebAssembly option, split view timings across 1,000 files, CodeMirror with split view virtualised, Pierre and CodeMirror under one theme side by side, a 60 Hz display, memory with terminals and the rest of the app (E18's 700 MB budget), a slow disk, files whose lines are long but not a megabyte, and `git diff` rewriting the index (T3's claim in DATABASE.md; not repeated). Heights in my CodeMirror virtualiser are estimates until a file mounts, so total scroll height jumps; a real one needs more care. JS heap is `process.memoryUsage().heapUsed` after `gc()`. Numbers come from a machine that was doing other work.
