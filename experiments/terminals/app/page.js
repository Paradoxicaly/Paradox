// The visible terminals. The test runner calls the functions on `t`.
const views = new Map(), waiting = new Map(), encoder = new TextEncoder();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), frame = () => new Promise(requestAnimationFrame);
let port, nextReq = 1, longest = 0;
new PerformanceObserver((l) => { for (const e of l.getEntries()) longest = Math.max(longest, e.duration); }).observe({ type: 'longtask' });

const call = (op, args) => new Promise((resolve, reject) => { waiting.set(nextReq, { resolve, reject }); port.postMessage({ req: nextReq++, op, ...args }); });
const tell = (op, args) => port.postMessage({ op, ...args });
let opened;
const ready = new Promise((resolve, reject) => { opened = { resolve, reject }; });
ready.catch(() => {});
window.addEventListener('message', (e) => {
  if (e.data !== 'port') return;
  port = e.ports[0];
  port.onmessage = ({ data: m }) => {
    if (m.type === 'answer') { const w = waiting.get(m.req); waiting.delete(m.req); return m.error ? w.reject(new Error(m.error)) : w.resolve(m.result); }
    if (m.type === 'ready') return opened.resolve(true);
    if (m.type === 'failed') return opened.reject(new Error(m.error));
    if (m.type === 'closed') { t.closed = true; return; }
    const v = views.get(m.id);
    if (!v) return;
    if (m.type === 'snapshot') { v.offset = m.offset; v.term.write(v.text(m.data), () => { v.restored = true; v.onData?.(); }); }
    else if (m.type === 'data') v.term.write(v.text(m.data), () => { v.offset += m.data.length; v.last = [...v.last, ...m.data.slice(-300)].slice(-300); tell('ack', { session: m.id, n: m.data.length }); v.onData?.(); });
    else if (m.type === 'resize') v.term.write('', () => v.term.resize(m.cols, m.rows)); // in order with the output
    else if (m.type === 'exit') v.exit = m;
  };
});

function view(id, { renderer = 'webgl', scrollback = 5000, cols = 100, rows = 30 } = {}) {
  const el = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'view' })), shift = 8 * (views.size % 16);
  el.style.transform = `translate(${shift}px, ${shift}px)`;
  const term = new Terminal({ cols, rows, scrollback, fontSize: 12, fontFamily: 'Menlo', allowProposedApi: true });
  term.loadAddon(new Unicode11Addon.Unicode11Addon());
  term.unicode.activeVersion = '11';
  term.open(el);
  const decoder = new TextDecoder('utf-8', { ignoreBOM: true }); // see utf8() in lib/session.mjs
  const v = { id, el, term, offset: 0, renders: 0, last: [], text: (b) => decoder.decode(b, { stream: true }) };
  if (renderer === 'webgl') {
    v.webgl = new WebglAddon.WebglAddon();
    v.webgl.onContextLoss(() => { v.lost = Math.round(performance.now()); v.webgl.dispose(); v.webgl = null; }); // the DOM renderer takes over
    term.loadAddon(v.webgl);
  }
  term.onRender(() => { v.renders++; v.onRender?.(); });
  term.parser.registerOscHandler(7777, () => { v.done?.(); return true; }); // the end of a burst
  term.onData((d) => tell('input', { session: id, data: encoder.encode(d) }));
  views.set(id, v);
  return v;
}
const painted = async (v) => { await new Promise((r) => { v.onRender = r; v.term.refresh(0, v.term.rows - 1); }); v.onRender = null; await frame(); };
const quantile = (a, q) => a.toSorted((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * q))];

