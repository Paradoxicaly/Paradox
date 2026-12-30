import type { Note } from '../model'
import { createStore } from '../state/store'
import { age, clockTime } from '../ui'
import { data, keepRevision, onReset, type Data, type Revision } from '.'

export interface Delivery {
  note: string
  session: string
  agent: string
  title: string
  text: string
  at: string
}

type Recovery = Pick<Data, 'history' | 'conflicts' | 'saved'> & {
  edits: Note[]
  recent: string[]
  sent: Delivery[]
}

const key = 'paradox.vault.1'
const initial = data.get().notes
const empty = { recent: [] as string[], sent: [] as Delivery[], recovered: true }
export const vault = createStore(empty)

// A refresh keeps this window's work. Untouched notes still come from the current examples.
function recover() {
  try {
    const raw = sessionStorage.getItem(key)
    if (!raw) return
    const { edits, recent, history, conflicts, saved, sent } = JSON.parse(raw) as Recovery
    const notes = { ...initial }
    for (const note of edits) notes[note.id] = note
    const added = edits.filter(n => !initial[n.id]).map(n => n.id)
    data.set({ notes, noteOrder: [...added, ...data.get().noteOrder], history, conflicts, saved })
    vault.set({ recent, sent })
  } catch {
    vault.set({ recovered: false })
  }
}
recover()

let timer = 0
function store() {
  clearTimeout(timer)
  timer = 0
  const { notes, noteOrder, history, conflicts, saved } = data.get()
  const { recent, sent } = vault.get()
  const edits = noteOrder.map(id => notes[id]).filter(note => {
    const old = initial[note.id]
    return !old || note.title !== old.title || note.folder !== old.folder || note.body !== old.body
  })
  try {
    sessionStorage.setItem(key, JSON.stringify({ edits, history, conflicts, saved, recent, sent } satisfies Recovery))
    if (!vault.get().recovered) vault.set({ recovered: true })
  } catch {
    if (vault.get().recovered) vault.set({ recovered: false })
  }
}

function schedule() {
  if (!timer) timer = window.setTimeout(store, 350)
}
window.addEventListener('pagehide', () => { if (timer) store() })
vault.subscribe(schedule)

export function visit(note: Note) {
  const { recent } = vault.get()
  if (recent[0] !== note.id) vault.set({ recent: [note.id, ...recent.filter(id => id !== note.id)].slice(0, 30) })
}

// Only record an excerpt after the session has actually received that text.
const pending = new Map<string, Delivery[]>()
export function prepare(delivery: Delivery) {
  const { session } = delivery
  pending.set(session, [...(pending.get(session) ?? []).filter(d => d.text !== delivery.text), delivery])
}

function contains(text: string, delivery: Delivery) {
  const excerpt = delivery.text.trim().replaceAll('\r\n', '\n')
  return ('\n' + text.trim() + '\n').includes('\n' + excerpt + '\n')
}

function discardRemoved() {
  const { drafts, queued, sessions } = data.get()
  for (const [id, links] of pending) {
    if (sessions[id]?.agent === 'claude') continue
    const remaining = links.filter(d => contains(drafts[id] ?? '', d) || (queued[id] ?? []).some(q => contains(q.text, d)))
    if (remaining.length) pending.set(id, remaining)
    else pending.delete(id)
  }
}

let previous = data.get()
data.subscribe(() => {
  const next = data.get()
  const old = previous
  previous = next
  if (old.notes !== next.notes || old.history !== next.history || old.conflicts !== next.conflicts || old.saved !== next.saved) schedule()
  // Sending clears the composer immediately before adding the message to the session.
  if (pending.size && (old.drafts !== next.drafts || old.queued !== next.queued)) queueMicrotask(discardRemoved)
  if (old.items === next.items && old.terminals === next.terminals) return
  for (const [session, drafts] of pending) {
    const messages = [
      ...(next.items[session] ?? []).slice(old.items[session]?.length ?? 0).flatMap(i => i.kind === 'you' ? [i.text] : []),
      ...(next.terminals[session] ?? []).slice(old.terminals[session]?.length ?? 0).flatMap(i => 'you' in i ? [i.you] : []),
    ]
    const delivered = drafts.filter(d => messages.some(text => contains(text, d)))
    if (messages.length && next.sessions[session]?.agent === 'claude') pending.delete(session)
    if (!delivered.length) continue
    vault.set(s => ({ sent: [...delivered.map(d => ({ ...d, at: clockTime() })), ...s.sent] }))
    if (pending.has(session)) pending.set(session, drafts.filter(d => !delivered.includes(d)))
  }
})

onReset(() => {
  pending.clear()
  vault.set(empty)
  try { sessionStorage.removeItem(key) } catch { vault.set({ recovered: false }) }
})

function prior(note: Note, list: Revision[] = []) {
  if (list[0]?.body === note.body) return list
  const at = note.ago ? 'Edited ' + age(note.ago) + ' ago' : 'Today, ' + clockTime()
  return [{ at, by: 'You', body: note.body }, ...list]
}

/** Keep the previous text of every file in a rename as one change. */
export function revise(changes: Note[]) {
  data.set(s => {
    const notes = { ...s.notes }
    const history = { ...s.history }
    for (const note of changes) {
      const before = notes[note.id]
      if (before.body !== note.body) history[note.id] = prior(before, history[note.id])
      notes[note.id] = { ...note, ago: 0 }
    }
    return { notes, history }
  })
  for (const note of changes) keepRevision(note.id)
}

export function write(id: string, body: string) {
  data.set(s => {
    const before = s.notes[id]
    if (!before || body === before.body) return {}
    const history = s.history[id] ? s.history : { ...s.history, [id]: prior(before) }
    return { history, notes: { ...s.notes, [id]: { ...before, body, ago: 0 } } }
  })
}

export function saveLines(session: string, path: string, from: number, text: string) {
  const { saved } = data.get()
  const address = 'paradox://code/' + path + '?line=' + from + '&saved=' + (Object.keys(saved).length + 1)
  data.set({ saved: { ...saved, [address]: { session, path, from, text, at: clockTime() } } })
  return address
}
