// The app's utility process. It owns the terminals (route "app"), or connects to the process that does.
import { createHash, randomUUID } from 'node:crypto';
import pty from 'node-pty';
import { connectHelper } from '../lib/pty-client.mjs';
import { connectRust } from '../lib/rust-client.mjs';
import { Session } from '../lib/session.mjs';
import { stopAll } from '../lib/stop.mjs';

const cfg = JSON.parse(process.env.EXPERIMENT);
let page, owner;
const toPage = (id, type, data, offset, more) => page.postMessage({ id, type, data, offset, ...more });
const live = new Map(); // what each view received after its snapshot, for the byte comparison in the tests
function forward(id, type, data, offset, more) {
  if (type === 'snapshot') live.set(id, { from: offset, n: 0, hash: createHash('sha256') });
  else if (type === 'data') { const l = live.get(id); l.n += data.length; if (cfg.hash) l.hash.update(data); }
  toPage(id, type, data, offset, more);
}
/** Terminals whose Session lives in this process. */
function local(sessions, start, stop) {
  const views = new Map();
  return {
    list: () => [...sessions].map(([id, s]) => ({ id, pid: s.pty.pid, offset: s.offset, gap: s.gap, exit: s.exit, ...s.size })),
    start, stopAll: stop,
    attach: async ({ session: id }) => { views.set(id, await sessions.get(id).attach((...m) => forward(id, ...m))); },
    detach: ({ session: id }) => { sessions.get(id).detach(views.get(id)); views.delete(id); },
    ack: ({ session: id, n }) => sessions.get(id).ack(views.get(id), n),
    resize: ({ session: id, cols, rows }) => sessions.get(id).resize(cols, rows),
    input: ({ session: id, data }) => sessions.get(id).pty.write(Buffer.from(data)),
  };
}
async function connectOwner() {
  const marker = `TERMINAL_HELPER_ID=${randomUUID()}`, closed = () => page?.postMessage({ type: 'closed' });
  if (cfg.owner === 'app') { // node-pty in this process: the terminals end with the app
    const sessions = new Map();
    let next = 1;
    return local(sessions, ({ file, args, env = {}, cwd, cols, rows, scrollback, copy }) => {
      const [key, value] = marker.split('='), id = next++;
      const p = pty.spawn(file, args, { cols, rows, cwd, name: 'xterm-256color', encoding: null, env: { ...process.env, ...env, [key]: value } });
      const s = new Session(p, { cols, rows, scrollback, copy });
      sessions.set(id, s);
      p.onData(s.output);
      p.onExit((e) => { s.exit = e; page.postMessage({ id, type: 'exit', ...e }); });
      return { id, pid: p.pid };
    }, async () => ({ left: await stopAll([...sessions.values()].map((s) => s.pty.pid), marker) }));
  }
  if (cfg.owner === 'helper') {
    const h = await connectHelper({ dir: cfg.dir, command: cfg.helperCommand, env: cfg.helperEnv, helper: cfg.helperFile, takeover: cfg.takeover, wait: cfg.wait,
      events: { data: (id, d) => forward(id, 'data', new Uint8Array(d)), snapshot: (id, d, at) => forward(id, 'snapshot', new Uint8Array(d), at),
        resize: ({ id, cols, rows }) => forward(id, 'resize', null, 0, { cols, rows }), exit: (m) => page?.postMessage({ type: 'exit', ...m }), closed } });
    const pass = (op) => (args) => h.call(op, args);
    return { pid: h.pid, list: pass('list'), start: pass('start'), stopAll: pass('stopAll'), attach: pass('attach'), detach: pass('detach'),
      ack: pass('ack'), resize: pass('resize'), digest: pass('digest'), input: ({ session, data }) => h.input(session, data) };
  }
  const h = await connectRust({ dir: cfg.dir, binary: cfg.binary, checkpoints: cfg.owner === 'rust+checkpoints', orphanTtl: cfg.orphanTtl, wait: cfg.wait, onClosed: closed });
  return { pid: h.pid, ...local(h.sessions, (o) => h.start({ ...o, marker }), () => h.stopAll(marker)) };
}

process.parentPort.on('message', async ({ data, ports }) => {
  if (data !== 'page') return;
  page = ports[0];
  page.on('message', async ({ data: { req, op, ...args } }) => {
    const answer = (r) => { if (req) page.postMessage({ type: 'answer', req, ...r }); };
    try {
      let result;
      if (op === 'owner') result = { pid: owner.pid };
      else if (op === 'live') result = [...live].map(([id, l]) => [id, { from: l.from, to: l.from + l.n, sha256: l.hash.copy().digest('hex') }]);
      else if (op === 'gc') globalThis.gc?.();
      else result = await owner[op](args);
      answer({ result });
    } catch (e) { answer({ error: String(e.stack) }); }
  });
  page.start();
  try { owner ??= await connectOwner(); page.postMessage({ type: 'ready' }); } catch (e) { page.postMessage({ type: 'failed', error: String(e.message) }); }
});
