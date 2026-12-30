'use strict';
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { spawnSync } = require('node:child_process');
const { gitEnv } = require('./worktrees.js');
const ROOT = process.env.WT_SCRATCH || '/private/tmp/paradox-experiments/exp-repos';
const base = path.join(ROOT, 'worktrees');
let counter = 0;
function tmpdir(name) { fs.mkdirSync(base, { recursive: true }); const d = path.join(base, `${name}-${process.pid}-${Date.now()}-${counter++}`); fs.mkdirSync(d, { recursive: true }); return fs.realpathSync(d); }
function sh(cwd, cmd, env) { const r = spawnSync('git', cmd, { cwd, encoding: 'utf8', env: gitEnv({ GIT_OPTIONAL_LOCKS: '1', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t', ...env }) }); if (r.status !== 0) throw new Error(`git ${cmd.join(' ')}: ${r.stderr}`); return r.stdout; }
// small repo: a.txt, src/b.txt, .gitignore ignoring .env, node_modules/, secrets/
function makeRepo(name = 'repo', files = {}) {
  const d = path.join(tmpdir(name), 'main'); fs.mkdirSync(d);
  sh(d, ['init', '-q', '-b', 'main']); sh(d, ['config', 'gc.auto', '0']); sh(d, ['config', 'maintenance.auto', 'false']);
  fs.writeFileSync(path.join(d, '.gitignore'), '.env\nnode_modules/\nsecrets/\n*.log\n');
  fs.writeFileSync(path.join(d, 'a.txt'), 'a\n'); fs.mkdirSync(path.join(d, 'src')); fs.writeFileSync(path.join(d, 'src/b.txt'), 'b\n');
  for (const [k, v] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(d, k)), { recursive: true }); fs.writeFileSync(path.join(d, k), v); }
  sh(d, ['add', '-A']); sh(d, ['commit', '-q', '-m', 'init']);
  return d;
}
function write(p, c) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, c); }
module.exports = { ROOT, tmpdir, sh, makeRepo, write };
// Large repo: n tracked files (~1.5 KB each, 100 per dir), optional ignored node_modules with nm files
function bigRepo(name, n, nm = 0) {
  const d = path.join(tmpdir(name), 'main'); fs.mkdirSync(d);
  sh(d, ['init', '-q', '-b', 'main']); sh(d, ['config', 'gc.auto', '0']); sh(d, ['config', 'maintenance.auto', 'false']);
  const body = 'x'.repeat(1400) + '\n';
  for (let i = 0; i < n; i++) { const p = path.join(d, 'd' + (i / 100 | 0), `f${i}.js`); if (i % 100 === 0) fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, `// ${i}\n` + body); }
  fs.writeFileSync(path.join(d, '.gitignore'), 'node_modules/\n.env\n'); fs.writeFileSync(path.join(d, '.worktreeinclude'), '.env\nnode_modules/\n');
  sh(d, ['add', '-A']); sh(d, ['commit', '-q', '-m', 'init']);
  fs.writeFileSync(path.join(d, '.env'), 'SECRET=1\n');
  for (let i = 0; i < nm; i++) { const p = path.join(d, 'node_modules', 'pkg' + (i / 50 | 0), `m${i}.js`); if (i % 50 === 0) fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, 'm'.repeat(2000)); }
  return d;
}
module.exports.bigRepo = bigRepo;
