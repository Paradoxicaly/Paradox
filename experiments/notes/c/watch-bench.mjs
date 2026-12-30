// What does fs.watch (recursive, FSEvents) report when other programs change a folder of notes?
// Usage: node c/watch-bench.mjs out.json   (REPS=3 OPS=10 environment variables)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { writeFixture, fixtureDir, SCRATCH } from '../lib/gen.mjs';

const REPS = +process.env.REPS || 3, OPS = +process.env.OPS || 10, N = +process.env.WATCH_N || 10000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const q = (a, p) => (a.length ? +[...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))].toFixed(1) : null);
const med = (a) => q(a, 0.5);

writeFixture(N, fixtureDir(N));
const work = path.join(SCRATCH, 'work', `watch-${process.pid}`);
fs.rmSync(work, { recursive: true, force: true }); fs.mkdirSync(path.dirname(work), { recursive: true });
try { execFileSync('cp', ['-cR', fixtureDir(N), work]); } catch { execFileSync('cp', ['-R', fixtureDir(N), work]); }
const dirs = fs.readdirSync(work).filter((d) => d.startsWith('d')).sort();
const filesIn = (d) => fs.readdirSync(path.join(work, d)).filter((f) => f.endsWith('.md')).map((f) => d + '/' + f);

const out = { runtime: { node: process.versions.node, platform: process.platform }, notes: N, reps: REPS, ops_per_rep: OPS };
let events = [];
const r0 = process.memoryUsage.rss();
const t0 = performance.now();
const w = fs.watch(work, { recursive: true }, (ev, name) => events.push({ t: performance.now(), ev, name: name == null ? null : String(name) }));
await sleep(500);
out.watcher = { setup_ms: +(performance.now() - t0 - 500).toFixed(1), rss_delta_mb: Math.round((process.memoryUsage.rss() - r0) / 1048576) };
await sleep(300); events = [];

// run one op, wait until quiet, return observations
async function observe(fn, match, { quiet = 120, timeout = 2500 } = {}) {
  events = [];
  fn();
  const t = performance.now();
  let last = t;
  for (;;) {
    await sleep(4);
    const now = performance.now();
    if (events.length) last = Math.max(last, events[events.length - 1].t);
    if (events.length && now - last > quiet) break;
    if (now - t > timeout) break;
  }
  const mine = events.filter((e) => e.name && match(e.name));
  return { first_ms: mine.length ? mine[0].t - t : null, last_ms: mine.length ? mine[mine.length - 1].t - t : null, n_mine: mine.length, n_other: events.length - mine.length, names: events.map((e) => e.ev + ':' + e.name) };
}

let seq = 0;
const take = (k) => { const all = dirs.flatMap((d) => filesIn(d)); return Array.from({ length: k }, () => all[(seq++ * 7919) % all.length]); };
const body = (rel, tag) => fs.readFileSync(path.join(work, rel), 'utf8') + `\n${tag}\n`;
const P = (rel) => path.join(work, rel);

const SCEN = {
  in_place_overwrite: (rel) => [() => fs.writeFileSync(P(rel), body(rel, 'x' + seq)), (n) => n === rel],
  append: (rel) => [() => fs.appendFileSync(P(rel), '\nappended\n'), (n) => n === rel],
  create: (rel) => { const n = rel.replace(/\.md$/, ` new${seq}.md`); return [() => fs.writeFileSync(P(n), '# new\n'), (x) => x === n]; },
  delete: (rel) => [() => fs.unlinkSync(P(rel)), (n) => n === rel],
  rename_same_folder: (rel) => { const n = rel.replace(/\.md$/, ' mv.md'); return [() => fs.renameSync(P(rel), P(n)), (x) => x === rel || x === n]; },
  rename_other_folder: (rel) => { const n = 'd0000/' + path.basename(rel).replace(/\.md$/, ` moved${seq}.md`); return [() => fs.renameSync(P(rel), P(n)), (x) => x === rel || x === n]; },
  safe_save_temp_then_rename: (rel) => { const tmp = path.join(path.dirname(rel), `.${path.basename(rel)}.tmp${seq}`); return [() => { fs.writeFileSync(P(tmp), body(rel, 'safe')); fs.renameSync(P(tmp), P(rel)); }, (n) => n === rel || n === tmp]; },
  editor_backup_style: (rel) => [() => { fs.renameSync(P(rel), P(rel) + '~'); fs.writeFileSync(P(rel), 'new body\n'); fs.unlinkSync(P(rel) + '~'); }, (n) => n === rel || n === rel + '~'],
  touch_only_mtime: (rel) => [() => { const t = new Date(Date.now() + 5000 + seq); fs.utimesSync(P(rel), t, t); }, (n) => n === rel],
  chmod_only: (rel) => [() => fs.chmodSync(P(rel), 0o600 + (seq % 2 ? 0o44 : 0)), (n) => n === rel],
  same_size_edit_mtime_restored: (rel) => [() => { const st = fs.statSync(P(rel)); const b = fs.readFileSync(P(rel)); b[b.length - 2] = b[b.length - 2] ^ 1; fs.writeFileSync(P(rel), b); fs.utimesSync(P(rel), st.atime, st.mtime); }, (n) => n === rel],
  case_only_rename: (rel) => { const n = path.join(path.dirname(rel), path.basename(rel).toUpperCase().replace(/\.MD$/, '.md')); return [() => fs.renameSync(P(rel), P(n)), (x) => x.toLowerCase() === rel.toLowerCase()]; },
  nfc_name_create: (rel) => { const nm = `d0000/café ${seq}.md`; return [() => fs.writeFileSync(P(nm), 'x'), (x) => x.normalize('NFC') === nm]; },
};
out.scenarios = {};
const nameForms = [];
for (const [name, mk] of Object.entries(SCEN)) {
  const reps = [];
  for (let rep = 0; rep < REPS; rep++) {
    const first = [], last = [], mine = [], other = []; let missed = 0;
    for (const rel of take(OPS)) {
      const [fn, match] = mk(rel);
      const o = await observe(fn, match);
      if (o.first_ms == null) missed++; else { first.push(o.first_ms); last.push(o.last_ms); }
      mine.push(o.n_mine); other.push(o.n_other);
      if (name === 'nfc_name_create') nameForms.push(o.names.join('|'));
      if (!out.scenarios[name]?.sample_events) (out.scenarios[name] ??= {}).sample_events = o.names.slice(0, 8);
    }
    reps.push({ missed, first_p50: med(first), first_p95: q(first, 0.95), settle_p50: med(last), events_for_op_median: med(mine), events_for_op_max: Math.max(...mine, 0), other_events_median: med(other) });
  }
  out.scenarios[name] = { ...out.scenarios[name], reps, total_ops: OPS * REPS, total_missed: reps.reduce((a, b) => a + b.missed, 0), first_event_ms_median_of_reps: med(reps.map((x) => x.first_p50)), first_event_ms_p95_worst_rep: Math.max(...reps.map((x) => x.first_p95 ?? 0)) };
}
out.nfc_name_events_sample = nameForms.slice(0, 3).map((s) => [...s].map((c) => (c.charCodeAt(0) > 127 ? 'U+' + c.charCodeAt(0).toString(16) : c)).join(''));

