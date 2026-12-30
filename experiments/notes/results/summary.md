Run: 2026-12-26T18:11:49.821Z on Apple M3 Max, 14 cores, 36 GB, macOS 26.6.2, Node v26.15.0, load at start 16.9 21.6 20.6, 938 s total, quick=false
no failed steps

## Cold build (reading files, extracting, SQLite writes in a worker thread)
| set-up | reps | build s median (min-max) | notes/s | db MB | extra peak RSS MB | main-thread lag p99 / max ms* | read/extract/sql s |
|---|---|---|---|---|---|---|---|
| 1000 trigram | 3 | 0.7 (0.7-0.7) | 1373 | 12 | 30 | 6.3 / 6.3 | 0/0.2/0.4 |
| 1000 u61 | 3 | 0.4 (0.4-0.4) | 2496 | 5 | 21 | 6.3 / 6.4 | 0/0.2/0.1 |
| 1000 u61_p23 | 3 | 0.5 (0.5-0.5) | 2034 | 7 | 22 | 6.3 / 6.3 | 0/0.2/0.2 |
| 1000 u61cjk | 3 | 0.4 (0.4-0.4) | 2487 | 5 | 20 | 6.3 / 6.3 | 0/0.2/0.1 |
| 1000 u61seg | 3 | 0.4 (0.4-0.4) | 2417 | 5 | 21 | 6.3 / 6.3 | 0/0.2/0.1 |
| inline 1000 u61cjk_p23 | 3 | 0.5 (0.5-0.5) | 2039 | 7 | 0 | 0 / 0 | 0/0.2/0.2 |
| 10000 trigram | 3 | 7.4 (7.4-7.4) | 1350 | 105 | 118 | 6.3 / 6.4 | 0.6/1.8/4.4 |
| 10000 u61 | 3 | 4.3 (4.2-4.3) | 2342 | 46 | 98 | 6.3 / 6.3 | 0.6/1.8/1.5 |
| 10000 u61cjk | 1 | 4.3 (4.3-4.3) | 2319 | 47 | 98 | 6.3 / 6.3 | 0.7/1.8/1.5 |
| 10000 u61cjk_p23 | 3 | 5.3 (5.3-5.4) | 1871 | 62 | 118 | 6.3 / 6.4 | 0.5/1.8/2.5 |
| 10000 u61seg | 1 | 4.5 (4.5-4.5) | 2211 | 47 | 98 | 6.3 / 6.4 | 0.6/1.8/1.5 |
| electron 10000 u61cjk_p23 | 3 | 5.4 (5.4-5.6) | 1842 | 62 | 108 | 6.3 / 6.4 | 0.8/1.6/2.5 |
| 50000 trigram | 1 | 46.1 (46.1-46.1) | 1084 | 525 | 161 | 6.3 / 7.1 | 4.7/9.3/25.9 |
| 50000 u61cjk_p23 | 3 | 33.8 (33.4-63.9) | 1480 | 310 | 167 | 6.3 / 6.9 | 4.7/9.3/15 |

*The lag monitor samples every 5 ms, so an idle thread shows about 5.6 ms; the "main thread" rows run the same build on the main thread.

