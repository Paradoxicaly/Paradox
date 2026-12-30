// One indexing run in its own process. Usage: node a/index-bench.mjs '{"n":10000,"variant":"u61cjk","extractor":"lezer","updates":true,"out":"file.json"}'
// Run it with `node` or with ELECTRON_RUN_AS_NODE=1 electron to compare runtimes.
import { Worker } from 'node:worker_threads';
import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { makeGenerator, writeFixture, fixtureDir, SCRATCH, SCRIPTS } from '../lib/gen.mjs';
import { Indexer } from '../lib/indexer.mjs';

const cfg = { n: 10000, variant: 'u61cjk', extractor: 'lezer', updates: false, tokenizer: false, inline: false, queries: 300, ...JSON.parse(process.argv[2] || '{}') };
const q = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(2); };
const stat = (a) => ({ n: a.length, p50: q(a, 0.5), p95: q(a, 0.95), max: q(a, 1) });

const info = writeFixture(cfg.n, fixtureDir(cfg.n));
let root = fixtureDir(cfg.n);
const runId = `${cfg.variant}-${cfg.n}-${process.pid}`;
if (cfg.updates) { // updates edit, delete and rename files: work on an APFS clone, never on the fixture itself
  const work = path.join(SCRATCH, 'work', runId);
  fs.rmSync(work, { recursive: true, force: true }); fs.mkdirSync(path.dirname(work), { recursive: true });
  try { execFileSync('cp', ['-cR', root, work]); } catch { execFileSync('cp', ['-R', root, work]); }
  root = work;
}
const dbFile = path.join(SCRATCH, 'db', `${runId}.sqlite`);
fs.mkdirSync(path.dirname(dbFile), { recursive: true });

// --- thread plumbing: the same calls either go to a worker or run inline on this thread (control) ---
let call, closeW;
if (cfg.inline) {
  const ix = new Indexer();
  call = async (cmd, args) => ix[cmd](args);
  closeW = () => {};
} else {
  const w = new Worker(new URL('./index-worker.mjs', import.meta.url));
  let id = 0; const pend = new Map();
  w.on('message', (m) => { const p = pend.get(m.id); pend.delete(m.id); m.err ? p.rej(new Error(m.err)) : p.res(m.res); });
  w.on('error', (e) => { for (const p of pend.values()) p.rej(e); });
  call = (cmd, args) => new Promise((res, rej) => { const i = ++id; pend.set(i, { res, rej }); w.postMessage({ id: i, cmd, args }); });
  closeW = () => w.terminate();
}
const timed = async (cmd, args) => { const t = performance.now(); const res = await call(cmd, args); return [performance.now() - t, res]; };

// --- monitors on the main thread ---
const lag = () => { const h = monitorEventLoopDelay({ resolution: 5 }); h.enable(); return { stop() { h.disable(); return { p50_ms: +(h.percentile(50) / 1e6).toFixed(1), p99_ms: +(h.percentile(99) / 1e6).toFixed(1), max_ms: +(h.max / 1e6).toFixed(1) }; } }; };
let peakRss = 0; const rssTimer = setInterval(() => { peakRss = Math.max(peakRss, process.memoryUsage.rss()); }, 50);
await new Promise((r) => setTimeout(r, 100));
const baseRss = process.memoryUsage.rss();
const g = makeGenerator(cfg.n, info.seed);
const out = { config: cfg, runtime: { node: process.versions.node, electron: process.versions.electron ?? null }, fixture: info, machine: { cpus: (await import('node:os')).cpus().length } };

out.sqlite = await call('init', { file: dbFile, root, variant: cfg.variant, extractor: cfg.extractor });
const L = lag();
const [buildMs, b] = await timed('build', { batch: 500 });
out.build = { wall_ms: +buildMs.toFixed(0), notes_per_s: Math.round(b.notes / (buildMs / 1000)), walk_ms: +b.walk_ms.toFixed(0), read_ms: +b.read.toFixed(0), extract_ms: +b.extract.toFixed(0), prep_ms: +b.prep.toFixed(0), sql_ms: +b.sql.toFixed(0), main_thread_lag: L.stop(), peak_rss_mb: Math.round(peakRss / 1048576), rss_before_mb: Math.round(baseRss / 1048576), extra_peak_rss_mb: Math.round((peakRss - baseRss) / 1048576), max_rss_mb: Math.round(process.resourceUsage().maxRSS / 1024) };
out.stats = await call('stats');
if (cfg.inline) { out.inline = true; clearInterval(rssTimer); fs.writeFileSync(cfg.out, JSON.stringify(out, null, 1)); process.exit(0); }

