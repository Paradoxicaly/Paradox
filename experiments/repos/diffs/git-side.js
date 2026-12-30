'use strict';
// Git side: status / diff / snapshot cost in repositories of N files with 1,000 changes.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { spawnSync } = require('node:child_process');
const { SCRATCH, git, gitEnv, stats } = require('./common.js');

function buildRepo(dir, n, changes = 1000) {
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  git(dir, ['init', '-q', '-b', 'main']); git(dir, ['config', 'gc.auto', '0']); git(dir, ['config', 'user.useConfigOnly', 'false']);
  const body = 'x'.repeat(1200) + '\n';
  for (let i = 0; i < n; i++) { const p = path.join(dir, 'd' + ((i / 100) | 0), `f${i}.js`); if (i % 100 === 0) fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, `// ${i}\n` + body); }
  git(dir, ['add', '-A']); git(dir, ['commit', '-q', '-m', 'base']);
  const step = Math.floor(n / changes); let m = 0, d = 0, u = 0;
  for (let k = 0; k < changes; k++) {
    const i = k * step; const p = path.join(dir, 'd' + ((i / 100) | 0), `f${i}.js`);
    if (k % 10 === 0) { fs.rmSync(p); d++; } else if (k % 10 === 1) { fs.mkdirSync(path.join(dir, 'newdir' + (k % 20)), { recursive: true }); fs.writeFileSync(path.join(dir, 'newdir' + (k % 20), `new${k}.js`), 'new\n'); u++; } else { fs.appendFileSync(p, '// changed\n'); m++; }
  }
  return { modified: m, deleted: d, untracked: u };
}
const run = (dir, args, env) => { const t = process.hrtime.bigint(); const r = spawnSync('git', args, { cwd: dir, env: gitEnv({ GIT_OPTIONAL_LOCKS: '0', ...env }), maxBuffer: 1 << 30 }); return { ms: Number(process.hrtime.bigint() - t) / 1e6, status: r.status, bytes: r.stdout.length, out: r.stdout }; };
function snapshot(dir, mode, tmp, opt = {}) { // temporary index: copy of the real one (warm stat cache) or read-tree HEAD (cold)
  const objdir = tmp + '-objects'; fs.rmSync(objdir, { recursive: true, force: true }); fs.mkdirSync(objdir); // private object directory, user's objects as read-only alternate (DATABASE.md design)
  const env = { GIT_INDEX_FILE: tmp, GIT_OBJECT_DIRECTORY: objdir, GIT_ALTERNATE_OBJECT_DIRECTORIES: path.join(dir, '.git', 'objects') }; const t = process.hrtime.bigint();
  const pre = opt.fsyncNone ? ['-c', 'core.fsync=none'] : []; const phases = {};
  if (mode === 'copy') fs.copyFileSync(path.join(dir, '.git', 'index'), tmp); else spawnSync('git', ['read-tree', 'HEAD'], { cwd: dir, env: gitEnv(env) });
  const ta = process.hrtime.bigint(); const a = spawnSync('git', [...pre, 'add', '-A'], { cwd: dir, env: gitEnv(env) }); phases.addMs = Number(process.hrtime.bigint() - ta) / 1e6; const w = spawnSync('git', ['write-tree'], { cwd: dir, env: gitEnv(env), encoding: 'utf8' });
  const ms = Number(process.hrtime.bigint() - t) / 1e6; fs.rmSync(tmp, { force: true }); fs.rmSync(objdir, { recursive: true, force: true }); return { ms, status: a.status || w.status, tree: w.stdout.trim(), addMs: phases.addMs };
}
function measureRepo(dir, label, reps, o = {}) {
  const res = { files: label };
  for (const uc of ['off', 'on']) {
    git(dir, ['config', 'core.untrackedCache', uc === 'on' ? 'true' : 'false']);
    if (uc === 'on') { git(dir, ['update-index', '--untracked-cache']); spawnSync('git', ['status', '--porcelain=v2'], { cwd: dir, env: gitEnv() }); spawnSync('git', ['status', '--porcelain=v2'], { cwd: dir, env: gitEnv() }); } // prime with locks enabled so the cache is written
    else { git(dir, ['update-index', '--no-untracked-cache']); }
    const r = {}; const specs = {
      'status --porcelain=v2': ['status', '--porcelain=v2'],
      'status --porcelain=v2 -uall': ['status', '--porcelain=v2', '-uall'],
      'diff --raw': ['diff', '--raw'], 'diff --numstat': ['diff', '--numstat'], 'diff HEAD --raw -M': ['diff', 'HEAD', '--raw', '-M'],
    };
    for (const [name, args] of Object.entries(specs)) { const t = []; let bytes = 0; for (let i = 0; i < reps; i++) { const x = run(dir, args); t.push(x.ms); bytes = x.bytes; } r[name] = { ...stats(t), outBytes: bytes }; }
    const s = []; let tree; for (let i = 0; i < reps; i++) { const x = snapshot(dir, 'copy', path.join(os.tmpdir(), `px-idx-${process.pid}`)); s.push(x.ms); tree = x.tree; if (x.status) throw new Error('snapshot failed'); }
    r['snapshot (copy index + add -A + write-tree)'] = { ...stats(s), tree };
    { const f = [], ad = []; for (let i = 0; i < reps; i++) { const x = snapshot(dir, 'copy', path.join(os.tmpdir(), `px-idx-${process.pid}`), { fsyncNone: true }); f.push(x.ms); ad.push(x.addMs); } r['snapshot, core.fsync=none'] = { ...stats(f), addMedianMs: stats(ad).median }; }
    if (o.cold) { const c = []; for (let i = 0; i < Math.min(reps, 2); i++) c.push(snapshot(dir, 'cold', path.join(os.tmpdir(), `px-idx-${process.pid}`)).ms); r['snapshot cold (read-tree HEAD first)'] = stats(c); }
    res['untrackedCache ' + uc] = r;
  }
  // the user's index must be unchanged by all of this when optional locks are off
  return res;
}
function main(sizes, reps) {
  const out = { host: { model: os.cpus()[0].model, cpus: os.cpus().length, git: spawnSync('git', ['--version'], { encoding: 'utf8' }).stdout.trim() }, reps, repos: [] };
  for (const n of sizes) {
    const dir = path.join(SCRATCH, `git-side-${n}`); const t0 = Date.now(); const c = buildRepo(dir, n);
    const buildS = (Date.now() - t0) / 1000; console.log(`  ${n} files built in ${buildS.toFixed(0)} s`);
    const r = measureRepo(dir, n, reps, { cold: n <= 25000 }); r.changes = c; r.buildSeconds = buildS; out.repos.push(r);
    fs.rmSync(dir, { recursive: true, force: true });
  }
  return out;
}
module.exports = { main };
if (require.main === module) console.log(JSON.stringify(main((process.argv[2] || '5000').split(',').map(Number), +process.argv[3] || 3), (k, v) => (k === 'raw' ? undefined : v), 1));
