'use strict';
// Reference module: Git worktree lifecycle for Paradox. Plain Node, no dependencies.
const { spawnSync, spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

// ---------- Git runner ----------
// Isolation: the user's global and system config are never read or written.
// GIT_OPTIONAL_LOCKS=0 keeps read commands from taking index.lock.
function gitEnv(extra) {
  return {
    ...process.env,
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_SYSTEM: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_TERMINAL_PROMPT: '0',
    GIT_OPTIONAL_LOCKS: '0',
    GIT_PAGER: 'cat',
    ...extra,
  };
}
// Options that stop the programs a repository's own config can name (see RESULTS.md).
const NEUTRAL = ['-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null'];

function git(cwd, args, o = {}) {
  const r = spawnSync('git', [...(o.neutral === false ? [] : NEUTRAL), ...args], {
    cwd, encoding: o.buffer ? 'buffer' : 'utf8', env: gitEnv(o.env), input: o.input, maxBuffer: 1 << 28,
  });
  if (r.status !== 0 && !o.allowFail) {
    const e = new Error(`git ${args.join(' ')} failed (${r.status}): ${String(r.stderr).trim()}`);
    e.stderr = String(r.stderr); e.status = r.status; throw e;
  }
  return o.full ? r : r.stdout;
}

// Filters are the one program source -c cannot switch off wholesale: neutralise each named one.
function filterOverrides(repo) {
  const r = git(repo, ['config', '-z', '--get-regexp', '^filter\\..*\\.(clean|smudge|process)$'], { allowFail: true, neutral: false, full: true });
  const names = new Set();
  for (const e of String(r.stdout).split('\0')) {
    const m = /^filter\.(.+)\.(clean|smudge|process)\n/.exec(e) || /^filter\.(.+)\.(clean|smudge|process) /.exec(e);
    if (m) names.add(m[1]);
  }
  const out = [];
  for (const n of names) out.push('-c', `filter.${n}.clean=cat`, '-c', `filter.${n}.smudge=cat`, '-c', `filter.${n}.process=`, '-c', `filter.${n}.required=false`);
  return out;
}
function safeGit(repo, args, o = {}) { // for commands that must not run repository programs
  return git(repo, [...filterOverrides(repo), ...args], o);
}

// ---------- helpers ----------
const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
function commonDir(repo) { return real(path.resolve(repo, git(repo, ['rev-parse', '--git-common-dir']).trim())); }
function mainWorktree(repo) { return path.dirname(commonDir(repo)); }

function listWorktrees(repo) {
  const out = git(repo, ['worktree', 'list', '--porcelain', '-z'], { allowFail: true });
  const items = []; let cur = null;
  for (const f of out.split('\0')) {
    if (f === '') { if (cur) items.push(cur); cur = null; continue; }
    const sp = f.indexOf(' '); const k = sp < 0 ? f : f.slice(0, sp); const v = sp < 0 ? true : f.slice(sp + 1);
    if (k === 'worktree') cur = { path: v };
    else if (cur) cur[k] = v;
  }
  if (cur) items.push(cur);
  return items;
}

function lsofCwds() { // pid -> cwd, for every process this user can see
  const r = spawnSync('lsof', ['-d', 'cwd', '-Fpcn'], { encoding: 'utf8', maxBuffer: 1 << 26 });
  const res = []; let pid = null, comm = null;
  for (const l of String(r.stdout).split('\n')) {
    if (l[0] === 'p') pid = +l.slice(1); else if (l[0] === 'c') comm = l.slice(1);
    else if (l[0] === 'n') res.push({ pid, comm, cwd: l.slice(1) });
  }
  return res;
}
function processesInside(dir) {
  const d = real(dir);
  return lsofCwds().filter((p) => p.pid !== process.pid && (p.cwd === d || p.cwd.startsWith(d + path.sep)));
}

// ---------- .worktreeinclude ----------
// Files that are BOTH matched by .worktreeinclude (gitignore syntax) AND ignored by Git. Never overwrites.
function includeFiles(repo) {
  const inc = path.join(repo, '.worktreeinclude');
  if (!fs.existsSync(inc)) return [];
  // 1. untracked files matched by the include patterns only (ignores .gitignore)
  const listed = git(repo, ['ls-files', '-o', '-z', '-i', `--exclude-from=${inc}`]).split('\0').filter(Boolean);
  if (!listed.length) return [];
  // 2. keep those Git itself ignores (check-ignore -z --stdin; runs no programs)
  const r = git(repo, ['check-ignore', '-z', '--stdin', '--no-index'], { input: listed.join('\0') + '\0', allowFail: true });
  return r.split('\0').filter(Boolean);
}
function copyIncluded(repo, dest, files) {
  let n = 0;
  for (const rel of files) {
    const s = path.join(repo, rel), d = path.join(dest, rel);
    const st = fs.lstatSync(s);
    if (!st.isFile()) continue; // symlinks and specials are skipped on purpose
    if (fs.existsSync(d)) continue;
    fs.mkdirSync(path.dirname(d), { recursive: true });
    fs.copyFileSync(s, d, fs.constants.COPYFILE_FICLONE); // clonefile on APFS, plain copy elsewhere
    n++;
  }
  return n;
}

// ---------- create ----------
// opts: { path, branch, newBranch, commit, base }. Exactly one of: existing `branch`, `newBranch` (+optional base), `commit`.
// A journal in the common dir tells recover() that the folder is ours and was never handed to an agent.
function journalDir(repo) { return path.join(commonDir(repo), 'paradox', 'creating'); }
function create(repo, o) {
  const wt = path.resolve(o.path);
  if (fs.existsSync(wt) && fs.readdirSync(wt).length) throw new Error(`refusing: ${wt} exists and is not empty`);
  const jd = journalDir(repo); fs.mkdirSync(jd, { recursive: true });
  const jf = path.join(jd, require('node:crypto').createHash('sha1').update(wt).digest('hex') + '.json');
  const baseSha = git(repo, ['rev-parse', '--verify', o.base || o.commit || o.branch || 'HEAD']).trim();
  fs.writeFileSync(jf, JSON.stringify({ path: wt, started: Date.now(), pid: process.pid, newBranch: o.newBranch || null, baseSha }));
  const args = ['worktree', 'add'];
  const extra = o.hostile ? filterOverrides(repo) : []; // untrusted repo: switch filters off during checkout
  if (o.newBranch) args.push('-b', o.newBranch, wt, o.base || 'HEAD');
  else if (o.branch) args.push(wt, o.branch);
  else if (o.commit) args.push('--detach', wt, o.commit);
  else throw new Error('need branch, newBranch or commit');
  const t0 = process.hrtime.bigint();
  retryOnLock(() => git(repo, [...extra, ...args]));
  const tAdd = Number(process.hrtime.bigint() - t0) / 1e6;
  const files = o.include === false ? [] : includeFiles(repo);
  const copied = copyIncluded(repo, wt, files);
  fs.unlinkSync(jf);
  return { path: wt, addMs: tAdd, totalMs: Number(process.hrtime.bigint() - t0) / 1e6, copied };
}
function retryOnLock(fn, tries = 20) {
  for (let i = 0; ; i++) {
    try { return fn(); } catch (e) {
      if (i >= tries || !/\.lock'?: File exists|Unable to create .*\.lock|could not lock/.test(e.stderr || '')) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20 + Math.random() * 60 * (i + 1));
    }
  }
}

// ---------- inspect ----------
function inspect(repo, wtPath, o = {}) {
  const wt = path.resolve(wtPath);
  const info = { path: wt, exists: fs.existsSync(wt), registered: false, locked: false, prunable: false, risks: [], notes: [] };
  const entry = listWorktrees(repo).find((w) => real(w.path) === real(wt) || w.path === wt);
  if (entry) {
    info.registered = true; info.branch = entry.branch ? entry.branch.replace('refs/heads/', '') : null;
    info.head = entry.HEAD; info.detached = !!entry.detached; info.locked = entry.locked !== undefined;
    info.lockReason = typeof entry.locked === 'string' ? entry.locked : null; info.prunable = entry.prunable !== undefined;
    info.isMain = real(entry.path) === real(mainWorktree(repo));
  }
  if (!info.registered) info.risks.push({ kind: 'not-registered', detail: 'Git does not know this folder' });
  if (info.isMain) info.risks.push({ kind: 'main-worktree', detail: 'this is the main checkout' });
  if (info.locked) info.risks.push({ kind: 'locked', detail: info.lockReason || 'locked' });
  if (!info.exists) { info.risks.push({ kind: 'missing-folder', detail: 'folder is gone; nothing left to remove but metadata' }); return info; }

  // Safe reads: separate index lock avoided, no filters, no fsmonitor, no hooks.
  const st = safeGit(wt, ['status', '--porcelain=v2', '-z', '--untracked-files=all', '--ignore-submodules=none'], { allowFail: true, full: true });
  if (st.status !== 0) info.risks.push({ kind: 'unreadable', detail: String(st.stderr).trim() });
  let tracked = 0, untracked = 0;
  for (const e of String(st.stdout).split('\0')) { if (e[0] === '1' || e[0] === '2' || e[0] === 'u') tracked++; else if (e[0] === '?') untracked++; }
  info.uncommitted = tracked; info.untracked = untracked;
  if (tracked) info.risks.push({ kind: 'uncommitted', detail: `${tracked} changed tracked file(s)` });
  if (untracked) info.risks.push({ kind: 'untracked', detail: `${untracked} untracked file(s)` });

  // Ignored files that exist only here or differ from the main checkout (e.g. a hand-edited .env). `disposable` paths are skipped.
  const disposable = o.disposable || ['node_modules', '.venv', 'dist', 'build', '.next', 'target', '__pycache__'];
  const ign = safeGit(wt, ['ls-files', '-o', '-i', '--exclude-standard', '-z', '--directory', ...disposable.flatMap((d) => ['--exclude', `!${d}`])], { allowFail: true });
  const ignored = [];
  const main = mainWorktree(repo);
  const walk = (rel) => {
    const abs = path.join(wt, rel); const s = fs.lstatSync(abs);
    if (s.isDirectory()) { for (const c of fs.readdirSync(abs)) walk(path.join(rel, c)); return; }
    if (s.isSymbolicLink()) return;
    const top = rel.split(path.sep)[0];
    if (disposable.includes(top) || rel.split(path.sep).some((p) => disposable.includes(p))) return;
    const m = path.join(main, rel);
    try { if (real(wt) !== real(main) && fs.existsSync(m) && fs.readFileSync(m).equals(fs.readFileSync(abs))) return; } catch {}
    ignored.push(rel);
  };
  for (const e of ign.split('\0').filter(Boolean)) { try { walk(e.replace(/\/$/, '')); } catch {} }
  info.ignoredChanged = ignored;
  if (ignored.length) info.risks.push({ kind: 'ignored-changed', detail: `${ignored.length} ignored file(s) not in the main checkout or different from it: ${ignored.slice(0, 5).join(', ')}` });

  // Commits that would have no ref left. Detached HEAD: always. Branch: only when the caller will delete it.
  const head = git(wt, ['rev-parse', '--verify', '-q', 'HEAD'], { allowFail: true }).trim();
  info.headSha = head;
  const orphan = (tip, excludeRef) => {
    const others = git(wt, ['for-each-ref', '--format=%(refname)', 'refs/heads', 'refs/remotes', 'refs/tags'], { allowFail: true }).split('\n').filter((r) => r && r !== excludeRef);
    const args = ['rev-list', '--count', tip, '--not', ...others];
    return +git(wt, args, { allowFail: true }).trim() || 0;
  };
  if (head && info.detached) { const n = orphan(head); info.uniqueCommits = n; if (n) info.risks.push({ kind: 'unique-commits', detail: `${n} commit(s) on a detached HEAD that no branch, tag or remote contains` }); }
  else if (head && info.branch && o.deleteBranch) { const n = orphan(head, `refs/heads/${info.branch}`); info.uniqueCommits = n; if (n) info.risks.push({ kind: 'unique-commits', detail: `${n} commit(s) only on branch ${info.branch}, which would be deleted` }); }
  else if (!head && info.branch) info.risks.push({ kind: 'branch-missing', detail: `branch ${info.branch} has no commit (deleted?)` });

  // Stashes live in the shared refs/stash: they survive removal. Reported, not blocking.
  const stashes = git(repo, ['stash', 'list'], { allowFail: true }).split('\n').filter(Boolean);
  info.stashes = stashes.length;
  if (stashes.length) info.notes.push(`${stashes.length} stash entr(y/ies) in the shared repository; they survive removal`);

  // A process whose working directory is inside the folder.
  const procs = processesInside(wt);
  info.processes = procs;
  if (procs.length) info.risks.push({ kind: 'process', detail: procs.map((p) => `${p.comm}(${p.pid})`).join(', ') });
  return info;
}

// ---------- remove ----------
// Every check can be named in `disabled` ONLY by the mutation tests (env WT_DISABLE_CHECK does the same).
function remove(repo, wtPath, o = {}) {
  const disabled = new Set([...(o.disabled || []), ...(process.env.WT_DISABLE_CHECK || '').split(',').filter(Boolean)]);
  const info = inspect(repo, wtPath, o);
  const blocking = info.risks.filter((r) => !disabled.has(r.kind));
  const tolerated = new Set(['missing-folder']);
  const hard = blocking.filter((r) => !tolerated.has(r.kind));
  if (hard.length) { const e = new Error('refused: ' + hard.map((r) => `${r.kind} (${r.detail})`).join('; ')); e.refused = hard; e.info = info; throw e; }
  if (!info.exists) { git(repo, ['worktree', 'prune']); return { removed: true, metadataOnly: true }; }
  // Never --force. Git itself re-checks tracked and untracked changes at this point.
  safeGit(repo, ['worktree', 'remove', ...(disabled.has('git-own-check') ? ['--force'] : []), ...(disabled.has('locked') ? ['--force', '--force'] : []), info.path]);
  if (o.deleteBranch && info.branch) git(repo, ['branch', disabled.has('unique-commits') ? '-D' : '-d', info.branch]);
  return { removed: true, info };
}

// ---------- recover ----------
// Returns a list of actions taken. Conservative: it never deletes a folder it did not create.
function recover(repo, o = {}) {
  const actions = []; const cd = commonDir(repo);
  // 1. creations that never finished (journal still present)
  const jd = journalDir(repo);
  if (fs.existsSync(jd)) for (const f of fs.readdirSync(jd)) {
    const j = JSON.parse(fs.readFileSync(path.join(jd, f), 'utf8'));
    let alive = false; try { process.kill(j.pid, 0); alive = j.pid !== process.pid; } catch {}
    if (alive && Date.now() - j.started < (o.staleMs ?? 5 * 60e3)) { actions.push({ kind: 'creation-in-progress', path: j.path }); continue; }
    if (processesInside(j.path).length) { actions.push({ kind: 'skipped-process-inside', path: j.path }); continue; }
    // Never handed to anyone (journal exists), so partial content is ours.
    const adm = adminDirFor(cd, j.path);
    if (adm) { try { fs.rmSync(path.join(adm, 'locked')); } catch {} }
    if (fs.existsSync(j.path)) fs.rmSync(j.path, { recursive: true, force: true });
    if (adm) fs.rmSync(adm, { recursive: true, force: true });
    git(repo, ['worktree', 'prune']);
    // The branch that this creation made is ours only while it still points at the commit it started from.
    if (j.newBranch && git(repo, ['rev-parse', '--verify', '-q', `refs/heads/${j.newBranch}`], { allowFail: true }).trim() === j.baseSha) git(repo, ['branch', '-D', j.newBranch]);
    fs.unlinkSync(path.join(jd, f)); actions.push({ kind: 'removed-partial-creation', path: j.path });
  }
  // 2. stale lock files (index.lock, config.lock, HEAD.lock, packed-refs.lock) with no git process around
  const staleMs = o.lockStaleMs ?? 10e3;
  const lockFiles = [];
  const scan = (d) => { for (const n of fs.existsSync(d) ? fs.readdirSync(d) : []) if (n.endsWith('.lock')) lockFiles.push(path.join(d, n)); };
  scan(cd); scan(path.join(cd, 'refs', 'heads')); const wd = path.join(cd, 'worktrees');
  if (fs.existsSync(wd)) for (const n of fs.readdirSync(wd)) scan(path.join(wd, n));
  if (lockFiles.length) {
    const gitProcs = lsofCwds().filter((p) => /^git/.test(p.comm));
    const roots = [real(mainWorktree(repo)), ...listWorktrees(repo).map((w) => w.path)].map(real);
    const busy = gitProcs.some((p) => roots.some((r) => p.cwd === r || p.cwd.startsWith(r + path.sep)));
    for (const lf of lockFiles) {
      const age = Date.now() - fs.statSync(lf).mtimeMs;
      if (busy || age < staleMs) { actions.push({ kind: 'lock-kept', path: lf, busy, ageMs: Math.round(age) }); continue; }
      fs.unlinkSync(lf); actions.push({ kind: 'removed-stale-lock', path: lf });
    }
  }
  // 3. registered worktrees whose folder moved or vanished, or whose link to the repository broke
  const hints = o.searchRoots || [];
  const found = []; // folders containing a .git file that points into this repository
  const wlist = listWorktrees(repo);
  for (const w of wlist) {
    if (w.prunable === undefined && fs.existsSync(w.path)) continue;
    if (w.locked !== undefined) { actions.push({ kind: 'locked-left-alone', path: w.path }); continue; }
    const adm = adminDirFor(cd, w.path);
    let moved = null;
    for (const root of hints) for (const n of fs.existsSync(root) ? fs.readdirSync(root) : []) {
      const p = path.join(root, n), gf = path.join(p, '.git');
      try { const c = fs.readFileSync(gf, 'utf8'); if (adm && c.trim() === `gitdir: ${adm}`) moved = p; } catch {}
    }
    if (moved) { git(repo, ['worktree', 'repair', moved]); actions.push({ kind: 'repaired-moved', from: w.path, to: moved }); continue; }
    // folder is gone. Uncommitted work is gone with it; the branch (if any) is intact. Re-create the checkout from it.
    if (w.branch && git(repo, ['rev-parse', '--verify', '-q', w.branch], { allowFail: true }).trim()) {
      git(repo, ['worktree', 'prune']);
      git(repo, ['worktree', 'add', w.path, w.branch.replace('refs/heads/', '')]);
      actions.push({ kind: 'recreated-from-branch', path: w.path, branch: w.branch, warning: 'uncommitted and ignored files were not recoverable' });
    } else {
      actions.push({ kind: 'missing-folder-left-registered', path: w.path, head: w.HEAD });
    }
  }
  // 4. main repository moved: linked worktrees still point at the old location
  const mainNow = real(mainWorktree(repo));
  for (const w of wlist) {
    if (real(w.path) === mainNow || !fs.existsSync(path.join(w.path, '.git'))) continue;
    const c = fs.readFileSync(path.join(w.path, '.git'), 'utf8').trim().replace(/^gitdir: /, '');
    if (!fs.existsSync(c)) { git(repo, ['worktree', 'repair', w.path]); actions.push({ kind: 'repaired-main-moved', path: w.path }); }
  }
  // 5. linked worktree whose branch ref was deleted: restore from the worktree's own HEAD reflog
  for (const w of listWorktrees(repo)) {
    if (!w.branch || w.HEAD === undefined || !/^0+$/.test(w.HEAD)) continue;
    const adm = adminDirFor(cd, w.path); const lg = adm && path.join(adm, 'logs', 'HEAD');
    if (lg && fs.existsSync(lg)) {
      const lines = fs.readFileSync(lg, 'utf8').trim().split('\n'); const last = lines[lines.length - 1].split(' ')[1];
      if (last && !/^0+$/.test(last)) { git(repo, ['branch', w.branch.replace('refs/heads/', ''), last]); actions.push({ kind: 'restored-deleted-branch', branch: w.branch, at: last }); }
    }
  }
  return actions;
}
function adminDirFor(cd, wtPath) {
  const wd = path.join(cd, 'worktrees');
  if (!fs.existsSync(wd)) return null;
  const want = path.join(wtPath, '.git');
  for (const n of fs.readdirSync(wd)) {
    try { const g = fs.readFileSync(path.join(wd, n, 'gitdir'), 'utf8').trim(); if (g === want || real(path.dirname(g)) === real(wtPath)) return path.join(wd, n); } catch {}
  }
  return null;
}

module.exports = { git, safeGit, NEUTRAL, gitEnv, filterOverrides, create, inspect, remove, recover, listWorktrees, includeFiles, processesInside, commonDir, mainWorktree, lsofCwds, real };
