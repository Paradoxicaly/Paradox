'use strict';
// Mutation proof: switch one removal check off (via WT_DISABLE_CHECK) and the matching test must FAIL.
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const checks = [
  ['uncommitted', 'uncommitted,git-own-check'], ['untracked', 'untracked,git-own-check'], ['ignored-changed', 'ignored-changed'],
  ['unique-commits', 'unique-commits'], ['unique-commits-branch', 'unique-commits'], ['process', 'process'], ['locked', 'locked'],
];
function run(name, env) {
  const r = spawnSync(process.execPath, ['--test', '--test-name-pattern', `^refuses: ${name}$`, path.join(__dirname, 'test/lifecycle.test.js')], { env: { ...process.env, ...env }, encoding: 'utf8' });
  return r.status;
}
function mutate() {
  const out = [];
  out.push({ check: '(control: nothing disabled)', exit: run('uncommitted', {}), expected: 'pass (0)' });
  for (const [name, dis] of checks) { const exit = run(name, { WT_DISABLE_CHECK: dis }); out.push({ check: name, disabled: dis, exit, testFailsWithoutCheck: exit !== 0 }); }
  return out;
}
module.exports = { mutate };
if (require.main === module) console.log(JSON.stringify(mutate(), null, 1));
