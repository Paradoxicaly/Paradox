// What does a full rescan by size and modification time cost, and what does it miss?
// Usage: node c/rescan-bench.mjs out.json   (REPS=5)
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import { writeFixture, fixtureDir, SCRATCH } from '../lib/gen.mjs';

const REPS = Math.max(3, +process.env.REPS || 5);
const SIZES = (process.env.RESCAN_SIZES || '10000,50000').split(',').map(Number);
const q = (a, p) => +[...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))].toFixed(1);
const rssMb = () => Math.round(process.memoryUsage.rss() / 1048576);

// A: readdir recursive (one call) + stat each, sync.  B: manual walk with withFileTypes, lstat sync.
// C: manual walk, async lstat with limited concurrency.  D: like B but bigint nanosecond mtime.
function walkSync(root, big = false) {
  const m = new Map();
  const rec = (d, rel) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const r = rel ? rel + '/' + e.name : e.name; if (e.isDirectory()) rec(path.join(d, e.name), r); else if (e.isFile() && e.name.endsWith('.md')) { const st = fs.statSync(path.join(d, e.name), { bigint: big }); m.set(r, { size: Number(st.size), mtime: big ? st.mtimeNs : st.mtimeMs, ino: Number(st.ino) }); } } };
  rec(root, ''); return m;
}
function walkRecursiveCall(root) {
  const m = new Map();
  for (const e of fs.readdirSync(root, { withFileTypes: true, recursive: true })) if (e.isFile() && e.name.endsWith('.md')) { const abs = path.join(e.parentPath, e.name); const st = fs.statSync(abs); m.set(path.relative(root, abs), { size: st.size, mtime: st.mtimeMs, ino: st.ino }); }
  return m;
}
async function walkAsync(root, conc = 64) {
  const m = new Map(); const files = [];
  const rec = async (d, rel) => { for (const e of await fsp.readdir(d, { withFileTypes: true })) { const r = rel ? rel + '/' + e.name : e.name; if (e.isDirectory()) await rec(path.join(d, e.name), r); else if (e.isFile() && e.name.endsWith('.md')) files.push(r); } };
  await rec(root, '');
  let i = 0;
  await Promise.all(Array.from({ length: conc }, async () => { while (i < files.length) { const r = files[i++]; const st = await fsp.stat(path.join(root, r)); m.set(r, { size: st.size, mtime: st.mtimeMs, ino: st.ino }); } }));
  return m;
}
const diff = (old, cur) => { const ch = [], add = [], del = []; for (const [k, v] of cur) { const o = old.get(k); if (!o) add.push(k); else if (o.size !== v.size || o.mtime !== v.mtime) ch.push(k); } for (const k of old.keys()) if (!cur.has(k)) del.push(k); return { ch, add, del }; };

const out = { runtime: { node: process.versions.node }, reps: REPS, cost: {}, detection: null };
for (const n of SIZES) {
  const root = fixtureDir(n); writeFixture(n, root);
  const methods = { readdir_recursive_plus_stat_sync: () => walkRecursiveCall(root), manual_walk_stat_sync: () => walkSync(root), manual_walk_stat_sync_bigint_ns: () => walkSync(root, true), manual_walk_async_stat_x64: () => walkAsync(root) };
  const res = {};
  for (const [name, fn] of Object.entries(methods)) {
    await fn(); // warm the OS cache the same way for every method
    const t = [], r0 = rssMb(); let m;
    for (let i = 0; i < REPS; i++) { const a = performance.now(); m = await fn(); t.push(performance.now() - a); }
    res[name] = { files: m.size, ms_runs: t.map((x) => +x.toFixed(0)), ms_median: q(t, 0.5), ms_p95: q(t, 0.95), rss_delta_mb: rssMb() - r0 };
  }
  const base = walkSync(root); const t = [];
  for (let i = 0; i < REPS; i++) { const cur = walkSync(root); const a = performance.now(); diff(base, cur); t.push(performance.now() - a); }
  res.diff_two_maps_ms_median = q(t, 0.5);
  // content check of everything, the slow safe option
  const files = [...base.keys()]; const th = [];
  for (let i = 0; i < 3; i++) { const a = performance.now(); let x = 0; for (const f of files) x ^= crypto.createHash('sha1').update(fs.readFileSync(path.join(root, f))).digest()[0]; th.push(performance.now() - a); }
  res.read_and_sha1_every_file_ms_median = q(th, 0.5);
  out.cost[n] = res;
}

