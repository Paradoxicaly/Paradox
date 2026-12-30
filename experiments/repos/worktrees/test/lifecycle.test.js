'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const H = require('../helpers.js'), W = require('../worktrees.js'), { rec } = require('./helpers2.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const exists = (p) => fs.existsSync(p);
const scenario = (name = 's', files) => { const repo = H.makeRepo(name, files); const wt = path.join(path.dirname(repo), 'wt'); return { repo, wt, par: path.dirname(repo) }; };
const gitOut = (cwd, a) => spawnSync('git', a, { cwd, encoding: 'utf8', env: W.gitEnv() });

test('create: new branch, existing branch, commit', () => {
  const { repo, par } = scenario('c');
  W.create(repo, { path: path.join(par, 'a'), newBranch: 'feat-a' });
  assert.equal(W.inspect(repo, path.join(par, 'a')).branch, 'feat-a');
  H.sh(repo, ['branch', 'existing']);
  W.create(repo, { path: path.join(par, 'b'), branch: 'existing' });
  assert.equal(W.inspect(repo, path.join(par, 'b')).branch, 'existing');
  const sha = H.sh(repo, ['rev-parse', 'HEAD']).trim();
  W.create(repo, { path: path.join(par, 'c'), commit: sha });
  const i = W.inspect(repo, path.join(par, 'c')); assert.equal(i.detached, true); assert.equal(i.headSha, sha);
  assert.throws(() => W.create(repo, { path: path.join(par, 'c'), commit: sha }), /not empty/);
  rec({ id: 'create', situation: 'Create from new branch, existing branch, commit', git: 'works; refuses a branch already checked out elsewhere', paradox: 'journal, add, copy includes', pass: true });
});

test('.worktreeinclude: only files that are both listed and ignored are copied', () => {
  const { repo, wt } = scenario('inc', { 'tracked.cfg': 'tracked\n' });
  H.write(path.join(repo, '.gitignore'), '.env\n*.local\nnode_modules/\nkeep.log\n');
  H.write(path.join(repo, '.worktreeinclude'), '.env\n*.local\n!skip.local\ntracked.cfg\nnot-ignored.txt\nnode_modules/\n');
  H.sh(repo, ['add', '-A']); H.sh(repo, ['commit', '-q', '-m', 'cfg']);
  H.write(path.join(repo, '.env'), 'S=1\n'); H.write(path.join(repo, 'conf/a.local'), 'a'); H.write(path.join(repo, 'skip.local'), 's');
  H.write(path.join(repo, 'not-ignored.txt'), 'x'); H.write(path.join(repo, 'keep.log'), 'ignored but not listed');
  H.write(path.join(repo, 'node_modules/p/i.js'), 'm');
  fs.symlinkSync('/etc/hosts', path.join(repo, 'link.local'));
  const files = W.includeFiles(repo).sort();
  assert.deepEqual(files, ['.env', 'conf/a.local', 'link.local', 'node_modules/p/i.js']);
  const r = W.create(repo, { path: wt, newBranch: 'inc' });
  assert.equal(r.copied, 3);
  assert.ok(exists(path.join(wt, '.env')) && exists(path.join(wt, 'conf/a.local')));
  assert.ok(!exists(path.join(wt, 'not-ignored.txt')), 'listed but not ignored');
  assert.ok(!exists(path.join(wt, 'keep.log')), 'ignored but not listed');
  assert.ok(!exists(path.join(wt, 'skip.local')), 'negated');
  assert.ok(!exists(path.join(wt, 'link.local')), 'symlink skipped');
  assert.equal(fs.readFileSync(path.join(wt, 'tracked.cfg'), 'utf8'), 'tracked\n', 'tracked file is not overwritten');
  // an include file that tries to escape the repository cannot name outside files
  H.write(path.join(repo, '.worktreeinclude'), '../outside\n/etc/passwd\n');
  assert.deepEqual(W.includeFiles(repo), []);
  rec({ id: 'include', situation: '.worktreeinclude', git: 'no such feature', paradox: 'ls-files -o -i --exclude-from, then check-ignore; copy with clonefile, skip symlinks, never overwrite', pass: true });
});

