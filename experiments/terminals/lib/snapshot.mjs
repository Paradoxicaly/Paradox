// A snapshot is text that turns a fresh terminal of the same size into the same terminal. Reading needs
// xterm's private fields. Writing uses ordinary escape sequences, so any version can restore it.
// xterm's own SerializeAddon was tried first. See RESULTS.md for what it leaves out.
import headless from '@xterm/headless';
import unicode11 from '@xterm/addon-unicode11';

export function headlessTerminal({ cols, rows, scrollback }) {
  const term = new headless.Terminal({ cols, rows, scrollback, allowProposedApi: true, logLevel: 'off' });
  term.loadAddon(new unicode11.Unicode11Addon());
  term.unicode.activeVersion = '11'; // must match the visible terminal, or wide characters shift the row
  return term;
}

/** Bytes of an escape sequence or UTF-8 character that has begun but not ended. */
export class Tail {
  held = []; mode = ''; need = 0;
  push(chunk) {
    for (const b of chunk) {
      if (this.mode === 'utf8') {
        if ((b & 0xc0) === 0x80) { this.held.push(b); if (--this.need === 0) this.end(); continue; }
        this.end();
      }
      if (b === 0x1b) { this.held = [b]; this.mode = 'esc'; continue; }
      if (!this.mode) {
        if (b >= 0xc2 && b < 0xf5) { this.held = [b]; this.mode = 'utf8'; this.need = b < 0xe0 ? 1 : b < 0xf0 ? 2 : 3; }
        continue;
      }
      if (b === 0x18 || b === 0x1a) { this.end(); continue; }
      if (this.mode === 'string') { if (b === 7) this.end(); else this.held.push(b); continue; }
      if (b < 0x20) continue; // a control character inside a sequence has already taken effect
      this.held.push(b);
      if (this.mode === 'esc') {
        if (b === 0x5b) this.mode = 'csi';
        else if (b === 0x5d || b === 0x50 || b === 0x58 || b === 0x5e || b === 0x5f) this.mode = 'string';
        else if (b >= 0x30) this.end();
      } else if (b >= 0x40) this.end();
    }
  }
  end() { this.held = []; this.mode = ''; }
}

const at = (y, x) => `\x1b[${y + 1};${x + 1}H`;
const color = (mode, c, base) => mode === 0 ? '' : mode === 3 ? `;${base + 8};2;${c >>> 16 & 255};${c >>> 8 & 255};${c & 255}`
  : mode === 1 && base < 50 ? `;${c < 8 ? base + c : base + 52 + c}` : `;${base + 8};5;${c}`;
const background = (a) => color(a.getBgColorMode() >>> 24, a.getBgColor(), 40);
function sgr(a) { // absolute, from a cell or from the terminal's own pen
  let p = '0';
  if (a.isBold()) p += ';1';
  if (a.isDim()) p += ';2';
  if (a.isItalic()) p += ';3';
  // A link counts as underlined, so the flag and the style that was really set are read from the raw bits.
  const underline = a.fg & 0x10000000 && ((a.hasExtendedAttrs() && a.extended._ext >>> 26 & 7) || 1);
  if (underline) p += underline > 1 ? `;4:${underline}` : ';4';
  if (a.isBlink()) p += ';5';
  if (a.isInverse()) p += ';7';
  if (a.isInvisible()) p += ';8';
  if (a.isStrikethrough()) p += ';9';
  if (a.isOverline()) p += ';53';
  p += color(a.getFgColorMode() >>> 24, a.getFgColor(), 30) + background(a);
  if (underline && !a.isUnderlineColorDefault()) p += color(a.getUnderlineColorMode() >>> 24, a.getUnderlineColor(), 50);
  return `\x1b[${p}m`;
}

function openLink(term, a) { // the escape sequence for the link of a cell, or for no link
  const d = a.hasExtendedAttrs() && a.extended.urlId && term._core._oscLinkService.getLinkData(a.extended.urlId);
  return d ? `\x1b]8;${d.id ? 'id=' + d.id : ''};${d.uri}\x07` : NO_LINK;
}
const NO_LINK = '\x1b]8;;\x07';

