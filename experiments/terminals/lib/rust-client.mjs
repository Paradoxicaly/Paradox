// Route 2. Orca's Rust host owns the terminals. The app keeps the invisible copies, so they end with the app.
//   as shipped     a returning app gets the last 512 KB of each terminal, without knowing where that begins
//   checkpoints    with vendor/checkpoint.patch: the app stores each screen, and its offset, in the host's memory
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { join } from 'node:path';
import { Calls, frame, readFrames, u32 } from './frames.mjs';
import { Session } from './session.mjs';
import { stopAll } from './stop.mjs';

const EVERY = 256 * 1024; // bytes between two checkpoints. The patched host keeps the last 1 MB after them.

export async function connectRust({ dir, binary, checkpoints = false, orphanTtl = 60000, onExit = () => {}, onClosed = () => {}, wait = 5000 }) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const path = join(dir, 'r'), tokenFile = join(dir, 'token'), sessions = new Map();
  if (!existsSync(tokenFile)) try { writeFileSync(tokenFile, randomBytes(24).toString('hex'), { mode: 0o600, flag: 'wx' }); } catch { /* another copy was faster */ }
  let socket, hello;
  const send = (o) => socket.write(frame(1, JSON.stringify(o))), calls = new Calls(send);
  for (const end = Date.now() + wait; !hello;) {
    socket = await new Promise((r) => { const s = connect(path); s.once('connect', () => r(s)); s.once('error', () => r(null)); });
    if (socket) {
      readFrames(socket, (kind, body) => {
        if (kind === 0x82) return sessions.get(body.readUInt32BE(0))?.output(Buffer.from(body.subarray(8)));
        const m = JSON.parse(body);
        if (m.event === 'exit') { const s = sessions.get(m.ptyId); if (s) s.exit = m; onExit(m.ptyId, m); } else if (m.id) calls.answer(m);
      });
      socket.on('error', () => {});
      socket.on('close', () => { calls.fail(new Error('the host is gone')); if (hello) onClosed(); });
      try { hello = await calls.call('hello', { token: readFileSync(tokenFile, 'utf8'), startBuffered: true }); } catch (e) { socket.destroy(); if (Date.now() > end) throw e; }
    } else {
      spawn(binary, ['--listen', path, '--token-file', tokenFile, '--idle-timeout-ms', '2000', '--crash-orphan-ttl-ms', String(orphanTtl)],
        { detached: true, stdio: 'ignore' }).unref();
      if (Date.now() > end) throw new Error('the host does not start');
    }
    if (!hello) await new Promise((r) => setTimeout(r, 100));
  }

  function handle(ptyId, pid) { // the same shape as a node-pty terminal
    return { pid, write: (b) => socket.write(frame(2, u32(ptyId), b)), resize: (cols, rows) => send({ op: 'resize', ptyId, cols, rows }),
      pause: () => send({ op: 'pause', ptyId }), resume: () => send({ op: 'resume', ptyId }) };
  }
  function keep(id, s, saved = 0) { // save the screen after every 256 KB, and half a second after the output stops
    let busy = false, timer = null;
    const save = async () => {
      if (busy || s.exit || s.offset === saved) return;
      busy = true;
      const { offset, data } = await s.snapshot();
      await calls.call('setCheckpoint', { ptyId: id, offset, dataBase64: data.toString('base64') }).catch(() => {});
      saved = offset; busy = false; s.flow();
      if (s.offset - saved > EVERY) save();
    };
    s.unsaved = () => (s.offset - saved > 2.5 * EVERY ? Infinity : 0); // then the program waits
    const output = s.output;
    s.output = (bytes) => { output(bytes); clearTimeout(timer); timer = setTimeout(save, 500); if (s.offset - saved > EVERY) save(); };
    if (s.offset) save();
  }

  for (const { ptyId, pid, cols, rows, meta } of hello.sessions) { // take over what an earlier app left behind
    const replay = await calls.call('getReplayBuffer', { ptyId }), ring = Buffer.from(replay.dataBase64, 'base64');
    const options = { cols, rows, scrollback: JSON.parse(meta).scrollback }, cp = replay.checkpoint, start = replay.endOffset - ring.length;
    let s;
    if (cp && cp.offset >= start) {
      s = new Session(handle(ptyId, pid), { ...options, checkpoint: { offset: cp.offset, data: Buffer.from(cp.dataBase64, 'base64') } });
      s.output(ring.subarray(cp.offset - start));
    } else { // nothing better than the end of the output. As shipped, not even its offset is known.
      s = new Session(handle(ptyId, pid), { ...options, checkpoint: { offset: replay.endOffset ? start : 0, data: Buffer.alloc(0) } });
      s.output(ring);
      s.gap = replay.truncated;
    }
    s.silentUntil = s.offset;
    if (checkpoints) keep(ptyId, s, cp?.offset);
    sessions.set(ptyId, s);
  }
  await calls.call('resumeStream');
  let nextId = hello.nextPtyId;

  return {
    pid: hello.pid, sessions, call: (op, args) => calls.call(op, args), close: () => socket.destroy(),
    async start({ file, args = [], env = {}, cwd, cols, rows, scrollback, marker = '' }) {
      const [key, value] = marker.split('=');
      const all = { ...process.env, TERM: 'xterm-256color', ...env, ...(marker && { [key]: value }) };
      const ptyId = nextId++, pty = handle(ptyId, 0), s = new Session(pty, { cols, rows, scrollback });
      if (checkpoints) keep(ptyId, s);
      sessions.set(ptyId, s); // first, because output can arrive before the answer
      pty.pid = (await calls.call('spawn', { ptyId, file, args, cwd, env: Object.entries(all), name: 'xterm-256color', cols, rows, meta: JSON.stringify({ scrollback }) })).pid;
      return { id: ptyId, pid: pty.pid };
    },
    async stopAll(marker) {
      const left = await stopAll([...sessions.values()].filter((s) => !s.exit).map((s) => s.pty.pid), marker);
      await calls.call('shutdown').catch(() => {});
      return { left };
    },
  };
}