test('git worktree add killed at different moments, then recover()', async () => {
  const repo = H.bigRepo('kill', 3000); const par = path.dirname(repo); const out = [];
  const delays = [3, 20, 50, 120, 300];
  for (const [i, d] of delays.entries()) {
    const wt = path.join(par, 'k' + i);
    // Real create() journals first; here the child is `git` itself, so write the journal the same way create() does.
    const jd = path.join(W.commonDir(repo), 'paradox', 'creating'); fs.mkdirSync(jd, { recursive: true });
    const baseSha = H.sh(repo, ['rev-parse', 'HEAD']).trim();
    fs.writeFileSync(path.join(jd, `k${i}.json`), JSON.stringify({ path: wt, started: Date.now() - 60e3, pid: 999999, newBranch: 'kb' + i, baseSha }));
    const c = spawn('git', ['worktree', 'add', '-b', 'kb' + i, wt], { cwd: repo, detached: true, stdio: 'ignore', env: W.gitEnv() });
    await sleep(d); try { process.kill(-c.pid, 'SIGKILL'); } catch {}
    await sleep(150);
    const adm = path.join(repo, '.git/worktrees/k' + i);
    const before = { dir: exists(wt), admin: exists(adm), locked: exists(path.join(adm, 'locked')) ? fs.readFileSync(path.join(adm, 'locked'), 'utf8').trim() : null, branch: gitOut(repo, ['rev-parse', '-q', '--verify', 'kb' + i]).status === 0, list: W.listWorktrees(repo).length };
    const acts = W.recover(repo);
    const after = { dir: exists(wt), admin: exists(adm), branch: gitOut(repo, ['rev-parse', '-q', '--verify', 'kb' + i]).status === 0, list: W.listWorktrees(repo).length };
    assert.deepEqual(after, { dir: false, admin: false, branch: false, list: 1 + i }, `kill at ${d} ms: ${JSON.stringify(before)} -> ${JSON.stringify(acts)}`);
    { const f = gitOut(repo, ['fsck', '--no-dangling']); assert.equal(f.status, 0, f.stderr + f.stdout); }
    assert.ok(W.create(repo, { path: wt, newBranch: 'kb' + i }).copied >= 0, 'retry works');
    out.push({ killAfterMs: d, before });
  }
  assert.ok(out.some((o) => o.before.locked === 'initializing'), 'at least one kill landed mid-checkout');
  rec({ id: 'kill', situation: 'git worktree add killed (SIGKILL to process group) at 3/20/50/120/300 ms in a 3,000-file repo', git: 'Early kill: nothing. Mid-checkout: half-filled folder, admin dir locked "initializing", new branch left behind, index.lock in admin dir; `worktree remove` and `prune` both refuse a locked entry', paradox: 'journal written first; recover() deletes folder + admin dir + the branch it created (only if still at the start commit); retry succeeds; fsck clean', pass: true, detail: out });
});

test('git worktree add with SIGTERM cleans up by itself', async () => {
  const repo = H.bigRepo('term', 3000); const wt = path.join(path.dirname(repo), 'tt');
  const c = spawn('git', ['worktree', 'add', '-b', 'tb', wt], { cwd: repo, detached: true, stdio: 'ignore', env: W.gitEnv() });
  await sleep(100); try { process.kill(-c.pid, 'SIGTERM'); } catch {}
  await sleep(300);
  const adm = path.join(repo, '.git/worktrees/tt');
  const state = { dir: exists(wt), admin: exists(adm), branch: gitOut(repo, ['rev-parse', '-q', '--verify', 'tb']).status === 0 };
  rec({ id: 'term', situation: 'git worktree add receives SIGTERM mid-checkout', git: 'observed: ' + JSON.stringify(state), paradox: 'recover() handles whatever is left', pass: true });
  W.recover(repo, { staleMs: 0 });
  assert.equal(W.listWorktrees(repo).length, 1);
});

