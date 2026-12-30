'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const H = require('../helpers.js'), W = require('../worktrees.js'), X = require('../hostile.js'), { rec } = require('./helpers2.js');

test('hostile repository: which commands run which program, and what stops it', () => {
  const m = X.matrix(); fs.mkdirSync(path.join(__dirname, '../results'), { recursive: true });
  fs.writeFileSync(path.join(__dirname, '../results/hostile-matrix.json'), JSON.stringify(m, null, 1));
  const row = (n) => m.find((r) => r.command === n);
  const N = '+ filters off, no gpg', P = 'hooksPath+fsmonitor off';
  // unmitigated: the claims in TECH_STACK hold
  assert.ok(row('status --porcelain=v2').none.includes('fsmonitor'));
  assert.ok(row('status --porcelain=v2').none.includes('filter-clean'));
  assert.ok(row('worktree add -b').none.includes('hook-post-checkout') && row('worktree add -b').none.includes('filter-smudge'));
  // fsmonitor=false alone leaves filters running (matches the probe in TECH_STACK)
  assert.ok(row('status --porcelain=v2')[P].includes('filter-clean'));
  assert.ok(!row('status --porcelain=v2')[P].includes('fsmonitor'));
  // full neutralisation: nothing ever runs, for every command except the diff flavours that need a flag
  for (const r of m) {
    if (r.command === 'diff (patch)' || r.command === 'log -1 -p') continue;
    assert.deepEqual(r[N], [], `${r.command} still ran ${r[N]}`);
    if (r['separate git dir']) assert.deepEqual(r['separate git dir'], [], `${r.command} in separate git dir ran ${r['separate git dir']}`);
  }
  assert.ok(row('diff (patch)')[N].length > 0 && row('log -1 -p')[N].includes('textconv'), 'diff and log need --no-ext-diff --no-textconv');
  assert.deepEqual(row('diff --no-ext-diff --no-textconv')[N], []);
  rec({ id: 'hostile', situation: 'Hostile repository (hooks, fsmonitor, filters, textconv, external diff, gpg)', git: 'see hostile-matrix.json', paradox: 'neutral flags + per-filter overrides, or a separate git dir for reads', pass: true });
});

test('create(hostile) and inspect/remove run no repository program; plain create does', () => {
  const run = (hostile) => {
    const c = X.build(); H.sh(c.repo, ['reset', '-q', '--hard']); H.sh(c.repo, ['clean', '-fdq']); X.clearMarks(c.mark);
    const wt = path.join(c.root, 'w'); W.create(c.repo, { path: wt, newBranch: 'h', hostile, include: false });
    const afterCreate = X.marks(c.mark);
    X.clearMarks(c.mark); W.inspect(c.repo, wt); const afterInspect = X.marks(c.mark);
    fs.writeFileSync(path.join(wt, 'new.txt'), 'n'); try { W.remove(c.repo, wt); } catch {} X.clearMarks(c.mark);
    fs.unlinkSync(path.join(wt, 'new.txt')); W.remove(c.repo, wt); const afterRemove = X.marks(c.mark);
    return { afterCreate, afterInspect, afterRemove };
  };
  const plain = run(false), safe = run(true);
  assert.ok(plain.afterCreate.some((x) => x.startsWith('filter') || x.startsWith('hook')), 'plain git would run something: ' + plain.afterCreate);
  assert.deepEqual(safe, { afterCreate: [], afterInspect: [], afterRemove: [] });
  assert.ok(W.NEUTRAL.includes('core.hooksPath=/dev/null'));
});
