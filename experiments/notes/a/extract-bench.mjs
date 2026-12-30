// Scanner vs @lezer/markdown: accuracy (generated truth + hand-written cases) and speed.
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { scan, lezerExtract, lezerParseOnly } from '../lib/extract.mjs';
import { CASES } from '../lib/cases.mjs';
import { writeFixture, fixtureDir } from '../lib/gen.mjs';

const REPS = +process.env.REPS || 3;
const N = +process.env.EX_N || 10000;
const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
const approxP95 = (a) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * 0.95))];
const KINDS = { w: 'wiki', m: 'md', t: 'tag', h: 'heading', a: 'alias' };

// --- accuracy on generated notes (1,000, with truth by construction) ---
const dir1k = fixtureDir(1000);
writeFixture(1000, dir1k);
const truth = JSON.parse(fs.readFileSync(path.join(dir1k, '.truth.json'), 'utf8'));
const tally = () => Object.fromEntries(Object.values(KINDS).map((k) => [k, { tp: 0, fp: 0, fn: 0 }]));
const acc = { scanner: tally(), lezer: tally() };
const wrong = { scanner: [], lezer: [] };
function expectedFromTruth(t) {
  const s = new Set();
  t.truth.links.forEach((l) => s.add(l.startsWith('m:') ? l : l));
  t.truth.tags.forEach((x) => s.add('t:' + x));
  t.truth.headings.forEach((h) => s.add('h:' + h));
  t.truth.aliases.forEach((a) => s.add('a:' + a));
  return s;
}
function compare(name, got, want, T, label) {
  for (const x of got) { const k = KINDS[x[0]]; if (want.has(x)) T[k].tp++; else { T[k].fp++; if (wrong[name].length < 400) wrong[name].push(`${label} +${x}`); } }
  for (const x of want) if (!got.has(x)) { T[KINDS[x[0]]].fn++; if (wrong[name].length < 400) wrong[name].push(`${label} -${x}`); }
}
for (const t of truth) {
  const text = fs.readFileSync(path.join(dir1k, t.path), 'utf8');
  const want = expectedFromTruth(t);
  compare('scanner', scan(text), want, acc.scanner, t.path);
  compare('lezer', lezerExtract(text), want, acc.lezer, t.path);
}
const pr = (T) => Object.fromEntries(Object.entries(T).map(([k, v]) => [k, { ...v, precision: +(v.tp / (v.tp + v.fp || 1)).toFixed(4), recall: +(v.tp / (v.tp + v.fn || 1)).toFixed(4) }]));

// --- hand-written cases ---
const cases = [];
for (const [name, text, want] of CASES) {
  const W = new Set(want);
  const r = { name };
  for (const [nm, fn] of [['scanner', scan], ['lezer', lezerExtract]]) {
    const got = fn(text);
    const missing = [...W].filter((x) => !got.has(x));
    const extra = [...got].filter((x) => !W.has(x));
    r[nm] = missing.length || extra.length ? { ok: false, missing, extra } : { ok: true };
  }
  cases.push(r);
}

// --- speed: N notes read once into memory, then each method over all notes, REPS times ---
const dirN = fixtureDir(N);
const info = writeFixture(N, dirN);
const texts = [];
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith('.md')) texts.push(fs.readFileSync(p, 'utf8')); } })(dirN);
const speed = {};
for (const [name, fn] of [['scanner', scan], ['lezer_parse_only', lezerParseOnly], ['lezer_extract', lezerExtract]]) {
  for (let i = 0; i < 200; i++) fn(texts[i]); // warm up
  const runs = [], per = [];
  for (let r = 0; r < REPS; r++) {
    const t0 = performance.now();
    for (const t of texts) fn(t);
    runs.push(performance.now() - t0);
  }
  // per-note latency distribution (one pass)
  for (const t of texts.slice(0, 3000)) { const a = performance.now(); fn(t); per.push((performance.now() - a) * 1000); }
  speed[name] = { notes: texts.length, total_ms_runs: runs.map((x) => +x.toFixed(0)), total_ms_median: +median(runs).toFixed(0), per_note_us_p50: +median(per).toFixed(0), per_note_us_p95: +approxP95(per).toFixed(0) };
}
// a single 1 MB note (stress for per-keystroke or per-save work)
const big = texts.slice(0, 500).join('\n\n');
speed.one_note_1MB = {};
for (const [name, fn] of [['scanner', scan], ['lezer_extract', lezerExtract]]) {
  const r = []; for (let i = 0; i < REPS; i++) { const a = performance.now(); fn(big); r.push(performance.now() - a); }
  speed.one_note_1MB[name] = { bytes: big.length, ms_median: +median(r).toFixed(1) };
}
const out = { runtime: { node: process.versions.node, electron: process.versions.electron ?? null }, fixture: info, accuracy_generated_1000: { scanner: pr(acc.scanner), lezer: pr(acc.lezer), sample_errors: { scanner: wrong.scanner.slice(0, 15), lezer: wrong.lezer.slice(0, 15) } }, cases, cases_summary: { total: cases.length, scanner_ok: cases.filter((c) => c.scanner.ok).length, lezer_ok: cases.filter((c) => c.lezer.ok).length }, speed };
const file = process.argv[2];
if (file) fs.writeFileSync(file, JSON.stringify(out, null, 1)); else console.log(JSON.stringify(out, null, 1));
