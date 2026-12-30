'use strict';
// One command: node measure.js  (npm run measure). Writes raw JSON to results/. Recreates and deletes its fixtures.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { spawnSync, spawn } = require('node:child_process');
const H = require('./helpers.js'), W = require('./worktrees.js');
const { mutate } = require('./mutate.js');
const RES = path.join(__dirname, 'results'); fs.mkdirSync(RES, { recursive: true });
const REPS = +process.env.REPS || 3;
const stats = (a) => { const s = [...a].sort((x, y) => x - y); const r = (p) => s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)]; return { n: s.length, median: +r(0.5).toFixed(1), p95: +r(0.95).toFixed(1), min: +s[0].toFixed(1), max: +s[s.length - 1].toFixed(1), raw: a.map((x) => +x.toFixed(1)) }; };
const time = (f) => { const t = process.hrtime.bigint(); const v = f(); return [Number(process.hrtime.bigint() - t) / 1e6, v]; };
const rm = (p) => spawnSync('rm', ['-rf', p]);
const out = { when: new Date().toISOString(), host: { cpus: os.cpus().length, model: os.cpus()[0].model, node: process.version, git: spawnSync('git', ['--version'], { encoding: 'utf8' }).stdout.trim(), os: os.release(), fs: 'APFS (scratch under /private/tmp)' }, reps: REPS };
fs.rmSync(path.join(RES, 'situations.ndjson'), { force: true });

console.log('1/4 test suite'); {
  const t0 = Date.now(); const r = spawnSync(process.execPath, ['--test', path.join(__dirname, 'test/')], { encoding: 'utf8', env: process.env });
  const m = (k) => +((new RegExp(`ℹ ${k} (\\d+)`).exec(r.stdout) || [])[1] || NaN);
  out.tests = { exit: r.status, pass: m('pass'), fail: m('fail'), seconds: (Date.now() - t0) / 1000 };
  try { out.situations = fs.readFileSync(path.join(RES, 'situations.ndjson'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)); } catch {}
}
console.log('2/4 mutation'); out.mutation = mutate();

