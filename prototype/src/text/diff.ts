// A unified diff that is also the editor. The document is the new version of the
// file, and removed lines are drawn between its lines. So "edit in place" needs
// no second surface, and one text engine draws code, diffs and notes.

import type { Chunk } from '@codemirror/merge'
import type { Language } from '@codemirror/language'
import { highlightTree } from '@lezer/highlight'
import { EditorState, RangeSetBuilder, StateEffect, StateField, Text, type Extension, type Range } from '@codemirror/state'
import { Decoration, EditorView, ViewPlugin, WidgetType, type DecorationSet, type ViewUpdate } from '@codemirror/view'
import { chunksBetween, regionsOf } from './lines'
import { codeStyle } from './theme'

const MARGIN = 3
const SMALLEST_FOLD = 8

const text = (source: string) => Text.of(source.split('\n'))

export const unfold = StateEffect.define<number | 'all'>()
/** Line numbers in the new version that differ from the version a check has seen. */
export const setBreaks = StateEffect.define<number[]>()
export const setCurrent = StateEffect.define<number | null>()
export const setYours = StateEffect.define<readonly number[]>()
export interface Match { from: number; to: number; removed?: number }
export const setMatch = StateEffect.define<Match | null>()

interface Options {
  base: string
  language: Language | null
  /** Show every line instead of folding what did not change. */
  whole?: boolean
}

/** Splits code into spans with the same classes the editor uses. */
function paint(target: HTMLElement, code: string, from: number, to: number, spans: Span[]) {
  let at = from
  for (const span of spans) {
    if (span.to <= from) continue
    if (span.from >= to) break
    const start = Math.max(span.from, from)
    const end = Math.min(span.to, to)
    if (start > at) target.append(code.slice(at, start))
    const node = document.createElement('span')
    node.className = span.name
    node.textContent = code.slice(start, end)
    target.append(node)
    at = end
  }
  if (at < to) target.append(code.slice(at, to))
}

interface Span { from: number; to: number; name: string }

function spansOf(code: string, language: Language | null): Span[] {
  if (!language || code.length > 400_000) return []
  const spans: Span[] = []
  highlightTree(language.parser.parse(code), codeStyle, (from, to, name) => spans.push({ from, to, name }))
  return spans
}

class Removed extends WidgetType {
  constructor(readonly source: Source, readonly fromLine: number, readonly toLine: number, readonly words: readonly { from: number; to: number }[], readonly match?: Match) { super() }
  eq(other: Removed) {
    return other.source === this.source && other.match === this.match && other.fromLine === this.fromLine && other.toLine === this.toLine
      && other.words.length === this.words.length && other.words.every((w, i) => w.from === this.words[i].from && w.to === this.words[i].to)
  }
  toDOM() {
    const box = document.createElement('div')
    box.className = 'd-removed'
    for (let n = this.fromLine; n <= this.toLine; n++) {
      const line = this.source.base.line(n)
      const row = document.createElement('div')
      row.className = 'd-old'
      row.dataset.n = String(n)
      row.style.cssText = hang(line.text)
      const hit = this.match?.removed === n ? this.match : null
      const words = hit ? [{ from: line.from + hit.from, to: line.from + hit.to }] : partly(line, this.words)
      if (!words.length) paint(row, this.source.code, line.from, line.to, this.source.spans)
      else {
        let at = line.from
        for (const word of words) {
          const { from: start, to: end } = word
          paint(row, this.source.code, at, start, this.source.spans)
          const mark = document.createElement('span')
          mark.className = hit ? 'd-match' : 'd-old-word'
          paint(mark, this.source.code, start, end, this.source.spans)
          row.append(mark)
          at = end
        }
        paint(row, this.source.code, at, line.to, this.source.spans)
      }
      if (line.from === line.to) row.append('​')
      box.append(row)
    }
    return box
  }
  get estimatedHeight() { return (this.toLine - this.fromLine + 1) * 20 }
  ignoreEvent() { return false }
}

class Fold extends WidgetType {
  constructor(readonly lines: number) { super() }
  eq(other: Fold) { return other.lines === this.lines }
  toDOM(view: EditorView) {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'd-fold'
    button.textContent = this.lines + ' unchanged lines'
    button.onclick = () => {
      view.dispatch({ effects: unfold.of(view.posAtDOM(button)) })
      view.dom.closest<HTMLElement>('[data-review]')?.focus({ preventScroll: true })
    }
    return button
  }
  get estimatedHeight() { return 26 }
  ignoreEvent() { return true }
}

