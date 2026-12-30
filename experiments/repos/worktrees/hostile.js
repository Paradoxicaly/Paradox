'use strict';
// Builds one repository whose own config and attributes name programs, then asks which Git commands run them.
const fs = require('node:fs'), path = require('node:path');
const { spawnSync } = require('node:child_process');
const H = require('./helpers.js');
const W = require('./worktrees.js');

function build() {
  const root = H.tmpdir('hostile'); const mark = path.join(root, 'marks'); fs.mkdirSync(mark);
  const prog = (name) => { const p = path.join(root, `p-${name}.sh`); fs.writeFileSync(p, `#!/bin/sh\necho ran >> "${mark}/${name}"\ncat\n`, { mode: 0o755 }); return p; };
  const progNoCat = (name, out = '') => { const p = path.join(root, `p-${name}.sh`); fs.writeFileSync(p, `#!/bin/sh\necho ran >> "${mark}/${name}"\n${out}`, { mode: 0o755 }); return p; };
  const repo = path.join(root, 'repo'); fs.mkdirSync(repo);
  H.sh(repo, ['init', '-q', '-b', 'main']);
  const attrs = ['*.clean filter=fc', '*.smudge filter=fs', '*.proc filter=fp', '*.tc diff=tc', '*.dc diff=dc'];
  fs.writeFileSync(path.join(repo, '.gitattributes'), attrs.join('\n') + '\n');
  for (const e of ['clean', 'smudge', 'proc', 'tc', 'dc']) fs.writeFileSync(path.join(repo, `f.${e}`), 'one\n');
  fs.writeFileSync(path.join(repo, 'plain.txt'), 'p\n');
  // commit with a neutral config first, so the setup itself runs nothing
  H.sh(repo, ['add', '-A']); H.sh(repo, ['commit', '-q', '-m', 'init']);
  const cfg = (k, v) => H.sh(repo, ['config', k, v]);
  cfg('core.fsmonitor', prog('fsmonitor') + '');
  // fsmonitor hook protocol v2 wants a token and a list; "cat" form above only needs to run. Use a program that answers "all dirty".
  fs.writeFileSync(path.join(root, 'p-fsmonitor.sh'), `#!/bin/sh\necho ran >> "${mark}/fsmonitor"\nprintf 'token\\0/\\0'\n`, { mode: 0o755 });
  cfg('filter.fc.clean', prog('filter-clean')); cfg('filter.fs.smudge', prog('filter-smudge'));
  cfg('filter.fp.process', prog('filter-process')); cfg('filter.fp.clean', prog('filter-process-clean'));
  cfg('diff.tc.textconv', prog('textconv')); cfg('diff.dc.command', progNoCat('diff-driver'));
  cfg('diff.external', progNoCat('diff-external'));
  cfg('commit.gpgsign', 'true'); cfg('gpg.program', progNoCat('gpg'));
  const hooks = path.join(repo, '.git', 'hooks');
  for (const h of ['post-checkout', 'pre-commit', 'reference-transaction', 'post-index-change', 'post-commit']) fs.writeFileSync(path.join(hooks, h), `#!/bin/sh\necho ran >> "${mark}/hook-${h}"\nexit 0\n`, { mode: 0o755 });
  // dirty the tree so diffs have something to show
  for (const e of ['clean', 'smudge', 'proc', 'tc', 'dc']) fs.writeFileSync(path.join(repo, `f.${e}`), 'two\n');
  fs.writeFileSync(path.join(repo, 'new.clean'), 'new\n');
  return { root, mark, repo };
}

function marks(mark) { return fs.readdirSync(mark).sort(); }
function clearMarks(mark) { for (const f of fs.readdirSync(mark)) fs.unlinkSync(path.join(mark, f)); }