## Search latency in ms, round trip from the main thread to the worker (median over reps of p50 / p95), 20 results with snippets
| class | 1000 trigram | 1000 u61 | 1000 u61_p23 | 1000 u61cjk | 1000 u61seg | 10000 trigram | 10000 u61 | 10000 u61cjk | 10000 u61cjk_p23 | 10000 u61seg | 50000 trigram | 50000 u61cjk_p23 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| word1_prefix | 1.4 / 2.2 | 1.5 / 7.7 | 1 / 2.6 | 1.3 / 7.3 | 1.4 / 7.3 | 4 / 11.3 | 3.8 / 60.3 | 3.8 / 58.1 | 2.7 / 20.6 | 3.9 / 60.3 | 16.6 / 31.6 | 10.4 / 27.3 |
| word1_full | 3 / 4.5 | 1.1 / 2.1 | 0.8 / 1.7 | 0.9 / 1.9 | 1 / 1.9 | 6.1 / 13.9 | 1.5 / 14.4 | 1.6 / 14.6 | 1.4 / 7.6 | 1.9 / 19.1 | - | - |
| words2 | 2.1 / 4.9 (2% empty) | 2 / 8.9 (2% empty) | 1.2 / 2.8 (2% empty) | 1.7 / 8.4 (2% empty) | 1.9 / 8.4 (2% empty) | 8.3 / 14.9 | 4.3 / 81.3 | 4.3 / 81 | 2.5 / 11.9 | 5.1 / 91.2 | 25.4 / 65.2 | 7.8 / 200.5 |
| words3 | 2.2 / 5 (10% empty) | 1 / 11 (12% empty) | 0.5 / 4.1 (12% empty) | 0.9 / 10.8 (12% empty) | 0.9 / 11 (12% empty) | 9.3 / 22.2 (3% empty) | 10.3 / 78.8 (3% empty) | 10.2 / 80.4 (3% empty) | 3.5 / 35.8 (3% empty) | 10.7 / 106.8 (3% empty) | - | - |
| hot_prefix3 | 1.5 / 1.7 | 6.3 / 9.6 | 1.2 / 1.3 | 6 / 9.3 | 6.2 / 9.7 | 6.1 / 7.1 | 32.3 / 89.6 | 32.9 / 89.7 | 5 / 6 | 45.9 / 120.3 | 27.1 / 34.4 | 23.6 / 27.7 |
| prefix2chars | 0 / 0 (100% empty) | 5.5 / 33.7 | 1.2 / 1.4 | 5.3 / 33 | 5.5 / 33.8 | 0 / 0 (100% empty) | 53.1 / 180.7 | 58.7 / 244.4 | 5.4 / 6.2 | 72.6 / 305.4 | - | - |
| zh | 0 / 1.1 (85% empty) | 0.7 / 1.1 | 0.5 / 0.7 | 1.4 / 1.9 | 1.1 / 1.6 | 0 / 2.3 (78% empty) | 1.4 / 1.7 | 6.7 / 10.4 | 3.3 / 5.2 | 1.8 / 2.3 | 0 / 0.1 (97% empty) | 9.9 / 13.7 |
| zh_two_words | 0 / 1.4 (75% empty) | 0.1 / 0.3 (83% empty) | 0.1 / 0.2 (83% empty) | 2.4 / 3.2 | 1.6 / 2.3 | 0 / 2.3 (82% empty) | 0.4 / 0.7 (37% empty) | 6.7 / 9.6 | 5.3 / 7.3 | 2.5 / 3.4 | - | - |
| arabic | 1.1 / 2.2 | 1.2 / 1.3 | 0.9 / 1 | 1 / 1.1 | 1.1 / 1.1 | 1.6 / 3.4 | 1.9 / 2 | 3.4 / 4.1 | 1.4 / 1.8 | 1.6 / 1.7 | 3.7 / 7 | 5.3 / 6.3 |
| infix_in_word | 1.5 / 2.1 | 0.1 / 3.3 (67% empty) | 0.1 / 1.2 (67% empty) | 0.1 / 3.1 (67% empty) | 0.1 / 3.1 (67% empty) | 4.8 / 8.6 | 0.1 / 23.7 (67% empty) | 0.2 / 44.2 (67% empty) | 0.1 / 4.6 (67% empty) | 0.1 / 23.1 (67% empty) | 23.4 / 44.4 | 0.2 / 23.5 (60% empty) |
| palette_title_alias_prefix | 0.5 / 1.5 (8% empty) | 0.3 / 2.6 (15% empty) | 0.2 / 1.1 (15% empty) | 0.3 / 2.4 (15% empty) | 0.3 / 2.5 (15% empty) | 2 / 3.5 | 2.4 / 14.1 | 3 / 18.1 | 1.4 / 8.1 | 2.2 / 13.6 | 5.7 / 10.5 | 2.6 / 3.4 |

