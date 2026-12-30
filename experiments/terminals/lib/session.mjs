// One terminal: what its program printed so far, an invisible copy of the screen, and the views that follow it.
import { headlessTerminal, snapshot, Tail } from './snapshot.mjs';

const HIGH = 1 << 20, LOW = 1 << 18; // bytes a slow view may fall behind before the program has to wait

/** Bytes to text. xterm.js 6.0.0 loses characters such as “ — … • when a chunk of bytes ends after their second
 *  byte (it takes 0x80 for "nothing left over"), so it only ever gets text. The page must do the same. */
export function utf8() {
  const d = new TextDecoder('utf-8', { ignoreBOM: true });
  return (bytes) => d.decode(bytes, { stream: true });
}

/** Sends output to one view: at once when it was quiet, else collected for 4 ms. */
class View {
  chunks = []; size = 0; unacked = 0; last = 0; timer = null; ready = false;
  constructor(session, send) { this.session = session; this.send = send; }
  push(bytes) {
    this.chunks.push(bytes);
    this.size += bytes.length;
    if (this.ready && !this.timer) this.timer = performance.now() - this.last > 8 ? setImmediate(this.flush) : setTimeout(this.flush, 4);
  }
  flush = () => {
    this.timer = null;
    if (!this.size) return;
    const all = new Uint8Array(this.size); // its own memory: a slice would drag its whole buffer through IPC
    let at = 0;
    for (const c of this.chunks) { all.set(c, at); at += c.length; }
    this.chunks = []; this.size = 0; this.last = performance.now();
    this.unacked += all.length;
    this.send('data', all);
  };
  close() { clearImmediate(this.timer); clearTimeout(this.timer); }
}

export class Session {
  offset = 0; // bytes received from the program
  parsed = 0; // bytes the invisible copy has read
  silentUntil = 0; // before this offset the output is a replay, and its questions were answered long ago
  views = new Set(); paused = false; exit = null;
  constructor(pty, { cols, rows, scrollback = 5000, copy = true, checkpoint = null }) {
    this.pty = pty; this.size = { cols, rows, scrollback };
    if (copy) {
      this.term = headlessTerminal(this.size); this.tail = new Tail(); this.text = utf8();
      // Programs ask their terminal things, such as where the cursor is. A view answers, and without one the copy does.
      this.term.onData((d) => { if (this.parsed >= this.silentUntil && ![...this.views].some((v) => v.from <= this.parsed)) this.pty.write(Buffer.from(d)); });
    }
    if (checkpoint) { // text that recreates the screen at an earlier offset. The bytes after it follow as output.
      this.offset = this.parsed = checkpoint.offset;
      this.term.write(this.text(checkpoint.data), () => this.tail.push(checkpoint.data));
    }
  }
  output = (bytes) => {
    this.offset += bytes.length;
    this.term?.write(this.text(bytes), () => { this.parsed += bytes.length; this.tail.push(bytes); if (this.paused) this.flow(); });
    for (const v of this.views) v.push(bytes);
    this.flow();
  };
  flow() { // the program waits when a view, or the copy, is too far behind
    let behind = Math.max(this.term ? this.offset - this.parsed : 0, this.unsaved?.() ?? 0);
    for (const v of this.views) behind = Math.max(behind, v.unacked + v.size);
    if (!this.paused && behind > HIGH) { this.paused = true; this.pty.pause(); }
    else if (this.paused && behind < LOW) { this.paused = false; this.pty.resume(); }
  }
  /** The screen at an exact byte offset. */
  snapshot() {
    return new Promise((r) => this.term.write('', () => r({ offset: this.parsed, data: snapshot(this.term, this.tail) })));
  }
  /** A new view gets the screen first, then every byte after it. */
  async attach(send) {
    const view = new View(this, send);
    this.views.add(view); // collects from now on
    const from = view.from = this.offset;
    const snap = this.term ? await this.snapshot() : { offset: from, data: Buffer.alloc(0) };
    if (snap.offset !== from) throw new Error(`snapshot at ${snap.offset}, view from ${from}`);
    send('snapshot', new Uint8Array(snap.data), snap.offset);
    view.ready = true;
    view.flush();
    return view;
  }
  ack(view, n) { view.unacked -= n; if (this.paused) this.flow(); }
  detach(view) { view.close(); this.views.delete(view); this.flow(); }
  /** Copy and views change size at the same place in the output, so that they wrap the same text. */
  resize(cols, rows) {
    Object.assign(this.size, { cols, rows });
    this.pty.resize(cols, rows);
    this.term?.write('', () => this.term.resize(cols, rows));
    for (const v of this.views) { clearImmediate(v.timer); clearTimeout(v.timer); v.flush(); v.send('resize', null, 0, { cols, rows }); }
  }
}