// Each case: how to run a command against the hostile repo under a given mitigation.
// `g(args, o)` runs git with the mitigation applied and returns once done.
function run(repo, mitig, args, extraEnv = {}, cwd = repo, input) {
  const base = ['-C', cwd];
  let pre = [];
  if (mitig === 'neutral') pre = [...W.NEUTRAL, ...W.filterOverrides(repo), '-c', 'commit.gpgsign=false'];
  if (mitig === 'neutral-partial') pre = [...W.NEUTRAL];
  const env = W.gitEnv({ GIT_OPTIONAL_LOCKS: '1', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t', ...extraEnv });
  return spawnSync('git', [...pre, ...args], { cwd, env, encoding: 'utf8', input });
}

// A separate Git directory that borrows objects and ignores the repository's config, hooks and attributes.
function makeSafeGitDir(repo, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const common = W.commonDir(repo);
  const run0 = (a) => spawnSync('git', ['init', '-q', '--bare', dir], { env: W.gitEnv(), encoding: 'utf8' });
  run0();
  fs.writeFileSync(path.join(dir, 'objects/info/alternates'), path.join(common, 'objects') + '\n');
  const head = spawnSync('git', ['-C', repo, 'rev-parse', 'HEAD'], { encoding: 'utf8', env: W.gitEnv() }).stdout.trim();
  fs.writeFileSync(path.join(dir, 'HEAD'), head + '\n'); // detached, data only
  fs.copyFileSync(path.join(common, 'index'), path.join(dir, 'index'));
  fs.mkdirSync(path.join(dir, 'info'), { recursive: true });
  try { fs.copyFileSync(path.join(common, 'info/exclude'), path.join(dir, 'info/exclude')); } catch {}
  return dir;
}
function safeRun(repo, safe, args, extraEnv = {}) {
  return spawnSync('git', ['--git-dir', safe, '--work-tree', repo, ...args], { cwd: repo, env: W.gitEnv({ GIT_INDEX_FILE: path.join(safe, 'index'), ...extraEnv }), encoding: 'utf8' });
}


const P = (m, ctx) => path.join(ctx.root, 'wt-' + m);
const CASES = [
  ['status --porcelain=v2', (m, c) => run(c.repo, m, ['status', '--porcelain=v2']), ['status', '--porcelain=v2']],
  ['diff --raw', (m, c) => run(c.repo, m, ['diff', '--raw']), ['diff', '--raw']],
  ['diff (patch)', (m, c) => run(c.repo, m, ['diff']), ['diff']],
  ['diff --no-ext-diff --no-textconv', (m, c) => run(c.repo, m, ['diff', '--no-ext-diff', '--no-textconv']), ['diff', '--no-ext-diff', '--no-textconv']],
  ['diff-files -p', (m, c) => run(c.repo, m, ['diff-files', '-p']), ['diff-files', '-p']],
  ['diff-index --raw HEAD', (m, c) => run(c.repo, m, ['diff-index', '--raw', 'HEAD']), ['diff-index', '--raw', 'HEAD']],
  ['ls-files -o -m', (m, c) => run(c.repo, m, ['ls-files', '-o', '-m', '--exclude-standard']), ['ls-files', '-o', '-m', '--exclude-standard']],
  ['log -1 -p', (m, c) => run(c.repo, m, ['log', '-1', '-p']), ['log', '-1', '-p']],
  ['log -1 -p --no-textconv --no-ext-diff', (m, c) => run(c.repo, m, ['log', '-1', '-p', '--no-textconv', '--no-ext-diff']), ['log', '-1', '-p', '--no-textconv', '--no-ext-diff']],
  ['snapshot: read-tree + add -A + write-tree (own index)', (m, c) => { const ix = path.join(c.root, 'i-' + m); run(c.repo, m, ['read-tree', 'HEAD'], { GIT_INDEX_FILE: ix }); run(c.repo, m, ['add', '-A'], { GIT_INDEX_FILE: ix }); return run(c.repo, m, ['write-tree'], { GIT_INDEX_FILE: ix }); }, 'snapshot'],
  ['update-ref', (m, c) => run(c.repo, m, ['update-ref', 'refs/probe/x', 'HEAD']), null],
  ['commit -m (hooks, gpg)', (m, c) => { run(c.repo, m, ['add', '-A']); return run(c.repo, m, ['commit', '-q', '-m', 'x']); }, null],
  ['worktree add -b', (m, c) => run(c.repo, m, ['worktree', 'add', '-b', 'wb-' + m, P(m, c)]), null],
  ['worktree list / rev-parse HEAD', (m, c) => { run(c.repo, m, ['worktree', 'list']); return run(c.repo, m, ['rev-parse', 'HEAD']); }, null],
];
// Returns [{command, none, partial, neutral, safeGitDir}] with the programs each one ran.
function matrix() {
  const rows = [];
  for (const [name, fn, safeArgs] of CASES) {
    const row = { command: name };
    for (const [key, m] of [['none', 'none'], ['hooksPath+fsmonitor off', 'neutral-partial'], ['+ filters off, no gpg', 'neutral']]) {
      const c = build(); const r = fn(m, c); row[key] = marks(c.mark); row[key + ' exit'] = r.status;
    }
    if (safeArgs) {
      const c = build(); const safe = path.join(c.root, 'safe'); makeSafeGitDir(c.repo, safe);
      const r = safeArgs === 'snapshot' ? (safeRun(c.repo, safe, ['add', '-A']), safeRun(c.repo, safe, ['write-tree'])) : safeRun(c.repo, safe, safeArgs);
      row['separate git dir'] = marks(c.mark); row['separate git dir exit'] = r.status;
    } else row['separate git dir'] = null;
    rows.push(row);
  }
  return rows;
}
module.exports = { matrix, build, marks, clearMarks, run, makeSafeGitDir, safeRun };
