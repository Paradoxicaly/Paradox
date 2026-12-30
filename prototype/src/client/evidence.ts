// Links from a note to work. Each one knows what it saw, so it can say whether
// that is still what the files contain.

import type { Evidence } from '../markdown/live'
import type { SavedCode } from '../model'
import { data, verdict, type Data } from '.'
import { treeOf } from '.'

export interface Work extends Evidence {
  address: string
  kind: 'code' | 'check' | 'session'
  session?: string
  path?: string
  line?: number
  then?: string[]
  now?: string[]
}

/** The lines of a named function, with the number of the first one. */
function named(text: string, name: string): { from: number; lines: string[] } | null {
  if (!/^[\w$]+$/.test(name)) return null
  const lines = text.split('\n')
  const start = lines.findIndex(l => new RegExp(`\\b(function|const|class)\\s+${name}\\b`).test(l))
  if (start < 0) return null
  const indent = /^\s*/.exec(lines[start])![0]
  let end = start
  while (end < lines.length - 1 && !(end > start && lines[end].startsWith(indent + '}'))) end++
  return { from: start + 1, lines: lines.slice(start, end + 1) }
}

const alike = (a: string, b: string) => {
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start++
  let end = 0
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++
  return (start + end) / Math.max(a.length, b.length, 1)
}

/** Finds saved lines again, even when they moved or changed a little. */
function locate(text: string, saved: SavedCode): { from: number; lines: string[] } {
  const lines = text.split('\n')
  const want = saved.text.split('\n')
  let best = Math.min(saved.from, lines.length) - 1
  let score = -1
  for (let i = 0; i < lines.length; i++) {
    const s = want.reduce((sum, w, k) => sum + alike(w, lines[i + k] ?? ''), 0) / want.length - Math.abs(i + 1 - saved.from) / 4000
    if (s > score) { score = s; best = i }
  }
  return { from: best + 1, lines: lines.slice(best, best + want.length) }
}

/** The example note was written when the limit was still wrong by one millisecond. */
const early: Record<string, (now: string) => string> = {
  'paradox://code/src/server/holds.ts?in=remaining': now => now.replace('left <= 0', 'left < 0'),
}

function currentText(s: Data, session: string, path: string): string {
  const file = s.files[session]?.find(f => f.path === path)
  return (file ? file.after : treeOf(s.sessions[session])[path]) ?? ''
}

export function workOf(address: string, s: Data = data.get()): Work | null {
  const [, kind, rest = ''] = /^paradox:\/\/(\w+)\/(.*)$/.exec(address) ?? []
  const [target, query = ''] = rest.split('?')
  if (kind === 'code') {
    const saved = s.saved[address]
    const session = saved?.session ?? 'expired-seats'
    const text = currentText(s, session, target)
    const params = new URLSearchParams(query)
    const name = params.get('in')
    const found = saved ? locate(text, saved) : name ? named(text, name) : null
    const file = target.split('/').pop() ?? target
    if (!found) return { address, kind, session, path: target, line: 1, state: text ? 'stale' : 'none', label: file, detail: text ? `${name} is no longer in this file.` : 'This file does not exist any more.' }
    const now = found.lines
    const then = (saved ? saved.text : (early[address]?.(now.join('\n').replace('left < 0', 'left <= 0')) ?? now.join('\n'))).split('\n')
    const same = then.join('\n') === now.join('\n')
    const to = found.from + now.length - 1
    const label = name ? `${name} in ${file}` : `${file}, ` + (to === found.from ? 'line ' + to : `lines ${found.from} to ${to}`)
    return {
      address, kind, session, path: target, line: found.from, then, now, label,
      state: same ? 'applies' : 'stale',
      detail: same ? 'The code still says what you saved.' : 'The code changed after you saved this.',
      excerpt: { path: target, from: found.from, ...compare(then, now) },
      action: same ? 'Open' : 'Compare',
    }
  }
  if (kind === 'check') {
    const session = target === 'holds' ? 'expired-seats' : target
    const about = s.sessions[session]
    const check = s.checks[session]
    if (!about || !check) return null
    const { state, words } = verdict({ ...about, state: 'finished' }, check, s.files[session] ?? [])
    return { address, kind, session, state: state === 'running' || state === 'working' ? 'none' : state, label: 'Check: ' + check.name, detail: words, action: 'Open' }
  }
  if (kind === 'session') {
    const about = s.sessions[target]
    return about ? { address, kind, session: target, state: 'none', label: about.title, detail: about.summary, action: 'Open' } : null
  }
  return null
}

/** Both versions in one list, for the few lines a note keeps. */
export function compare(then: string[], now: string[]): { lines: string[]; marks: ('add' | 'del' | null)[] } {
  const lines: string[] = []
  const marks: ('add' | 'del' | null)[] = []
  let start = 0
  while (start < then.length && start < now.length && then[start] === now[start]) start++
  let end = 0
  while (end < then.length - start && end < now.length - start && then[then.length - 1 - end] === now[now.length - 1 - end]) end++
  const put = (list: string[], mark: 'add' | 'del' | null) => list.forEach(l => { lines.push(l); marks.push(mark) })
  put(now.slice(0, start), null)
  put(then.slice(start, then.length - end), 'del')
  put(now.slice(start, now.length - end), 'add')
  put(now.slice(now.length - end, now.length), null)
  return { lines, marks }
}

/** Accepts the code as it is now, so the link applies again. */
export function acceptCode(address: string) {
  const work = workOf(address)
  if (!work?.now || !work.path || !work.session) return
  const { session, path, line = 1, now } = work
  data.set(s => ({ saved: { ...s.saved, [address]: { session, path, from: line, text: now.join('\n'), at: 'now' } } }))
}

/** Puts lines from a diff into a note, together with a link that leads back. */
export function keepInNote(note: string, session: string, path: string, from: number, lines: string[]): string {
  const { saved, notes } = data.get()
  const address = `paradox://code/${path}?line=${from}&saved=${Object.keys(saved).length + 1}`
  const file = path.split('/').pop()
  const label = lines.length === 1 ? `${file}, line ${from}` : `${file}, lines ${from} to ${from + lines.length - 1}`
  data.set(s => ({
    saved: { ...s.saved, [address]: { session, path, from, text: lines.join('\n'), at: 'now' } },
    notes: { ...s.notes, [note]: { ...s.notes[note], ago: 0, body: notes[note].body.replace(/\s*$/, '') + `\n\n[${label}](${address})\n` } },
  }))
  return address
}

export const linksIn = (body: string) => [...body.matchAll(/\]\((paradox:\/\/[^)\s]+)\)/g)].map(m => m[1])
