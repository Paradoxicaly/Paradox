import { defaultKeymap, history, historyField, historyKeymap, indentWithTab } from '@codemirror/commands'
import { bracketMatching, indentOnInput, indentUnit } from '@codemirror/language'
import { getChunks, MergeView, mergeViewSiblings, uncollapseUnchanged } from '@codemirror/merge'
import { Annotation, Compartment, EditorState, StateEffect, StateField, Transaction, type Extension } from '@codemirror/state'
import { Decoration, drawSelection, EditorView, keymap, lineNumbers, WidgetType, type DecorationSet } from '@codemirror/view'
import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { Change, Comment } from '../model'
import { breakState, type Match, reviewLines, setBreaks, setCurrent, setMatch, unfold, setYours, unifiedDiff } from '../text/diff'
import { diffText } from '../text/lines'
import { codeColors, codeTheme, languageOf } from '../text/theme'
import { CommentCard, CommentDraft } from './Comments'

/** Marks changes that come from the store, so they are not written back. */
export const External = Annotation.define<boolean>()

export interface Draft { from: number; to: number; id?: string }

const setThreads = StateEffect.define<{ comments: Comment[]; draft: Draft | null }>()
const setPicked = StateEffect.define<Draft | null>()

class ReactWidget extends WidgetType {
  private root: Root | null = null
  constructor(readonly identity: string, readonly content: () => ReactNode) { super() }
  eq(other: ReactWidget) { return other.identity === this.identity }
  toDOM() {
    const box = document.createElement('div')
    box.className = 'd-thread'
    this.root = createRoot(box)
    this.root.render(this.content())
    return box
  }
  destroy() { const { root } = this; queueMicrotask(() => root?.unmount()) }
  ignoreEvent() { return true }
}

interface ThreadActions {
  path: string
  add: (draft: Draft, text: string) => void
  keep: ((draft: Draft, note: string | null) => void) | undefined
  cancel: () => void
  edit: (comment: Comment, text: string) => void
  drop: (id: string) => void
}

function threads(actions: ThreadActions): Extension {
  return StateField.define<DecorationSet>({
    create: () => Decoration.none,
    update(value, tr) {
      value = value.map(tr.changes)
      for (const effect of tr.effects) {
        if (!effect.is(setThreads)) continue
        const { doc } = tr.state
        const { comments, draft } = effect.value
        // A block after a line can absorb its newline during a DOM edit.
        // Attach to the start of the next line whenever one exists.
        const below = (line: number, widget: ReactWidget, order = 0) => {
          const next = line < doc.lines
          const at = next ? doc.line(Math.max(1, line + 1)).from : doc.length
          return Decoration.widget({ block: true, side: (next ? -3 : 1) + order, widget }).range(at)
        }
        const widgets = comments.map(c => below(c.to,
          new ReactWidget([c.id, c.text, c.from, c.to, c.outdated].join('|'), () => (
            <CommentCard comment={c} onSave={text => actions.edit(c, text)} onDrop={() => actions.drop(c.id)} />
          )),
        ))
        if (draft) {
          const box = new ReactWidget('draft|' + draft.from + '|' + draft.to, () => (
            <CommentDraft id={actions.path + ':' + draft.id} from={draft.from} to={draft.to} onAdd={text => actions.add(draft, text)} onKeep={actions.keep && (note => actions.keep!(draft, note))} onCancel={actions.cancel} />
          ))
          widgets.push(below(draft.to, box, 1))
        }
        value = Decoration.set(widgets, true)
      }
      return value
    },
    provide: field => EditorView.decorations.from(field),
  })
}

const pickedLine = Decoration.line({ class: 'd-picked' })
const picked = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update(value, tr) {
    value = value.map(tr.changes)
    for (const effect of tr.effects) {
      if (!effect.is(setPicked)) continue
      if (!effect.value) { value = Decoration.none; continue }
      const { from, to } = effect.value
      const { doc } = tr.state
      value = Decoration.set(Array.from({ length: to - from + 1 }, (_, i) => pickedLine.range(doc.line(Math.min(from + i, doc.lines)).from)))
    }
    return value
  },
  provide: field => EditorView.decorations.from(field),
})

