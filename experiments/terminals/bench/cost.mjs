// What N live terminals cost in memory and CPU, and which choices matter.
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { alive, APP, footprint, GEN, launch, MB, newDir, NODE, owner, ROOT, sleep, started, usage } from './app.mjs';
import { connectHelper } from '../lib/pty-client.mjs';

const BASE = { owner: 'helper', renderer: 'webgl', scrollback: 5000, n: 8, visible: Infinity };
/** One change at a time from the base. */
export const CONFIGS = {
  'window only': { n: 0, empty: true },
  ...Object.fromEntries([0, 1, 2, 4, 8, 16].map((n) => [`${n} terminals`, { n }])),
  '8, scrollback 1,000': { scrollback: 1000 },
  '8, scrollback 10,000': { scrollback: 10000 },
  '8, DOM renderer': { renderer: 'dom' },
  '8, 7 hidden but mounted': { visible: 1, away: 'hidden' },
  '8, 7 disposed': { visible: 1, away: 'disposed' },
  '8, four times the area': { cols: 200, rows: 60 },
  '8, helper optimized for size': { helperFlags: ['--optimize-for-size'] },
  '8, node-pty in the app': { owner: 'app' },
  '8, node-pty in the app, no copies': { owner: 'app', copy: false },
  '8, Rust host': { owner: 'rust+checkpoints' },
  // Chromium draws page content with the GPU by default. These two switches change that.
  '8, no GPU rasterization': { switches: [['disable-gpu-rasterization', '']] },
  '8, DOM renderer, no GPU rasterization': { renderer: 'dom', switches: [['disable-gpu-rasterization', '']] },
  '8, DOM renderer, no GPU at all': { renderer: 'dom', switches: [['disable-gpu', '']] },
};
const group = (m) => ({ Browser: 'main', Tab: 'page', GPU: 'gpu' }[m.type] ?? (m.name === 'terminal host' ? 'host' : 'network'));

export async function cost(name, place) {
  const c = { ...BASE, ...CONFIGS[name] }, own = owner(c.owner, newDir('run'));
  own.helperCommand.push(...c.helperFlags ?? []);
  const app = await launch({ ...own, place, empty: c.empty, switches: c.switches });
  const out = { name, config: c, memory: {}, cpu: {} };
  let ownerPid = null, ids = [], generators = [];
  if (!c.empty) {
    ownerPid = (await app.t('call', 'owner')).pid ?? null;
    if (ownerPid) started.add(ownerPid);
    const got = await Promise.all(Array.from({ length: c.n }, () => app.t('start', { file: NODE, args: [GEN], cwd: ROOT, renderer: c.renderer, cols: c.cols, rows: c.rows, scrollback: c.scrollback, copy: c.copy })));
    ids = got.map((x) => x.id); generators = got.map((x) => x.pid);
    for (const p of generators) started.add(p);
    if (c.away) for (const id of ids.slice(c.visible)) await app.t(c.away === 'hidden' ? 'hide' : 'dispose', id);
  }
  const processes = async () => [...(await app.call('metrics')).map((m) => ({ pid: m.pid, group: group(m), rss: m.rss })), ...(ownerPid ? [{ pid: ownerPid, group: 'owner' }] : [])];
  async function memory(label) {
    const list = await processes(), f = footprint(list.map((p) => p.pid)), u = usage(list.map((p) => p.pid)), r = { footprint: { total: f.total / MB }, rss: { total: 0 } };
    for (const p of list) {
      const rss = (p.rss ?? u.get(p.pid)?.rss ?? 0) / MB;
      r.footprint[p.group] = (r.footprint[p.group] ?? 0) + (f.by.get(p.pid) ?? 0) / MB;
      r.rss[p.group] = (r.rss[p.group] ?? 0) + rss; r.rss.total += rss;
    }
    out.memory[label] = r;
  }
  async function cpu(label, ms) { // percent of one core
    const list = await processes(), pids = list.map((p) => p.pid), a = usage([...pids, ...generators]), t0 = performance.now();
    await sleep(ms);
    const b = usage([...pids, ...generators]), s = (performance.now() - t0) / 1000, r = { total: 0 };
    for (const p of list) { const v = (b.get(p.pid).cpu - a.get(p.pid).cpu) / s * 100; r[p.group] = (r[p.group] ?? 0) + v; r.total += v; }
    r.generators = generators.reduce((n, p) => n + (b.get(p).cpu - a.get(p).cpu) / s * 100, 0); // not part of the total
    out.cpu[label] = r;
  }
  await sleep(2000);
  await cpu('idle', 10000);
  await memory('idle');
  if (c.n) {
    for (const id of ids) await app.t('type', id, '\x01'); // steady work, like an agent's
    await sleep(1000);
    await cpu('steady', 10000);
    await memory('steady');
    for (const id of ids) await app.t('type', id, '\x06');
    await sleep(300);
    const seen = c.away === 'disposed' ? ids.slice(0, c.visible) : ids;
    out.burst = await app.t('burst', seen, ids); // 100,000 lines in every terminal at once
    await sleep(5000);
    await memory('after burst');
    await app.t('gc');
    await sleep(500);
    await memory('after burst, collected');
    out.survivors = (await app.t('call', 'stopAll')).left.length;
  }
  out.errors = app.errors;
  await app.close();
  return out;
}

/** The detached helper with one terminal, in each program that could run it. */
export async function runtimes(runs = 3) {
  const electron = join(APP, 'Contents/MacOS/Electron'), out = {};
  for (let r = 0; r < runs; r++) for (const [name, command, env] of [['Electron as Node', [electron], { ELECTRON_RUN_AS_NODE: '1' }], ['Node', [NODE], {}],
    ['Electron without a window', [electron, `--user-data-dir=${newDir('profile')}`], {}]]) {
    const h = await connectHelper({ dir: newDir('run'), command, env, wait: 10000 });
    started.add(h.pid);
    const { pid } = await h.call('start', { file: NODE, args: [GEN], cwd: ROOT, cols: 100, rows: 30, scrollback: 5000 });
    started.add(pid);
    await sleep(3000);
    const children = execFileSync('ps', ['-Ao', 'pid=,ppid='], { encoding: 'utf8' }).trim().split('\n').map((l) => l.trim().split(/\s+/).map(Number)).filter(([p, pp]) => pp === h.pid && p !== pid);
    const pids = [h.pid, ...children.map(([p]) => p).filter(alive)], f = footprint(pids), u = usage(pids);
    (out[name] ??= []).push({ processes: pids.length, footprint: f.total / MB, rss: [...u.values()].reduce((n, x) => n + x.rss, 0) / MB });
    await h.call('stopAll'); h.close();
  }
  return out;
}