// ---- what does it miss? work on a clone of 10,000 ----
const n = 10000, src = fixtureDir(n); writeFixture(n, src);
const work = path.join(SCRATCH, 'work', `rescan-${process.pid}`);
fs.rmSync(work, { recursive: true, force: true }); fs.mkdirSync(path.dirname(work), { recursive: true });
try { execFileSync('cp', ['-cR', src, work]); } catch { execFileSync('cp', ['-R', src, work]); }
const before = walkSync(work);
const keys = [...before.keys()]; let ix = 0; const next = (k) => Array.from({ length: k }, () => keys[(ix += 97) % keys.length]);
const K = 50, P = (r) => path.join(work, r);
const classes = {
  edit_changes_size: next(K), edit_same_size_new_mtime: next(K), edit_same_size_mtime_restored: next(K), edit_same_size_mtime_restored_exact: next(K), touch_only: next(K),
  atomic_replace_by_rename: next(K), rename_same_folder: next(K), copy_new_file: next(K), delete: next(K),
};
// the same mtime can repeat if two writes land in one clock tick: wait a little so "new mtime" is honest
await new Promise((r) => setTimeout(r, 30));
for (const r of classes.edit_changes_size) fs.appendFileSync(P(r), '\nmore\n');
for (const r of classes.edit_same_size_new_mtime) { const b = fs.readFileSync(P(r)); b[b.length - 2] ^= 1; fs.writeFileSync(P(r), b); }
for (const r of classes.edit_same_size_mtime_restored) { const st = fs.statSync(P(r)); const b = fs.readFileSync(P(r)); b[b.length - 2] ^= 1; fs.writeFileSync(P(r), b); fs.utimesSync(P(r), st.atime, st.mtime); }
const ref = path.join(work, '.ref');
for (const r of classes.edit_same_size_mtime_restored_exact) { fs.writeFileSync(ref, ''); execFileSync('touch', ['-r', P(r), ref]); const b = fs.readFileSync(P(r)); b[b.length - 2] ^= 1; fs.writeFileSync(P(r), b); execFileSync('touch', ['-r', ref, P(r)]); } // what cp -p, rsync -t and git do: exact timestamp
fs.rmSync(ref, { force: true });
for (const r of classes.touch_only) { const t = new Date(Date.now() + 1000); fs.utimesSync(P(r), t, t); }
for (const r of classes.atomic_replace_by_rename) { const b = fs.readFileSync(P(r)); fs.writeFileSync(P(r) + '.tmp', b); fs.renameSync(P(r) + '.tmp', P(r)); } // same bytes, new inode
const renamed = classes.rename_same_folder.map((r) => { const t = r.replace(/\.md$/, ' mv.md'); fs.renameSync(P(r), P(t)); return t; });
const copies = classes.copy_new_file.map((r) => { const t = r.replace(/\.md$/, ' copy.md'); fs.copyFileSync(P(r), P(t)); return t; });
for (const r of classes.delete) fs.unlinkSync(P(r));
const after = walkSync(work); const d = diff(before, after);
const chs = new Set(d.ch), adds = new Set(d.add), dels = new Set(d.del);
const hit = (list, set) => list.filter((x) => set.has(x)).length;
const byIno = new Map(); for (const k of d.add) byIno.set(after.get(k).ino, k);
const inoMatches = classes.rename_same_folder.filter((r) => { const k = byIno.get(before.get(r).ino); return k && k === renamed[classes.rename_same_folder.indexOf(r)]; }).length;
const inoAtomic = classes.atomic_replace_by_rename.filter((r) => after.get(r).ino === before.get(r).ino).length;
let hashDiff = 0; for (const r of classes.touch_only) if (crypto.createHash('sha1').update(fs.readFileSync(P(r))).digest('hex') !== crypto.createHash('sha1').update(fs.readFileSync(P(r))).digest('hex')) hashDiff++;
out.detection = {
  edit_changes_size: `${hit(classes.edit_changes_size, chs)}/${K} detected`,
  edit_same_size_new_mtime: `${hit(classes.edit_same_size_new_mtime, chs)}/${K} detected`,
  edit_same_size_mtime_restored_to_the_millisecond: `${hit(classes.edit_same_size_mtime_restored, chs)}/${K} detected (content really changed; a JS Date drops the sub-millisecond part)`,
  edit_same_size_mtime_restored_exact: `${hit(classes.edit_same_size_mtime_restored_exact, chs)}/${K} detected (content really changed; timestamp put back with touch -r)`,
  touch_only: `${hit(classes.touch_only, chs)}/${K} reported changed (content is identical: needs a hash to dismiss)`,
  atomic_replace_by_rename_same_bytes: `${hit(classes.atomic_replace_by_rename, chs)}/${K} reported changed; inode kept in ${inoAtomic}/${K}`,
  rename_same_folder: `${hit(renamed, adds)}/${K} new path seen, ${hit(classes.rename_same_folder, dels)}/${K} old path gone; inode links old to new in ${inoMatches}/${K}`,
  copy_new_file: `${hit(copies, adds)}/${K} seen as new`,
  delete: `${hit(classes.delete, dels)}/${K} seen as deleted`,
  extra_changed_not_in_any_class: d.ch.length - (hit(classes.edit_changes_size, chs) + hit(classes.edit_same_size_new_mtime, chs) + hit(classes.edit_same_size_mtime_restored, chs) + hit(classes.edit_same_size_mtime_restored_exact, chs) + hit(classes.touch_only, chs) + hit(classes.atomic_replace_by_rename, chs)),
};
// two back-to-back same-size writes: does the mtime always differ?
{ let same = 0, T = 2000; const f = P(keys[5000]); for (let i = 0; i < T; i++) { fs.writeFileSync(f, 'a'.repeat(100) + (i % 10)); const a = fs.statSync(f, { bigint: true }).mtimeNs; fs.writeFileSync(f, 'a'.repeat(100) + ((i + 1) % 10)); const b = fs.statSync(f, { bigint: true }).mtimeNs; if (a === b) same++; } out.detection.back_to_back_same_size_writes_with_equal_mtime_ns = `${same}/${T}`;
  let sameMs = 0; for (let i = 0; i < T; i++) { fs.writeFileSync(f, 'b'.repeat(100) + (i % 10)); const a = fs.statSync(f).mtimeMs; fs.writeFileSync(f, 'b'.repeat(100) + ((i + 1) % 10)); const b = fs.statSync(f).mtimeMs; if (a === b) sameMs++; } out.detection.back_to_back_same_size_writes_with_equal_mtimeMs_float = `${sameMs}/${T}`; }
fs.rmSync(work, { recursive: true, force: true });
fs.writeFileSync(process.argv[2], JSON.stringify(out, null, 1));