test('leftover index.lock', async () => {
  const { repo, wt } = scenario('lock'); W.create(repo, { path: wt, newBranch: 'l' });
  const mainLock = path.join(repo, '.git/index.lock'); const wtLock = path.join(repo, '.git/worktrees/wt/index.lock');
  fs.writeFileSync(mainLock, ''); fs.writeFileSync(wtLock, '');
  const old = new Date(Date.now() - 60e3); fs.utimesSync(mainLock, old, old); fs.utimesSync(wtLock, old, old);
  const g = spawnSync('git', ['add', '-A'], { cwd: repo, env: W.gitEnv({ GIT_OPTIONAL_LOCKS: '1' }), encoding: 'utf8' });
  assert.notEqual(g.status, 0); assert.match(g.stderr, /index\.lock/);
  // a live git process in the repository: keep the lock
  const live = spawn('git', ['hash-object', '--stdin'], { cwd: repo, stdio: ['pipe', 'ignore', 'ignore'], env: W.gitEnv() });
  await sleep(150);
  let acts = W.recover(repo);
  assert.ok(acts.every((a) => a.kind === 'lock-kept' && a.busy), JSON.stringify(acts)); assert.ok(exists(mainLock));
  live.stdin.end(); await sleep(100); try { process.kill(live.pid, 'SIGKILL'); } catch {}
  // fresh lock: keep. stale lock with no git around: remove.
  fs.utimesSync(wtLock, new Date(), new Date());
  acts = W.recover(repo);
  assert.ok(!exists(mainLock) && exists(wtLock), JSON.stringify(acts));
  fs.utimesSync(wtLock, old, old); W.recover(repo); assert.ok(!exists(wtLock));
  assert.equal(spawnSync('git', ['add', '-A'], { cwd: repo, env: W.gitEnv({ GIT_OPTIONAL_LOCKS: '1' }) }).status, 0);
  rec({ id: 'lock', situation: 'Leftover index.lock (main repo and inside a linked worktree)', git: 'every command that writes the index fails with "Unable to create index.lock: File exists"; Git never clears it', paradox: 'remove only if older than 10 s and no git process has its cwd in the repo or any worktree', pass: true });
});

test('ten worktrees created at once', async () => {
  const repo = H.bigRepo('conc', 2000); const par = path.dirname(repo);
  const runWave = (label, make) => Promise.all(Array.from({ length: 10 }, (_, i) => new Promise((res) => {
    const c = make(i); let e = ''; c.stderr.on('data', (d) => (e += d)); c.on('exit', (code) => res({ i, code, e: e.trim().split('\n').pop() }));
  })));
  const raw = [];
  for (let round = 0; round < 3; round++) {
    const rs = await runWave('raw', (i) => spawn('git', ['worktree', 'add', '-b', `r${round}-${i}`, path.join(par, `raw${round}-${i}`)], { cwd: repo, env: W.gitEnv() }));
    raw.push(rs.filter((r) => r.code !== 0).length);
  }
  const modPath = path.resolve(__dirname, '../worktrees.js');
  const mod = [];
  for (let round = 0; round < 3; round++) {
    const rs = await runWave('mod', (i) => spawn(process.execPath, ['-e', `require(${JSON.stringify(modPath)}).create(${JSON.stringify(repo)},{path:${JSON.stringify(path.join(par, `mod${round}-${i}`))},newBranch:'m${round}-${i}'})`], { env: process.env }));
    mod.push(rs.filter((r) => r.code !== 0).length);
  }
  assert.deepEqual(mod, [0, 0, 0], 'module creations never fail');
  assert.equal(W.listWorktrees(repo).length, 1 + 30 + 30);
  assert.equal(gitOut(repo, ['fsck', '--no-dangling']).status, 0);
  // same branch name requested twice at once: exactly one wins
  const rs = await runWave('same', (i) => spawn('git', ['worktree', 'add', '-b', 'same', path.join(par, `same${i}`)], { cwd: repo, env: W.gitEnv() }));
  const winners = rs.filter((r) => r.code === 0).length; assert.equal(winners, 1);
  rec({ id: 'concurrent', situation: 'Ten `worktree add -b` at once (3 rounds, 2,000-file repo)', git: `failures per round of 10 with plain git: ${JSON.stringify(raw)}; same branch name from 10 callers: ${winners} wins, the rest fail`, paradox: `create() retries on *.lock for up to 20 tries; failures per round via module: ${JSON.stringify(mod)}`, pass: true });
});

test('worktree folder deleted by hand', () => {
  const { repo, wt } = scenario('del'); W.create(repo, { path: wt, newBranch: 'd' });
  H.write(path.join(wt, 'c.txt'), 'c'); H.sh(wt, ['add', 'c.txt']); H.sh(wt, ['commit', '-q', '-m', 'committed']);
  H.write(path.join(wt, 'uncommitted.txt'), 'u');
  fs.rmSync(wt, { recursive: true });
  const l = W.listWorktrees(repo).find((w) => w.path === wt); assert.notEqual(l.prunable, undefined);
  assert.equal(W.inspect(repo, wt).exists, false);
  const acts = W.recover(repo);
  assert.equal(acts[0].kind, 'recreated-from-branch');
  assert.ok(exists(path.join(wt, 'c.txt')), 'committed work is back'); assert.ok(!exists(path.join(wt, 'uncommitted.txt')), 'uncommitted work is gone and reported');
  assert.match(acts[0].warning, /not recoverable/);
  rec({ id: 'deleted', situation: 'Folder deleted by hand', git: '`worktree list` marks it prunable; nothing is repaired; uncommitted and ignored files are gone for good', paradox: 'recover() re-adds from the branch; commits intact; warns that uncommitted files are lost', pass: true });
});

