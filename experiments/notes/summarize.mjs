// Turns results/*.json into results/summary.md (medians over repetitions). Usage: node summarize.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const R = path.join(path.dirname(fileURLToPath(import.meta.url)), 'results');
const J = (f) => { try { return JSON.parse(fs.readFileSync(path.join(R, f), 'utf8')); } catch { return null; } };
const med = (a) => { a = a.filter((x) => x != null && !Number.isNaN(x)).sort((x, y) => x - y); return a.length ? a[Math.floor(a.length / 2)] : null; };
const f = (x, d = 1) => (x == null ? 'n/a' : (+x).toFixed(d).replace(/\.0+$/, ''));
const lines = [];
const P = (s = '') => lines.push(s);
const table = (head, rows) => { P('| ' + head.join(' | ') + ' |'); P('|' + head.map(() => '---').join('|') + '|'); for (const r of rows) P('| ' + r.join(' | ') + ' |'); P(); };
const meta = J('meta.json'); if (meta) P(`Run: ${meta.started} on ${meta.machine}, ${meta.cpus} cores, ${meta.memory_gb} GB, macOS ${meta.os}, Node ${meta.node}, load at start ${meta.load_start?.map((x) => x.toFixed(1)).join(' ')}, ${meta.total_seconds ?? '?'} s total, quick=${meta.quick}\n${meta.failures?.length ? 'FAILED STEPS: ' + JSON.stringify(meta.failures) : 'no failed steps'}\n`);

