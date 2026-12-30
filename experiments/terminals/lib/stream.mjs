// Deterministic terminal output. The same seed always gives the same bytes, so a tester
// can rebuild any prefix of what a terminal printed without having recorded it.
const enc = new TextEncoder();
const rng = (seed) => () => { // mulberry32
  let t = (seed = (seed + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const WORDS = ('alpha beta gamma delta build test lint worker render commit branch merge review '
  + '漢字 表示 かな 한국어 ＡＢＣ 😀 🚀 ✅ éa ñ → │ ─ “quoted”').split(' ');

export class NumberedStream {
  /** kind 'wild' keeps changing every mode. 'app' and 'fullscreen' set theirs once at the start, as real programs do. */
  constructor(seed, { rows = 30, kind = 'wild' } = {}) {
    this.r = rng(seed); this.n = 0; this.rows = rows; this.alt = 0; this.kind = kind;
    if (kind !== 'wild') this.rest = enc.encode('\x1b[?2004h\x1b[?1004h\x1b[?1002h\x1b[?1006h\x1b[?25l\x1b[5 q\x1b]0;agent\x07' + (kind === 'fullscreen' ? '\x1b[?1049h' : ''));
  }
  int(a, b) { return a + Math.floor(this.r() * (b - a + 1)); }
  pick(a) { return a[this.int(0, a.length - 1)]; }
  sgr() {
    const c = () => this.int(0, 255);
    return this.pick([
      () => `\x1b[${this.pick([1, 2, 3, 4, 7, 9, 53])}m`,
      () => `\x1b[3${this.int(0, 7)}m`, () => `\x1b[9${this.int(0, 7)};4${this.int(0, 7)}m`,
      () => `\x1b[38;5;${c()}m`, () => `\x1b[48;5;${c()}m`,
      () => `\x1b[38;2;${c()};${c()};${c()}m`, () => `\x1b[48;2;${c()};${c()};${c()}m`,
      () => `\x1b[4:${this.int(2, 5)};58;2;${c()};${c()};${c()}m`,
      () => '\x1b[0m', () => '\x1b[0m', () => '\x1b[39;49m',
    ])();
  }
  text(words) {
    let s = '';
    for (let i = 0; i < words; i++) s += (this.r() < 0.3 ? this.sgr() : '') + this.pick(WORDS) + ' ';
    return s;
  }
  line() { return `#${String(this.n++).padStart(8, '0')} ${this.text(this.int(1, 26))}\x1b[0m`; }
  next() { // one update, as bytes
    const row = this.int(1, this.rows), roll = this.kind === 'app' ? this.r() * 0.8 : this.r();
    let s;
    if (this.kind === 'fullscreen') this.alt = 2; // stays on the alternate screen
    if (this.alt > 0) { // full-screen program
      s = roll < 0.75 ? `\x1b[${row};${this.int(1, 60)}H${this.line()}\x1b[K`
        : roll < 0.85 ? '\x1b[2J\x1b[H' + this.line()
          : roll < 0.95 ? `\x1b[3;${this.rows - 2}r\x1b[${this.rows - 2};1H\n${this.line()}\x1b[r` : '\x07';
      if (--this.alt === 0) s += '\x1b[?25h\x1b[?1049l';
    } else if (roll < 0.55) s = this.line() + '\r\n';
    else if (roll < 0.72) s = `\r\x1b[2K* working ${this.n} ${this.text(3)}\x1b[0m`; // status line repaint
    else if (roll < 0.80) s = `\x1b[${this.int(1, 6)}A\r\x1b[J${this.line()}\r\n${this.line()}\r\n`;
    else if (roll < 0.90) s = this.pick([
      '\x1b[?2004h', '\x1b[?2004l', '\x1b[?1000h', '\x1b[?1002h', '\x1b[?1003h', '\x1b[?1000l', '\x1b[?1006h',
      '\x1b[?1006l', '\x1b[?1004h', '\x1b[?1004l', '\x1b[?1h', '\x1b[?1l', '\x1b=', '\x1b>', '\x1b[?25l', '\x1b[?25h',
      '\x1b[2 q', '\x1b[5 q', '\x1b[0 q',
      // Without autowrap, a wide character at the margin leaves a row that no terminal could print again. ASCII only.
      `\x1b[?7l${'no wrap '.repeat(20)}\x1b[?7h\r\n`, `\r\x1b[4hinserted ${this.n} \x1b[4l`,
    ]);
    else if (roll < 0.92) s = `\x1b[5;${this.int(10, this.rows)}r\x1b[${this.rows};1H${this.line()}\n`; // scroll region
    else if (roll < 0.94) s = `\x1b[r\x1b[${this.rows};1H`;
    else if (roll < 0.955) s = '\x1b7'; // save cursor
    else if (roll < 0.97) s = '\x1b8' + this.line();
    else if (roll < 0.98) s = '\x1b(0lqqqk\x1b(B' + this.pick(['', '\x1b(0lqk\x0f']); // line drawing
    else if (roll < 0.985) s = `\x1b[${this.int(1, 99)}G\x1bH\r\t${this.line()}`; // tab stops
    else if (roll < 0.99) s = `\x1b]0;title ${this.n}\x07`;
    else if (roll < 0.995) s = `\x1b[${this.int(2, 9)}L${this.line()}`; // insert lines
    else { this.alt = this.int(3, 60); s = '\x1b[?1049h\x1b[2J\x1b[H'; }
    return enc.encode(s);
  }
  bytes(n) { // the next n bytes, cut wherever that lands
    const out = Buffer.alloc(n);
    let at = 0;
    while (at < n) {
      const chunk = this.rest?.length ? this.rest : this.next();
      const take = Math.min(chunk.length, n - at);
      out.set(chunk.subarray(0, take), at);
      this.rest = chunk.subarray(take);
      at += take;
    }
    return out;
  }
}