## Backlinks, tags, unlinked mentions (ms, p50 / p95)
| query | 1000 trigram | 1000 u61 | 1000 u61_p23 | 1000 u61cjk | 1000 u61seg | 10000 trigram | 10000 u61 | 10000 u61cjk | 10000 u61cjk_p23 | 10000 u61seg | 50000 trigram | 50000 u61cjk_p23 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| backlinks_random | 0.05 / 0.06 | 0.05 / 0.07 | 0.04 / 0.06 | 0.04 / 0.07 | 0.05 / 0.07 | 0.05 / 0.08 | 0.05 / 0.07 | 0.06 / 0.10 | 0.05 / 0.07 | 0.05 / 0.09 | 0.07 / 0.11 | 0.06 / 0.43 |
| backlinks_hubs | 0.04 / 0.06 | 0.05 / 0.07 | 0.05 / 0.07 | 0.05 / 0.07 | 0.04 / 0.06 | 0.05 / 0.09 | 0.04 / 0.08 | 0.06 / 0.12 | 0.05 / 0.09 | 0.05 / 0.09 | 0.06 / 0.11 | 0.06 / 0.36 |
| outgoing | 0.03 / 0.04 | 0.03 / 0.04 | 0.03 / 0.04 | 0.03 / 0.04 | 0.03 / 0.04 | 0.03 / 0.04 | 0.03 / 0.04 | 0.04 / 0.05 | 0.03 / 0.04 | 0.03 / 0.04 | 0.04 / 0.05 | 0.03 / 0.06 |
| unlinked_random | 0.82 / 1.99 | 0.15 / 0.76 | 0.12 / 0.76 | 0.14 / 0.77 | 0.13 / 0.76 | 2.33 / 5.02 | 0.19 / 0.83 | 0.24 / 1.01 | 0.19 / 0.85 | 0.15 / 0.82 | 5.79 / 17.04 | 0.41 / 2.17 |
| unlinked_one_word_titles | 1.59 / 2.08 | 0.47 / 0.80 | 0.46 / 0.82 | 0.47 / 0.81 | 0.46 / 0.80 | 2 / 2.59 | 0.79 / 0.87 | 0.98 / 1.21 | 0.82 / 0.87 | 0.78 / 0.87 | 2.28 / 2.97 | 1.07 / 1.75 |
| tag_notes | 0.05 / 0.08 | 0.04 / 0.07 | 0.04 / 0.06 | 0.05 / 0.06 | 0.04 / 0.06 | 0.14 / 0.37 | 0.14 / 0.25 | 0.17 / 0.42 | 0.13 / 0.27 | 0.14 / 0.27 | 0.66 / 0.88 | 0.61 / 0.85 |
| tag_list | 0.27 / 0.29 | 0.26 / 0.34 | 0.26 / 0.29 | 0.28 / 0.32 | 0.27 / 0.29 | 1.11 / 1.19 | 1.11 / 1.17 | 1.38 / 1.47 | 1.12 / 1.19 | 1.11 / 1.17 | 5.64 / 5.78 | 4.99 / 5.48 |

## Snippet strategy and optimize (10,000 and smaller): naive = snippet() inside the ranked query
| set-up | word1_prefix naive p50/p95 | two-step p50/p95 | after optimize p50/p95 | optimize ms | db MB after optimize |
|---|---|---|---|---|---|
| 1000 trigram | 2.9 / 4.1 | 1.4 / 2.2 | 1.1 / 1.6 | 49 | 15 |
| 1000 u61 | 1.3 / 2.5 | 1.5 / 7.7 | 0.9 / 7.4 | 14 | 6 |
| 1000 u61_p23 | 1.3 / 2 | 1 / 2.6 | 0.7 / 1.3 | 26 | 9 |
| 1000 u61cjk | 1.3 / 2.5 | 1.3 / 7.3 | 1.1 / 7.6 | 15 | 6 |
| 1000 u61seg | 1.3 / 2.6 | 1.4 / 7.3 | 0.9 / 7.5 | 14 | 6 |
| 10000 trigram | 5.9 / 9.8 | 4 / 11.3 | 3.2 / 6.7 | 551 | 109 |
| 10000 u61 | 2.5 / 12.6 | 3.8 / 60.3 | 2.7 / 60.6 | 156 | 50 |
| 10000 u61cjk | 2.7 / 14.7 | 3.8 / 58.1 | 4.5 / 131.9 | 167 | 51 |
| 10000 u61cjk_p23 | 2.4 / 7 | 2.7 / 20.6 | 1.9 / 11.1 | 235 | 66 |
| 10000 u61seg | 2.3 / 12.5 | 3.9 / 60.3 | 2.8 / 76.4 | 149 | 50 |