console.log('3/4 readiness'); out.readiness = {};
for (const n of [5000, 25000]) {
  const nm = 20000; console.log(`  building ${n}-file repo + ${nm} ignored dependency files`);
  const repo = H.bigRepo('perf' + n, n, nm); const par = path.dirname(repo);
  const o = { files: n, nodeModulesFiles: nm, add: [], createEnvOnly: [], includeScan: [], inspectClean: [], removeClean: [], depCopy: {}, cloneVsCopy: {} };
  fs.writeFileSync(path.join(repo, '.worktreeinclude'), '.env\n'); // commit-neutral: untracked, so not part of the tree
  for (let i = 0; i < REPS; i++) {
    const wt = path.join(par, 'w' + i);
    const [tc, r] = time(() => W.create(repo, { path: wt, newBranch: 'p' + i }));
    o.createEnvOnly.push(tc); o.add.push(r.addMs);
    o.includeScan.push(time(() => W.includeFiles(repo))[0]);
    o.inspectClean.push(time(() => W.inspect(repo, wt))[0]);
    const insp = W.inspect(repo, wt); if (insp.risks.length) throw new Error('clean worktree flagged: ' + JSON.stringify(insp.risks));
    o.removeClean.push(time(() => W.remove(repo, wt, { deleteBranch: true }))[0]);
  }
  // dependency folders: three ways to bring node_modules over
  const strat = { 'cp -R': (s, d) => spawnSync('cp', ['-R', s, d]), 'cp -cR (APFS clone)': (s, d) => spawnSync('cp', ['-cR', s, d]), 'node copyFile FICLONE per file': (s, d) => { const walk = (a, b) => { fs.mkdirSync(b, { recursive: true }); for (const e of fs.readdirSync(a, { withFileTypes: true })) e.isDirectory() ? walk(path.join(a, e.name), path.join(b, e.name)) : fs.copyFileSync(path.join(a, e.name), path.join(b, e.name), fs.constants.COPYFILE_FICLONE); }; walk(s, d); } };
  for (const [name, f] of Object.entries(strat)) {
    o.depCopy[name] = [];
    for (let i = 0; i < REPS; i++) { const d = path.join(par, 'dep-' + i); const [t] = time(() => f(path.join(repo, 'node_modules'), d)); o.depCopy[name].push(t); rm(d); }
    o.depCopy[name] = stats(o.depCopy[name]);
  }
  // full ready-time with the dependency folder included via .worktreeinclude (per-file clone path in the module)
  fs.writeFileSync(path.join(repo, '.worktreeinclude'), '.env\nnode_modules/\n'); o.readyWithNodeModules = [];
  for (let i = 0; i < REPS; i++) { const wt = path.join(par, 'wn' + i); o.readyWithNodeModules.push(time(() => W.create(repo, { path: wt, newBranch: 'n' + i }))[0]); rm(wt); spawnSync('git', ['worktree', 'prune'], { cwd: repo }); }
  // disk: clone vs copy (blocks actually used)
  { const d1 = path.join(par, 'sz1'), d2 = path.join(par, 'sz2'); const before = () => +spawnSync('sh', ['-c', `df -k ${par} | tail -1 | awk '{print $3}'`], { encoding: 'utf8' }).stdout;
    const b0 = before(); spawnSync('cp', ['-R', path.join(repo, 'node_modules'), d1]); const b1 = before(); spawnSync('cp', ['-cR', path.join(repo, 'node_modules'), d2]); const b2 = before();
    o.cloneVsCopy = { plainCopyKB: b1 - b0, cloneKB: b2 - b1, note: 'df delta, noisy when the machine is busy' }; rm(d1); rm(d2); }
  for (const k of ['add', 'createEnvOnly', 'includeScan', 'inspectClean', 'removeClean', 'readyWithNodeModules']) o[k] = stats(o[k]);
  out.readiness[n] = o; rm(path.dirname(repo));
}
// ten at once, timing
console.log('4/4 ten at once');
(async () => {
  const repo = H.bigRepo('perf-conc2', 5000); const par = path.dirname(repo); const modPath = path.resolve(__dirname, 'worktrees.js'); const res = [];
  for (let r = 0; r < REPS; r++) {
    const t0 = Date.now();
    const codes = await Promise.all(Array.from({ length: 10 }, (_, i) => new Promise((ok) => spawn(process.execPath, ['-e', `require(${JSON.stringify(modPath)}).create(${JSON.stringify(repo)},{path:${JSON.stringify(path.join(par, `t${r}-${i}`))},newBranch:'t${r}-${i}',include:false})`], { stdio: 'ignore' }).on('exit', ok))));
    res.push({ ms: Date.now() - t0, failures: codes.filter((c) => c !== 0).length });
  }
  const one = []; for (let i = 0; i < REPS; i++) one.push(time(() => W.create(repo, { path: path.join(par, 'one' + i), newBranch: 'one' + i, include: false }))[0]);
  out.tenAtOnce = { files: 5000, waves: res, msStats: stats(res.map((x) => x.ms)), singleCreateMs: stats(one) };
  rm(path.dirname(repo)); delete out._pending;
  out.hostile = (() => { try { return JSON.parse(fs.readFileSync(path.join(RES, 'hostile-matrix.json'), 'utf8')); } catch { return null; } })();
  fs.writeFileSync(path.join(RES, 'worktrees.json'), JSON.stringify(out, null, 1));
  try { fs.rmSync(path.join(H.ROOT, 'worktrees'), { recursive: true, force: true }); } catch {} // test scratch repositories
  console.log('wrote results/worktrees.json; tests', JSON.stringify(out.tests), 'mutation all fail:', out.mutation.slice(1).every((m) => m.testFailsWithoutCheck));
})();