function cells(term, buf) { // every row from the top of the scrollback, keeping soft wraps
  const cols = term.cols, cell = buf.getNullCell();
  let s = '', pen = '\x1b[0m', link = NO_LINK;
  const setPen = (next) => { if (next !== pen) s += pen = next; };
  const setLink = (next) => { if (next !== link) s += link = next; };
  const erase = (cell, n) => { setLink(NO_LINK); setPen(`\x1b[0${background(cell)}m`); s += `\x1b[${n}X`; };
  let dirty = false; // the row was made by scrolling with a colored pen
  for (let y = 0; y < buf.length; y++) {
    const line = buf.getLine(y), wraps = buf.getLine(y + 1)?.isWrapped && y + 1 < buf.length;
    let x = 0;
    while (x < cols) {
      line.getCell(x, cell);
      if (cell.getChars()) {
        setLink(openLink(term, cell));
        setPen(sgr(cell));
        s += cell.getChars();
        x += cell.getWidth();
        continue;
      }
      const key = cell.getBgColorMode() + cell.getBgColor();
      let n = 1;
      while (x + n < cols && !line.getCell(x + n, cell).getChars() && cell.getBgColorMode() + cell.getBgColor() === key) n++;
      line.getCell(x, cell);
      x += n;
      if (x < cols || dirty || cell.getBgColorMode()) erase(cell, n);
      if (x < cols) s += `\x1b[${n}C`;
    }
    dirty = false;
    if (y + 1 === buf.length) break;
    if (!wraps) { setLink(NO_LINK); if (!/^\x1b\[0(;[1-9]|;53)*m$/.test(pen)) setPen('\x1b[0m'); s += '\r\n'; continue; }
    // The next row is a soft wrap, which only printing past the margin can make.
    line.getCell(cols - 1, cell);
    const blank = !cell.getChars() && cell.getWidth(), blankCell = blank && sgr(cell), next = buf.getLine(y + 1).getCell(0);
    if (!blank && next.getChars()) { dirty = !!next.getBgColorMode(); continue; } // its first character wraps by itself
    setLink(NO_LINK); setPen('\x1b[0m');
    if (blank) s += `\x1b[${cols}Gx`;
    s += 'x\r\x1b[X'; // wrap, then remove what was printed for it
    if (blank) { s += `\x1b[A\x1b[${cols}G`; setPen(blankCell); s += '\x1b[X'; setPen('\x1b[0m'); s += '\x1b[B\r'; }
  }
  setLink(NO_LINK);
  return s + '\x1b[0m';
}

export function snapshot(term, tail) {
  const core = term._core, service = core.coreService, dec = service.decPrivateModes, charsets = core._charsetService;
  const { normal, alt } = core._bufferService.buffers, isAlt = term.buffer.active.type === 'alternate';
  const pen = core._inputHandler._curAttrData;
  // DEC line drawing. Restoring a saved cursor changes the active set without changing its slot.
  const isLine = (g) => (g === charsets.glevel ? charsets.charset : charsets._charsets[g])?.q === '─';
  const extras = (b) => { // tab stops, saved cursor and scroll region belong to each buffer
    const tabs = Object.keys(b.tabs).filter((k) => b.tabs[k] && k < term.cols).map(Number); // older, wider ones remain in the table
    let s = '';
    if (tabs.some((t) => t % 8) || tabs.length !== Math.ceil(term.cols / 8)) {
      s += '\x1b[3g' + tabs.map((t) => `\x1b[${t + 1}G\x1bH`).join('');
    }
    s += at(Math.max(b.savedY - b.ybase, 0), Math.min(b.savedX, term.cols - 1)) + sgr(b.savedCurAttrData)
      + (b.savedCharset ? '\x1b(0\x1b7\x1b(B' : '\x1b7');
    if (b.scrollTop !== 0 || b.scrollBottom !== term.rows - 1) s += `\x1b[${b.scrollTop + 1};${b.scrollBottom + 1}r`;
    return s;
  };
  let s = cells(term, term.buffer.normal) + extras(normal);
  // ?47h, because ?1049h would save the cursor again
  if (isAlt) s += at(normal.y, normal.x) + '\x1b[0m\x1b[?47h\x1b[H' + cells(term, term.buffer.alternate) + extras(alt);

  const b = isAlt ? alt : normal, view = term.buffer.active, line = view.getLine(view.baseY + b.y);
  s += sgr(pen) + openLink(term, pen);
  for (let g = 0; g < 4; g++) if (isLine(g)) s += `\x1b${'()*+'[g]}0`;
  if (charsets.glevel) s += ['', '\x0e', '\x1bn', '\x1bo'][charsets.glevel];
  const m = term.modes, on = (flag, n) => { if (flag) s += `\x1b[?${n}h`; };
  on(m.applicationCursorKeysMode, 1); on(m.applicationKeypadMode, 66); on(m.bracketedPasteMode, 2004);
  on(m.reverseWraparoundMode, 45); on(m.sendFocusMode, 1004); on(m.synchronizedOutputMode, 2026);
  const mouse = { x10: 9, vt200: 1000, drag: 1002, any: 1003 }[m.mouseTrackingMode];
  on(mouse, mouse);
  const encoding = { SGR: 1006, SGR_PIXELS: 1016 }[core.coreMouseService.activeEncoding];
  on(encoding, encoding);
  if (m.insertMode) s += '\x1b[4h';
  if (!m.wraparoundMode) s += '\x1b[?7l';
  if (service.isCursorHidden) s += '\x1b[?25l';
  if (dec.cursorStyle) s += `\x1b[${{ block: 1, underline: 3, bar: 5 }[dec.cursorStyle] + (dec.cursorBlink ? 0 : 1)} q`;
  if (core._inputHandler._windowTitle) s += `\x1b]0;${core._inputHandler._windowTitle}\x07`;
  if (dec.origin) s += '\x1b[?6h';
  const y = b.y - (dec.origin ? b.scrollTop : 0), joins = core._inputHandler._parser.precedingJoinState;
  if (b.x > 0 && (b.x === term.cols || joins)) {
    // Print the last character again. Only that restores a pending wrap, or lets a combining mark that is still to
    // come attach to it. In the second case nothing may follow, and the pen is already right.
    const cell = line.getCell(b.x - 1).getWidth() ? line.getCell(b.x - 1) : line.getCell(b.x - 2);
    s += at(y, b.x - cell.getWidth()) + (m.insertMode ? `\x1b[${cell.getWidth()}P` : '')
      + openLink(term, cell) + sgr(cell) + (cell.getChars() || ' ') + (joins ? '' : sgr(pen) + openLink(term, pen));
  } else s += at(y, b.x);
  return Buffer.concat([Buffer.from(s), Buffer.from(tail.held)]);
}
