// npm run measure: everything, unattended. Raw JSON goes to results/. Repeats each measurement at least three times.
// QUICK=1 runs one repetition of the big cases (about a third of the time). LIVE_EXT=/path/to/live.ts picks the extension to test.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
process.chdir(here);
const QUICK = !!process.env.QUICK, FULL = !!process.env.FULL;
const SCRATCH = process.env.NOTES_EXP_SCRATCH || path.join(here, '.scratch');
const ENV = { ...process.env, NOTES_EXP_SCRATCH: SCRATCH };
const RES = path.join(here, 'results'); fs.mkdirSync(RES, { recursive: true }); fs.mkdirSync(path.join(RES, 'index'), { recursive: true });
const ELECTRON = path.join(here, 'node_modules/electron/dist/Electron.app/Contents/MacOS/Electron');
const children = new Set();
const cleanup = () => { for (const pid of children) { try { process.kill(pid, 'SIGTERM'); } catch {} } };
process.on('SIGINT', () => { cleanup(); process.exit(130); }); process.on('SIGTERM', () => { cleanup(); process.exit(143); });
const log = fs.createWriteStream(path.join(RES, 'log.txt'));
const say = (s) => { const l = `[${new Date().toISOString().slice(11, 19)}] ${s}`; console.log(l); log.write(l + '\n'); };
const run = (cmd, args, { env = ENV, timeout = 900000 } = {}) => new Promise((resolve) => {
  const p = spawn(cmd, args, { env, stdio: ['ignore', 'pipe', 'pipe'] }); children.add(p.pid);
  let out = '', err = ''; p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (err += d));
  const t = setTimeout(() => { err += '\n[timeout, killed pid ' + p.pid + ']'; try { process.kill(p.pid, 'SIGKILL'); } catch {} }, timeout);
  p.on('exit', (code) => { clearTimeout(t); children.delete(p.pid); resolve({ code, out, err }); });
});
const sh = (c) => { try { return spawnSync('/bin/sh', ['-c', c], { encoding: 'utf8' }).stdout.trim(); } catch { return ''; } };
const steps = []; const failures = [];
async function step(name, fn) { const t = Date.now(); say(`start ${name}  (load ${os.loadavg().map((x) => x.toFixed(1)).join(' ')})`); try { await fn(); } catch (e) { failures.push({ name, error: String(e) }); say(`FAILED ${name}: ${e}`); } steps.push({ name, seconds: Math.round((Date.now() - t) / 1000), load_at_start: os.loadavg()[0] }); say(`done  ${name} in ${Math.round((Date.now() - t) / 1000)} s`); }
async function node(script, args, outFile, { electronNode = false, timeout } = {}) {
  const env = electronNode ? { ...ENV, ELECTRON_RUN_AS_NODE: '1' } : ENV;
  const r = await run(electronNode ? ELECTRON : process.execPath, [script, ...args], { env, timeout });
  if (r.code !== 0) throw new Error(`${script} exit ${r.code}: ${(r.err || r.out).slice(-600)}`);
  return r;
}
const T0 = Date.now();
if (!fs.existsSync(ELECTRON)) { say('Electron binary missing, running its installer'); spawnSync(process.execPath, ['node_modules/electron/install.js'], { stdio: 'inherit' }); }
const live = process.env.LIVE_EXT ?? path.resolve(here, '../../prototype/src/markdown/live.ts');
const liveExists = live && fs.existsSync(live);
const hashDir = (f) => { const d = path.dirname(f); return fs.readdirSync(d).filter((x) => /\.(ts|css)$/.test(x) && !x.endsWith('.test.ts')).sort().map((x) => x + ':' + crypto.createHash('sha1').update(fs.readFileSync(path.join(d, x))).digest('hex').slice(0, 10) + ':' + fs.statSync(path.join(d, x)).mtime.toISOString().slice(11, 19)).join(' '); };
const meta = { started: new Date().toISOString(), quick: QUICK, full: FULL, node: process.version, machine: sh('sysctl -n machdep.cpu.brand_string'), cpus: os.cpus().length, memory_gb: Math.round(os.totalmem() / 2 ** 30), os: sh('sw_vers -productVersion'), load_start: os.loadavg(), power: sh("pmset -g batt | head -1"), low_power_mode: sh("pmset -g | grep -i lowpowermode"), free_memory_gb: +(os.freemem() / 2 ** 30).toFixed(1), live_extension: liveExists ? { path: live, files: hashDir(live) } : null };
fs.writeFileSync(path.join(RES, 'meta.json'), JSON.stringify(meta, null, 1));
say(`measure start  quick=${QUICK} full=${FULL}  scratch=${SCRATCH}  live extension: ${liveExists ? live : 'not found, plain CodeMirror only'}`);

