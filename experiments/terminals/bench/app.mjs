// Starts the Electron app, steers it, and reads what macOS says about its processes.
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, openSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, '');
export const APP = join(ROOT, '.build/Experiment.app'), GEN = join(ROOT, 'bin/gen.mjs');
export const NODE = process.execPath;
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const median = (a) => quantile(a, .5);
export const quantile = (a, q) => { const s = a.toSorted((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * q))]; };
export const MB = 1024 * 1024;

const tmp = join(ROOT, '.build/tmp'); // everything stays in this folder. Socket paths must stay below 104 characters.
mkdirSync(tmp, { recursive: true });
export const scratch = mkdtempSync(join(tmp, 't-'));
export const newDir = (name) => mkdtempSync(join(scratch, name + '-'));
const log = openSync(join(scratch, 'electron.log'), 'a');

/** How each route starts the process that owns the terminals. */
export const owner = (name, dir, bundle = APP) => ({
  owner: name, dir,
  helperCommand: [join(bundle, 'Contents/MacOS/Electron')], helperEnv: { ELECTRON_RUN_AS_NODE: '1' },
  binary: join(ROOT, '.build/bin', name === 'rust+checkpoints' ? 'terminal-host-checkpoints' : 'terminal-host'),
  // The same helper as the main script of an Electron without a window. It needs no ELECTRON_RUN_AS_NODE.
  ...(name === 'helper in Electron' && { owner: 'helper', helperCommand: [join(bundle, 'Contents/MacOS/Electron'), `--user-data-dir=${join(dir, 'profile')}`], helperEnv: {} }),
});

export const started = new Set(); // every process started here, so that nothing is left behind
export async function launch(cfg = {}, { bundle = APP, root = ROOT } = {}) {
  const { ELECTRON_RUN_AS_NODE, ...env } = process.env;
  const child = spawn(join(bundle, 'Contents/MacOS/Electron'), [...(root ? [root] : []), '-ApplePersistenceIgnoreState', 'YES'], { stdio: ['ignore', log, log, 'ipc'],
    env: { ...env, EXPERIMENT: JSON.stringify({ userData: cfg.userData ?? newDir('profile'), ...cfg }) } });
  started.add(child.pid);
  const waiting = new Map(), errors = [];
  let next = 1, open;
  const isOpen = new Promise((r) => { open = r; }), exited = new Promise((r) => child.once('exit', (code, signal) => { r({ code, signal }); open('gone'); }));
  child.on('message', (m) => {
    if (m.event === 'open' || m.event === 'second') return open(m.event);
    if (m.event === 'console') return errors.push(m.text);
    const w = waiting.get(m.id);
    waiting.delete(m.id);
    if (m.error) w.reject(new Error(m.error)); else w.resolve(m.result);
  });
  exited.then(() => { for (const w of waiting.values()) w.reject(new Error('the app has ended')); });
  const call = (name, arg) => new Promise((resolve, reject) => { waiting.set(next, { resolve, reject }); child.send({ id: next++, name, arg }, (e) => e && reject(e)); });
  const app = { pid: child.pid, errors, exited, call,
    page: (js) => call('page', js), t: (f, ...args) => call('page', `t.${f}(${args.map((a) => JSON.stringify(a)).join()})`),
    close: async () => { if (child.connected) child.disconnect(); await exited; },
    kill: (signal = 'SIGKILL') => { child.kill(signal); return exited; } };
  app.state = await isOpen;
  if (app.state === 'open' && !cfg.empty) await app.t('ready').catch(async (e) => { await app.close(); throw e; });
  return app;
}

/** Physical footprint per process, and in total with shared memory counted once. */
export function footprint(pids) {
  const file = join(scratch, `footprint-${process.pid}-${Math.random().toString(36).slice(2)}.json`);
  execFileSync('footprint', ['-j', file, ...pids.flatMap((p) => ['-p', String(p)])], { stdio: 'ignore' });
  const d = JSON.parse(readFileSync(file));
  rmSync(file);
  return { total: d['total footprint'], by: new Map(d.processes.map((p) => [p.pid, p.footprint])) };
}
/** CPU seconds used so far, and resident memory, per process. */
export function usage(pids) {
  const out = execFileSync('ps', ['-o', 'pid=,rss=,time=', '-p', pids.join()], { encoding: 'utf8' });
  return new Map(out.trim().split('\n').map((l) => {
    const [pid, rss, time] = l.trim().split(/\s+/);
    return [+pid, { rss: rss * 1024, cpu: time.split(':').reduce((s, x) => s * 60 + +x, 0) }];
  }));
}
export const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

/** Whatever happens to the runner, nothing that it started may stay: detached owners would live on by design.
 *  Numbers are used again, so a process must also carry this folder, or this run's own folder, in its command. */
export function leftovers() {
  return execFileSync('ps', ['-Aww', '-o', 'pid=,command='], { encoding: 'utf8', maxBuffer: 1 << 28 }).split('\n').map((l) => l.trim())
    .filter((l) => l.includes(scratch) || (started.has(parseInt(l, 10)) && l.includes(ROOT + '/')))
    .map((l) => ({ pid: parseInt(l, 10), command: l.slice(l.indexOf(' ') + 1, 200) })).filter((p) => p.pid !== process.pid);
}
export function cleanUp() {
  const left = leftovers();
  for (const p of left) try { process.kill(p.pid, 'SIGKILL'); } catch { /* gone */ }
  rmSync(scratch, { recursive: true, force: true, maxRetries: 3 });
  return left;
}
process.on('exit', cleanUp);
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => process.exit(1));
