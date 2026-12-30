'use strict';
const { spawnSync } = require('node:child_process');
const fs = require('node:fs'), path = require('node:path');
const SCRATCH = process.env.EXP_SCRATCH || '/private/tmp/paradox-experiments/exp-repos';
// Isolation: never read the user's git config; no pager, no prompts.
const gitEnv = (extra) => ({ ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0', GIT_PAGER: 'cat', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t', ...extra });
function git(cwd, args, o = {}) {
  const r = spawnSync('git', args, { cwd, env: gitEnv(o.env), encoding: o.buffer ? 'buffer' : 'utf8', maxBuffer: 1 << 30, input: o.input });
  if (r.status !== 0 && !o.allowFail) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}
const stats = (a) => { const s = [...a].sort((x, y) => x - y); const r = (p) => s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)]; return { n: s.length, median: +r(0.5).toFixed(2), p95: +r(0.95).toFixed(2), min: +s[0].toFixed(2), max: +s[s.length - 1].toFixed(2), raw: a.map((x) => +x.toFixed(2)) }; };
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function codeLine(r, i, tag = '') {
  const k = r() * 1e4 | 0, ind = '  '.repeat(r() * 3 | 0);
  switch (r() * 6 | 0) {
    case 0: return `${ind}function handle${k}(a, b) { return a + b * ${k}; }${tag}`;
    case 1: return `${ind}const value${k} = compute(${i}, "name-${k}") ?? ${k};${tag}`;
    case 2: return `${ind}if (state.items[${k % 50}] === undefined) { throw new Error("missing ${k}"); }${tag}`;
    case 3: return `${ind}// TODO(${k}): revisit this branch once ${i} is merged${tag}`;
    case 4: return `${ind}export const config${k} = { enabled: ${k % 2 === 0}, retries: ${k % 7}, label: 'cfg-${i}' };${tag}`;
    default: return `${ind}items.push({ id: ${k}, name: "item-${i}", tags: ["a", "b", "c${k % 9}"] });${tag}`;
  }
}
function makeFile(r, n) { const L = []; for (let i = 0; i < n; i++) L.push(codeLine(r, i)); return L; }
// Scattered edits: returns a new array. density = fraction of lines touched, in hunks of 1-4 lines.
function scatter(r, lines, density) {
  const out = []; const touch = Math.max(1, Math.round(lines.length * density)); const starts = new Set();
  for (let t = 0; t < touch; t += 2) starts.add(r() * lines.length | 0);
  for (let i = 0; i < lines.length; i++) {
    if (!starts.has(i)) { out.push(lines[i]); continue; }
    const k = r() * 3 | 0;
    if (k === 0) out.push(lines[i] + ' // edited');
    else if (k === 1) { out.push(lines[i]); out.push(codeLine(r, i, ' // added')); out.push(codeLine(r, i, ' // added')); }
    // k === 2: deleted
  }
  return out;
}
module.exports = { SCRATCH, git, gitEnv, stats, rng, codeLine, makeFile, scatter };