## Updates (ms)
| set-up | one note p50 / p95 | batch of N changes | delete batch | rename batch (index only) | rename + rewrite backlinks p50 / p95 (mean links) | integrity |
|---|---|---|---|---|---|---|
| 1000 trigram | 0.79 / 3.75 | 39 (N=50, lag max 6.3) | 20 | 26 | 8 / 64 (11.1) | ok |
| 10000 trigram | 0.82 / 9.35 | 89 (N=100, lag max 6.4) | 54 | 103 | 43 / 253 (46) | ok |
| 10000 u61cjk_p23 | 0.64 / 1.59 | 72 (N=100, lag max 6.3) | 40 | 35 | 29 / 158 (46) | ok |
| electron 10000 u61cjk_p23 | 0.66 / 1.91 | 94 (N=100, lag max 6.4) | 51 | 52 | 42 / 204 (46) | ok |
| 50000 trigram | 1.14 / 6.98 | 121 (N=100, lag max 6.3) | 71 | 73 | 125 / 887 (104.8) | skipped |
| 50000 u61cjk_p23 | 0.97 / 5.96 | 116 (N=100, lag max 6.3) | 71 | 32 | 129 / 505 (104.8) | skipped |

## Tokenizer truth test at 10,000 notes (recall / precision against substring or word-start truth from the files)
| class | trigram | u61 | u61cjk | u61cjk_p23 | u61seg |
|---|---|---|---|---|---|
| latin_word_prefix | 1 / 0.86 | 1 / 0.99 | 1 / 0.99 | 1 / 0.99 | 1 / 0.99 |
| latin_infix | 1 / 0.99 | 0.05 / 0.97 | 0.05 / 0.97 | 0.05 / 0.97 | 0.05 / 0.97 |
| latin_2char_prefix | 0 / n/a | 1 / 1 | 1 / 1 | 1 / 1 | 1 / 1 |
| zh_2char | 0 / n/a | 0.12 / 1 | 1 / 1 | 1 / 1 | 1 / 1 |
| zh_word | 1 / 1 | 0.12 / 1 | 1 / 1 | 1 / 1 | 1 / 1 |
| zh_1char | 0 / n/a | 0.11 / 1 | 1 / 1 | 1 / 1 | 0.90 / 1 |
| zh_across_words | 0 / n/a | 0 / n/a | 1 / 1 | 1 / 1 | 0.17 / 1 |
| ja_word | 0.39 / 1 | 0.14 / 1 | 1 / 1 | 1 / 1 | 1 / 1 |
| ja_part | 0 / n/a | 0 / n/a | 1 / 1 | 1 / 1 | 0 / n/a |
| arabic_word | 1 / 1 | 1 / 1 | 1 / 1 | 1 / 1 | 1 / 1 |
| arabic_prefix | 1 / 1 | 1 / 1 | 1 / 1 | 1 / 1 | 1 / 1 |
| russian_prefix | 1 / 1 | 1 / 1 | 1 / 1 | 1 / 1 | 1 / 1 |

## Extraction: scanner against @lezer/markdown
|  | scanner | lezer parse only | lezer + extract |
|---|---|---|---|
| 10,000 notes total ms (median of 3) | 311 | 1653 | 1728 |
| per note us p50 / p95 | 30 / 47 | 158 / 258 | 164 / 266 |
| one 1 MB note ms | 16.6 | - | 96.8 |

Generated notes (1,000, with truth): scanner {"wiki":"1/1","md":"1/1","tag":"1/1","heading":"1/1","alias":"1/1"}; lezer {"wiki":"1/1","md":"1/1","tag":"1/1","heading":"1/1","alias":"1/1"} (precision/recall).
Hand-written tricky cases: 38 total, scanner right in 29, lezer right in 36.
Scanner wrong: code span over two lines; indented code block; wiki link inside md link text; md link with escaped bracket in text; setext heading; html comment; html block; rule then text is a setext heading, not frontmatter; math and dollar
Lezer wrong: lone CR line breaks; math and dollar
Same under Electron-as-node: scanner 241 ms, lezer+extract 1604 ms for 10,000 notes.

