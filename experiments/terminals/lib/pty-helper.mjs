// Route 1. A detached process that owns the terminals (node-pty) and keeps an invisible copy of each screen.
// One app at a time controls it. It starts with the first terminal and ends after the last one.
//   pty-helper.mjs <private folder>
import { createServer } from 'node:net';
import { constants, lstatSync, openSync, unlinkSync, writeFileSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import pty from 'node-pty';
import { frame, readFrames, u32 } from './frames.mjs';
import { Session } from './session.mjs';
import { stopAll } from './stop.mjs';

export const VERSION = 1; // an app must be able to talk to the helper that an older build started
const dir = process.argv.at(-1), socketPath = join(dir, 's');
const st = lstatSync(dir);
if (!st.isDirectory() || st.uid !== process.getuid() || (st.mode & 0o077)) throw new Error('the folder must be private');
try { // macOS O_EXLOCK: held until this process ends, so there is never a second helper and no stale lock
  openSync(join(dir, 'lock'), constants.O_CREAT | constants.O_RDWR | constants.O_NONBLOCK | 0x20, 0o600);
} catch { process.exit(3); }
try { unlinkSync(socketPath); } catch { /* none left behind */ }

const marker = `TERMINAL_HELPER_ID=${randomUUID()}`, sessions = new Map();
let client = null, nextId = 1, idle = null;
const toClient = (kind, ...parts) => client?.socket.write(frame(kind, ...parts));
const json = (o) => toClient(1, JSON.stringify(o));

function start({ file, args = [], env = {}, cwd, cols, rows, scrollback }) {
  const [key, value] = marker.split('=');
  const p = pty.spawn(file, args, { cols, rows, cwd, name: 'xterm-256color', encoding: null, env: { ...process.env, ...env, [key]: value } });
  const id = nextId++, s = new Session(p, { cols, rows, scrollback });
  s.hash = createHash('sha256');
  sessions.set(id, s);
  p.onData((d) => { s.hash.update(d); s.output(d); });
  p.onExit(({ exitCode, signal }) => { s.exit = { exitCode, signal }; json({ event: 'exit', id, exitCode, signal }); quitWhenIdle(); });
  return { id, pid: p.pid };
}
const describe = ([id, s]) => ({ id, pid: s.pty.pid, offset: s.offset, exit: s.exit, ...s.size });

const ops = {
  list: () => [...sessions].map(describe),
  start,
  attach: async ({ session: id }) => {
    const s = sessions.get(id);
    const send = (type, data, offset = 0, more) => (type === 'resize' ? json({ event: 'resize', id, ...more })
      : toClient(type === 'data' ? 2 : 3, u32(id), ...(type === 'data' ? [] : [u32(Math.floor(offset / 2 ** 32)), u32(offset >>> 0)]), data));
    client.views.set(id, await s.attach(send));
  },
  detach: ({ session: id }) => { sessions.get(id).detach(client.views.get(id)); client.views.delete(id); },
  ack: ({ session: id, n }) => { const v = client.views.get(id); if (v) sessions.get(id).ack(v, n); },
  resize: ({ session: id, cols, rows }) => sessions.get(id).resize(cols, rows),
  close: async ({ session: id }) => { // one terminal and everything it started
    const s = sessions.get(id), left = s.exit ? [] : await stopAll([s.pty.pid]);
    sessions.delete(id); quitWhenIdle();
    return { left };
  },
  hangup: ({ session: id }) => sessions.get(id).pty.kill(), // what node-pty does by itself, for comparison
  stopAll: async () => {
    const left = await stopAll([...sessions.values()].filter((s) => !s.exit).map((s) => s.pty.pid), marker);
    sessions.clear(); quitWhenIdle();
    return { left };
  },
  digest: ({ session: id }) => ({ offset: sessions.get(id).offset, sha256: sessions.get(id).hash.copy().digest('hex') }), // tests only
};

function quitWhenIdle() {
  clearTimeout(idle);
  if (!client && [...sessions.values()].every((s) => s.exit)) idle = setTimeout(() => process.exit(0), 2000);
}
createServer((socket) => {
  let hello = false;
  readFrames(socket, async (kind, body) => {
    if (kind === 2) return sessions.get(body.readUInt32BE(0))?.pty.write(body.subarray(4)); // keyboard input
    const { id, op, ...args } = JSON.parse(body);
    const reply = (r) => socket.write(frame(1, JSON.stringify({ id, ...r })));
    if (!hello) { // the first message says who is calling
      if (op !== 'hello') return socket.destroy();
      if (client && !args.takeover) return reply({ ok: false, error: 'busy' });
      client?.socket.destroy(); leave(client);
      clearTimeout(idle);
      hello = true; client = { socket, views: new Map() };
      return reply({ ok: true, payload: { version: VERSION, pid: process.pid, sessions: ops.list() } });
    }
    try { reply({ ok: true, payload: await ops[op](args) }); } catch (e) { reply({ ok: false, error: String(e.message) }); }
  });
  socket.on('error', () => {});
  socket.on('close', () => { if (client?.socket === socket) { leave(client); client = null; quitWhenIdle(); } });
}).listen(socketPath, () => writeFileSync(join(dir, 'pid'), String(process.pid)));
function leave(c) { if (c) for (const [id, view] of c.views) sessions.get(id)?.detach(view); }
quitWhenIdle();
