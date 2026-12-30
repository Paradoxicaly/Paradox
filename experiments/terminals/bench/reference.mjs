// What a terminal must look like after a given number of bytes of a numbered stream.
import { createHash } from 'node:crypto';
import '../lib/dump.js';
import { utf8 } from '../lib/session.mjs';
import { headlessTerminal } from '../lib/snapshot.mjs';
import { NumberedStream } from '../lib/stream.mjs';

export class Reference {
  bytes = Buffer.alloc(0); at = 0;
  constructor(seed, size, kind) { this.stream = new NumberedStream(seed, { kind }); this.size = size; this.reset(); }
  reset() { this.term = headlessTerminal(this.size); this.text = utf8(); this.at = 0; }
  upTo(offset) { // all bytes printed so far are kept, to compare any part of them
    if (this.bytes.length < offset) this.bytes = Buffer.concat([this.bytes, this.stream.bytes(offset - this.bytes.length + (4 << 20))]);
    return this.bytes;
  }
  /** Where these bytes stand in the stream, for a route that does not know. */
  find(last) {
    for (let end = this.at + (8 << 20); ; end += 8 << 20) {
      const i = this.upTo(end).indexOf(last, Math.max(0, this.at - (1 << 20)));
      if (i >= 0) return i + last.length;
      if (end > this.at + (64 << 20)) return -1;
    }
  }
  async dump(offset) {
    if (offset < this.at) this.reset();
    const part = this.upTo(offset).subarray(this.at, offset);
    await new Promise((r) => this.term.write(this.text(part), r));
    this.at = offset;
    return dumpTerminal(this.term);
  }
  sha256(from, to) { return createHash('sha256').update(this.upTo(to).subarray(from, to)).digest('hex'); }
}
/** Names of the parts that differ. An empty list means that nothing does. */
export function differences(want, got, rows) {
  const d = diffDumps(want, got), out = Object.keys(d);
  const visible = (x) => JSON.stringify([x.cells.alternate ?? x.cells.normal.slice(-rows), x.cursor]);
  return { parts: out, visible: visible(want) === visible(got), detail: Object.values(d).flat().map((x) => x.slice(0, 600)) };
}