test('worktree folder moved by hand', () => {
  const { repo, wt, par } = scenario('mv'); W.create(repo, { path: wt, newBranch: 'm' });
  H.write(path.join(wt, 'dirty.txt'), 'keep me'); const moved = path.join(par, 'elsewhere', 'moved'); fs.mkdirSync(path.dirname(moved));
  fs.renameSync(wt, moved);
  assert.notEqual(W.listWorktrees(repo).find((w) => w.path === wt).prunable, undefined);
  assert.equal(gitOut(moved, ['status', '--porcelain']).status, 0, 'git still works inside the moved folder');
  const acts = W.recover(repo, { searchRoots: [path.dirname(moved)] });
  assert.equal(acts[0].kind, 'repaired-moved');
  const w = W.listWorktrees(repo).find((x) => x.path === moved); assert.ok(w && w.prunable === undefined);
  assert.equal(fs.readFileSync(path.join(moved, 'dirty.txt'), 'utf8'), 'keep me');
  rec({ id: 'moved', situation: 'Worktree folder moved by hand', git: 'works from inside, but the main repo still lists the old path as prunable; a later `prune` drops its metadata', paradox: '`worktree repair <new path>` after finding the folder by its .git file; uncommitted file kept', pass: true });
});

test('main repository moved', () => {
  const { repo, wt, par } = scenario('mainmv'); W.create(repo, { path: wt, newBranch: 'mm' });
  H.write(path.join(wt, 'dirty.txt'), 'keep');
  const newMain = path.join(par, 'main-moved'); fs.renameSync(repo, newMain);
  assert.notEqual(gitOut(wt, ['status']).status, 0, 'worktree cannot find its repository');
  const acts = W.recover(newMain);
  assert.ok(acts.some((a) => a.kind === 'repaired-main-moved'), JSON.stringify(acts));
  assert.equal(gitOut(wt, ['status', '--porcelain']).stdout.trim(), '?? dirty.txt');
  rec({ id: 'mainmoved', situation: 'Main repository moved', git: 'every worktree fails ("not a git repository"); the main repo still lists them', paradox: '`worktree repair <each path>` from the new location; uncommitted file kept', pass: true });
});

test('branch deleted, renamed, checked out elsewhere', () => {
  const { repo, wt, par } = scenario('br'); W.create(repo, { path: wt, newBranch: 'b1' });
  // checked out elsewhere
  assert.throws(() => W.create(repo, { path: path.join(par, 'dup'), branch: 'b1' }), /already (used|checked out)/);
  assert.throws(() => H.sh(repo, ['checkout', 'b1']), /already (used|checked out)/);
  // delete: git refuses the normal way...
  assert.throws(() => H.sh(repo, ['branch', '-D', 'b1']), /used by worktree/);
  // rename: git follows it
  H.sh(repo, ['branch', '-m', 'b1', 'b2']); assert.equal(W.inspect(repo, wt).branch, 'b2');
  // ...but update-ref -d deletes it silently: the worktree is left on an unborn branch with everything "staged"
  H.write(path.join(wt, 'n.txt'), 'n'); H.sh(wt, ['add', 'n.txt']); H.sh(wt, ['commit', '-q', '-m', 'work']); const tip = H.sh(wt, ['rev-parse', 'HEAD']).trim();
  H.sh(repo, ['update-ref', '-d', 'refs/heads/b2']);
  const bad = W.inspect(repo, wt); assert.ok(bad.risks.some((r) => r.kind === 'branch-missing'));
  assert.throws(() => W.remove(repo, wt), /refused/);
  const acts = W.recover(repo);
  assert.ok(acts.some((a) => a.kind === 'restored-deleted-branch' && a.at === tip), JSON.stringify(acts));
  assert.equal(H.sh(repo, ['rev-parse', 'b2']).trim(), tip);
  assert.equal(W.inspect(repo, wt).risks.length, 0);
  rec({ id: 'branch', situation: 'Branch deleted / renamed / checked out elsewhere', git: '`branch -D` and a second checkout are refused; rename is followed by every worktree; `update-ref -d` silently leaves an unborn branch with all files staged', paradox: 'create() surfaces git\'s refusal (never --force); remove() refuses branch-missing; recover() recreates the branch from the worktree HEAD reflog', pass: true });
});

