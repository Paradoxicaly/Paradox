// An independent check of "Staying alive" in RESULTS.md: another program, another comparison, no Electron and no window.
//   node recheck/run.mjs helper | rust <path to the host> [name]
import { fork } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, mkdirSync, mkdtempSync, openSync, readSync, fstatSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { headlessTerminal } from '../lib/snapshot.mjs';
import { read } from './screen.mjs';

const here = fileURLToPath(new URL('.', import.meta.url)), [route, binary = '', name = route] = process.argv.slice(2);
const KILLS = +(process.env.KILLS ?? 15), SIZE = { cols: 100, rows: 30, scrollback: 1000 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const base = join(here, '../.build/recheck');
mkdirSync(base, { recursive: true });
const dir = mkdtempSync(join(base, 'r-')), pids = new Set();

async function open() {
  const child = fork(join(here, 'app.mjs'), [route, join(dir, 'h'), binary], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] }), waiting = new Map();
  let n = 0;
  await new Promise((ready, fail) => {
    child.on('message', (m) => { if (m.ready) ready(); else { waiting.get(m.n)(m.value); waiting.delete(m.n); } });
    child.once('exit', (code) => fail(new Error('the app ended early, code ' + code)));
  });
  return { call: (op, arg) => new Promise((r) => { waiting.set(++n, r); child.send({ n, op, arg }); }),
    kill: () => new Promise((r) => { child.once('exit', r); child.kill('SIGKILL'); }) };
}

class Truth { // what the terminal must look like after so many bytes, from the program's own log
  at = 0; term = headlessTerminal(SIZE); text = new TextDecoder(); hash = createHash('sha256');
  constructor(file) { this.file = file; }
  async upTo(offset) {
    if (offset < this.at) throw new Error('the output went backwards');
    const fd = openSync(this.file, 'r'), part = Buffer.alloc(offset - this.at);
    if (fstatSync(fd).size < offset) throw new Error('more bytes arrived than the program wrote');
    for (let got = 0; got < part.length;) got += readSync(fd, part, got, part.length - got, this.at + got);
    closeSync(fd);
    this.at = offset; this.hash.update(part);
    await new Promise((r) => this.term.write(this.text.decode(part, { stream: true }), r));
    return read(this.term);
  }
}

let firstLine = 0;
const same = { kills: 0, away: 0 }, total = { kills: 0, away: 0 }, blocks = { expected: 0, lost: 0 }, notes = [], printed = [];
let app = await open();
const owner = await app.call('owner'), terminals = [];
for (const [seed, ...once] of [[11], [22], [33, 'once'], [44, 'once']]) {
  const file = join(dir, seed + '.log'), s = await app.call('start', { file: '/usr/bin/env', args: ['python3', join(here, 'program.py'), file, String(seed), ...once], cwd: here });
  pids.add(s.pid); terminals.push({ ...s, truth: new Truth(file) });
}
async function compare(kind) {
  for (const t of terminals) {
    const { offset, screen } = await app.call('screen', t.id), want = await t.truth.upTo(offset), a = want.lines, b = screen.lines;
    const wrong = a.findIndex((line, i) => line !== b[i]), got = new Set(screen.blocks);
    total[kind]++;
    blocks.expected += want.blocks.length;
    blocks.lost += want.blocks.filter((x) => !got.has(x)).length;
    // The oldest line may continue one that is no longer kept. Whether it does is lost, and nothing on screen shows it.
    if (wrong === 1 && a[1].slice(1) === b[1].slice(1) && a.slice(2).join() === b.slice(2).join()) { same[kind]++; firstLine++; }
    else if (wrong < 0 && a.length === b.length) same[kind]++;
    else if (notes.length < 4) notes.push(`${kind}, terminal ${t.id}, byte ${offset}: first difference in line ${wrong} of ${a.length}` + (wrong === a.length - 1 ? `, want ${a[wrong]}, got ${b[wrong]}` : ''));
  }
}
await sleep(1500);
for (let i = 0; i < KILLS; i++) {
  await app.kill();
  await sleep(Math.random() * 700);
  app = await open();
  const now = await app.call('list');
  for (const t of terminals) if (now.find((s) => s.id === t.id)?.pid !== t.pid || !alive(t.pid)) notes.push('a program was lost or replaced');
  await sleep(Math.random() * 500);
  await compare('kills');
}
// Each program prints 8 MB while no app runs.
const before = await app.call('list');
await app.kill();
for (const t of terminals) process.kill(t.pid, 'SIGUSR1');
await sleep(9000);
app = await open();
for (const s of await app.call('list')) printed.push(+((s.offset - before.find((b) => b.id === s.id).offset) / 2 ** 20).toFixed(1));
await compare('away');
let bytes = 'not asked'; // every byte, by hash
if (route === 'helper') {
  for (const t of terminals) process.kill(t.pid, 'SIGUSR2');
  await sleep(500);
  bytes = 0;
  for (const t of terminals) { const d = await app.call('digest', t.id); await t.truth.upTo(d.offset); if (t.truth.hash.copy().digest('hex') === d.sha256) bytes++; }
  bytes += ' of ' + terminals.length;
}
const stopped = await app.call('stopAll');
await sleep(500);
console.log(JSON.stringify({ route: name, sameAfterKill: `${same.kills} of ${total.kills}`, printedAwayMB: printed, sameAfterAway: `${same.away} of ${total.away}`,
  onlyFirstLineFlagLost: firstLine, emptyInverseCells: blocks, identicalByteStreams: bytes, ownerSurvived: alive(owner) || 'ended after stop all', left: stopped.left?.length, programsLeft: [...pids].filter(alive).length, notes }, null, 1));
await app.kill();
await sleep(2500);
for (const p of pids) if (alive(p)) process.kill(p, 'SIGKILL');
console.log('helper left behind:', alive(owner));
if (alive(owner)) process.kill(owner, 'SIGTERM');
rmSync(dir, { recursive: true, force: true });
process.exit();