// fixtures first, so generation does not count in any timing
await step('generate fixtures', async () => { await node('-e', ['import("./lib/gen.mjs").then(m=>{for(const n of [1000,10000,50000]) m.writeFixture(n,m.fixtureDir(n))})'], null); });

await step('A0 runtime probe (system node, Electron as node)', async () => {
  const a = await node('lib/probe-sqlite.mjs', [], null); const b = await node('lib/probe-sqlite.mjs', [], null, { electronNode: true });
  fs.writeFileSync(path.join(RES, 'probe-sqlite.json'), JSON.stringify({ system: JSON.parse(a.out), electron_as_node: JSON.parse(b.out) }, null, 1));
});
await step('A1 extraction: scanner against @lezer/markdown', async () => {
  await node('a/extract-bench.mjs', [path.join(RES, 'extract-node.json')], null, {});
  await node('a/extract-bench.mjs', [path.join(RES, 'extract-electron.json')], null, { electronNode: true });
});
const REPS = 3;
async function idx(n, variant, rep, extra = {}, electronNode = false) {
  const out = path.join(RES, 'index', `${electronNode ? 'electron-' : ''}${extra.inline ? 'inline-' : ''}${n}-${variant}-${rep}.json`);
  const cfg = { n, variant, out, queries: n >= 50000 ? 30 : n >= 10000 ? 60 : 60, ...extra };
  say(`  index n=${n} ${variant} rep=${rep}${electronNode ? ' (electron)' : ''}`);
  await node('a/index-bench.mjs', [JSON.stringify(cfg)], null, { electronNode });
}
const ALL6 = ['u61', 'u61_p23', 'u61cjk', 'u61cjk_p23', 'u61seg', 'trigram'];
await step('A2 index 1,000 notes, six tokenizer set-ups', async () => { for (const v of ALL6) for (let r = 0; r < REPS; r++) await idx(1000, v, r, { updates: r === 0 && ['u61cjk_p23', 'trigram'].includes(v), tokenizer: r === 0 }); });
await step('A3 index 1,000 notes on the main thread (control)', async () => { for (let r = 0; r < REPS; r++) await idx(1000, 'u61cjk_p23', r, { inline: true }); });
await step('A4 index 10,000 notes', async () => { for (const v of ['u61', 'u61cjk_p23', 'trigram']) for (let r = 0; r < (QUICK ? 1 : REPS); r++) await idx(10000, v, r, { updates: r === 0 && v !== 'u61', tokenizer: r === 0 }); if (!QUICK) { await idx(10000, 'u61seg', 0, { tokenizer: true }); await idx(10000, 'u61cjk', 0, { tokenizer: true }); } });
await step('A5 index 10,000 notes in Electron as node', async () => { for (let r = 0; r < (QUICK ? 1 : REPS); r++) await idx(10000, 'u61cjk_p23', r, { updates: r === 0 }, true); });
await step('A6 index 50,000 notes', async () => {
  const light = { classes: ['word1_prefix', 'words2', 'hot_prefix3', 'zh', 'arabic', 'infix_in_word'], queries: 30 };
  for (let r = 0; r < (QUICK ? 1 : REPS); r++) await idx(50000, 'u61cjk_p23', r, r === 0 ? { ...light, updates: true } : { ...light, queries: 5 });
  for (let r = 0; r < (QUICK ? 1 : FULL ? REPS : 1); r++) await idx(50000, 'trigram', r, r === 0 ? { ...light, updates: true } : { ...light, queries: 5 });
});