// --- queries ---
const rr = g.r;
const words = (k, prefixP) => Array.from({ length: k }, () => { const w = g.zipf(); return rr() < prefixP && w.length > 3 ? w.slice(0, 3 + Math.floor(rr() * 2)) : w; }).join(' ');
const zhq = () => { const w = g.pick(SCRIPTS.zh); return w.length > 2 && rr() < 0.5 ? w.slice(0, 2) : w; };
const arq = () => { const w = g.pick(SCRIPTS.ar); return rr() < 0.5 ? w.slice(0, 3) : w; };
const infix = () => { for (;;) { const w = g.vocab[Math.floor(rr() * g.vocab.length)]; if (w.length >= 6) { const s = 1 + Math.floor(rr() * (w.length - 5)); return w.slice(s, s + 3 + Math.floor(rr() * 2)); } } };
const QCLASSES = {
  word1_prefix: () => words(1, 1), word1_full: () => words(1, 0), words2: () => words(2, 0.5), words3: () => words(3, 0.5),
  hot_prefix3: () => g.vocab[Math.floor(rr() * 12)].slice(0, 3), prefix2chars: () => words(1, 0).slice(0, 2),
  zh: zhq, zh_two_words: () => zhq() + ' ' + zhq(), arabic: arq, infix_in_word: infix,
};
async function runSearch(label, mk, mode, column) {
  const ms = [], counts = []; let zero = 0;
  for (let i = 0; i < cfg.queries; i++) { const [t, r] = await timed('search', { q: mk(), limit: 20, mode, column }); ms.push(t); counts.push(r.length); if (!r.length) zero++; }
  return { ...stat(ms), zero_result_pct: Math.round((zero / cfg.queries) * 100) };
}
out.search = {};
const SL = lag();
const ONLY = cfg.classes;
for (const [k, mk] of Object.entries(QCLASSES)) if (!ONLY || ONLY.includes(k)) out.search[k] = await runSearch(k, mk, 'two');
// the command palette searches titles and aliases only
out.search.palette_title_alias_prefix = await runSearch('palette', () => words(1, 1), 'two', 'title aliases');
out.search_main_thread_lag = SL.stop();
if (cfg.n <= 10000) { out.search_naive_snippets = {}; for (const k of ['word1_prefix', 'words2', 'hot_prefix3']) out.search_naive_snippets[k] = await runSearch(k, QCLASSES[k], 'naive'); }

// backlinks, tags, unlinked mentions
const uniform = () => Math.floor(rr() * cfg.n), hub = () => Math.min(cfg.n - 1, Math.floor(Math.pow(rr(), 2) * cfg.n));
async function runList(cmd, mk, k = 200) { const ms = [], c = []; for (let i = 0; i < k; i++) { const [t, r] = await timed(cmd, mk()); ms.push(t); c.push(r.length); } return { ...stat(ms), mean_results: +(c.reduce((a, b) => a + b, 0) / c.length).toFixed(1), max_results: Math.max(...c) }; }
out.graph = {
  backlinks_random: await runList('backlinks', () => ({ path: g.paths[uniform()] })),
  backlinks_hubs: await runList('backlinks', () => ({ path: g.paths[hub()] })),
  outgoing: await runList('outgoing', () => ({ path: g.paths[uniform()] })),
  unlinked_random: await runList('unlinked', () => ({ path: g.paths[uniform()] }), 100),
  unlinked_one_word_titles: await runList('unlinked', () => { let i; do i = uniform(); while (g.titles[i].includes(' ')); return { path: g.paths[i] }; }, 60),
};
const tl = (await call('tagList')).map((x) => x.tag);
out.graph.tag_notes = await runList('byTag', () => ({ tag: tl[Math.floor(rr() * tl.length)] }));
out.graph.tag_list = stat((await (async () => { const a = []; for (let i = 0; i < 30; i++) a.push((await timed('tagList'))[0]); return a; })()));