interface Source { base: Text; code: string; spans: Span[] }

const sourceOf = (code: string, language: Language | null): Source => ({ base: text(code), code, spans: spansOf(code, language) })

/** Where a wrapped line goes on: a little further in than it began. Very deep code gets no more than half a line. */
const hang = (line: string) => {
  const [start, mark] = /^[\t ]*(\* |\/\/ )?/.exec(line)!
  return `--hang: ${Math.min(24, start.replace(/\t/g, '    ').length) + (mark ? 0 : 2)}ch`
}

/** Words are marked only where a line changed in part. In a line that is mostly new they would only be noise. */
export function partly(line: { from: number; to: number; text: string }, ranges: readonly { from: number; to: number }[]) {
  const inside = ranges.map(r => {
    let from = Math.max(r.from, line.from)
    let to = Math.min(r.to, line.to)
    // Spaces around a word are not part of what changed, unless nothing else did.
    if (line.text.slice(from - line.from, to - line.from).trim()) {
      while (/\s/.test(line.text[from - line.from])) from++
      while (/\s/.test(line.text[to - line.from - 1])) to--
    }
    return { from, to }
  }).filter(r => r.from < r.to)
  const solid = (s: string) => s.replace(/\s/g, '').length
  const changed = inside.reduce((sum, r) => sum + solid(line.text.slice(r.from - line.from, r.to - line.from)), 0)
  return changed > solid(line.text) * 0.62 ? [] : inside
}

interface Value { source: Source; chunks: readonly Chunk[]; folds: DecorationSet; blocks: DecorationSet; match?: Match }

const relevant = (chunk: Chunk) => chunk.fromA < chunk.toA && chunk.fromB < chunk.toB

function blocksOf(source: Source, chunks: readonly Chunk[], end: number, match?: Match): DecorationSet {
  const out: Range<Decoration>[] = []
  for (const chunk of chunks) {
    if (chunk.fromA >= chunk.toA) continue
    const words = relevant(chunk)
      ? chunk.changes.filter(c => c.fromA < c.toA).map(c => ({ from: chunk.fromA + c.fromA, to: chunk.fromA + c.toA }))
      : []
    const first = source.base.lineAt(chunk.fromA).number
    const last = source.base.lineAt(chunk.endA).number
    const widget = new Removed(source, first, last, words, match?.removed && match.removed >= first && match.removed <= last ? match : undefined)
    out.push(Decoration.widget({ widget, block: true, side: chunk.fromB > end ? 1 : -1 }).range(Math.min(chunk.fromB, end)))
  }
  return Decoration.set(out, true)
}

function foldsOf(state: EditorState, chunks: readonly Chunk[]): DecorationSet {
  if (!chunks.length) return Decoration.none
  const builder = new RangeSetBuilder<Decoration>()
  const { doc } = state
  let line = 1
  const fold = (from: number, to: number) => {
    if (to - from + 1 < SMALLEST_FOLD) return
    builder.add(doc.line(from).from, doc.line(to).to, Decoration.replace({ widget: new Fold(to - from + 1), block: true }))
  }
  for (const chunk of chunks) {
    const start = doc.lineAt(Math.min(chunk.fromB, doc.length)).number
    const end = chunk.fromB < chunk.toB ? doc.lineAt(chunk.endB).number : start - 1
    fold(line, start - MARGIN - 1)
    line = end + MARGIN + 1
  }
  fold(line, doc.lines)
  return builder.finish()
}

const diffState = StateField.define<Value>({
  create: () => { throw new Error('unifiedDiff() sets the first value') },
  update(value, tr) {
    const { source } = value
    let { chunks, folds, match } = value
    if (tr.docChanged) {
      chunks = chunksBetween(source.base, tr.newDoc)
      folds = folds.map(tr.changes)
      // An agent may write inside a folded part. Never hide a change.
      folds = folds.update({ filter: (from, to) => !chunks.some(c => c.fromB <= to && c.endB >= from) })
    }
    for (const effect of tr.effects) {
      if (effect.is(setMatch)) match = effect.value?.removed ? effect.value : undefined
      if (effect.is(unfold)) {
        const at = effect.value
        folds = at === 'all' ? Decoration.none : folds.update({ filter: (from, to) => at < from || at > to })
      }
    }
    if (!tr.docChanged && match === value.match && folds === value.folds) return value
    const blocks = tr.docChanged || match !== value.match ? blocksOf(source, chunks, tr.newDoc.length, match) : value.blocks
    return { source, chunks, folds, blocks, match }
  },
  provide: field => [
    EditorView.decorations.from(field, value => value.blocks),
    EditorView.decorations.from(field, value => value.folds),
  ],
})