// ---- directories and bursts ----
async function drain(timeout = 5000, quiet = 400) { const t = performance.now(); let last = t; for (;;) { await sleep(10); const now = performance.now(); if (events.length) last = Math.max(last, events[events.length - 1].t); if (events.length && now - last > quiet) return; if (now - t > timeout) return; } }
out.bulk = {};
const mk200 = (d) => { fs.mkdirSync(P(d)); for (let i = 0; i < 200; i++) fs.writeFileSync(P(`${d}/f${i}.md`), 'x'); };
for (const [label, prep, op, count] of [
  ['mkdir_with_200_files', () => {}, (r) => mk200(`bulkA${r}`), 200],
  ['rename_folder_of_200', (r) => mk200(`bulkB${r}`), (r) => fs.renameSync(P(`bulkB${r}`), P(`bulkB${r}-renamed`)), 200],
  ['delete_folder_of_200', (r) => mk200(`bulkC${r}`), (r) => fs.rmSync(P(`bulkC${r}`), { recursive: true }), 200],
  ['burst_1000_files_written', () => {}, (r) => { for (let i = 0; i < 1000; i++) fs.writeFileSync(P(`d0001/burst${r}_${i}.md`), 'x' + i); }, 1000],
  ['same_file_100_rapid_appends', (r) => fs.writeFileSync(P(`d0002/rapid${r}.md`), ''), (r) => { for (let i = 0; i < 100; i++) fs.appendFileSync(P(`d0002/rapid${r}.md`), 'line\n'); }, 1],
]) {
  const runs = [];
  for (let rep = 0; rep < REPS; rep++) {
    prep(rep); await sleep(700); events = [];
    const t = performance.now(); op(rep); await drain();
    const names = new Set(events.map((e) => e.name));
    const perFile = [...names].filter((n) => n && /\/(f\d+|burst\d+_\d+)\.md$/.test(n)).length;
    runs.push({ events: events.length, unique_names: names.size, per_file_paths_reported: perFile, expected_per_file: count, first_ms: events.length ? +(events[0].t - t).toFixed(0) : null, last_ms: events.length ? +(events[events.length - 1].t - t).toFixed(0) : null });
    await sleep(300);
  }
  out.bulk[label] = runs;
}
// mass change: every one of the 10,000 notes rewritten, as after a git checkout or a sync client run
{
  const all = dirs.flatMap((d) => filesIn(d)).slice(0, N);
  const runs = [];
  for (let rep = 0; rep < REPS; rep++) {
    events = []; const t = performance.now();
    for (const rel of all) fs.appendFileSync(P(rel), `\nmass${rep}\n`);
    const writeMs = performance.now() - t;
    await drain(30000, 1500);
    const seen = new Set(events.filter((e) => e.name).map((e) => e.name));
    const hit = all.filter((r) => seen.has(r)).length;
    runs.push({ files: all.length, write_ms: +writeMs.toFixed(0), events: events.length, files_reported: hit, files_missed: all.length - hit, last_event_after_write_ms: events.length ? +(events[events.length - 1].t - t - writeMs).toFixed(0) : null });
    await sleep(500);
  }
  out.mass_change_10000 = runs;
}
w.close();
fs.rmSync(work, { recursive: true, force: true });
fs.writeFileSync(process.argv[2], JSON.stringify(out, null, 1));
process.exit(0);