## node:sqlite probe
```
{"system":{"node":"26.15.0","electron":null,"sqlite":"3.55.0","unicode61":"ok","trigram":"ok","unicode61 remove_diacritics 2":"ok","porter unicode61":"ok","matchHello":1,"matchArabic":1,"matchChineseWord":1,"matchChinesePart":0,"compile":["ENABLE_FTS3","ENABLE_FTS3_PARENTHESIS","ENABLE_FTS5","THREADSAFE=1"],"stmtColumns":"function"},"electron_as_node":{"node":"24.24.0","electron":"45.8.2","sqlite":"3.54.1","unicode61":"ok","trigram":"ok","unicode61 remove_diacritics 2":"ok","porter unicode61":"ok","matchHello":1,"matchArabic":1,"matchChineseWord":1,"matchChinesePart":0,"compile":["ENABLE_FTS3","ENABLE_FTS3_PARENTHESIS","ENABLE_FTS5","THREADSAFE=1"],"stmtColumns":"function"}}
```

## B: does the editor keep the source? (files out of 1,000 that pass, per seed)
| pipeline | round trip, no edit | edit, one transaction | edits, one per change | undo restores the original |
|---|---|---|---|---|
| naive_fs_utf8 | 479 / 487 / 488 | 485 / 488 / 489 of 772 | 485 / 488 / 489 of 772 | 479 / 487 / 488 |
| naive_textdecoder | 439 / 441 / 442 | 442 / 443 / 446 of 772 | 442 / 443 / 446 of 772 | 439 / 441 / 442 |
| lineSeparator_LF_only | 772 / 772 / 772 | 772 / 772 / 772 of 772 | 772 / 772 / 772 of 772 | 772 / 772 / 772 |
| layer | 1000 / 1000 / 1000 | 1000 / 1000 / 1000 of 1000 | 1000 / 1000 / 1000 of 1000 | 1000 / 1000 / 1000 |

Categories that fail, per pipeline: naive_fs_utf8: crlf, mixed_lf_crlf, lone_cr, mixed_all_three, bom_crlf, no_final_newline_crlf, invalid_stray_continuation, invalid_truncated_at_end, invalid_overlong_ff_fe, invalid_cesu_surrogate, latin1_bytes, utf16le_with_bom, tiny_files, realistic_crlf_notes | naive_textdecoder: crlf, mixed_lf_crlf, lone_cr, mixed_all_three, bom_lf, bom_crlf, no_final_newline_crlf, invalid_stray_continuation, invalid_truncated_at_end, invalid_overlong_ff_fe, invalid_cesu_surrogate, latin1_bytes, utf16le_with_bom, tiny_files, realistic_crlf_notes | lineSeparator_LF_only: invalid_stray_continuation, invalid_truncated_at_end, invalid_overlong_ff_fe, invalid_cesu_surrogate, latin1_bytes, utf16le_with_bom | layer: none
Parser effect of keeping CR in the line text (CRLF files): {"crlf_files":77,"parse_tree_differs":44,"node_types_that_differ":{"Table":44,"TableHeader":44,"TableDelimiter":44,"TableCell":44,"TableRow":44,"Paragraph":15}}
Layer cost: {"2 KB":{"bytes":3004,"naive_open_ms":0.01,"layer_open_ms":0.02,"naive_save_ms":0,"layer_save_ms":0.01},"100 KB":{"bytes":107115,"naive_open_ms":0.1,"layer_open_ms":0.34,"naive_save_ms":0.07,"layer_save_ms":0.44},"1024 KB":{"bytes":1088738,"naive_open_ms":1.23,"layer_open_ms":3.71,"naive_save_ms":0.92,"layer_save_ms":3.95}}
Under Electron-as-node: {"files":1000,"roundtrip":1000,"edit_one_transaction":1000,"edit_sequential":1000,"undo_restores":1000,"edits_skipped_lossy":0,"categories_with_any_failure":[]}

