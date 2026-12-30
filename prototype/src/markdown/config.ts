import { Facet, StateEffect, StateField, type EditorState } from '@codemirror/state'
import { completionStatus, startCompletion } from '@codemirror/autocomplete'
import type { EditorView } from '@codemirror/view'

export type LinkState = 'applies' | 'stale' | 'failed' | 'none'
export interface Evidence {
  state: LinkState
  proof?: LinkState
  label: string
  detail?: string
  excerpt?: { path: string; from: number; lines: string[]; marks?: ('add' | 'del' | null)[] }
  action?: string
}
export interface Target {
  kind: 'note' | 'missing' | 'tag' | 'evidence' | 'url'
  to: string
  heading?: string
}
export interface LiveMarkdownOptions {
  notes: () => { title: string; aliases?: string[]; folder?: string }[]
  resolve?: (name: string) => string | undefined
  preview?: (target: Target) => { title: string; detail: string } | undefined
  review?: (address: string, position: number) => void
  headings?: (title: string) => string[]
  tags?: () => string[]
  evidence?: (address: string) => Evidence | null
  open: (target: Target, how: 'here' | 'beside') => void
  /** Create a missing destination without interrupting the current sentence. */
  create?: (title: string) => void
  placeholder?: string
}

export const options = Facet.define<LiveMarkdownOptions, LiveMarkdownOptions>({ combine: (values) => values[0] })
export const refresh = StateEffect.define<null>()
const mode = StateEffect.define<boolean>()
export const liveMode = StateField.define<boolean>({
  create: () => true,
  update: (value, tr) => tr.effects.find((e) => e.is(mode))?.value ?? value,
})

export function isLive(state: EditorState): boolean {
  return state.field(liveMode, false) ?? false
}

const clampedScroll = new WeakMap<EditorView, { doc: EditorState['doc']; intended: number; actual: number }>()

export function setLive(view: EditorView, live: boolean) {
  if (isLive(view.state) === live) return
  const scroller = view.dom.closest<HTMLElement>('.note') ?? view.scrollDOM
  const { doc } = view.state
  const previous = clampedScroll.get(view)
  const scrollTop =
    previous?.doc === doc && previous.actual === scroller.scrollTop ? previous.intended : scroller.scrollTop
  const { scrollLeft } = scroller
  clampedScroll.delete(view)
  view.dispatch({ effects: mode.of(live) })
  view.requestMeasure({
    key: mode,
    read: () => ({ scrollTop, scrollLeft }),
    // CodeMirror adjusts its scroll anchor after the measure callbacks run.
    write: (position) =>
      queueMicrotask(() => {
        if (isLive(view.state) !== live || view.state.doc !== doc) return
        Object.assign(scroller, position)
        if (scroller.scrollTop < scrollTop)
          clampedScroll.set(view, { doc, intended: scrollTop, actual: scroller.scrollTop })
      }),
  })
}

export function refreshLinks(view: EditorView) {
  view.dispatch({ effects: refresh.of(null) })
  if (completionStatus(view.state) === 'active') startCompletion(view)
}

export function indexNotes({ notes, resolve }: LiveMarkdownOptions) {
  if (resolve) return (name: string) => resolve(name)
  const titles = new Map<string, string>()
  const aliases = new Map<string, string>()
  for (const { title, folder, aliases: names } of notes()) {
    titles.set(title.toLowerCase(), title)
    if (folder) {
      const path = folder + '/' + title
      titles.set(path.toLowerCase(), path)
    }
    for (const alias of names ?? []) aliases.set(alias.toLowerCase(), title)
  }
  return (name: string) => titles.get(name.toLowerCase()) ?? aliases.get(name.toLowerCase())
}

export const lookup = StateField.define<ReturnType<typeof indexNotes>>({
  create: (state) => indexNotes(state.facet(options)),
  update: (value, tr) => (tr.effects.some((e) => e.is(refresh)) ? indexNotes(tr.state.facet(options)) : value),
})