window.t = {
  ready: () => ready,
  call,
  /** Starts a program and shows its terminal. */
  async start({ file, args, env, cwd, copy, show = true, ...o }) {
    const { id, pid } = await call('start', { file, args, env, cwd, copy, cols: o.cols ?? 100, rows: o.rows ?? 30, scrollback: o.scrollback ?? 5000 });
    if (show) await t.show(id, o);
    return { id, pid };
  },
  /** Shows a terminal that already runs. Resolves once its screen is painted, with the time that took. */
  async show(id, o) {
    const t0 = performance.now(), v = view(id, o);
    await call('attach', { session: id });
    while (!v.restored) await new Promise((r) => { v.onData = r; });
    v.onData = null;
    const written = performance.now() - t0;
    if (!v.el.hidden) await painted(v);
    return { written, painted: performance.now() - t0 };
  },
  async dispose(id) {
    const v = views.get(id);
    await call('detach', { session: id });
    views.delete(id);
    // Given back by hand, the GPU memory is free after 5 seconds. Left to the garbage collector, that takes 20 to 40.
    for (const c of v.el.querySelectorAll('canvas')) c.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext();
    v.term.dispose(); v.el.remove();
  },
  hide(id, hidden = true) { views.get(id).el.hidden = hidden; },
  type(id, text) { tell('input', { session: id, data: encoder.encode(text) }); },
  gc: async () => { gc(); await call('gc'); gc(); },
  state: () => ({ visible: document.visibilityState, dpr: devicePixelRatio, closed: !!t.closed,
    views: [...views.values()].map((v) => ({ id: v.id, offset: v.offset, renders: v.renders, lost: v.lost, webgl: !!v.webgl, exit: v.exit })) }),
  /** The whole state of a terminal, with the number of bytes it has read and the last of them. */
  dump: (id) => new Promise((r) => {
    const v = views.get(id);
    v.term.write('', () => r({ offset: v.offset, last: v.last, dump: dumpTerminal(v.term) }));
  }),

  /** 100,000 lines in each terminal at once. Terminals without a view are done when their output stops. */
  async burst(ids, all = ids) {
    longest = 0;
    const t0 = performance.now(), waits = ids.map((id) => new Promise((r) => { views.get(id).done = r; }));
    for (const id of all) t.type(id, '\x02');
    await Promise.all(waits);
    if (all.length > ids.length) {
      const sizes = async () => (await call('list')).map((s) => s.offset).join();
      for (let last = ''; last !== (last = await sizes());) await sleep(250);
    }
    const parsed = performance.now() - t0;
    for (const id of ids) if (!views.get(id).el.hidden) await painted(views.get(id));
    return { parsed, painted: performance.now() - t0, longest };
  },
  /** Frame intervals for a while. */
  async frames(ms) {
    longest = 0;
    const out = [], end = performance.now() + ms;
    for (let last = await frame(); last < end;) { const now = await frame(); out.push(now - last); last = now; }
    return { n: out.length, p50: quantile(out, .5), p95: quantile(out, .95), max: Math.max(...out), longest, late: out.filter((x) => x > 1.5 * quantile(out, .5)).length };
  },
  /** From a key press to the echo: read by xterm.js, and in the frame after it was drawn. */
  async echo(id, n) {
    const v = views.get(id), out = [];
    for (let i = 0; i < n; i++) {
      await sleep(5 + Math.random() * 20);
      const key = 'abcdefghijklmnopqrstuvwxyz'[i % 26], t0 = performance.now(), read = new Promise((r) => { v.onData = r; });
      v.term.textarea.dispatchEvent(new KeyboardEvent('keydown', { key, keyCode: key.toUpperCase().charCodeAt(0), bubbles: true, cancelable: true }));
      const drawn = new Promise((r) => { read.then(() => { v.onRender = r; }); });
      await read;
      const parsed = performance.now() - t0;
      await drawn; v.onRender = null; await frame();
      out.push([parsed, performance.now() - t0]);
    }
    v.onData = null;
    return out;
  },
  /** How fast xterm.js reads log output that is already in memory. */
  async parse(renderer, scrollback, lines) {
    const v = view(-1, { renderer, scrollback }), chunks = [];
    for (let i = 0; i < lines; i += 1000) chunks.push(logLines(i, 1000));
    const bytes = chunks.reduce((n, c) => n + encoder.encode(c).length, 0), t0 = performance.now();
    longest = 0;
    await Promise.all(chunks.map((c) => new Promise((r) => v.term.write(c, r))));
    const ms = performance.now() - t0;
    views.delete(-1); v.term.dispose(); v.el.remove();
    return { bytes, ms, longest };
  },
  views, painted, view,
};
