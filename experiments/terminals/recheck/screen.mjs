// Everything a person could see or scroll to, read through xterm's public interface only.
// An empty cell can carry a style. Bold or italic cannot be seen there, but both renderers paint inverse colors,
// so those cells are listed apart.
export function read(term) {
  const { normal, alternate, active } = term.buffer, cell = normal.getNullCell(), out = [], blocks = [];
  for (const b of active.type === 'alternate' ? [normal, alternate] : [normal]) {
    out.push(`${b.type} ${b.length} ${b.baseY}`);
    for (let y = 0; y < b.length; y++) {
      const line = b.getLine(y);
      let s = line.isWrapped ? '>' : ' ';
      for (let x = 0; x < term.cols; x++) {
        const c = line.getCell(x, cell);
        if (!c.getChars()) {
          s += [c.getWidth(), c.getBgColorMode(), c.getBgColor()].join(',') + ';';
          if (c.getWidth() && c.isInverse()) blocks.push(`${b.type} ${y} ${x}`);
          continue;
        }
        s += [c.getChars(), c.getWidth(), c.getFgColorMode(), c.getFgColor(), c.getBgColorMode(), c.getBgColor(), +!!c.isBold(), +!!c.isDim(),
          +!!c.isItalic(), +!!c.isUnderline(), +!!c.isInverse(), +!!c.isInvisible(), +!!c.isStrikethrough()].join(',') + ';';
      }
      out.push(s);
    }
  }
  const m = term.modes;
  out.push(`${active.type} ${active.cursorX} ${active.cursorY} ` + JSON.stringify(Object.fromEntries(Object.keys(Object.getPrototypeOf(m)).concat(Object.keys(m)).map((k) => [k, m[k]]))));
  return { lines: out, blocks };
}
