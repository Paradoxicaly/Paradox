// The app's side of route 1. Starts the helper when none runs, and talks to the one that does.
import { spawn } from 'node:child_process';
import { connect } from 'node:net';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Calls, frame, readFrames, u32 } from './frames.mjs';

const HELPER = fileURLToPath(new URL('./pty-helper.mjs', import.meta.url));

/** command: how to start the helper, for example [node]. events: { data, snapshot, resize, exit, closed } */
export async function connectHelper({ dir, command, env, events = {}, takeover = false, helper = HELPER, wait = 5000 }) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  for (const end = Date.now() + wait; ;) {
    const socket = await new Promise((r) => { const s = connect(join(dir, 's')); s.once('connect', () => r(s)); s.once('error', () => r(null)); });
    if (socket) {
      const calls = new Calls((o) => socket.write(frame(1, JSON.stringify(o))));
      readFrames(socket, (kind, body) => {
        if (kind === 2) events.data?.(body.readUInt32BE(0), body.subarray(4));
        else if (kind === 3) events.snapshot?.(body.readUInt32BE(0), body.subarray(12), body.readUInt32BE(4) * 2 ** 32 + body.readUInt32BE(8));
        else { const m = JSON.parse(body); if (m.event) events[m.event]?.(m); else calls.answer(m); }
      });
      socket.on('error', () => {});
      socket.on('close', () => { calls.fail(new Error('the helper is gone')); events.closed?.(); });
      try {
        const hello = await calls.call('hello', { version: 1, takeover });
        return { ...hello, call: (op, args) => calls.call(op, args), input: (id, bytes) => socket.write(frame(2, u32(id), bytes)), close: () => socket.destroy() };
      } catch (e) { // busy: another app has it, or the one that crashed has not been noticed yet
        socket.destroy();
        if (Date.now() > end) throw e;
      }
    } else { // Starting one too many is harmless: only one gets the lock.
      spawn(command[0], [...command.slice(1), helper, dir], { detached: true, stdio: 'ignore', env: { ...process.env, ...env } }).unref();
      if (Date.now() > end) throw new Error('the helper does not start');
    }
    await new Promise((r) => setTimeout(r, socket ? 100 : 150));
  }
}
