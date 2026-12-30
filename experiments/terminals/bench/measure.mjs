// npm run measure                         everything, unattended, about 20 minutes
// npm run measure -- --only=persist       one part: snapshots, render, cost or persist
// npm run measure -- --parallel=1         one app at a time in the cost part, for the cleanest CPU numbers
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { cpus, loadavg, totalmem } from 'node:os';
import { join } from 'node:path';
import './setup.mjs';
import { cleanUp, launch, leftovers, ROOT, sleep } from './app.mjs';
import { CONFIGS, cost, runtimes } from './cost.mjs';
import * as persist from './persist.mjs';
import * as render from './render.mjs';
import { report } from './report.mjs';
import { snapshots, splitCharacters } from './snapshots.mjs';

const option = (name, fallback) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1] ?? fallback;
const only = option('only', 'snapshots,render,cost,persist').split(','), parallel = Number(option('parallel', Math.max(1, Math.min(4, Math.floor(cpus().length / 3)))));
const REPEAT = Number(option('repeat', 3)), KILLS = Number(option('kills', 20)), start = performance.now();
const hasRust = existsSync(join(ROOT, '.build/bin/terminal-host-checkpoints'));
const say = (s) => console.log(`[${String(Math.round((performance.now() - start) / 1000)).padStart(4)} s] ${s}`);
const sh = (cmd, args) => { try { return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };

mkdirSync(join(ROOT, 'results'), { recursive: true });
const machine = {
  model: sh('sysctl', ['-n', 'hw.model']), chip: cpus()[0].model, cores: cpus().length, memoryGB: totalmem() / 2 ** 30, macOS: `${sh('sw_vers', ['-productVersion'])} (${sh('sw_vers', ['-buildVersion'])})`,
  power: sh('pmset', ['-g', 'batt']).split('\n')[0].match(/'(.+)'/)?.[1], lowPowerMode: / lowpowermode\s+1/.test(sh('pmset', ['-g'])), node: process.version, rust: sh('rustc', ['--version']) || null,
  electron: readFileSync(join(ROOT, 'node_modules/electron/dist/version'), 'utf8').trim(), packages: Object.fromEntries(['@xterm/xterm', '@xterm/addon-webgl', 'node-pty'].map((p) => [p, JSON.parse(readFileSync(join(ROOT, 'node_modules', p, 'package.json'))).version])),
};
{ const a = await launch({ empty: true }); machine.display = await a.call('display'); await a.close(); }

async function part(name, f) {
  if (!only.includes(name)) return;
  say(`${name} …`);
  const loadBefore = loadavg()[0], began = new Date().toISOString(), result = await f();
  writeFileSync(join(ROOT, 'results', `${name}.json`), JSON.stringify({ began, machine, load: { before: loadBefore, after: loadavg()[0] }, ...result }, (k, v) => (typeof v === 'number' && !Number.isInteger(v) ? Number(v.toPrecision(5)) : v), 1));
}
const failures = [], attempt = async (label, f) => { // one failed test must not hide the others
  try { const r = await f(); say(`  ${label}`); return r; } catch (e) { failures.push(label); say(`  ${label} FAILED: ${e.message.split('\n')[0]}`); return { failed: String(e.message) }; }
};
const inTurn = async (jobs) => { const out = []; for (const [label, f] of jobs) out.push(await attempt(label, f)); return out; };

await part('snapshots', async () => ({ ours: await snapshots('ours', 100), addon: await snapshots('addon', 10), splitCharacters: await splitCharacters() }));

await part('render', async () => ({ // alone, because these are latencies
  parse: await attempt('parse', () => render.parse(REPEAT)),
  latency: await inTurn([['helper', 'webgl', true], ['app', 'webgl', false], ...(hasRust ? [['rust+checkpoints', 'webgl', false]] : []), ['helper', 'dom', true]]
    .map(([o, r, frames]) => [`latency ${o} ${r}`, () => render.latency(o, r, REPEAT, frames)])),
  contexts: await inTurn([null, 32].map((l) => [`WebGL contexts, limit ${l ?? 'default'}`, () => render.contexts(20, l)])),
  restore: await attempt('restore', () => render.restore(5)),
  features: await inTurn(['webgl', 'dom'].map((r) => [`features ${r}`, () => render.features(r)])),
}));

await part('cost', async () => { // several apps at once, never the same configuration, in a different order each time
  const jobs = [], runs = [];
  for (let r = 0; r < REPEAT; r++) jobs.push(...Object.keys(CONFIGS).filter((n) => hasRust || !n.includes('Rust')).map((name) => ({ name, r, order: r + Math.random() })));
  jobs.sort((a, b) => a.order - b.order);
  await Promise.all(Array.from({ length: parallel }, async (_, place) => {
    await sleep(place * 1500);
    for (let j; (j = jobs.shift());) runs.push(await attempt(`${j.name} (${j.r + 1})`, () => cost(j.name, place)));
  }));
  return { parallel, runs: runs.filter((r) => !r.failed), runtimes: await attempt('programs that can run the helper', () => runtimes(REPEAT)) };
});

await part('persist', async () => { // right or wrong matters here, not speed, so these run side by side
  const owners = ['helper', ...(hasRust ? ['rust+checkpoints', 'rust'] : [])], two = owners.slice(0, 2);
  const again = (f) => Array.from({ length: REPEAT }, (_, i) => two.map((o) => f(o, i))).flat();
  const [kills, race, twoCopies, rest] = await Promise.all([
    Promise.all([...owners.map((o) => [o, KILLS, 4]), ['helper in Electron', Math.ceil(KILLS / 4), 1]].map(([o, sigkills, quits], i) => attempt(`${sigkills} kills and ${quits} quits, ${o}`, () => persist.kills(o, 1000 * (i + 1), { sigkills, quits })))),
    inTurn(two.map((o) => [`100 pairs of clients, ${o}`, () => persist.copiesRace(o === 'helper' ? o : 'rust', 100)])),
    inTurn(two.map((o) => [`two copies of the app, ${o}`, () => persist.twoCopies(o, 5)])),
    (async () => ({
      replacedBuild: await inTurn(again((o, i) => [`replaced build ${i + 1}, ${o}`, () => persist.replacedBuild(o, 70 + i)])),
      stop: await inTurn(again((o, i) => [`stop ${i + 1}, ${o}`, async () => [await persist.stopEverything(o === 'helper' ? o : 'rust', 'close'), await persist.stopEverything(o === 'helper' ? o : 'rust', 'stop all')]])),
      orphans: hasRust ? await attempt('orphans', persist.orphans) : null,
    }))(),
  ]);
  return { kills, race, twoCopies, ...rest };
});

const text = report(join(ROOT, 'results'));
writeFileSync(join(ROOT, 'results/tables.txt'), text);
console.log('\n' + text);
await sleep(3000); // owners end by themselves two seconds after their last terminal
const left = leftovers();
say(left.length ? `Still running, now stopped: ${left.map((p) => `${p.pid} ${p.command}`).join('; ')}` : 'No process is left.');
say(failures.length ? `Failed: ${failures.join(', ')}` : 'Done. Raw numbers are in results/.');
cleanUp();
process.exit(failures.length || left.length ? 1 : 0);
