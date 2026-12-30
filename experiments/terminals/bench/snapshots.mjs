// The core of route 1 and 2 without any app: text that recreates a terminal at any byte of its output.
import serialize from '@xterm/addon-serialize';
import headless from '@xterm/headless';
import '../lib/dump.js';
import { utf8 } from '../lib/session.mjs';
import { headlessTerminal, snapshot, Tail } from '../lib/snapshot.mjs';
import { NumberedStream } from '../lib/stream.mjs';
import { quantile } from './app.mjs';

const write = (term, data) => new Promise((r) => term.write(data, r));
const SIZE = { cols: 100, rows: 30, scrollback: 1000 };

/** Cuts a stream at random bytes. The restored terminal must be the same now, and still be after more output. */
export async function snapshots(how, seeds) {
  const out = { how, compared: 0, identical: 0, differ: {} }, ms = [], sizes = [];
  for (let seed = 1; seed <= seeds; seed++) {
    let rnd = seed * 7919;
    const random = () => (rnd = (rnd * 1103515245 + 12345) % 2147483648) / 2147483648;
    const stream = new NumberedStream(seed), full = headlessTerminal(SIZE), tail = new Tail(), addon = new serialize.SerializeAddon(), textFull = utf8();
    full.loadAddon(addon);
    let restored = null, text;
    const compare = () => {
      const d = diffDumps(dumpTerminal(full), dumpTerminal(restored));
      out.compared++;
      if (!Object.keys(d).length) out.identical++;
      for (const [part, list] of Object.entries(d)) for (const x of list) { const k = `${part}: ${x.split(':')[0]}`; out.differ[k] = (out.differ[k] ?? 0) + 1; }
    };
    for (let cut = 0; cut < 12; cut++) {
      const bytes = stream.bytes(1 + Math.floor(random() * 40000));
      await write(full, textFull(bytes));
      tail.push(bytes);
      if (restored) { await write(restored, text(bytes)); compare(); }
      const t0 = performance.now(), snap = how === 'ours' ? snapshot(full, tail) : Buffer.from(addon.serialize());
      ms.push(performance.now() - t0); sizes.push(snap.length / 1024);
      restored = headlessTerminal(SIZE); text = utf8();
      await write(restored, text(snap));
      compare();
    }
  }
  return { ...out, ms: { p50: quantile(ms, .5), p95: quantile(ms, .95) }, kilobytes: { p50: quantile(sizes, .5), p95: quantile(sizes, .95) } };
}

/** Characters that xterm.js loses when a chunk of bytes ends inside them, and none when it gets text. */
export async function splitCharacters() {
  const chars = [...'“”‘’–—…•†、。「」é漢😀─→✓'], lost = { bytes: [], text: [] };
  for (const c of chars) for (const how of ['bytes', 'text']) {
    const b = Buffer.from(c), text = utf8();
    for (let cut = 1; cut < b.length; cut++) {
      const term = new headless.Terminal({ cols: 20, rows: 2, allowProposedApi: true });
      for (const part of [b.subarray(0, cut), b.subarray(cut)]) await write(term, how === 'text' ? text(part) : new Uint8Array(part));
      if (term.buffer.active.getLine(0).translateToString(true) !== c && !lost[how].includes(c)) lost[how].push(c);
    }
  }
  return { tried: chars.join(''), lostAsBytes: lost.bytes.join(''), lostAsText: lost.text.join('') };
}
