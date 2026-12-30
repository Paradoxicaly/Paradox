// Stands in for the app. It connects, shows each terminal, and is killed with SIGKILL.
import { createHash } from 'node:crypto';
import { connectHelper } from '../lib/pty-client.mjs';
import { connectRust } from '../lib/rust-client.mjs';
import { headlessTerminal } from '../lib/snapshot.mjs';
import { read } from './screen.mjs';

const [route, dir, binary] = process.argv.slice(2), views = new Map();
const SIZE = { cols: 100, rows: 30, scrollback: 1000 };
const written = (term) => new Promise((r) => term.write('', r));
const helper = route === 'helper';
const c = helper ? await connectHelper({ dir, command: [process.execPath], events: {
  snapshot: (id, data, offset) => { const v = views.get(id); v.offset = offset; v.term.write(v.text.decode(data, { stream: true })); },
  data: (id, data) => { const v = views.get(id); v.offset += data.length; v.term.write(v.text.decode(data, { stream: true })); c.call('ack', { session: id, n: data.length }); },
} }) : await connectRust({ dir, binary, checkpoints: true });
const list = async () => helper ? (await c.call('list')).map(({ id, pid, offset }) => ({ id, pid, offset })) : [...c.sessions].map(([id, s]) => ({ id, pid: s.pty.pid, offset: s.offset }));
const show = async (id) => {
  if (!helper) return;
  views.set(id, { term: headlessTerminal(SIZE), text: new TextDecoder(), offset: 0 });
  await c.call('attach', { session: id });
};
const ops = {
  start: async (spec) => { const s = helper ? await c.call('start', { ...spec, ...SIZE }) : await c.start({ ...spec, ...SIZE }); await show(s.id); return s; },
  list,
  owner: () => c.pid ?? c.payload?.pid,
  digest: (id) => helper ? c.call('digest', { session: id }) : null,
  screen: async (id) => { // at one exact byte, whatever arrives meanwhile
    const v = helper ? views.get(id) : c.sessions.get(id), term = v.term;
    return await new Promise((r) => { const offset = v.offset; term.write('', () => r({ offset, screen: read(term) })); });
  },
  stopAll: () => helper ? c.call('stopAll') : c.stopAll(),
};
for (const s of await list()) await show(s.id);
process.on('message', async ({ n, op, arg }) => process.send({ n, value: await ops[op](arg) }));
process.on('disconnect', () => process.exit());
process.send({ ready: true });