/** Click or drag over the line numbers to comment. */
function commenting(start: (draft: Draft) => void): Extension {
  const lineAt = (view: EditorView, y: number) => {
    const block = view.lineBlockAtHeight(y - view.documentTop)
    return view.state.doc.lineAt(Math.min(block.from, view.state.doc.length)).number
  }
  return [
    picked,
    EditorView.domEventHandlers({
      mousedown(event, view) {
        const line = (event.target as HTMLElement).closest('.cm-line')
        if (!line || event.button || event.clientX - line.getBoundingClientRect().left > parseFloat(getComputedStyle(line).paddingLeft) - 12) return false
        event.preventDefault()
        const anchor = lineAt(view, event.clientY)
        let head = anchor
        const show = () => view.dispatch({ effects: setPicked.of({ from: Math.min(anchor, head), to: Math.max(anchor, head) }) })
        show()
        const move = (e: MouseEvent) => { const next = lineAt(view, e.clientY); if (next !== head) { head = next; show() } }
        const up = () => {
          window.removeEventListener('mousemove', move)
          window.removeEventListener('mouseup', up)
          start({ from: Math.min(anchor, head), to: Math.max(anchor, head) })
        }
        window.addEventListener('mousemove', move)
        window.addEventListener('mouseup', up)
        return true
      },
    }),
  ]
}

const noDrag = EditorView.contentAttributes.of({ spellcheck: 'false', autocorrect: 'off', autocapitalize: 'off', translate: 'no' })

interface Props {
  file: Change
  session?: string
  whole?: boolean
  side?: boolean
  yours?: number[]
  match?: Match
  onPick?: (line: number, column?: number) => void
  readOnly: boolean
  breaks: number[] | undefined
  comments: Comment[]
  draft: Draft | null
  current: number | null
  onEdit: (text: string) => void
  onDraft: (draft: Draft | null) => void
  onComment: (draft: Draft, code: string, text: string) => void
  /** Saves the lines to a note, or to a new one when the note is null. */
  onKeep?: (draft: Draft, lines: string[], note: string | null) => void
  onCommentEdit: (comment: Comment, text: string) => void
  onCommentDrop: (id: string) => void
  onReady: (view: EditorView | null) => void
}

/** Unfold the same run on both sides without closing anything already open. */
export function revealLine(view: EditorView, pos: number) {
  const pair = mergeViewSiblings(view)
  if (!pair) {
    view.dispatch({ effects: unfold.of(pos) })
    return
  }
  const block = view.lineBlockAt(pos)
  if (block.length <= view.state.doc.lineAt(pos).length) return
  const prior = getChunks(view.state)?.chunks.findLast(c => c.toB <= block.from)
  const left = block.from + (prior ? prior.toA - prior.toB : 0)
  pair.a.dispatch({ effects: uncollapseUnchanged.of(left) })
  pair.b.dispatch({ effects: uncollapseUnchanged.of(block.from) })
}

const locked = [EditorState.readOnly.of(true), EditorView.editable.of(false)]
const typing = keymap.of([...historyKeymap, indentWithTab, ...defaultKeymap])

// External writes must not become an undo step that could overwrite someone else's work.
export function syncText(editor: EditorView, next: string) {
  const old = editor.state.doc.toString()
  if (old === next) return
  let from = 0
  while (from < old.length && from < next.length && old[from] === next[from]) from++
  let end = 0
  while (end < old.length - from && end < next.length - from && old[old.length - 1 - end] === next[next.length - 1 - end]) end++
  editor.dispatch({
    changes: { from, to: old.length - end, insert: next.slice(from, next.length - end) },
    annotations: [External.of(true), Transaction.addToHistory.of(false)],
  })
}

