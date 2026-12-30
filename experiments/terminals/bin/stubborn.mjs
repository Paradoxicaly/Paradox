// A program that is hard to stop. It starts children in every way that commonly leaves something behind,
// writes their process numbers to a file, and ignores polite signals itself.
import { spawn } from 'node:child_process';
import { appendFileSync } from 'node:fs';

const [file, role] = process.argv.slice(2), NODE = process.execPath, me = import.meta.filename;
const note = (kind, pid = process.pid) => appendFileSync(file, `${kind} ${pid}\n`);
const quiet = { stdio: 'ignore' }, alone = { stdio: 'ignore', detached: true }; // detached: a session of its own, without the terminal
const stay = (kind) => { process.on('SIGHUP', () => {}); process.on('SIGTERM', () => {}); note(kind); setInterval(() => {}, 1e6); };

if (role === 'child') stay('ignores signals');
else if (role === 'group') stay('own process group');
else if (role === 'session') stay('own session');
else if (role === 'fork') { spawn(NODE, [me, file, 'daemon'], alone).unref(); process.exit(); } // the parent ends, so nothing points back
else if (role === 'daemon') stay('daemon');
else if (role === 'fork-system') { note('daemon, macOS program', spawn('/bin/sleep', ['4321'], alone).pid); process.exit(); }
else {
  spawn(NODE, [me, file, 'child'], quiet);
  spawn('/bin/bash', ['-c', `set -m; "${NODE}" "${me}" "${file}" group & wait`], { stdio: 'inherit' }); // job control
  for (const r of ['session', 'fork', 'fork-system']) spawn(NODE, [me, file, r], alone);
  stay('main program');
}