// ---- index runs ----
const idxDir = path.join(R, 'index'); const runs = [];
if (fs.existsSync(idxDir)) for (const fn of fs.readdirSync(idxDir)) { const o = J('index/' + fn); if (o) runs.push({ fn, electron: fn.startsWith('electron-'), ...o }); }
const groups = {}; for (const r of runs) (groups[`${r.electron ? 'electron ' : ''}${r.config.inline ? 'inline ' : ''}${r.config.n}|${r.config.variant}`] ??= []).push(r);
const keys = Object.keys(groups).sort((a, b) => { const [na, va] = a.split('|'), [nb, vb] = b.split('|'); return (parseInt(na.replace(/\D/g, '')) - parseInt(nb.replace(/\D/g, ''))) || na.localeCompare(nb) || va.localeCompare(vb); });
P('## Cold build (reading files, extracting, SQLite writes in a worker thread)');
table(['set-up', 'reps', 'build s median (min-max)', 'notes/s', 'db MB', 'extra peak RSS MB', 'main-thread lag p99 / max ms*', 'read/extract/sql s'], keys.map((k) => { const g = groups[k]; const w = g.map((r) => r.build.wall_ms / 1000); return [k.replace('|', ' '), g.length, `${f(med(w))} (${f(Math.min(...w))}-${f(Math.max(...w))})`, f(med(g.map((r) => r.build.notes_per_s)), 0), f(med(g.map((r) => r.stats.db_bytes)) / 1048576, 0), f(med(g.map((r) => r.build.extra_peak_rss_mb)), 0), `${f(med(g.map((r) => r.build.main_thread_lag?.p99_ms)))} / ${f(med(g.map((r) => r.build.main_thread_lag?.max_ms)))}`, `${f(med(g.map((r) => r.build.read_ms)) / 1000)}/${f(med(g.map((r) => r.build.extract_ms)) / 1000)}/${f(med(g.map((r) => r.build.sql_ms)) / 1000)}`]; }));
P('*The lag monitor samples every 5 ms, so an idle thread shows about 5.6 ms; the "main thread" rows run the same build on the main thread.\n');
P('## Search latency in ms, round trip from the main thread to the worker (median over reps of p50 / p95), 20 results with snippets');
const classes = ['word1_prefix', 'word1_full', 'words2', 'words3', 'hot_prefix3', 'prefix2chars', 'zh', 'zh_two_words', 'arabic', 'infix_in_word', 'palette_title_alias_prefix'];
const pk = keys.filter((k) => !k.startsWith('electron') && !k.startsWith('inline'));
table(['class', ...pk.map((k) => k.replace('|', ' '))], classes.map((c) => [c, ...pk.map((k) => { const g = groups[k].filter((r) => r.search?.[c]); if (!g.length) return '-'; const z = med(g.map((r) => r.search[c].zero_result_pct)); return `${f(med(g.map((r) => r.search[c].p50)))} / ${f(med(g.map((r) => r.search[c].p95)))}${z > 0 ? ` (${z}% empty)` : ''}`; })]));
P('## Backlinks, tags, unlinked mentions (ms, p50 / p95)');
const gcls = ['backlinks_random', 'backlinks_hubs', 'outgoing', 'unlinked_random', 'unlinked_one_word_titles', 'tag_notes', 'tag_list'];
table(['query', ...pk.map((k) => k.replace('|', ' '))], gcls.map((c) => [c, ...pk.map((k) => { const g = groups[k]; return `${f(med(g.map((r) => r.graph[c].p50)), 2)} / ${f(med(g.map((r) => r.graph[c].p95)), 2)}`; })]));
P('## Snippet strategy and optimize (10,000 and smaller): naive = snippet() inside the ranked query');
table(['set-up', 'word1_prefix naive p50/p95', 'two-step p50/p95', 'after optimize p50/p95', 'optimize ms', 'db MB after optimize'], pk.filter((k) => groups[k][0].search_naive_snippets).map((k) => { const g = groups[k]; return [k.replace('|', ' '), `${f(med(g.map((r) => r.search_naive_snippets.word1_prefix.p50)))} / ${f(med(g.map((r) => r.search_naive_snippets.word1_prefix.p95)))}`, `${f(med(g.map((r) => r.search.word1_prefix.p50)))} / ${f(med(g.map((r) => r.search.word1_prefix.p95)))}`, `${f(med(g.map((r) => r.search_after_optimize.word1_prefix.p50)))} / ${f(med(g.map((r) => r.search_after_optimize.word1_prefix.p95)))}`, f(med(g.map((r) => r.optimize_ms)), 0), f(med(g.map((r) => r.stats_after_optimize.db_bytes)) / 1048576, 0)]; }));
P('## Updates (ms)');
table(['set-up', 'one note p50 / p95', 'batch of N changes', 'delete batch', 'rename batch (index only)', 'rename + rewrite backlinks p50 / p95 (mean links)', 'integrity'], keys.filter((k) => groups[k].some((r) => r.updates)).map((k) => { const g = groups[k].filter((r) => r.updates); const u = (fn) => med(g.map((r) => fn(r.updates))); return [k.replace('|', ' '), `${f(u((x) => x.single_note_change.p50), 2)} / ${f(u((x) => x.single_note_change.p95), 2)}`, `${f(u((x) => x.batch_changes_ms.median), 0)} (N=${g[0].updates.unit}, lag max ${f(u((x) => x.batch_changes_ms.main_thread_lag_max_ms))})`, f(u((x) => x.delete_batch_ms.median), 0), f(u((x) => x.rename_batch_index_only_ms.median), 0), `${f(u((x) => x.rename_with_backlink_rewrite_ms.p50), 0)} / ${f(u((x) => x.rename_with_backlink_rewrite_ms.p95), 0)} (${f(u((x) => x.rename_with_backlink_rewrite_ms.backlinks_mean))})`, g[0].updates.integrity]; }));
P('## Tokenizer truth test at 10,000 notes (recall / precision against substring or word-start truth from the files)');
const tk = keys.filter((k) => groups[k].some((r) => r.tokenizer_truth) && k.includes('|') && /(^|\s)10000\|/.test(k) && !k.startsWith('electron'));
const tcls = Object.keys(groups[tk[0]]?.find((r) => r.tokenizer_truth)?.tokenizer_truth ?? {});
table(['class', ...tk.map((k) => k.split('|')[1])], tcls.map((c) => [c, ...tk.map((k) => { const r = groups[k].find((x) => x.tokenizer_truth); const t = r?.tokenizer_truth[c]; return t ? `${f(t.recall, 2)} / ${t.precision == null ? 'n/a' : f(t.precision, 2)}` : '-'; })]));