## C1: fs.watch (recursive) on 10,000 notes
Setup 2.9 ms, RSS +0 MB.
| change by another program | ops | missed | first event ms p50 / p95 | events per op (max) | what arrives |
|---|---|---|---|---|---|
| in_place_overwrite | 30 | 0 | 11.2 / 12.3 | 1 (1) | change:d0000/Baigolaim Gaha Rousar.md |
| append | 30 | 0 | 11.9 / 12.7 | 1 (1) | change:d0075/Roplu Bos Pluzoubai.md |
| create | 30 | 0 | 11.6 / 12.5 | 1 (1) | rename:d0051/Kala Kouluning new70.md |
| delete | 30 | 0 | 11.6 / 12.3 | 1 (1) | rename:d0005/Titrema Ralailoning Naibes.md |
| rename_same_folder | 30 | 0 | 11.8 / 12.4 | 2 (2) | rename:d0002/Sunesaim Loutourur.md ; rename:d0002/Sunesaim Loutourur mv.md |
| rename_other_folder | 30 | 0 | 11.8 / 12.4 | 2 (2) | rename:d0078/Migox Zaizen.md ; rename:d0000/Migox Zaizen moved160.md |
| safe_save_temp_then_rename | 30 | 0 | 11.4 / 12.1 | 3 (3) | rename:d0054/.Brahaitraim Dovuploed Kofaham.md.tmp190 ; rename:d0054/Brahaitraim Dovuploed Kofaham.md ; rename:d0054/Brahaitraim Dovuploed Kofaham.md |
| editor_backup_style | 30 | 0 | 11.9 / 12.4 | 3 (3) | rename:d0029/Statrix Rotraibrul.md ; rename:d0029/Statrix Rotraibrul.md ; rename:d0029/Statrix Rotraibrul.md~ |
| touch_only_mtime | 30 | 0 | 12.1 / 15.2 | 1 (1) | change:d0005/Kiboupoum.md |
| chmod_only | 30 | 0 | 10.9 / 12.4 | 1 (1) | change:d0081/Gux Loutamed.md |
| same_size_edit_mtime_restored | 30 | 0 | 11.4 / 14.3 | 1 (2) | change:d0056/Train Statrexing Vaigon.md |
| case_only_rename | 30 | 0 | 11.5 / 12.7 | 2 (2) | rename:d0032/Mouster.md ; rename:d0032/MOUSTER.md |
| nfc_name_create | 30 | 0 | 11.5 / 12.2 | 1 (1) | rename:d0000/café 370.md |

| bulk | events | per-file paths reported / expected | last event after ms |
|---|---|---|---|
| mkdir_with_200_files | 201 / 201 / 201 | 200 / 200 / 200 of 200 | 55 / 55 / 55 |
| rename_folder_of_200 | 2 / 2 / 2 | 0 / 0 / 0 of 200 | 11 / 11 / 11 |
| delete_folder_of_200 | 201 / 201 / 201 | 200 / 200 / 200 of 200 | 57 / 56 / 56 |
| burst_1000_files_written | 1001 / 1000 / 1000 | 1000 / 1000 / 1000 of 1000 | 107 / 104 / 111 |
| same_file_100_rapid_appends | 1 / 1 / 1 | 0 / 0 / 0 of 1 | 12 / 11 / 11 |

Mass change, all 10000 notes rewritten: files reported per run 8896 / 5639 / 5217 (missed 1104 / 4361 / 4783), last event 31 / 52 / 54 ms after the writes ended. NFC name test: "rename:d0000/cafU+e9 370.md"

## C2: rescan by size and mtime (warm cache; ms median of 5, in the main thread of a plain Node process)
| method | 10000 notes | 50000 notes |
|---|---|---|
| readdir_recursive_plus_stat_sync | 64.5 (p95 67.4, RSS +38 MB) | 249 (p95 263.8, RSS +33 MB) |
| manual_walk_stat_sync | 46.6 (p95 51.2, RSS +8 MB) | 205.1 (p95 213.9, RSS +36 MB) |
| manual_walk_stat_sync_bigint_ns | 51.1 (p95 52.2, RSS +9 MB) | 202.8 (p95 207.1, RSS +-12 MB) |
| manual_walk_async_stat_x64 | 65.6 (p95 66.3, RSS +11 MB) | 298.3 (p95 299.2, RSS +2 MB) |