interface Marks {
  breaks: Set<number>
  current: number | null
  yours: Set<number>
  match: DecorationSet
}

export const breakState = StateField.define<Marks>({
  create: () => ({ breaks: new Set(), current: null, yours: new Set(), match: Decoration.none }),
  update(value, tr) {
    if (tr.docChanged) value = { ...value, match: Decoration.none }
    for (const effect of tr.effects) {
      if (effect.is(setMatch)) {
        const range = effect.value
        const match = range && !range.removed && range.to <= tr.newDoc.length
          ? Decoration.set([Decoration.mark({ class: 'd-match' }).range(range.from, range.to)])
          : Decoration.none
        value = { ...value, match }
      }
      if (effect.is(setYours)) value = { ...value, yours: new Set(effect.value) }
      if (effect.is(setBreaks)) value = { ...value, breaks: new Set(effect.value) }
      if (effect.is(setCurrent)) value = { ...value, current: effect.value }
    }
    return value
  },
  provide: field => EditorView.decorations.from(field, value => value.match),
})

const addedWord = Decoration.mark({ class: 'd-new-word' })

/** Line classes, numbers and changed words, for the visible part only. */
const lines = ViewPlugin.fromClass(class {
  decorations: DecorationSet
  constructor(view: EditorView) { this.decorations = this.build(view) }
  update(update: ViewUpdate) {
    if (update.docChanged || update.viewportChanged || update.transactions.some(tr => tr.effects.length)) this.decorations = this.build(update.view)
  }
  build(view: EditorView) {
    const chunks = view.state.field(diffState, false)?.chunks ?? []
    const { breaks, current, yours } = view.state.field(breakState)
    const { doc } = view.state
    const out: Range<Decoration>[] = []
    for (const { from, to } of view.visibleRanges) {
      let index = chunks.findIndex(chunk => chunk.toB >= from)
      for (let at = from; at <= to;) {
        const line = doc.lineAt(at)
        while (index >= 0 && index < chunks.length && chunks[index].toB <= line.from && chunks[index].endB < line.from) index++
        const chunk = index >= 0 ? chunks[index] : undefined
        const isNew = !!chunk && chunk.fromB < chunk.toB && line.from >= chunk.fromB && line.from <= chunk.endB
        const names = ['d-line']
        if (isNew) names.push('d-new')
        if (yours.has(line.number)) names.push('d-yours')
        if (breaks.has(line.number)) names.push('d-break')
        if (current === line.number) names.push('d-current')
        out.push(Decoration.line({ class: names.join(' '), attributes: { 'data-n': String(line.number), 'data-by': yours.has(line.number) ? 'You' : '', style: hang(line.text) } }).range(line.from))
        if (isNew && relevant(chunk)) {
          for (const word of partly(line, chunk.changes.map(c => ({ from: chunk.fromB + c.fromB, to: chunk.fromB + c.toB })))) out.push(addedWord.range(word.from, word.to))
        }
        at = line.to + 1
      }
    }
    return Decoration.set(out, true)
  }
}, { decorations: plugin => plugin.decorations })

export const reviewLines = [breakState, lines, EditorView.lineWrapping]

export function unifiedDiff({ base, language, whole }: Options): Extension {
  return [
    diffState.init(state => {
      const source = sourceOf(base, language)
      const chunks = chunksBetween(source.base, state.doc)
      return { source, chunks, folds: whole ? Decoration.none : foldsOf(state, chunks), blocks: blocksOf(source, chunks, state.doc.length) }
    }),
    reviewLines,
  ]
}

export function chunksOf(state: EditorState): readonly Chunk[] {
  return state.field(diffState, false)?.chunks ?? []
}

/** Added and removed lines, for the numbers beside a file name. */
export function countLines(before: string | null, after: string | null): { add: number; del: number } {
  let add = 0
  let del = 0
  for (const [fromA, toA, fromB, toB] of regionsOf(before, after)) { del += toA - fromA; add += toB - fromB }
  return { add, del }
}

/** A removal counts at the line that took its place. */
export function changedLines(then: string | null, now: string | null): number[] {
  if (then === now) return []
  const last = (now ?? '').split('\n').length
  const changed = regionsOf(then, now).flatMap(([, , from, to]) =>
    from === to ? [Math.min(from + 1, last)] : Array.from({ length: to - from }, (_, i) => from + i + 1))
  return changed.length ? changed : [1]
}