// ---- extraction ----
const ex = J('extract-node.json'), exe = J('extract-electron.json');
if (ex) {
  P('## Extraction: scanner against @lezer/markdown');
  table(['', 'scanner', 'lezer parse only', 'lezer + extract'], [['10,000 notes total ms (median of 3)', ...['scanner', 'lezer_parse_only', 'lezer_extract'].map((k) => f(ex.speed[k].total_ms_median, 0))], ['per note us p50 / p95', ...['scanner', 'lezer_parse_only', 'lezer_extract'].map((k) => `${ex.speed[k].per_note_us_p50} / ${ex.speed[k].per_note_us_p95}`)], ['one 1 MB note ms', f(ex.speed.one_note_1MB.scanner.ms_median), '-', f(ex.speed.one_note_1MB.lezer_extract.ms_median)]]);
  P(`Generated notes (1,000, with truth): scanner ${JSON.stringify(Object.fromEntries(Object.entries(ex.accuracy_generated_1000.scanner).map(([k, v]) => [k, v.precision + '/' + v.recall])))}; lezer ${JSON.stringify(Object.fromEntries(Object.entries(ex.accuracy_generated_1000.lezer).map(([k, v]) => [k, v.precision + '/' + v.recall])))} (precision/recall).`);
  P(`Hand-written tricky cases: ${ex.cases_summary.total} total, scanner right in ${ex.cases_summary.scanner_ok}, lezer right in ${ex.cases_summary.lezer_ok}.`);
  P('Scanner wrong: ' + ex.cases.filter((c) => !c.scanner.ok).map((c) => c.name).join('; '));
  P('Lezer wrong: ' + ex.cases.filter((c) => !c.lezer.ok).map((c) => c.name).join('; '));
  if (exe) P(`Same under Electron-as-node: scanner ${exe.speed.scanner.total_ms_median} ms, lezer+extract ${exe.speed.lezer_extract.total_ms_median} ms for 10,000 notes.`);
  P();
}
const pr = J('probe-sqlite.json'); if (pr) P('## node:sqlite probe\n```\n' + JSON.stringify(pr) + '\n```\n');

