// Safe save by rename: what is lost when another program writes at the same moment?
// A second "program" (a worker thread doing real file system calls) writes once per trial at a random moment
// around the app's save. A write is "lost" if its bytes are in no place the app can look: not in the file
// afterwards, not in the digest check, and not in the file that was set aside.
// Usage: node c/save-race.mjs out.json   (REPS=3, TRIALS=1000, SWAP_TRIALS=100)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { performance } from 'node:perf_hooks';
import { SCRATCH } from '../lib/gen.mjs';

const nowUs = () => Number(process.hrtime.bigint() / 1000n);
if (!isMainThread) {
  // the other program
  const { dir, flag } = workerData; const f = new Int32Array(flag); const F = path.join(dir, 'note.md'); const E = path.join(dir, 'ext.tmp');
  for (;;) {
    Atomics.wait(f, 0, 0); // 0 = idle; 1 = go
    if (Atomics.load(f, 0) === 2) break;
    const { kind, delayUs, token } = JSON.parse(fs.readFileSync(path.join(dir, 'cmd.json'), 'utf8'));
    const fd = kind === 'held_fd' ? fs.openSync(F, 'r+') : null;
    const t0 = nowUs(); while (nowUs() - t0 < delayUs) { /* spin */ }
    try {
      if (kind === 'inplace') fs.writeFileSync(F, token);
      else if (kind === 'atomic_rename') { fs.writeFileSync(E, token); fs.renameSync(E, F); }
      else { fs.writeSync(fd, token, 0); }
    } catch (e) { /* the file may be mid-rename */ }
    if (fd != null) fs.closeSync(fd);
    Atomics.store(f, 0, 0); Atomics.store(f, 1, 1); Atomics.notify(f, 1);
  }
  process.exit(0);
}

const REPS = Math.max(3, +process.env.REPS || 3), TRIALS = +process.env.TRIALS || 1000, SWAP_TRIALS = +process.env.SWAP_TRIALS || 100;
const dir = path.join(SCRATCH, 'work', `race-${process.pid}`); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
const F = path.join(dir, 'note.md'), T = path.join(dir, 'note.md.new'), B = path.join(dir, 'note.md.old');
const flag = new SharedArrayBuffer(8); const f = new Int32Array(flag);
const w = new Worker(new URL(import.meta.url), { workerData: { dir, flag } });
const pad = (s) => s + '.'.repeat(2048 - s.length);
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const SWAP = "import ctypes,sys;l=ctypes.CDLL(None,use_errno=True);r=l.renamex_np(sys.argv[1].encode(),sys.argv[2].encode(),2);sys.exit(0 if r==0 else 1)";
const readOr = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return ''; } };

function trial(method, kind, i, delayUs) {
  const v0 = pad('ORIGINAL' + i), token = pad('EXT' + i + kind), mine = pad('APP' + i);
  fs.writeFileSync(F, v0); fs.writeFileSync(T, mine); fs.rmSync(B, { force: true });
  const expected = sha(v0);
  fs.writeFileSync(path.join(dir, 'cmd.json'), JSON.stringify({ kind, delayUs, token }));
  Atomics.store(f, 1, 0); Atomics.store(f, 0, 1); Atomics.notify(f, 0);
  const a = nowUs(); let captured = '', conflict = false, window = 0;
  if (method === 'swap') {
    const r = spawnSync('python3', ['-I', '-c', SWAP, T, F]); if (r.status !== 0) throw new Error('swap failed ' + r.stderr);
    captured = readOr(T); // the file that was swapped out
    conflict = sha(captured) !== expected;
  } else {
    const cur = readOr(F); const w0 = nowUs();
    if (sha(cur) !== expected) { conflict = true; captured = cur; } // detected before touching anything: keep the other program's text, do not save
    else {
      if (method === 'check_then_rename') fs.renameSync(T, F);
      else { fs.linkSync(F, B); fs.renameSync(T, F); captured = readOr(B); conflict = sha(captured) !== expected; }
      window = nowUs() - w0;
    }
  }
  const dur = nowUs() - a;
  while (Atomics.load(f, 1) === 0) Atomics.wait(f, 1, 0, 50); // the other program has finished its write
  const later = [readOr(F), readOr(B), method === 'swap' ? readOr(T) : '']; // the final file and the set-aside file, read again after a pause
  const survived = later.some((x) => x.includes(token.slice(0, 12))) || captured.includes(token.slice(0, 12));
  return { survived, conflict, dur, window, final_is_app: later[0] === mine };
}

const out = { runtime: { node: process.versions.node }, reps: REPS, trials_per_rep: TRIALS, swap_trials_per_rep: SWAP_TRIALS, results: {}, notes: 'lost = the other program wrote the bytes, and they are neither in the file afterwards nor in what the app read back' };
for (const method of ['check_then_rename', 'hardlink_then_rename', 'swap']) {
  for (const kind of ['inplace', 'atomic_rename', 'held_fd']) {
    const reps = [];
    for (let rep = 0; rep < REPS; rep++) {
      const n = method === 'swap' ? SWAP_TRIALS : TRIALS;
      // calibrate the length of the app's critical path, then spread the other write over 0..1.5x of it
      const cal = []; for (let i = 0; i < 20; i++) { const r = trial(method, kind, -i - 1, 0); cal.push(r.dur); }
      const L = [...cal].sort((a, b) => a - b)[10];
      let lost = 0, conflicts = 0, window = [], appFinal = 0;
      for (let i = 0; i < n; i++) { const r = trial(method, kind, i, Math.random() * 1.5 * L); if (!r.survived) lost++; if (r.conflict) conflicts++; if (r.window) window.push(r.window); if (r.final_is_app) appFinal++; }
      window.sort((a, b) => a - b);
      reps.push({ trials: n, spread_us: Math.round(1.5 * L), lost, lost_pct: +(100 * lost / n).toFixed(2), conflicts_detected: conflicts, app_text_is_final: appFinal, check_to_rename_us_median: window.length ? window[Math.floor(window.length / 2)] : null });
    }
    out.results[`${method} / other program: ${kind}`] = reps;
  }
}
Atomics.store(f, 0, 2); Atomics.notify(f, 0);
await new Promise((r) => w.on('exit', r));
fs.rmSync(dir, { recursive: true, force: true });
fs.writeFileSync(process.argv[2], JSON.stringify(out, null, 1));
