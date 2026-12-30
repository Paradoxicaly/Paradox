import { Search, X } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { useData } from '../../client'
import { revise, vault } from '../../client/vault'
import { aliasesOf, fold, headingsOf, literal, mentionLink, pathOf, references, sentence, type Reference } from '../../markdown/notes'
import type { Note } from '../../model'
import { createStore, useSelect } from '../../state/store'
import { tell, ui } from '../../state/ui'
import { plain } from '../../text/plain'
import { Dialog, IconButton, plural } from '../../ui'
import { showNote } from './navigation'

type Mode = 'Notes' | 'Text' | 'Outline' | 'Links'
type Request = { mode: Mode; query?: string }
export const finder = createStore<{ request: Request | null }>({ request: null })
export const find = (mode: Mode, query = '') => finder.set({ request: { mode, query } })

interface Hit {
  note: Note
  title: string
  group: string
  detail?: string
  from?: number
  to?: number
  indent?: number
  mention?: Reference
}

function matches(notes: Note[], query: string, recent: string[], mode: Mode, current?: Note, refs?: Reference[]): Hit[] {
  const q = fold(query.trim())
  const has = (s: string) => !q || fold(s).includes(q)
  if (mode === 'Outline' && current) {
    return headingsOf(current).filter(h => has(h.text)).map(h => ({
      note: current, title: h.text, group: current.title, from: h.from, indent: Math.max(0, h.level - 2),
    }))
  }
  if (mode === 'Links') {
    return (refs ?? []).filter(r => r.note.id !== current?.id && has(pathOf(r.note) + ' ' + r.line))
      .sort((a, b) => Number(b.linked) - Number(a.linked))
      .map(r => ({
        note: r.note, title: pathOf(r.note), group: r.linked ? 'Linked from' : 'Unlinked mentions',
        detail: plain(sentence(r)), from: r.from, to: r.to, mention: r.linked ? undefined : r,
      }))
  }
  if (!q || mode === 'Notes') {
    const words = q.split(/\s+/)
    const hits = notes.map(note => {
      const label = fold(pathOf(note) + ' ' + aliasesOf(note).join(' '))
      const rank = recent.indexOf(note.id)
      const score = q && fold(note.title).startsWith(q) ? -1 : rank < 0 ? recent.length + note.ago : rank
      return { note, score, rank, match: words.every(w => label.includes(w)) }
    }).filter(hit => hit.match).sort((a, b) => a.score - b.score)
    return hits.map(({ note, rank }) => ({
      note, title: note.title, group: q ? 'Notes' : rank < 0 ? 'Recently edited' : 'Recently opened', detail: note.folder,
    }))
  }
  const hits: Hit[] = []
  const pattern = literal(query.trim())
  for (const note of notes) {
    const text = note.body
    let line = 1
    let scanned = 0
    for (const match of text.matchAll(pattern)) {
      const offset = match.index
      const to = offset + match[0].length
      const start = Math.max(text.lastIndexOf('\n', offset) + 1, offset - 42)
      const end = text.indexOf('\n', offset)
      for (let i = scanned; i < offset; i++) if (text[i] === '\n') line++
      scanned = offset
      hits.push({
        note, title: pathOf(note) + ', line ' + line, group: 'Matches in notes',
        detail: text.slice(start, Math.min(end < 0 ? text.length : end, to + 85)),
        from: offset, to,
      })
    }
  }
  return hits
}

function highlight(text: string, query: string) {
  const match = query && literal(query).exec(text)
  if (!match) return text
  const at = match.index
  const end = at + match[0].length
  return <>{text.slice(0, at)}<mark>{text.slice(at, end)}</mark>{text.slice(end)}</>
}

