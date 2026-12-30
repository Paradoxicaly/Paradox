// Stands in for an agent. It never calls one.
//   gen.mjs                          echoes letters. Control bytes start and stop work (see below).
//   gen.mjs numbered <seed> <file> [kind]   prints a NumberedStream in uneven bursts, and saves how much it wrote
import { execFileSync } from 'node:child_process';
import { writeFileSync, writeSync } from 'node:fs';
import '../lib/log.js';
import { NumberedStream } from '../lib/stream.mjs';

execFileSync('stty', ['raw', '-echo'], { stdio: 'inherit' }); // no byte is changed on its way out
const [mode, seed, file, kind] = process.argv.slice(2);
const print = (s) => {
  const b = Buffer.isBuffer(s) ? s : Buffer.from(s);
  for (let n = 0; n < b.length;) n += writeSync(1, b, n);
};
let running = null, n = 0;
const every = (ms, f) => { const t = setInterval(f, ms); return () => clearInterval(t); };

const footer = () => `\x1b[38;5;${208 + (n % 6)}m${'✻✽✶✳✢·'[n % 6]}\x1b[0m Working… (${n}s · esc to interrupt)\x1b[K\r\n`
  + `\x1b[2m${'─'.repeat(80)}\x1b[0m\x1b[K\r\n> \x1b[K`;
function steady() { // a status area repainted 12 times a second, and about six log lines a second above it
  print('\x1b[?2004h\r\n' + footer());
  return every(80, () => {
    n++;
    print('\x1b[?2026h\x1b[?25l\r\x1b[2A' + (n % 2 ? `${LOG[n % LOG.length]}\x1b[K\r\n` : '') + footer() + '\x1b[?25h\x1b[?2026l');
  });
}
function burst() { // 100,000 lines as fast as they are read, then a marker the page can see
  let left = 100, stop = false;
  const step = () => { if (stop) return; print(logLines(n, 1000)); n += 1000; if (--left) setImmediate(step); else print('\x1b]7777;done\x07'); };
  step();
  return () => { stop = true; };
}
function flood() {
  let stop = false;
  const step = () => { if (stop) return; print(logLines(n, 200)); n += 200; setImmediate(step); };
  step();
  return () => { stop = true; };
}

if (mode === 'numbered') {
  const stream = new NumberedStream(Number(seed), { kind });
  let written = 0, timer;
  const work = () => { // bursts of up to 60 KB, cut anywhere, with pauses of up to 200 ms
    const bytes = stream.bytes(1 + Math.floor(Math.random() ** 3 * 60000));
    print(bytes);
    written += bytes.length;
    timer = setTimeout(work, Math.random() ** 2 * 200);
  };
  work();
  process.stdin.on('data', (d) => {
    if (d.includes(6)) { clearTimeout(timer); writeFileSync(file, JSON.stringify({ pid: process.pid, written })); } // Ctrl-F: stop and save the count
    if (d.includes(12)) setTimeout(() => { for (let i = 0; i < 100; i++) { print(stream.bytes(50000)); written += 50000; } }, 1000); // Ctrl-L: 5 MB, a second later
  });
} else {
  let show = false; // report input instead of echoing it
  print('\x1b[1mready\x1b[0m\r\n> ');
  process.stdin.on('data', (d) => {
    if (d[0] === 16) return print(Buffer.from(d.toString('latin1', 1), 'base64')); // Ctrl-P: print this
    if (d[0] === 20) { show = !show; return; } // Ctrl-T
    if (show) return print(JSON.stringify(d.toString('latin1')) + '\r\n');
    for (const b of d) {
      if (b >= 32) print(Buffer.from([b]));
      else if (b === 6) { running?.(); running = null; } // Ctrl-F
      else if (b === 1) { running?.(); running = steady(); } // Ctrl-A
      else if (b === 2) { running?.(); running = burst(); } // Ctrl-B
      else if (b === 5) { running?.(); running = flood(); } // Ctrl-E
    }
  });
}