// --- tokenizer truth test: what does each tokenizer find, against substring truth computed from the files? ---
if (cfg.tokenizer) {
  const bodies = new Map();
  const files = (function walk(d, rel = '') { return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name), rel + e.name + '/') : e.name.endsWith('.md') ? [rel + e.name] : []); })(root);
  for (const f of files) bodies.set(f, fs.readFileSync(path.join(root, f), 'utf8').replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '').toLowerCase());
  const ids = new Map((await call('allIds')).map((x) => [x.id, x.path]));
  const startsWord = (q) => new RegExp('(^|[^\\p{L}\\p{N}])' + q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'u');
  const classes = {
    latin_word_prefix: { mk: () => words(1, 1).slice(0, 4), truth: (b, s) => startsWord(s).test(b) },
    latin_infix: { mk: infix, truth: (b, s) => b.includes(s) },
    latin_2char_prefix: { mk: () => words(1, 0).slice(0, 2), truth: (b, s) => startsWord(s).test(b) },
    zh_2char: { mk: () => { const w = g.pick(SCRIPTS.zh.filter((x) => x.length >= 3)); return w.slice(0, 2); }, truth: (b, s) => b.includes(s) },
    zh_word: { mk: () => g.pick(SCRIPTS.zh.filter((x) => x.length >= 3)), truth: (b, s) => b.includes(s) },
    zh_1char: { mk: () => g.pick(SCRIPTS.zh)[0], truth: (b, s) => b.includes(s) },
    zh_across_words: { mk: () => { const a = g.pick(SCRIPTS.zh), c = g.pick(SCRIPTS.zh); return a.slice(-1) + c[0]; }, truth: (b, s) => b.includes(s) },
    ja_word: { mk: () => g.pick(SCRIPTS.ja), truth: (b, s) => b.includes(s) },
    ja_part: { mk: () => { const w = g.pick(SCRIPTS.ja.filter((x) => x.length >= 4)); return w.slice(1, 3); }, truth: (b, s) => b.includes(s) },
    arabic_word: { mk: () => g.pick(SCRIPTS.ar), truth: (b, s) => startsWord(s).test(b) },
    arabic_prefix: { mk: () => g.pick(SCRIPTS.ar).slice(0, 3), truth: (b, s) => startsWord(s).test(b) },
    russian_prefix: { mk: () => g.pick(SCRIPTS.ru).slice(0, 4), truth: (b, s) => startsWord(s).test(b) },
  };
  out.tokenizer_truth = {};
  for (const [name, c] of Object.entries(classes)) {
    let tp = 0, found = 0, want = 0; const ms = []; const per = 25;
    for (let i = 0; i < per; i++) {
      const s = c.mk().toLowerCase();
      const truth = new Set([...bodies].filter(([, b]) => c.truth(b, s)).map(([p]) => p));
      const [t, r] = await timed('searchIds', { q: s });
      ms.push(t);
      const got = new Set(r.map((id) => ids.get(id)));
      for (const p of got) if (truth.has(p)) tp++;
      found += got.size; want += truth.size;
    }
    out.tokenizer_truth[name] = { queries: per, recall: want ? +(tp / want).toFixed(3) : null, precision: found ? +(tp / found).toFixed(3) : null, truth_total: want, found_total: found, ms_p50: q(ms, 0.5) };
  }
}

