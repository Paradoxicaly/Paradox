import { history, redo, undo } from '@codemirror/commands'
import { EditorState } from '@codemirror/state'
import { drawSelection, dropCursor, EditorView, keymap } from '@codemirror/view'
import { ChevronLeft, ChevronRight, Code2, History, Link2, ListTree, Search, Send } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { data, keepRevision, useData } from '../client'
import { vault, write } from '../client/vault'
import { liveMarkdown, refreshLinks, setLive, type Target } from '../markdown/live'
import { aliasesOf, fold, headingsOf, pathOf, resolveNotes, tagsOf } from '../markdown/notes'
import type { Note } from '../model'
import { useSelect } from '../state/store'
import { jumpTo, open, openBeside, tell, ui, useUi } from '../state/ui'
import { plain } from '../text/plain'
import { age, IconButton, plural } from '../ui'
import { External } from './DiffEditor'
import { find, finder, FindNotes } from './knowledge/Find'
import { allNotes, createLinked, editors, entered, headingPlace, locate, showMain, showNote, showPair, trail, travel } from './knowledge/navigation'
import { Share } from './knowledge/Share'
import { NoteTitle } from './knowledge/Title'
import { Compare } from './knowledge/Versions'
import { evidenceFor, LinkWork, Review } from './knowledge/Work'
import './note.css'

const resolve = (name: string, from?: string) => resolveNotes(allNotes(), name, from ? data.get().notes[from] : undefined)

export function follow(target: Target, how: 'here' | 'beside', from?: string) {
  const beside = how === 'beside'
  if (target.kind === 'note' || target.kind === 'missing') {
    const matches = resolve(target.to, from)
    if (matches.length > 1) { find('Notes', target.to); return }
    const note = matches[0]
    if (note) showNote(target.heading ? headingPlace(note, target.heading) : { id: note.id }, beside)
    else {
      const id = createLinked(target.to, from ? data.get().notes[from] : undefined)
      if (id) showNote({ id }, beside)
    }
  } else if (target.kind === 'tag') {
    const tag = fold(target.to.replace(/^#/, ''))
    ui.set({ space: 'knowledge', sidebar: true, tag: ui.get().tag === tag ? '' : tag })
  } else if (target.kind === 'evidence') {
    const work = evidenceFor(target.to)
    if (!work?.session) { tell('The linked work is unavailable.'); return }
    if (work.path) {
      const changed = data.get().files[work.session]?.some(f => f.path === work.path)
      jumpTo(work.session, work.path, work.line ?? 1, changed ? 'changes' : 'files')
    } else (beside ? openBeside : open)({ kind: 'session', id: work.session })
    if (beside || work.path) showPair()
  } else tell('Web links stay closed in the prototype.')
}

function preview(target: Target, id: string) {
  const matches = resolve(target.to, id)
  const note = matches[0]
  if (!note) return { title: target.to, detail: 'Missing note. Click to create it.' }
  if (matches.length > 1) return { title: target.to, detail: 'Several notes have this name. Click to choose one.' }
  const section = target.heading && headingsOf(note).find(h => fold(h.text) === fold(target.heading!))
  const title = pathOf(note) + (section ? ' / ' + section.text : '')
  if (target.heading && !section) return { title, detail: 'This heading is missing.' }
  const start = section ? note.body.indexOf('\n', section.from) + 1 || note.body.length : 0
  return { title, detail: plain(note.body.slice(start, start + 1400)).slice(0, 260) || 'This note is empty.' }
}

function useEditor(id: string, review: (address: string, position: number) => void) {
  const host = useRef<HTMLDivElement>(null)
  const body = useData(s => s.notes[id]?.body)
  const source = useUi(s => s.source)
  const exists = body !== undefined
  useLayoutEffect(() => {
    if (!exists) return
    let timer = 0
    const editor = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: data.get().notes[id].body,
        extensions: [
          history(), drawSelection(), dropCursor(),
          EditorView.contentAttributes.of({ spellcheck: 'true', autocorrect: 'on' }),
          keymap.of([{ key: 'Mod-z', run: undo, shift: redo }]),
          liveMarkdown({
            notes: () => allNotes().map(n => ({ title: n.title, folder: n.folder, aliases: aliasesOf(n) })),
            resolve: name => resolve(name, id).length ? name : undefined,
            headings: name => headingsOf(resolve(name, id)[0]).map(h => h.text),
            tags: () => [...new Set(allNotes().flatMap(tagsOf))],
            evidence: address => evidenceFor(address),
            open: (target, how) => follow(target, how, id),
            preview: target => preview(target, id),
            review,
            create: name => createLinked(name, data.get().notes[id]),
            placeholder: 'Write here. Type [[ to link a note or # to add a tag.',
          }),
          EditorView.updateListener.of(update => {
            if (!update.docChanged || update.transactions.some(t => t.annotation(External))) return
            write(id, update.state.doc.toString())
            clearTimeout(timer)
            timer = window.setTimeout(() => keepRevision(id), 4000)
          }),
        ],
      }),
    })
    const leave = entered(data.get().notes[id], editor)
    if (ui.get().source) setLive(editor, false)
    let seen = data.get()
    const stop = data.subscribe(() => {
      const now = data.get()
      const changed = now.files !== seen.files || now.checks !== seen.checks || now.saved !== seen.saved ||
        now.noteOrder !== seen.noteOrder || now.sessions !== seen.sessions ||
        now.notes !== seen.notes && now.noteOrder.some(key => {
          const before = seen.notes[key]
          const after = now.notes[key]
          return before !== after && before && after && (before.title !== after.title || aliasesOf(before).join() !== aliasesOf(after).join())
        })
      seen = now
      if (changed) queueMicrotask(() => { if (editor.dom.isConnected) refreshLinks(editor) })
    })
    const heading = (e: Event) => {
      const { note, heading } = (e as CustomEvent<{ note: string; heading: string }>).detail
      if (note === id) showNote(headingPlace(data.get().notes[id], heading))
    }
    window.addEventListener('paradox:heading', heading)
    return () => {
      leave()
      stop()
      clearTimeout(timer)
      window.removeEventListener('paradox:heading', heading)
      keepRevision(id)
      editor.destroy()
    }
  }, [id, exists])
  useEffect(() => {
    const editor = editors.get(id)
    if (!editor || body === undefined || editor.state.doc.toString() === body) return
    editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: body }, annotations: External.of(true) })
  }, [id, body])
  useLayoutEffect(() => {
    const editor = editors.get(id)
    if (editor) setLive(editor, !source)
  }, [id, source])
  return host
}

