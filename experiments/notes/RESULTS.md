# Notes experiment: results

**Question.** Can `node:sqlite` + FTS5 in a worker index and search a Markdown vault inside the budgets, does CodeMirror 6 keep file bytes, can the app notice other programs' changes, and is typing fast with the live extension?

**Answer.** Worker indexing and Han/kana splitting with a 2/3-character prefix index look promising for the daily fixture. The 50,000-note stress run does not establish the UI budget. The byte layer passed the generated editor tests. File watching needs reconciliation, and size plus mtime alone misses some edits.

The run took 938 s and reported no failed steps. Load averages in `results/meta.json` went from 16.9 / 21.6 / 20.6 to 18.2 / 18.1 / 17.8. Builds used warm files, a fresh database and WAL with synchronous=NORMAL. Update timings exclude the triggering writes except for backlink rewrites. See `results/summary.md`.

| Measure (this Mac, M3 Max, 14 cores, loaded) | Result | Budget |
|---|---|---|
| Cold build 10,000 notes (`u61cjk_p23`, 3 runs) | 5.3 s, 118 MB extra RSS, 62 MB db | extra RSS <= 500 MB |
| Cold build 50,000 notes (3 runs) | 33.8 s (one run 63.9 s under load), 167 MB, 310 MB db | extra RSS <= 500 MB |
| Trigram instead: 10,000 / 50,000 (1 run at 50k) | 7.4 s, 105 MB db / 46 s, 525 MB db | same |
| Main thread control (1,000 notes) | 0.5 s synchronous call. Inline outputs overwrote the paired worker files in this run. Other 1k worker variants showed 6.3 ms p99 lag. | no task > 100 ms |
| Change 1 note / batch of 100 / 100 deletes / 100 renames (10,000) | 0.6 ms p50, 1.6 p95 / 72 ms / 40 ms / 35 ms | none given |
| Rename + rewrite ~46 backlinking files (10,000; 50,000 has 105) | 29 ms p50, 158 p95 (129 / 505) | none given |
| Title and alias prefix, 10k / 50k | worker p95 8.08 ms / 28.38 ms in the 30-query run (3.42 and 2.91 ms in five-query repeats) | <= 200 ms end to end |
| All-column prefix search with snippets, 10k / 50k | median run p50 / p95 of 2.7 / 20.6 ms and 10.4 / 27.3 ms | UI unmeasured |
| Two terms at 50k (30, 5, 5 queries) | worker p95 217.51, 180.30, 200.48 ms. The last two are maxima. | 200 ms comparison |
| Random backlinks / tag notes / random unlinked mentions at 50k | median run p95 0.43 / 0.85 / 2.17 ms | none given |
| Scanner / Lezer extraction of 10k in-memory notes | 0.311 / 1.728 s (large note 16.6 / 96.8 ms) | none given |
| Round trip bytes kept, 1,000 files: naive / `lineSeparator` only / layer | 44-49% / 77% / 100% (3 seeds, plus undo) | unchanged outside edit |
| Median of three 1 MB open / encode medians | 4.26 / 4.74 ms (naive 1.35 / 0.98) | none given |
| `fs.watch` first event / warm manual sync walk 10k / 50k | p50 10.9–12.1 ms, worst p95 15.2 ms / 46.6 ms / 205.1 ms | none given |
| Synthetic keydown to post-frame callback for 2K / 100K / 1M code units, plain vs live p95 | 1.6/1.9/3.0 vs 1.6/2.6/2.6 ms (max 15.1 ms) | <= 50 ms |
| Editor creation to post-frame callback, 15 opens per cell | worst 38.6 ms, excluding file I/O and decoding | <= 150 ms |

**Findings (measured).**
- The SQLite feature probes matched on Electron-as-Node 45.8.2 (Node 24.24, SQLite 3.54.1) and Node 26 (3.55.0). Median 10k build times differed by under 5%.
- At 10k, raw `unicode61` had 11.9% recall for two-character Chinese prefixes and 0% across words. Han/kana splitting gave perfect scores on the six Chinese/Japanese classes and 9 of 12 classes overall. Latin infix recall was 4.6%. Body-only truth was compared to all columns. Trigram found infixes but missed one- and two-character searches, had 86.2% word-prefix precision and used about 1.7× the disk.
- Hot three-letter prefix p95 at 10k fell from 89.7 to 6 ms with the prefix index. Inline snippets had a lower one-word prefix p95 (7 vs 20.6 ms) on different query samples. Pair queries before choosing.
- Scanner and lezer both scored 100% on generated notes (including code, escaped, inline-code decoys). On 38 hand-written cases the scanner failed 9 (multi-line code span, indented code, HTML comments/blocks, setext headings, links inside link text, `\]` in link text), lezer failed 2 (lone-CR line breaks, `$math$`); both need a math exclusion.
- The layer tracks original line endings, BOM and invalid bytes in memory. LF-only separation preserved the valid inputs but changed Markdown node sequences for 44 of 77 CRLF samples. The saved runs have no undo control without inverted effects.
- Keep non-UTF-8 files read-only. The byte checks exclude storage. A Node 26 SQLite TEXT round trip of a decoded stray 0x80 yielded EF BF BD on re-encoding. A BLOB kept the original.
- Single renames gave two events. Folder renames gave no per-file names. Safe saves gave three events. In the mass append test the watcher reported 8,896, 5,639 and 5,217 of 10,000 paths while the same process issued synchronous writes.
- Rescan misses a same-size edit whose timestamp is restored exactly (`touch -r`, rsync -t): 0/50 detected; a JS Date restore (ms) is caught. An inode links renames (50/50) but not atomic saves; touch-only needs a hash (sha1 of all 10,000 files: 0.2 s).
- Check then rename missed 19.7–22.4% of in-place markers and 98.8–99.6% of held-descriptor markers. Hard link then rename missed 5.8–7.2% of rename markers. Swap missed 0/300 per case. The test accepts a 12-character prefix and waits for the writer before its final read. Python startup stretched swap delays to about 20 ms versus sub-ms for the other methods.

**Limits.** The index occupied 310 MiB for 97 MiB of note bytes at 50k. Swap kept the displaced inode available during these trials. A writer holding it open can still write after the last check and unlink. Neither losslessness nor uniqueness follows.

**Not tested.** A quiet machine; cold disk cache; battery; Windows/Linux; 4-hour longevity; indexing while typing; the `better-sqlite3` fallback; semantic search; iCloud or network volumes; `RENAME_SWAP` through a real native helper (Python used); typing inside tables, code blocks or with many wiki links on screen; real IME input; display-to-glass latency (the metric stops after the main-thread frame; calibration with a 30 ms stall showed 8 of 8). 50,000-note trigram had one run. `live.ts` was measured as it stood during the run (file hashes in `results/meta.json`); it may have changed since.

**Repeat.** `cd experiments/notes && npm install && npm run measure` (about 16 minutes; `npm run measure:quick` about 8; `LIVE_EXT=/path/live.ts` to choose the extension; `FULL=1` adds repeats at 50,000). Raw JSON in `results/`, tables in `results/summary.md`.