function Results({ current, start, close }: { current?: Note; start: Request; close: () => void }) {
  const [query, setQuery] = useState(start.query ?? '')
  const [mode, setMode] = useState(start.mode)
  const [at, setAt] = useState(0)
  const [limit, setLimit] = useState(60)
  const field = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const id = useId()
  const notes = useData(s => s.notes)
  const order = useData(s => s.noteOrder)
  const recent = useSelect(vault, s => s.recent)
  const all = useMemo(() => order.map(id => notes[id]).filter(Boolean), [notes, order])
  const refs = useMemo(() => current && mode === 'Links' ? references(all, current) : undefined, [mode, all, current])
  const hits = useMemo(() => matches(all, query, recent, mode, current, refs), [all, query, recent, mode, current, refs])
  const modes: Mode[] = current ? ['Notes', 'Text', 'Outline', 'Links'] : ['Notes', 'Text']
  const index = Math.max(0, Math.min(at, hits.length - 1))
  const placeholder = { Notes: 'Find a title, folder or alias', Text: 'Search the text of every note', Outline: 'Find a heading', Links: 'Find a link or mention' }
  const change = (value: string) => {
    setQuery(value)
    setLimit(60)
    setAt(0)
    if (list.current) list.current.scrollTop = 0
  }
  const switchTo = (m: Mode) => {
    if (mode !== m) change(m === 'Text' && mode === 'Notes' || mode === 'Text' && m === 'Notes' ? query : '')
    setMode(m)
    field.current?.focus()
  }
  useEffect(() => { list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }) }, [index, mode])
  const pick = (hit: Hit, beside: boolean) => {
    close()
    requestAnimationFrame(() => showNote({ id: hit.note.id, from: hit.from, to: hit.to }, beside && mode !== 'Outline'))
  }
  const link = (ref: Reference) => {
    if (!current) return
    const { note, from, to } = ref
    const body = note.body.slice(0, from) + mentionLink(all, current, ref) + note.body.slice(to)
    revise([{ ...note, body }])
    tell('Linked from “' + note.title + '”.')
    field.current?.focus()
  }
  const key = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const next = Math.min(hits.length - 1, Math.max(0, index + (e.key === 'ArrowUp' ? -1 : 1)))
      if (next >= limit) setLimit(limit + 60)
      setAt(next)
    } else if (e.key === 'Enter' && hits[index]) {
      const mention = hits[index].mention
      if (e.altKey && mention) link(mention)
      else pick(hits[index], e.metaKey)
    } else if (e.key === 'Tab' && !e.shiftKey) switchTo(modes[(modes.indexOf(mode) + 1) % modes.length])
    else return
    e.preventDefault()
  }
  return <>
    <div className="palette-field">
      <Search size={15} />
      <input autoFocus ref={field} role="combobox" aria-expanded aria-controls={id} aria-activedescendant={hits.length ? id + index : undefined}
        aria-label={placeholder[mode]} placeholder={placeholder[mode]} value={query} onChange={e => change(e.target.value)} onKeyDown={key} />
      <IconButton icon={X} label="Close" onClick={close} />
    </div>
    <div className="note-modes">{modes.map(m => <button key={m} type="button" aria-pressed={m === mode} onClick={() => switchTo(m)}>{m}</button>)}</div>
    <div ref={list} className="palette-list" role="listbox" id={id} aria-label="Results"
      onScroll={e => { const el = e.currentTarget; if (limit < hits.length && el.scrollTop + el.clientHeight > el.scrollHeight - 90) setLimit(limit + 60) }}>
      {hits.slice(0, limit).map((hit, i) => (
        <div key={i}>
          {hit.group !== hits[i - 1]?.group && <div className="palette-group cut">{hit.group}</div>}
          <div role="option" id={id + i} aria-selected={i === index} className="palette-row"
            onMouseMove={() => setAt(i)} onClick={e => pick(hit, e.metaKey)}>
            <div className={'grow hit-text' + (mode === 'Notes' || !query && mode === 'Text' ? ' single' : '')} style={{ paddingLeft: (hit.indent ?? 0) * 14 }}>
              <span className="cut">{highlight(hit.title, query.trim())}</span>
              {hit.detail && <span className="quiet">{highlight(hit.detail, query.trim())}</span>}
            </div>
            {hit.mention && <button type="button" className="btn" onClick={e => { e.stopPropagation(); link(hit.mention!) }}>Link</button>}
          </div>
        </div>
      ))}
      {!hits.length && <p className="palette-none">
        {query ? 'No matches.' : mode === 'Outline' ? 'Start a heading with ## and a space.' : mode === 'Links' ? 'No other notes mention this note.' : 'No notes yet.'}
        {mode === 'Notes' && query && <button type="button" className="btn quiet" onClick={() => switchTo('Text')}>Search the text</button>}
      </p>}
    </div>
    <div className="palette-foot"><span className="grow">{plural(hits.length, 'result')}</span><span>Tab Switch</span><span>↩ Open</span>
      {hits[index]?.mention ? <span>⌥↩ Link</span> : mode !== 'Outline' && <span>⌘↩ Open beside</span>}
    </div>
  </>
}

export function FindNotes({ note, done }: { note?: Note; done?: () => void }) {
  const request = useSelect(finder, s => s.request)
  useEffect(() => {
    const keys = (e: globalThis.KeyboardEvent) => {
      if (!e.metaKey || e.ctrlKey || e.altKey || e.isComposing || ui.get().dialog || ui.get().palette) return
      if (!request && (e.target as Element).closest('[role=dialog], .xterm')) return
      if (e.code === 'KeyO') find(e.shiftKey && note ? 'Outline' : 'Notes')
      else if (e.shiftKey && e.code === 'KeyF') find('Text')
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [!!note, request])
  const close = () => finder.set({ request: null })
  if (!request) return null
  return <Dialog open close={close} title="Find notes" hideTitle className="palette note-finder">
    <Results key={request.mode} start={request} current={note} close={() => { close(); done?.() }} />
  </Dialog>
}