test('locked worktree', () => {
  const { repo, wt } = scenario('lk'); W.create(repo, { path: wt, newBranch: 'lk' });
  H.sh(repo, ['worktree', 'lock', '--reason', 'on usb', wt]);
  assert.throws(() => H.sh(repo, ['worktree', 'remove', wt]), /locked/);
  fs.rmSync(wt, { recursive: true }); H.sh(repo, ['worktree', 'prune']); assert.ok(W.listWorktrees(repo).some((w) => w.path === wt), 'prune keeps locked entries');
  assert.throws(() => W.remove(repo, wt), /refused: locked/);
  assert.ok(W.recover(repo).some((a) => a.kind === 'locked-left-alone'));
  // and a locked, intact one
  const w2 = path.join(path.dirname(repo), 'wt2'); W.create(repo, { path: w2, newBranch: 'lk2' }); H.sh(repo, ['worktree', 'lock', w2]);
  assert.throws(() => W.remove(repo, w2), /locked/); assert.ok(exists(w2));
  rec({ id: 'locked', situation: 'Locked worktree (also with folder gone)', git: '`remove` refuses; `prune` keeps it; `remove -f -f` would delete it', paradox: 'remove() refuses (locked); recover() leaves it alone', pass: true });
});

test('stash survives removal (not a loss)', () => {
  const { repo, wt } = scenario('st'); W.create(repo, { path: wt, newBranch: 'st' });
  H.write(path.join(wt, 'a.txt'), 'stashed\n'); H.sh(wt, ['stash']);
  const i = W.inspect(repo, wt); assert.equal(i.stashes, 1); assert.equal(i.risks.length, 0);
  W.remove(repo, wt);
  assert.match(H.sh(repo, ['stash', 'list']), /WIP on st/);
  H.sh(repo, ['stash', 'apply']); assert.equal(fs.readFileSync(path.join(repo, 'a.txt'), 'utf8'), 'stashed\n');
  rec({ id: 'stash', situation: 'Stash made in the worktree', git: 'refs/stash is shared by all worktrees: it survives `worktree remove` and can be applied in the main checkout', paradox: 'reported as a note, not a block', pass: true });
});