// --- updates ---
if (cfg.updates) {
  const U = {};
  const used = new Set(); const RES = Math.floor(cfg.n / 20); for (let i = 0; i < RES; i++) used.add(i); // first 5% reserved for the rename-with-rewrite test
  const UNIT = Math.min(100, RES);
  const pickN = (k, filter = () => true) => { const r = []; while (r.length < k) { const i = Math.floor(rr() * cfg.n); if (!used.has(i) && filter(i)) { used.add(i); r.push(i); } } return r; };
  const edit = (rel, tag) => fs.appendFileSync(path.join(root, rel), `\nEdited zzword${tag} again [[${g.titles[Math.floor(rr() * cfg.n)]}]] #zztag${tag} 新增内容\n`);
  const one = [], oneOk = [];
  for (const i of pickN(Math.min(50, UNIT))) { edit(g.paths[i], i); const [t] = await timed('apply', [{ op: 'upsert', path: g.paths[i] }]); one.push(t); oneOk.push([g.paths[i], i]); }
  U.single_note_change = stat(one);
  let found = 0; for (const [p, i] of oneOk) { const r = (await call('search', { q: 'zzword' + i, limit: 5 })); if (r.some((x) => x.path === p)) found++; }
  U.single_note_change.visible_in_search = `${found}/${oneOk.length}`;
  const batch = [], batchLag = [];
  for (let rep = 0; rep < 3; rep++) { const idx = pickN(UNIT); for (const i of idx) edit(g.paths[i], 'b' + i); const BL = lag(); const [t] = await timed('apply', idx.map((i) => ({ op: 'upsert', path: g.paths[i] }))); batch.push(t); batchLag.push(BL.stop()); }
  U.unit = UNIT; U.batch_changes_ms = { runs: batch.map((x) => +x.toFixed(0)), median: q(batch, 0.5), main_thread_lag_max_ms: Math.max(...batchLag.map((x) => x.max_ms)) };
  const del = [], renm = [];
  const alive = new Set();
  for (let rep = 0; rep < 3; rep++) { const idx = pickN(UNIT); for (const i of idx) fs.unlinkSync(path.join(root, g.paths[i])); const [t] = await timed('apply', idx.map((i) => ({ op: 'delete', path: g.paths[i] }))); del.push(t); }
  U.delete_batch_ms = { runs: del.map((x) => +x.toFixed(0)), median: q(del, 0.5) };
  for (let rep = 0; rep < 3; rep++) {
    const idx = pickN(UNIT); const ops = [];
    for (const i of idx) { const to = g.paths[i].replace(/\.md$/, ' Renamed.md'); fs.renameSync(path.join(root, g.paths[i]), path.join(root, to)); ops.push({ op: 'rename', from: g.paths[i], path: to }); }
    const [t] = await timed('apply', ops); renm.push(t);
  }
  U.rename_batch_index_only_ms = { runs: renm.map((x) => +x.toFixed(0)), median: q(renm, 0.5) };
  // rename that also rewrites every link to it: query backlinks, rewrite those files, rename, reindex them
  const rw = [], nb = [];
  for (let k = 0; k < 20; k++) {
    const i = k; const p = g.paths[i]; const title = g.titles[i]; const nt = title + ' Moved';
    const t0 = performance.now();
    const bl = await call('backlinks', { path: p });
    nb.push(bl.length);
    const ops = [];
    for (const b of bl) { const f = path.join(root, b.path); if (!fs.existsSync(f)) continue; const s = fs.readFileSync(f, 'utf8'); const esc = title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); fs.writeFileSync(f, s.replace(new RegExp(`\\[\\[${esc}(?=[\\]|#])`, 'gi'), `[[${nt}`)); ops.push({ op: 'upsert', path: b.path }); }
    const to = p.replace(/[^/]+$/, nt + '.md'); fs.renameSync(path.join(root, p), path.join(root, to)); ops.push({ op: 'rename', from: p, path: to });
    await call('apply', ops); rw.push(performance.now() - t0);
  }
  U.rename_with_backlink_rewrite_ms = { ...stat(rw), backlinks_mean: +(nb.reduce((a, b) => a + b, 0) / nb.length).toFixed(1), backlinks_max: Math.max(...nb) };
  U.integrity = cfg.n <= 10000 ? await call('check') : 'skipped';
  const st = await call('stats'); U.after = st; U.files_on_disk = (await call('walk')).length;
  out.updates = U;
}
const [optMs] = await timed('optimize');
out.optimize_ms = +optMs.toFixed(0);
out.search_after_optimize = {}; for (const k of ['word1_prefix', 'hot_prefix3']) out.search_after_optimize[k] = await runSearch(k, QCLASSES[k], 'two');
out.stats_after_optimize = await call('stats');
out.peak_rss_mb = Math.round(peakRss / 1048576);
clearInterval(rssTimer);
fs.writeFileSync(cfg.out, JSON.stringify(out, null, 1));
await closeW();
if (cfg.updates) fs.rmSync(root, { recursive: true, force: true });
fs.rmSync(dbFile, { force: true }); fs.rmSync(dbFile + '-wal', { force: true }); fs.rmSync(dbFile + '-shm', { force: true });
process.exit(0);