await step('B source preservation (CodeMirror 6, 1,000 files, three seeds)', async () => {
  for (const seed of [1, 2, 3]) { const r = await run(process.execPath, ['b/preserve.mjs', path.join(RES, `preserve-node-seed${seed}.json`)], { env: { ...ENV, SEED: String(seed) } }); if (r.code) throw new Error(r.err.slice(-500)); }
  const r = await run(ELECTRON, ['b/preserve.mjs', path.join(RES, 'preserve-electron-seed1.json')], { env: { ...ENV, ELECTRON_RUN_AS_NODE: '1', SEED: '1' } }); if (r.code) { fs.writeFileSync(path.join(RES, 'preserve-electron-seed1.json'), JSON.stringify({ error: r.err.slice(-400) })); say('  preserve under Electron-as-node failed: ' + r.err.slice(-200)); }
});
await step('C1 fs.watch against changes by other programs (10,000 notes)', async () => { await node('c/watch-bench.mjs', [path.join(RES, 'watch.json')], null, { timeout: 1200000 }); });
await step('C2 full rescan by size and mtime', async () => { await node('c/rescan-bench.mjs', [path.join(RES, 'rescan.json')], null, {}); });
await step('C3 safe save by rename against a second writer', async () => { await node('c/save-race.mjs', [path.join(RES, 'save-race.json')], null, {}); });

await step('D typing speed in an Electron window', async () => {
  const { build } = await import('./d/build.mjs');
  const info = await build(liveExists ? live : '');
  fs.writeFileSync(path.join(RES, 'typing-build.json'), JSON.stringify(info, null, 1));
  const cfg = { buildRoot: info.root, variants: info.variants, sizes: [2048, 102400, 1048576], reps: QUICK ? 1 : 3, opens: 5, keys: QUICK ? 60 : 100, completionKeys: 39, keyIntervalMs: 45, scrollSeconds: QUICK ? 2 : 3, calibrate: true, out: path.join(RES, 'typing.json') };
  const p = spawn(ELECTRON, ['d/electron-main.cjs'], { env: { ...ENV, D_CONFIG: JSON.stringify(cfg) }, stdio: ['ignore', 'pipe', 'pipe'] });
  children.add(p.pid); fs.writeFileSync(path.join(RES, 'typing-pid.txt'), String(p.pid)); say(`  Electron window process pid ${p.pid}`);
  let err = ''; p.stderr.on('data', (d) => (err += d));
  const code = await new Promise((res) => { const t = setTimeout(() => { try { process.kill(p.pid, 'SIGKILL'); } catch {} res('timeout'); }, 1500000); p.on('exit', (c) => { clearTimeout(t); res(c); }); });
  children.delete(p.pid);
  if (code !== 0 || !fs.existsSync(cfg.out)) throw new Error(`electron exit ${code}: ${err.slice(-400)}`);
});

meta.finished = new Date().toISOString(); meta.total_seconds = Math.round((Date.now() - T0) / 1000); meta.load_end = os.loadavg(); meta.steps = steps; meta.failures = failures;
fs.writeFileSync(path.join(RES, 'meta.json'), JSON.stringify(meta, null, 1));
await node('summarize.mjs', [], null).then((r) => say('summary written to results/summary.md')).catch((e) => say('summarize failed: ' + e));
say(`finished in ${meta.total_seconds} s with ${failures.length} failed step(s). No child process left: ${children.size === 0}`);
process.exit(failures.length ? 1 : 0);