Diff of two maps: 10000: 0.6 ms, 50000: 2.2 ms; read and sha1 every file: 10000: 208.1 ms, 50000: 1289.7 ms.
Detection: {"edit_changes_size":"50/50 detected","edit_same_size_new_mtime":"50/50 detected","edit_same_size_mtime_restored_to_the_millisecond":"50/50 detected (content really changed; a JS Date drops the sub-millisecond part)","edit_same_size_mtime_restored_exact":"0/50 detected (content really changed; timestamp put back with touch -r)","touch_only":"50/50 reported changed (content is identical: needs a hash to dismiss)","atomic_replace_by_rename_same_bytes":"50/50 reported changed; inode kept in 0/50","rename_same_folder":"50/50 new path seen, 50/50 old path gone; inode links old to new in 50/50","copy_new_file":"50/50 seen as new","delete":"50/50 seen as deleted","extra_changed_not_in_any_class":0,"back_to_back_same_size_writes_with_equal_mtime_ns":"0/2000","back_to_back_same_size_writes_with_equal_mtimeMs_float":"0/2000"}

## C3: save by rename while a second program writes (lost writes per trials, three repetitions)
| method / other program | lost | conflicts seen | check-to-rename us |
|---|---|---|---|
| check_then_rename / other program: inplace | 197/1000 ; 224/1000 ; 213/1000 | 0 ; 0 ; 0 | 88 |
| check_then_rename / other program: atomic_rename | 0/1000 ; 0/1000 ; 0/1000 | 0 ; 0 ; 0 | 85 |
| check_then_rename / other program: held_fd | 988/1000 ; 996/1000 ; 993/1000 | 0 ; 0 ; 0 | 70 |
| hardlink_then_rename / other program: inplace | 0/1000 ; 0/1000 ; 0/1000 | 451 ; 457 ; 466 | 327 |
| hardlink_then_rename / other program: atomic_rename | 61/1000 ; 58/1000 ; 72/1000 | 88 ; 111 ; 113 | 328 |
| hardlink_then_rename / other program: held_fd | 0/1000 ; 0/1000 ; 0/1000 | 519 ; 521 ; 521 | 311 |
| swap / other program: inplace | 0/100 ; 0/100 ; 0/100 | 51 ; 50 ; 52 | n/a |
| swap / other program: atomic_rename | 0/100 ; 0/100 ; 0/100 | 60 ; 60 ; 54 | n/a |
| swap / other program: held_fd | 0/100 ; 0/100 ; 0/100 | 69 ; 67 ; 58 | n/a |

## D: input to paint, Electron 45.8.2 (Chrome 156.0.8078.159), display 120 Hz, scale 2; error: none
| note | variant | runs | open ms p50 / worst | typing in the middle ms p50 / p95 / max | keys | typing [[ and completion ms p50 / p95 / max | scroll frame ms p50 / p95 / max | long tasks | extension active |
|---|---|---|---|---|---|---|---|---|---|
| 2 KB | plain | 3 | 9.3 | 31.8 | 1.2 / 1.6 / 15.1 | 300 | 1.2 / 1.4 / 8.9 | 8.3 / 9.5 / 16.7 | 0 | no |
| 2 KB | live | 3 | 9.1 | 38.6 | 1.2 / 1.6 / 13.4 | 300 | 1.2 / 1.4 / 1.5 | 8.3 / 9.6 / 17.1 | 0 | yes |
| 100 KB | plain | 3 | 9.3 | 28.6 | 1.3 / 1.9 / 12.6 | 300 | 1.4 / 1.7 / 3.1 | 8.3 / 9.8 / 17 | 0 | no |
| 100 KB | live | 3 | 9 | 13.7 | 2 / 2.6 / 12.5 | 300 | 1.9 / 2.2 / 9 | 8.3 / 9.7 / 17.6 | 0 | yes |
| 1 MB | plain | 3 | 4.5 | 10.6 | 2.3 / 3 / 8.3 | 300 | 2.2 / 2.5 / 2.8 | 8.3 / 9.9 / 17.4 | 0 | no |
| 1 MB | live | 3 | 11.3 | 18.3 | 1.9 / 2.6 / 12.7 | 300 | 1.8 / 2.1 / 2.4 | 8.3 / 9.7 / 10.4 | 0 | yes |

Calibration (30 ms stall on every 5th key must show): slow keys seen 8 of 8, p95 31.5 ms.
Extension: ./prototype/src/markdown/live.ts; CodeMirror copy: ./prototype