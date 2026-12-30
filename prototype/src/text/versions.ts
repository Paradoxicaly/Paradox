import { data, filesOf, onReset, treeOf, worktreeOf, writeFile } from '../client'
import type { Change, Comment } from '../model'
import { createStore, useSelect } from '../state/store'
import { diffLines, regionsOf } from './lines'

interface Version { base: string; text: string }
interface Buffer extends Version { session: string; path: string }
const buffers = createStore<Record<string, Buffer | undefined>>({})
const edits = new Map<string, Buffer>()
const keyOf = (session: string, path: string) => worktreeOf(session) + '/' + path

export function savedText(session: string, path: string) {
  const file = filesOf(session).find(f => f.path === path)
  return file ? file.after ?? '' : treeOf(data.get().sessions[worktreeOf(session)])[path] ?? ''
}

export function useBuffer(session: string, path: string) {
  return useSelect(buffers, s => s[keyOf(session, path)])
}

export function useBuffers() {
  return useSelect(buffers, s => s)
}

export function putBuffer(session: string, path: string, text: string | null) {
  const key = keyOf(session, path)
  const saved = savedText(session, path)
  const base = buffers.get()[key]?.base ?? saved
  buffers.set({ [key]: text === null || text === saved ? undefined : { session, path, text, base } })
}

export function writeYours(session: string, path: string, text: string) {
  const key = keyOf(session, path)
  const base = edits.get(key)?.base ?? savedText(session, path)
  if (text === base) edits.delete(key)
  else edits.set(key, { session, path, base, text })
  writeFile(session, path, text, 'you')
}

export function yourLines(session: string, file: Change) {
  const edit = edits.get(keyOf(session, file.path))
  if (!edit) return []
  return regionsOf(edit.base, file.after).flatMap(([, , from, to]) =>
    Array.from({ length: to - from }, (_, i) => from + i + 1))
}

// Compare a comment with the version it was written on, even after an undo.
interface Anchored extends Comment {
  anchor?: { text: string; from: number; to: number }
}

export function anchored(comment: Comment, text: string): Anchored {
  return { ...comment, anchor: { text, from: comment.from, to: comment.to } }
}

export function follow(comment: Anchored, text: string) {
  const original = comment.anchor
  if (!original) return comment
  return { ...comment, ...relocate(original, text) }
}

export function relocate(original: { text: string; from: number; to: number }, text: string) {
  const before = original.text.split('\n')
  const now = text.split('\n')
  const start = original.from - 1
  const length = original.to - start
  const changes = diffLines(before, now)
  let offset = 0
  let touched = false
  for (const [a, end, b, to] of changes) {
    if (end <= start) offset = to - end
    else if (a < original.to) {
      touched = true
      if (a <= start) offset = b - start
      break
    }
  }
  let at = Math.min(start + offset, now.length - 1)
  if (touched) {
    // Only follow a move if the entire selection has one unambiguous home.
    const wanted = before.slice(start, original.to)
    const matches = now.flatMap((line, i) => line === wanted[0] && wanted.every((s, k) => s === now[i + k]) ? [i] : [])
    if (matches.length === 1 && before.filter(line => line === wanted[0]).length === 1) {
      at = matches[0]
      touched = false
    }
  }
  return { from: at + 1, to: Math.min(now.length, at + length), outdated: touched }
}

// Only combine independent edits. An overlap needs a choice from the author.
export function combine(base: string, saved: string, mine: string) {
  const original = base.split('\n')
  const changes = [saved, mine].flatMap(text => {
    const lines = text.split('\n')
    return diffLines(original, lines).map(([from, to, start, end]) => ({ from, to, insert: lines.slice(start, end) }))
  }).sort((a, b) => a.from - b.from)
  const out: string[] = []
  let pos = 0
  let start = -1
  for (const { from, to, insert } of changes) {
    if (from < pos || from === start) return null
    out.push(...original.slice(pos, from), ...insert)
    pos = to
    start = from
  }
  return out.concat(original.slice(pos)).join('\n')
}

const working = new Map<string, Change[]>()
export const turns = new Map<string, Change[]>()
export const visits = new Map<string, Change[]>()
let previous = data.get()
data.subscribe(() => {
  const next = data.get()
  if (next.sessions !== previous.sessions) {
    for (const session of Object.values(next.sessions)) {
      if (session.state === 'working' && previous.sessions[session.id]?.state !== 'working') {
        const id = worktreeOf(session.id)
        working.set(id, previous.files[id] ?? [])
      } else if (session.state !== 'working' && previous.sessions[session.id]?.state === 'working') {
        working.delete(worktreeOf(session.id))
      }
    }
  }
  if (previous.files !== next.files) {
    for (const [id, start] of working) {
      if (previous.files[id] !== next.files[id]) turns.set(id, start)
    }
    // Preserve authorship when an agent inserts or removes lines around our edits.
    for (const [key, edit] of edits) {
      const text = savedText(edit.session, edit.path)
      if (text === edit.text) continue
      const before = edit.text.split('\n')
      const after = text.split('\n')
      const base = edit.base.split('\n')
      const mine = diffLines(before, base)
      const map = (line: number) => {
        const last = mine.findLast(([from]) => from < line)
        return last ? last[3] + Math.max(0, line - last[1]) : line
      }
      for (const [a, end, b, to] of diffLines(before, after).reverse()) {
        base.splice(map(a), map(end) - map(a), ...after.slice(b, to))
      }
      edits.set(key, { ...edit, base: base.join('\n'), text })
    }
  }
  previous = next
})

onReset(() => {
  edits.clear()
  for (const key of Object.keys(buffers.get())) buffers.set({ [key]: undefined })
  working.clear()
  turns.clear()
  visits.clear()
})

// Only a reload in this tab should bring back prototype edits. If the example
// itself changed in the meantime, open the recovered text as a separate draft.
const recovery = 'paradox.review'
interface Recovery { edits: Buffer[]; drafts: Buffer[]; comments: Record<string, Comment[]> }
window.addEventListener('pagehide', () => {
  const drafts = Object.values(buffers.get()).filter(Boolean)
  try {
    sessionStorage.setItem(recovery, JSON.stringify({ edits: [...edits.values()], drafts, comments: data.get().comments }))
  } catch { /* Storage may be disabled. */ }
})
function recover() {
  let restored: Recovery
  try {
    const saved = sessionStorage.getItem(recovery)
    if (!saved) return
    sessionStorage.removeItem(recovery)
    restored = JSON.parse(saved)
  } catch { return }
  for (const item of [...restored.edits, ...restored.drafts]) {
    const { session, path, text, base } = item
    if (!data.get().sessions[session]) continue
    if (restored.edits.includes(item) && savedText(session, path) === base) writeYours(session, path, text)
    else buffers.set({ [keyOf(session, path)]: item })
  }
  data.set({ comments: restored.comments })
}

recover()