export function DiffEditor(props: Props) {
  const { file, whole, side, readOnly, breaks, comments, draft, current, yours, match } = props
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const latest = useRef(props)
  latest.current = props
  const lock = useRef(new Compartment())
  const previous = useRef<{ text: string; history: unknown } | null>(null)

  useLayoutEffect(() => {
    const language = languageOf(file.path)
    const common = [noDrag, language?.extension ?? [], codeColors, codeTheme]
    const doc = file.after ?? ''
    const old = previous.current
    const extensions = [
      common, history(), drawSelection(), indentOnInput(), bracketMatching(), indentUnit.of('  '),
      old?.text === doc ? historyField.init(() => old.history) : [],
      side ? reviewLines : unifiedDiff({ base: file.before ?? '', language, whole }),
      props.onPick ? commenting(d => latest.current.onDraft(d)) : picked,
      threads({
        path: props.session + '/' + file.path,
        add: (d, text) => {
          const { doc } = editor.state
          latest.current.onComment(d, doc.line(Math.min(d.from, doc.lines)).text, text)
        },
        keep: props.onKeep && ((d, note) => {
          const { doc } = editor.state
          const lines = doc.sliceString(doc.line(Math.min(d.from, doc.lines)).from, doc.line(Math.min(d.to, doc.lines)).to).split('\n')
          latest.current.onKeep?.(d, lines, note)
        }),
        cancel: () => latest.current.onDraft(null),
        edit: (c, text) => latest.current.onCommentEdit(c, text),
        drop: id => latest.current.onCommentDrop(id),
      }),
      lock.current.of(readOnly ? locked : typing),
      EditorView.contentAttributes.of({ 'aria-label': 'Changes in ' + file.path, tabindex: '-1' }),
      EditorView.domEventHandlers({
        click(event, v) {
          const line = (event.target as HTMLElement).closest<HTMLElement>('.d-line')
          if (!line || !latest.current.readOnly || event.clientX - line.getBoundingClientRect().left <= parseFloat(getComputedStyle(line).paddingLeft) - 12) return false
          const n = Number(line.dataset.n)
          const pos = v.posAtCoords({ x: event.clientX, y: event.clientY })
          latest.current.onPick?.(n, pos === null ? undefined : pos - v.state.doc.line(n).from)
          return false
        },
      }),
      EditorView.updateListener.of(update => {
        if (update.docChanged && !update.transactions.some(tr => tr.annotation(External))) latest.current.onEdit(update.state.doc.toString())
        if ((update.selectionSet || update.docChanged) && !latest.current.readOnly) {
          const at = update.state.selection.main.head
          const line = update.state.doc.lineAt(at)
          latest.current.onPick?.(line.number, at - line.from)
        }
      }),
    ]
    const parent = host.current!
    const merge = side ? new MergeView({
      parent,
      a: { doc: file.before ?? '', extensions: [...common, locked, breakState, lineNumbers(), EditorView.lineWrapping, EditorView.contentAttributes.of({ 'aria-label': 'Before' })] },
      b: { doc, extensions },
      gutter: false,
      collapseUnchanged: whole ? undefined : { margin: 3, minSize: 8 },
      diffConfig: { override: diffText },
    }) : null
    const editor: EditorView = merge?.b ?? new EditorView({ parent, doc, extensions })
    view.current = editor
    latest.current.onReady(editor)
    return () => {
      previous.current = { text: editor.state.doc.toString(), history: editor.state.field(historyField) }
      latest.current.onReady(null)
      view.current = null
      if (merge) merge.destroy()
      else editor.destroy()
    }
  }, [file.path, file.before, whole, side])

  useLayoutEffect(() => {
    if (view.current) syncText(view.current, file.after ?? '')
  }, [file.after])
  useLayoutEffect(() => {
    const editor = view.current
    if (!editor) return
    const before = mergeViewSiblings(editor)?.a
    if (before) {
      const line = match?.removed && before.state.doc.line(Math.min(match.removed, before.state.doc.lines))
      before.dispatch({ effects: setMatch.of(line && match ? { from: line.from + match.from, to: line.from + match.to } : null) })
    }
    editor.dispatch({ effects: [
      setBreaks.of(breaks ?? []), setYours.of(yours ?? []), setCurrent.of(current), setMatch.of(match ?? null),
    ] })
  }, [breaks, yours, current, match, file.path, file.before, side, whole])
  useLayoutEffect(() => {
    const editor = view.current
    if (!editor) return
    const { doc } = editor.state
    for (const c of comments) revealLine(editor, doc.line(Math.min(c.to, doc.lines)).from)
    if (draft) revealLine(editor, doc.line(Math.min(draft.to, doc.lines)).from)
    editor.dispatch({ effects: [
      setThreads.of({ comments, draft }), setPicked.of(draft),
    ] })
  }, [comments, draft, file.path, file.before, side, whole])
  useLayoutEffect(() => {
    const editor = view.current
    editor?.dispatch({ effects: lock.current.reconfigure(readOnly ? locked : typing) })
    if (!readOnly) editor?.focus()
  }, [readOnly, side, whole])

  return <div ref={host} className={side ? 'diff-side' : 'diff-editor'} />
}