// ---- B ----
const bs = [1, 2, 3].map((s) => J(`preserve-node-seed${s}.json`)).filter(Boolean);
if (bs.length) {
  P('## B: does the editor keep the source? (files out of 1,000 that pass, per seed)');
  const pipes = Object.keys(bs[0].summary);
  table(['pipeline', 'round trip, no edit', 'edit, one transaction', 'edits, one per change', 'undo restores the original'], pipes.map((p) => [p, ...['roundtrip', 'edit_one_transaction', 'edit_sequential', 'undo_restores'].map((k) => bs.map((b) => b.summary[p][k]).join(' / ') + (k.startsWith('edit') ? ` of ${bs[0].summary[p].files - bs[0].summary[p].edits_skipped_lossy}` : ''))]));
  P(`Categories that fail, per pipeline: ` + pipes.map((p) => `${p}: ${bs[0].summary[p].categories_with_any_failure.join(', ') || 'none'}`).join(' | '));
  P(`Parser effect of keeping CR in the line text (CRLF files): ${JSON.stringify(bs[0].parser_effect_of_kept_CR)}`);
  P(`Layer cost: ${JSON.stringify(bs[0].perf)}`);
  const be = J('preserve-electron-seed1.json'); if (be) P(`Under Electron-as-node: ${be.error ? 'ERROR ' + be.error : JSON.stringify(be.summary.layer)}`);
  P();
}
// ---- C ----
const w = J('watch.json');
if (w) {
  P('## C1: fs.watch (recursive) on 10,000 notes');
  P(`Setup ${w.watcher.setup_ms} ms, RSS +${w.watcher.rss_delta_mb} MB.`);
  table(['change by another program', 'ops', 'missed', 'first event ms p50 / p95', 'events per op (max)', 'what arrives'], Object.entries(w.scenarios).map(([k, v]) => [k, v.total_ops, v.total_missed, `${f(v.first_event_ms_median_of_reps)} / ${f(v.first_event_ms_p95_worst_rep)}`, `${v.reps[0].events_for_op_median} (${Math.max(...v.reps.map((r) => r.events_for_op_max))})`, v.sample_events.slice(0, 3).join(' ; ').replace(/\|/g, '/')]));
  table(['bulk', 'events', 'per-file paths reported / expected', 'last event after ms'], Object.entries(w.bulk).map(([k, v]) => [k, v.map((r) => r.events).join(' / '), v.map((r) => r.per_file_paths_reported).join(' / ') + ' of ' + v[0].expected_per_file, v.map((r) => r.last_ms).join(' / ')]));
  P(`Mass change, all ${w.mass_change_10000[0].files} notes rewritten: files reported per run ${w.mass_change_10000.map((r) => r.files_reported).join(' / ')} (missed ${w.mass_change_10000.map((r) => r.files_missed).join(' / ')}), last event ${w.mass_change_10000.map((r) => r.last_event_after_write_ms).join(' / ')} ms after the writes ended. NFC name test: ${JSON.stringify(w.nfc_name_events_sample[0])}\n`);
}
const rs = J('rescan.json');
if (rs) {
  P('## C2: rescan by size and mtime (warm cache; ms median of 5, in the main thread of a plain Node process)');
  table(['method', ...Object.keys(rs.cost).map((n) => n + ' notes')], Object.keys(rs.cost[Object.keys(rs.cost)[0]]).filter((m) => rs.cost[Object.keys(rs.cost)[0]][m].ms_median != null).map((m) => [m, ...Object.keys(rs.cost).map((n) => `${rs.cost[n][m].ms_median} (p95 ${rs.cost[n][m].ms_p95}, RSS +${rs.cost[n][m].rss_delta_mb} MB)`)]));
  P(`Diff of two maps: ${Object.keys(rs.cost).map((n) => n + ': ' + rs.cost[n].diff_two_maps_ms_median + ' ms').join(', ')}; read and sha1 every file: ${Object.keys(rs.cost).map((n) => n + ': ' + rs.cost[n].read_and_sha1_every_file_ms_median + ' ms').join(', ')}.`);
  P('Detection: ' + JSON.stringify(rs.detection) + '\n');
}
const sr = J('save-race.json');
if (sr) { P('## C3: save by rename while a second program writes (lost writes per trials, three repetitions)'); table(['method / other program', 'lost', 'conflicts seen', 'check-to-rename us'], Object.entries(sr.results).map(([k, v]) => [k, v.map((r) => `${r.lost}/${r.trials}`).join(' ; '), v.map((r) => r.conflicts_detected).join(' ; '), f(med(v.map((r) => r.check_to_rename_us_median)), 0)])); }
// ---- D ----
const ty = J('typing.json');
if (ty) {
  P(`## D: input to paint, Electron ${ty.electron} (Chrome ${ty.chrome}), display ${ty.display?.hz?.toFixed(0)} Hz, scale ${ty.display?.scale}; error: ${ty.error ?? 'none'}`);
  const g = {}; for (const r of ty.runs) (g[`${r.size}|${r.variant}`] ??= []).push(r);
  const rows = Object.entries(g).map(([k, rs2]) => { const [size, v] = k.split('|'); const all = (sel) => rs2.flatMap(sel); const pct = (a, p) => a.length ? [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))] : null; const keysRaw = all((r) => r.typing.raw), wl = all((r) => r.typing_wikilink.raw); return [size >= 1e6 ? '1 MB' : size >= 1e5 ? '100 KB' : '2 KB', v, rs2.length, f(med(rs2.map((r) => r.open_ms.p50))), f(Math.max(...rs2.map((r) => r.open_ms.max))), `${f(pct(keysRaw, 0.5))} / ${f(pct(keysRaw, 0.95))} / ${f(Math.max(...keysRaw))}`, keysRaw.length, `${f(pct(wl, 0.5))} / ${f(pct(wl, 0.95))} / ${f(Math.max(...wl))}`, `${f(med(rs2.map((r) => r.scroll.frame_interval_ms.p50)))} / ${f(med(rs2.map((r) => r.scroll.frame_interval_ms.p95)))} / ${f(Math.max(...rs2.map((r) => r.scroll.frame_interval_ms.max)))}`, rs2.reduce((a, r) => a + r.scroll.long_tasks_ms.length + r.typing.long_tasks_ms.length, 0), rs2[0].doc.live_extension_active ? 'yes' : 'no']; });
  table(['note', 'variant', 'runs', 'open ms p50 / worst', 'typing in the middle ms p50 / p95 / max', 'keys', 'typing [[ and completion ms p50 / p95 / max', 'scroll frame ms p50 / p95 / max', 'long tasks', 'extension active'], rows);
  if (ty.calibration) P(`Calibration (30 ms stall on every 5th key must show): slow keys seen ${ty.calibration.slow_keys} of 8, p95 ${ty.calibration.input_to_paint_ms.p95} ms.`);
  const bi = J('typing-build.json'); if (bi) P(`Extension: ${bi.ext ?? 'none, plain CodeMirror only'}; CodeMirror copy: ${bi.cmRoot}`);
}
fs.writeFileSync(path.join(R, 'summary.md'), lines.join('\n'));
