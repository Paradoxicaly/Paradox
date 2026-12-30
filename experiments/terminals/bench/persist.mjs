// Can a terminal outlive the app and come back with exactly the right screen?
import { execFileSync, spawn } from 'node:child_process';
import { cpSync, existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { connectHelper } from '../lib/pty-client.mjs';
import { connectRust } from '../lib/rust-client.mjs';
import { alive, APP, GEN, launch, newDir, NODE, owner, quantile, ROOT, scratch, sleep, started } from './app.mjs';
import { differences, Reference } from './reference.mjs';

const SIZE = { cols: 100, rows: 30, scrollback: 1000 };
const until = async (f, ms = 5000) => { for (const end = Date.now() + ms; Date.now() < end;) { if (await f()) return true; await sleep(20); } return false; };
const readJson = async (file) => { await until(() => existsSync(file) && readFileSync(file).length > 0); return JSON.parse(readFileSync(file)); };

/** Kills the app again and again while four programs print, and compares every restored screen with the reference.
 *  The four programs live through all of it, so a screen that is wrong once usually stays wrong. */
export async function kills(which, seedBase, { sigkills = 20, quits = 4 } = {}) {
  const dir = newDir('run'), cfg = { ...owner(which, dir), userData: newDir('profile'), single: true, hash: true, small: true };
  const out = { owner: which, rounds: [], pidChanged: 0, electronLeft: 0, examples: [] };
  let app = await launch(cfg);
  const ownerPid = (await app.t('call', 'owner')).pid, sessions = [];
  started.add(ownerPid);
  for (const [i, kind] of ['wild', 'wild', 'app', 'fullscreen'].entries()) {
    const seed = seedBase + i, file = join(dir, `count-${seed}.json`);
    const { id, pid } = await app.t('start', { file: NODE, args: [GEN, 'numbered', String(seed), file, kind], cwd: ROOT, ...SIZE });
    sessions.push({ id, pid, file, kind, ref: new Reference(seed, SIZE, kind) });
    started.add(pid);
  }
  async function compare(label) { // every terminal of this round, at the exact byte it has reached
    const tally = { screens: 0, identical: 0, visible: 0, wrongBytes: 0, liveBytes: 0, same: [], differ: {} };
    for (const s of sessions) {
      await until(async () => (await app.t('dump', s.id)).last.length === 300, 8000);
      const got = await app.t('dump', s.id), last = Buffer.from(got.last);
      const offset = which === 'rust' ? s.ref.find(last) : got.offset; // as shipped, the host does not say where the replay begins
      const d = differences(await s.ref.dump(offset), got.dump, SIZE.rows);
      tally.screens++;
      tally.same.push(d.parts.length === 0);
      if (d.parts.length === 0) tally.identical++;
      else if (out.examples.length < 6) out.examples.push({ label, kind: s.kind, offset, detail: d.detail });
      if (d.visible) tally.visible++;
      for (const p of d.parts) (tally.differ[s.kind] ??= []).push(p);
      if (!s.ref.upTo(offset).subarray(offset - last.length, offset).equals(last)) tally.wrongBytes++;
    }
    if (which !== 'rust') for (const [id, l] of await app.t('call', 'live')) { // every byte since the last attach
      if (sessions.find((x) => x.id === id).ref.sha256(l.from, l.to) !== l.sha256) tally.wrongBytes++;
      tally.liveBytes += l.to - l.from;
    }
    return tally;
  }
  async function restart(how, away) {
    const kids = (await app.call('metrics')).map((m) => m.pid), before = await app.t('call', 'list'), t0 = performance.now(), r = { how, restoreMs: [] };
    if (how === 'SIGKILL') await app.kill(); else { await app.call('quit'); await app.exited; }
    r.mainGoneMs = Math.round(performance.now() - t0);
    await until(() => kids.every((p) => !alive(p)));
    r.allGoneMs = Math.round(performance.now() - t0);
    out.electronLeft += kids.filter(alive).length;
    await sleep(away);
    const t1 = performance.now();
    app = await launch(cfg);
    r.launchMs = Math.round(performance.now() - t1);
    const list = await app.t('call', 'list'), offset = (l, s) => l.find((x) => x.id === s.id)?.offset;
    if (which !== 'rust') r.printedWhileAway = sessions.map((s) => offset(list, s) - offset(before, s));
    for (const s of sessions) {
      if (list.find((x) => x.id === s.id)?.pid !== s.pid || !alive(s.pid)) out.pidChanged++;
      r.restoreMs.push(Math.round((await app.t('show', s.id, SIZE)).painted));
    }
    return r;
  }
  async function round(how) {
    await sleep(100 + Math.random() * 1200);
    const r = await restart(how, Math.random() * 500);
    await sleep(Math.random() * 400);
    out.rounds.push({ ...r, ...await compare(`round ${out.rounds.length + 1}, ${how}`) });
  }
  for (let n = 0; n < sigkills; n++) await round('SIGKILL');
  // All processes of the app freeze for two seconds.
  const pids = (await app.call('metrics')).map((m) => m.pid);
  for (const p of pids) process.kill(p, 'SIGSTOP');
  await sleep(2000);
  for (const p of pids) process.kill(p, 'SIGCONT');
  await sleep(500);
  out.frozen = await compare('frozen');
  for (let n = 0; n < quits; n++) await round('quit');
  // The app is gone while each program prints another 5 MB.
  for (const s of sessions) await app.t('type', s.id, '\x0c');
  await sleep(200);
  out.longAbsence = { ...await restart('SIGKILL', 4000), ...await compare('long absence') };
  // What the programs say they wrote, against what arrived.
  for (const s of sessions) await app.t('type', s.id, '\x06');
  out.totals = [];
  for (const s of sessions) {
    const { written } = await readJson(s.file), arrived = async () => { const d = await app.t('dump', s.id); return which === 'rust' ? s.ref.find(Buffer.from(d.last)) : d.offset; };
    await until(async () => await arrived() >= written);
    out.totals.push({ written, arrived: await arrived() });
  }
  out.survivors = (await app.t('call', 'stopAll')).left.length;
  await app.close();
  out.programsLeft = sessions.filter((s) => alive(s.pid)).length;
  out.ownerEnded = await until(() => !alive(ownerPid), 6000);
  return out;
}

const pidsWith = (text) => execFileSync('ps', ['-Aww', '-o', 'pid=,command='], { encoding: 'utf8', maxBuffer: 1 << 28 }).split('\n')
  .filter((l) => l.includes(text) && !l.includes('ps -A')).map((l) => parseInt(l, 10)).filter((p) => p !== process.pid);
/** A bare client of either route, without Electron. */
const client = (which, dir, o = {}) => (which === 'helper' ? connectHelper({ dir, command: [NODE], ...o }) : connectRust({ dir, ...owner(which, dir), checkpoints: which === 'rust+checkpoints', ...o }));

/** The app bundle is replaced while its terminals run on. */
export async function replacedBuild(which, seed) {
  const place = newDir('install'), bundle = join(place, 'Experiment.app'), inside = (b) => join(b, 'Contents/Resources/app');
  const build = (version, to) => {
    execFileSync('cp', ['-Rc', APP, to]);
    for (const d of ['app', 'lib', 'bin', 'package.json', 'node_modules/@xterm', 'node_modules/node-pty', '.build/bin']) cpSync(join(ROOT, d), join(inside(to), d), { recursive: true, verbatimSymlinks: true });
    const helper = join(inside(to), 'lib/pty-helper.mjs');
    writeFileSync(helper, readFileSync(helper, 'utf8').replace('VERSION = 1', `VERSION = ${version}`));
  };
  const dir = newDir('run'), cfg = { ...owner(which, dir, bundle), userData: newDir('profile'), small: true }, out = { owner: which };
  cfg.binary = join(inside(bundle), '.build/bin/terminal-host-checkpoints');
  build(1, bundle);
  let app = await launch(cfg, { bundle, root: null });
  const { pid: ownerPid } = await app.t('call', 'owner'), ref = new Reference(seed, SIZE, 'app');
  started.add(ownerPid);
  const s = await app.t('start', { file: NODE, args: [GEN, 'numbered', String(seed), join(dir, 'count.json'), 'app'], cwd: ROOT, ...SIZE });
  started.add(s.pid);
  await sleep(800);
  await app.kill();
  renameSync(bundle, join(place, 'old')); // as an updater does it: move the old one away, put the new one in its place
  build(2, bundle);
  rmSync(join(place, 'old'), { recursive: true });
  app = await launch(cfg, { bundle, root: null });
  await app.t('show', s.id, SIZE);
  await until(async () => (await app.t('dump', s.id)).last.length === 300);
  const got = await app.t('dump', s.id);
  out.sameOwner = (await app.t('call', 'owner')).pid === ownerPid;
  out.samePid = (await app.t('call', 'list')).find((x) => x.id === s.id)?.pid === s.pid && alive(s.pid);
  out.sameScreen = differences(await ref.dump(got.offset), got.dump, SIZE.rows).parts.length === 0;
  const again = async () => { // does the old owner still start new terminals?
    try {
      const n = await app.t('start', { file: NODE, args: [GEN], cwd: ROOT, ...SIZE });
      started.add(n.pid);
      return await until(async () => (await app.t('state')).views.find((v) => v.id === n.id).offset > 0, 3000) ? 'works' : 'no output';
    } catch (e) { return String(e.message).split('\n')[0].slice(0, 160); }
  };
  out.newTerminalAfterReplacing = await again();
  renameSync(bundle, join(place, 'moved.app')); // or the user moves the app
  out.newTerminalAfterMovingTheApp = await again();
  out.survivors = (await app.t('call', 'stopAll')).left.length;
  await app.close();
  return out;
}

/** Two copies of the app start at the same moment and want the same terminals. */
export async function twoCopies(which, pairs) {
  const out = { owner: which, pairs, bothRefused: 0, bothConnected: 0, extraOwners: 0, ready: [] };
  for (let i = 0; i < pairs; i++) {
    const dir = newDir('run'), t0 = performance.now();
    const apps = await Promise.all([0, 1].map((place) => launch({ ...owner(which, dir), place, wait: 1500, small: true }).then((a) => { out.ready.push(Math.round(performance.now() - t0)); return a; }, (e) => ({ refused: e.message }))));
    const got = apps.filter((a) => !a.refused);
    if (got.length === 0) out.bothRefused++;
    if (got.length === 2) out.bothConnected++;
    out.message ??= apps.find((a) => a.refused)?.refused.split('\n')[0];
    out.extraOwners += pidsWith(join(dir, '')).length - 1;
    for (const a of got) { await a.t('call', 'stopAll'); await a.close(); }
  }
  return out;
}
/** The same race with bare clients, many times, half of them with a socket left behind by a crash. */
export async function copiesRace(which, pairs) {
  const out = { owner: which, pairs, oneConnected: 0, bothConnected: 0, noneConnected: 0, twoOwnersAlive: 0, bothConnectedStale: 0 };
  const dirs = Array.from({ length: pairs }, () => newDir('race')), name = which === 'helper' ? 's' : 'r';
  const stale = new Set(dirs.filter((_, i) => i % 2));
  await new Promise((r) => spawn(NODE, ['-e', `const n=require('net');let k=0;const p=${JSON.stringify([...stale].map((d) => join(d, name)))};for(const x of p)n.createServer().listen(x,()=>{if(++k===p.length)process.kill(process.pid,'SIGKILL')})`], { stdio: 'ignore' }).once('exit', r));
  for (let i = 0; i < pairs; i += 5) { // five pairs at a time, to spare the machine
    await Promise.all(dirs.slice(i, i + 5).map(async (dir) => {
      const got = (await Promise.all([0, 1].map(() => client(which, dir, { wait: 1200 }).catch(() => null)))).filter(Boolean);
      const owners = pidsWith(join(dir, '')).length;
      if (got.length === 1) out.oneConnected++; else if (got.length === 2) { out.bothConnected++; if (stale.has(dir)) out.bothConnectedStale++; } else out.noneConnected++;
      if (owners > 1) out.twoOwnersAlive++;
      for (const c of got) { if (which === 'helper') await c.call('stopAll').catch(() => {}); else await c.call('shutdown').catch(() => {}); c.close(); }
    }));
  }
  await until(() => dirs.every((d) => pidsWith(join(d, '')).length === 0), 6000);
  out.ownersLeft = dirs.reduce((n, d) => n + pidsWith(join(d, '')).length, 0);
  return out;
}

/** What survives closing a terminal, and what survives our "Stop all". */
export async function stopEverything(which, how) {
  const dir = newDir('run'), file = join(dir, 'pids.txt'), c = await client(which, dir), marker = `TERMINAL_HELPER_ID=${process.pid}-${Math.random()}`;
  const spec = { file: NODE, args: [join(ROOT, 'bin/stubborn.mjs'), file], cwd: ROOT, ...SIZE, marker };
  const s = which === 'helper' ? await c.call('start', spec) : await c.start(spec);
  await until(() => existsSync(file) && readFileSync(file, 'utf8').trim().split('\n').length === 6);
  await sleep(300);
  const kinds = readFileSync(file, 'utf8').trim().split('\n').map((l) => { const i = l.lastIndexOf(' '); return { kind: l.slice(0, i), pid: +l.slice(i + 1) }; });
  for (const k of kinds) started.add(k.pid);
  const t0 = performance.now();
  if (how === 'stop all') await (which === 'helper' ? c.call('stopAll') : c.stopAll(marker));
  else if (which === 'helper') await c.call('hangup', { session: s.id });
  else await c.call('dispose', { ptyId: s.id });
  const ms = Math.round(performance.now() - t0);
  await sleep(700);
  const left = kinds.filter((k) => alive(k.pid));
  for (const k of left) process.kill(k.pid, 'SIGKILL'); // recorded above, so these are ours
  if (which !== 'helper') await c.call('shutdown').catch(() => {});
  c.close();
  return { owner: which, how, ms, started: kinds.length, left: left.map((k) => k.kind) };
}

/** Orca's host ends the terminals of an app that crashed and does not come back in time. */
export async function orphans() {
  const out = {};
  for (const how of ['crash', 'detach']) {
    const dir = newDir('run'), c = await client('rust', dir, { orphanTtl: 1500 });
    const s = await c.start({ file: '/bin/sleep', args: ['60'], cwd: ROOT, ...SIZE });
    started.add(s.pid);
    if (how === 'detach') await c.call('detach');
    c.close();
    await sleep(4000);
    out[how] = alive(s.pid) ? 'still runs' : 'was ended';
    out[`host after ${how}`] = alive(c.pid) ? 'still runs' : 'ended';
    for (const p of [s.pid, c.pid]) if (alive(p)) process.kill(p, 'SIGKILL');
  }
  return out;
}