// ---- removal that would lose work ----
const PIDS = []; // only processes this file started
process.on('exit', () => { for (const p of PIDS) try { process.kill(-p, 'SIGKILL'); } catch {} });
const cases = {
  uncommitted: { disable: ['uncommitted', 'git-own-check'], setup: ({ wt }) => H.write(path.join(wt, 'a.txt'), 'edited\n'), lost: ({ wt }) => !exists(wt), what: 'edited tracked file' },
  untracked: { disable: ['untracked', 'git-own-check'], setup: ({ wt }) => H.write(path.join(wt, 'new.txt'), 'new\n'), lost: ({ wt }) => !exists(wt), what: 'untracked file' },
  'ignored-changed': { disable: ['ignored-changed'], setup: ({ wt }) => { H.write(path.join(wt, '.env'), 'TOKEN=abc\n'); H.write(path.join(wt, 'secrets/key.pem'), 'k'); }, lost: ({ wt }) => !exists(wt), what: 'new .env and secrets/ (ignored)' },
  'unique-commits': { disable: ['unique-commits'], opts: { detach: true }, setup: ({ wt }) => { H.write(path.join(wt, 'x.txt'), 'x'); H.sh(wt, ['add', '.']); H.sh(wt, ['commit', '-q', '-m', 'only here']); },
    lost: ({ repo, st }) => H.sh(repo, ['for-each-ref', '--contains', st.sha]).trim() === '' &&
      !H.sh(repo, ['rev-list', '--all', '--reflog']).split('\n').includes(st.sha), what: 'commit on a detached HEAD' },
  'unique-commits-branch': { kind: 'unique-commits', disable: ['unique-commits'], opts: { deleteBranch: true }, setup: ({ wt }) => { H.write(path.join(wt, 'x.txt'), 'x'); H.sh(wt, ['add', '.']); H.sh(wt, ['commit', '-q', '-m', 'only on branch']); }, lost: ({ repo }) => spawnSync('git', ['rev-parse', '-q', '--verify', 'feat'], { cwd: repo }).status !== 0, what: 'commit on a branch that removal also deletes' },
  process: { disable: ['process'], setup: ({ wt, st }) => { const c = spawn('sleep', ['300'], { cwd: wt, stdio: 'ignore', detached: true }); c.unref(); st.pid = c.pid; PIDS.push(c.pid); st.child = c; return sleep(150); }, lost: ({ wt }) => !exists(wt), what: 'a running process whose cwd is inside' },
  locked: { disable: ['locked'], setup: ({ repo, wt }) => H.sh(repo, ['worktree', 'lock', wt]), lost: ({ wt }) => !exists(wt), what: 'locked worktree', gitForce: true },
};
for (const [name, c] of Object.entries(cases)) {
  test(`refuses: ${name}`, async () => {
    const kind = c.kind || name;
    const mk = async () => {
      const { repo, wt } = scenario('rm-' + name); const st = {};
      W.create(repo, c.opts && c.opts.detach ? { path: wt, commit: H.sh(repo, ['rev-parse', 'HEAD']).trim() } : { path: wt, newBranch: 'feat' });
      await c.setup({ repo, wt, st }); st.sha = H.sh(wt, ['rev-parse', 'HEAD']).trim();
      return { repo, wt, st };
    };
    const killChild = (st) => { if (st.pid) try { process.kill(-st.pid, 'SIGKILL'); } catch {} };
    try {
      // 1. what plain `git worktree remove` does
      { const s = await mk(); const r = gitOut(s.repo, ['worktree', 'remove', s.wt]);
        const gitDeleted = r.status === 0 && c.lost(s); var gitSays = r.status === 0 ? 'removes without complaint' : 'refuses: ' + r.stderr.trim().split('\n')[0].slice(0, 90); killChild(s.st); }
      // 2. the module refuses and loses nothing
      const s = await mk();
      assert.throws(() => W.remove(s.repo, s.wt, c.opts), (e) => e.refused && e.refused.some((r) => r.kind === kind), `module must refuse ${name}`);
      assert.ok(exists(s.wt), 'folder untouched');
      if (name === 'ignored-changed') assert.ok(exists(path.join(s.wt, '.env')));
      // 3. with that one check disabled, the same call loses the work (this is why the test fails when the check is removed)
      const t = await mk();
      let removed = true;
      try { W.remove(t.repo, t.wt, { ...(c.opts || {}), disabled: c.disable }); } catch (e) { removed = false; }
      assert.ok(removed && c.lost(t), `with ${c.disable} disabled, ${c.what} must actually be lost`);
      killChild(t.st); killChild(s.st);
      rec({ id: 'rm-' + name, situation: `Remove with ${c.what}`, git: gitSays, paradox: `refused (${kind}); with the check disabled the call deletes it`, pass: true });
    } finally { }
  });
}

test('clean worktree is removed (and its disposable folders with it)', () => {
  const { repo, wt } = scenario('clean'); H.write(path.join(repo, '.worktreeinclude'), '.env\nnode_modules/\n'); H.sh(repo, ['add', '-A']); H.sh(repo, ['commit', '-q', '-m', 'inc']);
  H.write(path.join(repo, '.env'), 'A=1\n'); H.write(path.join(repo, 'node_modules/x/i.js'), 'm');
  W.create(repo, { path: wt, newBranch: 'cl' });
  assert.ok(exists(path.join(wt, '.env')) && exists(path.join(wt, 'node_modules/x/i.js')));
  const i = W.inspect(repo, wt); assert.deepEqual(i.risks, [], JSON.stringify(i.risks)); // copied .env is identical to main's; node_modules is disposable
  W.remove(repo, wt, { deleteBranch: true });
  assert.ok(!exists(wt)); assert.equal(W.listWorktrees(repo).length, 1);
  assert.notEqual(gitOut(repo, ['rev-parse', '-q', '--verify', 'cl']).status, 0);
  // editing the copied .env makes the removal refuse
  W.create(repo, { path: wt, newBranch: 'cl2' }); H.write(path.join(wt, '.env'), 'A=2\n');
  assert.throws(() => W.remove(repo, wt), /ignored-changed/);
});

test('main checkout and unknown folders are never removed', () => {
  const { repo, par } = scenario('guard');
  assert.throws(() => W.remove(repo, repo), /main-worktree/);
  fs.mkdirSync(path.join(par, 'random')); assert.throws(() => W.remove(repo, path.join(par, 'random')), /not-registered/);
  assert.ok(exists(path.join(par, 'random')));
});
