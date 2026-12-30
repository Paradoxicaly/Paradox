import {
  RangeSet,
  RangeValue,
  StateField,
  type EditorState,
  type Range,
  type Text,
  type Transaction,
} from '@codemirror/state'

type Kind = 'properties' | 'fence' | 'table' | 'evidence'
export class Block extends RangeValue {
  readonly kind: Kind
  readonly info: string
  readonly closed: boolean

  constructor(kind: Kind, info = '', closed = true) {
    super()
    this.kind = kind
    this.info = info
    this.closed = closed
  }

  eq(other: Block) {
    return this.kind === other.kind && this.info === other.info && this.closed === other.closed
  }
}

type Region = { from: number; to: number }
type Index = { ranges: RangeSet<Block>; dirty: Region[] }

const opener = /^ {0,3}(`{3,}|~{3,})[ \t]*(.*)\r?$/
const separator = /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/
const card = /^\s*\[(?:[^\]\\]|\\.)+\]\((paradox:\/\/[^\s]+)\)\s*$/
const propertyEnd = /^(?:---|\.\.\.)\s*$/

export function cells(line: string) {
  const result: { text: string; offset: number }[] = []
  let start = 0
  for (let i = 0; i <= line.length; i++) {
    if (line[i] === '\\' && i + 1 < line.length) {
      i++
      continue
    }
    if (i < line.length && line[i] !== '|') continue
    const raw = line.slice(start, i)
    if (raw.trim() || (start && i < line.length)) {
      result.push({ text: raw.trim().replace(/\\\|/g, '|'), offset: start + raw.length - raw.trimStart().length })
    }
    start = i + 1
  }
  return result
}

function frontmatterEnd(doc: Text) {
  const lines = doc.iterLines(2)
  let end = doc.line(1).to
  while (!lines.next().done) {
    end += lines.value.length + 1
    if (propertyEnd.test(lines.value)) return end
  }
  return -1
}

// Stop at the first unchanged line on which both scans are outside a block.
// Removing a closing fence can legitimately invalidate the rest of a note.
function scan(doc: Text, from: number, through: number, old: RangeSet<Block>) {
  const add: Range<Block>[] = []
  if (from === 0 && doc.lines > 1 && /^---\s*$/.test(doc.line(1).text)) {
    const end = frontmatterEnd(doc)
    if (end >= 0) {
      add.push(new Block('properties').range(0, end))
      from = end + 1
    }
  }
  if (from > doc.length) return { add, to: doc.length }
  const lines = doc.iterLines(doc.lineAt(from).number)
  let text = lines.next().value
  function advance() {
    from += text.length + 1
    text = lines.next().value
  }
  while (from <= doc.length) {
    if (from > through) {
      old.between(from, from, (a, b) => {
        if (a < from) through = b
      })
      if (from > through) break
    }
    const start = from,
      line = text
    advance()
    const fence = opener.exec(line)
    if (fence && !(fence[1][0] === '`' && fence[2].includes('`'))) {
      const close = new RegExp('^ {0,3}' + fence[1][0] + '{' + fence[1].length + ',}[ \\t\\r]*$')
      while (from <= doc.length && !close.test(text)) advance()
      const closed = from <= doc.length
      if (closed) advance()
      add.push(new Block('fence', fence[2].trim().split(/\s+/)[0], closed).range(start, from - 1))
    } else if (
      line.includes('|') &&
      text.includes('|') &&
      separator.test(text) &&
      cells(line).length === cells(text).length
    ) {
      advance()
      while (from <= doc.length && text.includes('|') && !opener.test(text)) advance()
      add.push(new Block('table').range(start, from - 1))
    } else if (line.includes('paradox://')) {
      const evidence = card.exec(line)
      if (evidence) add.push(new Block('evidence', evidence[1]).range(start, from - 1))
    }
  }
  return { add, to: from - 1 }
}

export function buildBlocks(doc: Text): Index {
  const { add } = scan(doc, 0, doc.length, RangeSet.empty)
  return { ranges: RangeSet.of(add), dirty: [] }
}

function updateBlocks(index: Index, tr: Transaction): Index {
  if (!tr.docChanged) return index
  const doc = tr.newDoc
  let ranges = index.ranges.map(tr.changes)
  const dirty: Region[] = []
  tr.changes.iterChangedRanges((_a, _b, start, end) => {
    const first = doc.lineAt(start),
      lastLine = doc.lineAt(end)
    const block = ranges.iter(start)
    if (
      block.value?.kind === 'fence' &&
      first.from > block.from &&
      lastLine.to < block.to &&
      !/^ {0,3}(?:`{3,}|~{3,}|---|\.\.\.)[ \t]*$/m.test(doc.sliceString(first.from, lastLine.to))
    )
      return
    let from = doc.line(Math.max(1, first.number - 2)).from
    const through = doc.line(Math.min(doc.lines, lastLine.number + 2)).to
    ranges.between(from, from, (a) => {
      from = doc.lineAt(a).from
    })
    // A newly typed terminator can close a previously unmatched first line.
    if (
      from &&
      /^---\s*$/.test(doc.line(1).text) &&
      ranges.iter().value?.kind !== 'properties' &&
      /^(---|\.\.\.)\s*$/m.test(doc.sliceString(from, through))
    )
      from = 0
    const last = dirty.at(-1)
    if (last && last.from <= from && last.to >= through) return
    const { add, to } = scan(doc, from, through, ranges)
    ranges = ranges.update({
      filterFrom: from,
      filterTo: to,
      filter: (a, b) => b < from || a > to,
      add,
    })
    dirty.push({ from, to })
  })
  return { ranges, dirty }
}

export const blocks = StateField.define<Index>({
  create: (state) => buildBlocks(state.doc),
  update: updateBlocks,
})

export function blockAt(state: EditorState, pos: number): Range<Block> | null {
  const cursor = state.field(blocks).ranges.iter(pos)
  return cursor.value && cursor.from <= pos ? cursor.value.range(cursor.from, cursor.to) : null
}
