import { EditorView } from '@codemirror/view'
import { createNote, data, onReset } from '../../client'
import { visit } from '../../client/vault'
import { blockAt } from '../../markdown/blocks'
import { destination, fold, headingsOf, resolveNotes } from '../../markdown/notes'
import type { Note } from '../../model'
import { createStore, save } from '../../state/store'
import { open, openBeside, tabsets, tell, ui, workspace } from '../../state/ui'

export const allNotes = () => {
  const { notes, noteOrder } = data.get()
  return noteOrder.map(id => notes[id]).filter(Boolean)
}

export const editors = new Map<string, EditorView>()
type Place = { id: string; from?: number; to?: number; top?: number }
export const trail = createStore({ back: [] as Place[], next: [] as Place[] })
let current: Place | undefined
let requested: Place | undefined

export function locate(editor: EditorView, place: Place) {
  const { doc } = editor.state
  if (place.from === undefined) {
    const first = blockAt(editor.state, 0)
    if (first?.value.kind === 'properties' && editor.state.selection.main.head === 0 && first.to < doc.length)
      editor.dispatch({ selection: { anchor: first.to + 1 } })
    editor.focus()
    return
  }
  const anchor = Math.min(doc.length, place.from)
  const head = Math.min(doc.length, place.to ?? anchor)
  editor.dispatch({
    selection: { anchor, head },
    effects: place.top === undefined ? EditorView.scrollIntoView(anchor, { y: 'center' }) : [],
  })
  editor.focus()
  if (place.top !== undefined) {
    const pane = editor.dom.closest('.note')
    if (pane) pane.scrollTop = place.top
  }
}

function position(place: Place) {
  const editor = editors.get(place.id)
  if (!editor) return place
  const { anchor, head } = editor.state.selection.main
  return { id: place.id, from: anchor, to: head, top: editor.dom.closest('.note')?.scrollTop }
}

export function entered(note: Note, editor: EditorView) {
  editors.set(note.id, editor)
  visit(note)
  const main = ui.get().main
  if (main.kind === 'note' && main.id === note.id) {
    save('note.folder', note.folder)
    if (current && current.id !== note.id) {
      const last = position(current)
      trail.set(s => ({ back: [...s.back, last].slice(-80), next: [] }))
    }
    current = { id: note.id }
  }
  if (requested?.id === note.id) {
    const place = requested
    requested = undefined
    requestAnimationFrame(() => { if (editor.dom.isConnected) locate(editor, place) })
  }
  return () => {
    if (current?.id === note.id) current = position(current)
    editors.delete(note.id)
  }
}

export function showNote(place: Place, beside = false) {
  const { id } = place
  const handle = workspace.current
  const home = handle && tabsets(handle.getModel().root).find(t => t.tabs.some(x => x.id === 'note:' + id))
  const moving = !beside && home && home.id !== 'main' && ui.get().frame === 'note'
  // A tab id must stay unique when moving a note from the second pane to the first.
  if (moving) handle.closeTab('note:' + id)
  const active = !moving && editors.get(id)
  if (active && current?.id === id && place.from !== undefined && current !== place) {
    const last = position(current)
    trail.set(s => ({ back: [...s.back, last].slice(-80), next: [] }))
  }
  if (!active) requested = place
  if (beside) {
    openBeside({ kind: 'note', id })
    showPair()
  } else open({ kind: 'note', id })
  if (active && active.dom.isConnected) locate(active, place)
}

export function travel(direction: 'back' | 'next') {
  if (!current) return
  const list = trail.get()[direction]
  const dest = list.at(-1)
  if (!dest || !data.get().notes[dest.id]) return
  const last = position(current)
  const other = direction === 'back' ? 'next' : 'back'
  trail.set(s => ({ [direction]: list.slice(0, -1), [other]: [...s[other], last] }))
  current = dest
  showNote(dest)
}

export function headingPlace(note: Note, heading: string) {
  const match = headingsOf(note).find(h => fold(h.text) === fold(heading))
  if (!match) tell('That heading is missing.')
  return { id: note.id, from: match?.from }
}

export function createLinked(name: string, source?: Note) {
  const { folder, title } = destination(name, source?.folder ?? '')
  const existing = resolveNotes(allNotes(), name, source)
  if (existing.length) return existing[0].id
  if (!title) return
  const id = createNote(title, folder)
  tell('Created “' + title + '”.')
  return id
}

export function today() {
  const now = new Date()
  const title = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(n => String(n).padStart(2, '0')).join('-')
  const found = allNotes().find(n => n.folder === 'Daily' && n.title === title)
  const id = found?.id ?? createNote(title, 'Daily')
  ui.set({ tag: '' })
  showNote({ id, from: found?.body.length ?? 0 })
}

export function showMain() {
  if (matchMedia('(max-width: 820px)').matches) workspace.current?.maximizeTabset('main')
}

export function showPair() {
  const handle = workspace.current
  if (handle?.getModel().maximizedTabsetId) handle.restoreTabset()
}

onReset(() => {
  current = requested = undefined
  trail.set({ back: [], next: [] })
  ui.set({ tag: '', source: false, notice: null })
})