export function NotePage({ id }: { id: string }) {
  const note = useData(s => s.notes[id])
  const conflict = useData(s => s.conflicts[id])
  const [work, review] = useState<{ address: string; position: number }>()
  const [comparing, compare] = useState(false)
  const host = useEditor(id, (address, position) => review({ address, position }))
  const sent = useSelect(vault, s => s.sent).filter(d => d.note === id)
  const main = useUi(s => s.main)
  useEffect(() => { if (main.kind === 'note' && main.id === id) showMain() }, [main, id])
  if (!note) return <div className="blank"><p>Choose a note or create one with ⌘N.</p></div>
  return (
    <div className="note" onMouseDown={e => {
      if (e.target !== e.currentTarget && !(e.target as Element).classList.contains('page')) return
      const editor = editors.get(id)
      if (!editor) return
      e.preventDefault()
      if (e.clientY > editor.dom.getBoundingClientRect().bottom) locate(editor, { id, from: editor.state.doc.length })
      else editor.focus()
    }}>
      {conflict !== undefined && <div className="note-conflict" role="alert">
        <span className="grow">Another program changed this note. Both edits are here.</span>
        <button type="button" className="btn" onClick={() => compare(true)}>Compare edits</button>
      </div>}
      <div className="page">
        <NoteTitle key={id} note={note} down={() => editors.get(id)?.focus()} />
        <div ref={host} className="note-body" />
        {!!sent.length && <div className="note-sent">Sent to {sent.map(s => s.agent + ' in “' + s.title + '” at ' + s.at).join(', ')}.</div>}
      </div>
      {comparing && <Compare note={note} close={() => compare(false)} />}
      {work && <Review {...work} note={note} close={() => review(undefined)} />}
    </div>
  )
}

export function NoteTools({ id }: { id: string }) {
  const note = useData(s => s.notes[id])
  const source = useUi(s => s.source)
  const main = useUi(s => s.main)
  const isMain = main.kind === 'note' && main.id === id
  const [panel, setPanel] = useState<'share' | 'link' | null>(null)
  const { back, next } = useSelect(trail, s => s)
  const recovered = useSelect(vault, s => s.recovered)
  const words = useMemo(() => (note ? plain(note.body).split(/\s+/).filter(Boolean).length : 0), [note?.body])
  const close = () => setPanel(null)
  const toggle = () => ui.set(s => ({ source: !s.source }))
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (!e.metaKey || e.altKey || e.ctrlKey || e.isComposing || ui.get().dialog || ui.get().palette || finder.get().request || target.closest('[role=dialog], .xterm')) return
      const active = editors.get(id)?.dom.closest('[data-tabset]')
      if (!active?.contains(target) && (!isMain || target.closest('[data-tabset] .note'))) return
      if (!e.shiftKey && e.code === 'KeyE') toggle()
      else if (isMain && !e.shiftKey && e.code === 'BracketLeft') travel('back')
      else if (isMain && !e.shiftKey && e.code === 'BracketRight') travel('next')
      else if (e.shiftKey && e.code === 'KeyH') openBeside({ kind: 'history', note: id })
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [id, isMain])
  if (!note) return null
  return (
    <>
      <span className="meta note-meta cut">{plural(words, 'word')}, {note.ago ? 'edited ' + age(note.ago) + ' ago' : recovered ? 'in this window' : 'reload unavailable'}</span>
      {isMain && <>
        <IconButton icon={ChevronLeft} label="Previous note" keys="⌘[" disabled={!back.length} onClick={() => travel('back')} />
        <IconButton icon={ChevronRight} label="Next note" keys="⌘]" disabled={!next.length} onClick={() => travel('next')} />
        <IconButton icon={Search} label="Find notes" keys="⌘O   Search text ⇧⌘F" className="note-search" onClick={() => find('Notes')} />
        <IconButton icon={ListTree} label="Outline and links" keys="⇧⌘O" onClick={() => find('Outline')} />
        <FindNotes note={note} done={() => { if (matchMedia('(max-width: 1040px)').matches) ui.set({ sidebar: false }) }} />
      </>}
      <IconButton icon={Link2} label="Link work" onClick={() => setPanel('link')} />
      <IconButton icon={Send} label="Give to a session" onClick={() => setPanel('share')} />
      <IconButton icon={Code2} label={source ? 'Live formatting' : 'Markdown source'} keys="⌘E   Inline code ⇧⌘C" aria-pressed={source} onClick={toggle} />
      <IconButton icon={History} label="History" keys="⇧⌘H" onClick={() => openBeside({ kind: 'history', note: id })} />
      {panel === 'link' && <LinkWork note={note} close={close} />}
      {panel === 'share' && <Share note={note} close={close} />}
    </>
  )
}
