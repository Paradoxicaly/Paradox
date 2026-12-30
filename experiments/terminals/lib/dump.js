// Everything a person or a program could notice about a terminal, in a form that can be compared.
// Runs in Node and in the page. Reads xterm's private fields, which only the tests need.
globalThis.dumpTerminal = (term) => {
  const core = term._core, ih = core._inputHandler;
  const color = (mode, c) => (mode === 0x1000000 ? 0x2000000 : mode) + ':' + c; // color 5 of 16 is color 5 of 256
  const attr = (a) => [color(a.getFgColorMode(), a.getFgColor()), color(a.getBgColorMode(), a.getBgColor()),
    a.isUnderline() ? a.getUnderlineStyle() + ':' + (a.isUnderlineColorDefault() ? '' : a.getUnderlineColor()) : '',
    ...[a.isBold(), a.isDim(), a.isItalic(), a.isBlink(), a.isInverse(), a.isInvisible(), a.isStrikethrough(),
      a.isOverline()].map((v) => (v ? 1 : 0))].join();
  const lines = (buf) => {
    const out = [], cell = buf.getNullCell();
    for (let y = 0; y < buf.length; y++) {
      const line = buf.getLine(y);
      let s = line.isWrapped && y > 0 ? '~' : '', last = '';
      for (let x = 0; x < term.cols; x++) {
        line.getCell(x, cell);
        if (!cell.getWidth()) continue; // second half of a wide character
        // An empty cell counts by its background only. Half of an overwritten wide character can also carry an
        // underline, which no escape sequence can recreate.
        const empty = !cell.getChars(), a = empty ? color(cell.getBgColorMode(), cell.getBgColor()) : attr(cell);
        if (a !== last) { s += `{${a}}`; last = a; }
        s += cell.getChars() || (cell.getWidth() ? '·' : '');
      }
      out.push(s);
    }
    return out;
  };
  const inner = (b) => ({
    x: b.x, y: b.y, top: b.scrollTop, bottom: b.scrollBottom, savedX: Math.min(b.savedX, term.cols - 1),
    savedY: Math.max(b.savedY - b.ybase, 0), savedPen: attr(b.savedCurAttrData), savedCharset: !!b.savedCharset,
    tabs: Object.keys(b.tabs).filter((k) => b.tabs[k] && k < term.cols).join(),
  });
  const alt = term.buffer.active.type === 'alternate', bufs = core._bufferService.buffers;
  return {
    cells: { normal: lines(term.buffer.normal), alternate: alt ? lines(term.buffer.alternate) : null },
    cursor: { x: term.buffer.active.cursorX, y: term.buffer.active.cursorY, hidden: !!core.coreService.isCursorHidden,
      style: core.coreService.decPrivateModes.cursorStyle, blink: core.coreService.decPrivateModes.cursorBlink },
    screen: { active: term.buffer.active.type, cols: term.cols, rows: term.rows },
    modes: { ...term.modes, mouseEncoding: core.coreMouseService.activeEncoding },
    hidden: { pen: attr(ih._curAttrData), active: inner(bufs.active), saved: alt ? inner(bufs.normal) : null,
      charset: [core._charsetService.glevel, !!core._charsetService.charset], title: ih._windowTitle },
  };
};
globalThis.diffDumps = (a, b) => { // names of the parts that differ, with a first example
  const out = {};
  for (const part of Object.keys(a)) {
    if (JSON.stringify(a[part]) === JSON.stringify(b[part])) continue;
    out[part] = [];
    for (const k of Object.keys(a[part])) {
      const x = a[part][k], y = b[part][k];
      if (JSON.stringify(x) === JSON.stringify(y)) continue;
      if (Array.isArray(x) && Array.isArray(y) && k !== 'charset') {
        const i = x.findIndex((v, n) => v !== y[n]);
        out[part].push(`${k}: ${x.length} vs ${y.length} lines, first at ${i}\n   want ${x[i]}\n   got  ${y[i]}`);
      } else out[part].push(`${k}: want ${JSON.stringify(x)?.slice(0, 300)} got ${JSON.stringify(y)?.slice(0, 300)}`);
    }
  }
  return out;
};
