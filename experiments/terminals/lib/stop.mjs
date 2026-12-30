// Ends everything that a terminal started. Closing a terminal only tells the programs in its foreground.
import { execFileSync } from 'node:child_process';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function processes(marker) {
  const list = new Map();
  for (const line of execFileSync('ps', ['-Ao', 'pid=,ppid=,pgid=,tty=,stat=,lstart='], { encoding: 'utf8' }).split('\n')) {
    const [pid, ppid, pgid, tty, stat, ...started] = line.trim().split(/\s+/);
    if (pid && !stat.startsWith('Z')) list.set(+pid, { pid: +pid, ppid: +ppid, pgid: +pgid, tty, key: pid + started.join() });
  }
  if (marker) { // in the environment, which macOS hides for its own programs (/bin, /usr/bin)
    const out = execFileSync('ps', ['-Eww', '-xo', 'pid=,command='], { encoding: 'utf8', maxBuffer: 1 << 28 });
    for (const line of out.split('\n')) if (line.includes(marker)) { const p = list.get(parseInt(line, 10)); if (p) p.marked = true; }
  }
  return list;
}

/** What still runs of a set of terminals: the tree below them, their groups and ttys, and everything marked. */
export function family(roots, marker, known = new Set()) {
  const list = processes(marker), found = new Map(), add = (p) => found.set(p.pid, p);
  const ttys = new Set(roots.map((pid) => list.get(pid)?.tty).filter((t) => t && t !== '??'));
  for (const p of list.values()) if (p.marked || known.has(p.key) || roots.includes(p.pid)) add(p);
  for (let size = -1; size !== found.size;) {
    size = found.size;
    for (const p of list.values()) if (found.has(p.ppid) || found.has(p.pgid) || ttys.has(p.tty)) add(p);
  }
  found.delete(process.pid);
  return [...found.values()];
}

/** Asks first, then forces. Resolves with what is still alive, which should be nothing. */
export async function stopAll(roots, marker) {
  const known = new Set(); // by process number and start time, because numbers are used again
  let rest = roots; // a process number is trusted once, while the terminal still holds it
  const look = () => { const f = family(rest, marker, known); rest = []; for (const p of f) known.add(p.key); return f; };
  const signal = (sig) => { const f = look(); for (const p of f) try { process.kill(p.pid, sig); } catch { /* gone */ } return f.length; };
  signal('SIGHUP'); signal('SIGTERM'); signal('SIGCONT');
  for (let i = 0; i < 6 && look().length; i++) await sleep(50);
  for (let i = 0; i < 20 && signal('SIGKILL'); i++) await sleep(50);
  return look().map((p) => p.pid);
}
