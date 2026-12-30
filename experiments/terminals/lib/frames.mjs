// Length-prefixed frames on a stream: [u32 length][u8 kind][payload]. Orca's host uses the same layout.
export function frame(kind, ...parts) {
  const body = parts.map((p) => (typeof p === 'string' ? Buffer.from(p) : p));
  const head = Buffer.alloc(5);
  head.writeUInt32BE(body.reduce((n, b) => n + b.length, 0));
  head[4] = kind;
  return Buffer.concat([head, ...body]);
}
export function readFrames(socket, onFrame) {
  let chunks = [], size = 0;
  socket.on('data', (chunk) => {
    chunks.push(chunk);
    size += chunk.length;
    if (size < 5) return;
    let buf = chunks.length > 1 ? Buffer.concat(chunks) : chunks[0], at = 0;
    while (size - at >= 5 && size - at >= 5 + buf.readUInt32BE(at)) {
      const end = at + 5 + buf.readUInt32BE(at);
      onFrame(buf[at + 4], buf.subarray(at + 5, end));
      at = end;
    }
    chunks = at < size ? [buf.subarray(at)] : [];
    size -= at;
  });
}
export const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };

/** Request and reply over a socket: call(op, args) resolves with the answer to that request. */
export class Calls {
  next = 1; waiting = new Map();
  constructor(send) { this.send = send; }
  call(op, args = {}) {
    const id = this.next++;
    if (this.dead) return Promise.reject(this.dead);
    return new Promise((resolve, reject) => { this.waiting.set(id, { resolve, reject }); this.send({ id, op, ...args }); });
  }
  answer({ id, ok, payload, error }) {
    const w = this.waiting.get(id);
    this.waiting.delete(id);
    if (ok) w?.resolve(payload); else w?.reject(new Error(error));
  }
  fail(error) { this.dead = error; for (const w of this.waiting.values()) w.reject(error); this.waiting.clear(); }
}
