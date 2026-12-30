import { Text } from '@codemirror/state'
import type { Note } from '../model'
import { buildBlocks } from './blocks'
import { parseInline, type Span } from './inline'

export const fold = (value: string) => value.normalize().toLowerCase()
export const pathOf = (note: Note) => note.folder ? note.folder + '/' + note.title : note.title
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
export const literal = (text: string) => new RegExp(escape(text), 'giu')
const meta = new WeakMap<Note, { aliases: string[]; tags: string[] }>()

function properties(body: string, key: string) {
  const match = new RegExp('^' + key + ':[ \\t]*(.*)((?:\\r?\\n[ \\t]+-[ \\t]+.*)*)', 'im').exec(body)
  if (!match) return []
  const values = match[2] ? match[2].split(/\r?\n\s*-\s*/) : match[1].replace(/^\[|\]$/g, '').split(',')
  return values.map(s => s.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean)
}

function metadata(note: Note) {
  const cached = meta.get(note)
  if (cached) return cached
  const head = /^---\r?\n[\s\S]*?\n(?:---|\.\.\.)[ \t]*\r?(?:\n|$)/.exec(note.body)?.[0] ?? ''
  const tags = new Set(properties(head, 'tags').map(t => fold(t.replace(/^#/, ''))))
  const text = note.body.slice(head.length)
  if (text.includes('#')) {
    const doc = Text.of(text.split('\n'))
    const block = buildBlocks(doc).ranges.iter()
    for (let i = 1; i <= doc.lines; i++) {
      const line = doc.line(i)
      if (!line.text.includes('#')) continue
      while (block.value && block.to < line.from) block.next()
      if (block.from <= line.from && block.value?.kind === 'fence') continue
      for (const { target } of parseInline(line.text, () => undefined)) {
        if (target?.kind === 'tag') tags.add(fold(target.to))
      }
    }
  }
  const info = { aliases: properties(head, 'aliases'), tags: [...tags] }
  meta.set(note, info)
  return info
}

export const aliasesOf = (note: Note) => metadata(note).aliases
export const tagsOf = (note: Note) => metadata(note).tags

export function headingsOf(note?: Note) {
  const found: { text: string; level: number; from: number }[] = []
  if (!note) return found
  const doc = Text.of(note.body.split('\n'))
  const block = buildBlocks(doc).ranges.iter()
  for (const match of note.body.matchAll(/^ {0,3}(#{1,6})[ \t]+(.+)$/gm)) {
    const from = match.index
    while (block.value && block.to < from) block.next()
    if (block.value && block.from <= from) continue
    found.push({ from, level: match[1].length, text: match[2].replace(/\s+#+\s*$/, '').trim() })
  }
  return found
}

function relative(path: string, folder: string) {
  const parts = folder ? folder.split('/') : []
  for (const bit of path.split('/')) {
    if (bit === '..') parts.pop()
    else if (bit && bit !== '.') parts.push(bit)
  }
  return parts.join('/')
}

export function resolveNotes(notes: Note[], raw: string, from?: Note) {
  if (!raw.trim()) return from ? [from] : []
  const name = fold(raw.trim())
  const folder = from?.folder ?? ''
  if (name.includes('/')) {
    const full = name.startsWith('.') ? relative(name, fold(folder)) : name.replace(/^\//, '')
    const exact = notes.filter(n => fold(pathOf(n)) === full)
    if (exact.length) return exact
    const local = relative(name, fold(folder))
    return notes.filter(n => fold(pathOf(n)) === local)
  }
  const titles = notes.filter(n => fold(n.title) === name)
  const matches = titles.length ? titles : notes.filter(n => aliasesOf(n).some(a => fold(a) === name))
  const near = matches.filter(n => fold(n.folder) === fold(folder))
  return near.length ? near : matches
}

export function destination(name: string, folder: string) {
  const path = name.startsWith('.') ? relative(name, folder) : name.replace(/^\//, '')
  const slash = path.lastIndexOf('/')
  return { title: path.slice(slash + 1).trim(), folder: slash < 0 ? (name.includes('/') ? '' : folder) : path.slice(0, slash) }
}

export interface Reference {
  note: Note
  line: string
  from: number
  to: number
  linked: boolean
  destination?: number
}

export function sentence(ref: Reference) {
  const { note, from, to, line } = ref
  const local = from - (note.body.lastIndexOf('\n', from - 1) + 1)
  const left = line.slice(0, local).split(/(?<=[.!?])\s+/).at(-1) ?? ''
  const right = line.slice(local + to - from).split(/(?<=[.!?])\s+/)[0]
  const prefix = left.length > 64 ? '…' + left.slice(-62).replace(/^\S*\s+/, '') : left
  return prefix + note.body.slice(from, to) + right
}

function linked(line: string, span: Span, start: number, note: Note): Reference {
  const at = span.destination!
  const offset = line.slice(at).search(/\S/)
  return { note, line, linked: true, from: start + span.from, to: start + span.to, destination: start + at + Math.max(0, offset) }
}

// Resolve every candidate in the folder of the source. Examples inside code are never edits.
export function references(notes: Note[], target: Note) {
  const names = [target.title, ...aliasesOf(target)].filter(Boolean).sort((a, b) => b.length - a.length)
  const pattern = new RegExp('(?<![\\p{L}\\p{N}_])(?:' + names.map(escape).join('|') + ')(?![\\p{L}\\p{N}_])', 'giu')
  const refs: Reference[] = []
  const resolved = new Map<string, Note[]>()
  for (const note of notes) {
    if (!note.body.match(pattern) && !note.body.includes('%')) continue
    const doc = Text.of(note.body.split('\n'))
    const blocks = buildBlocks(doc).ranges.iter()
    for (let i = 1; i <= doc.lines; i++) {
      const { from, text } = doc.line(i)
      while (blocks.value && blocks.to < from) blocks.next()
      if (blocks.value && blocks.from <= from && blocks.value.kind !== 'table') continue
      const spans = parseInline(text, () => undefined)
      for (const span of spans) {
        const dest = span.target
        if (!dest?.to || dest.kind !== 'missing' || span.destination === undefined) continue
        const key = note.folder + '\n' + dest.to
        const matches = resolved.get(key) ?? resolveNotes(notes, dest.to, note)
        resolved.set(key, matches)
        if (matches.length === 1 && matches[0].id === target.id) refs.push(linked(text, span, from, note))
      }
      if (note.id === target.id) continue
      for (const match of text.matchAll(pattern)) {
        const a = match.index
        const b = a + match[0].length
        if (spans.some(s => (s.target || s.kind === 'image' || s.kind === 'code') && s.from < b && s.to > a)) continue
        refs.push({ note, line: text, from: from + a, to: from + b, linked: false })
      }
    }
  }
  return refs
}

export function mentionLink(notes: Note[], target: Note, ref: Reference) {
  const original = ref.note.body.slice(ref.from, ref.to)
  const duplicate = notes.some(n => n.id !== target.id && fold(n.title) === fold(target.title))
  const name = duplicate ? (target.folder ? pathOf(target) : '/' + target.title) : target.title
  return '[[' + name + (name === original ? '' : '|' + original) + ']]'
}

export function renamedLink(notes: Note[], target: Note, ref: Reference, next: string) {
  const raw = ref.note.body.slice(ref.from, ref.to)
  const wiki = raw.startsWith('[[')
  const at = ref.destination! - ref.from
  const end = wiki ? raw.length - 2 : raw.length - 1
  const dest = raw.slice(at, end).split(wiki ? /[#|]/ : /[#>\s]/)[0].trimEnd().replace(/\.md$/i, '')
  const slash = dest.lastIndexOf('/')
  const name = dest.slice(slash + 1)
  const title = wiki ? name : decodeURIComponent(name)
  if (fold(title) !== fold(target.title)) return raw
  const duplicate = notes.some(n => n.id !== target.id && fold(n.title) === fold(next))
  const prefix = slash < 0 && duplicate ? target.folder + '/' : ''
  const path = prefix + next
  const put = wiki ? path : path.split('/').map(bit => encodeURIComponent(bit).replace(/\(/g, '%28').replace(/\)/g, '%29')).join('/')
  return raw.slice(0, at + slash + 1) + put + raw.slice(at + dest.length)
}
