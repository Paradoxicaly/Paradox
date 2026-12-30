import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { data, treeOf, useData } from '../../client'
import type { Attached } from '../../model'
import { focusTarget, give, lately, nameOf, searchFiles, TYPE, useTarget } from '../../state/files'
import { useSettings } from '../../state/settings'
import { projectInView, sessionInView, ui, useUi } from '../../state/ui'
import { age, IconButton } from '../../ui'
import { focusNext } from '../../ui/focus'
import { FileIcon } from './Ask'
import './orchestra.css'

interface Entry { id: string; name: string; note?: string; group?: string; file: Attached; into?: Place }
interface Place { project: string; folder: string }

function inFolder({ project, folder }: Place): Entry[] {
  const base = data.get().projects.find(p => p.id === project)!.path
  const folders = new Set<string>()
  const files: string[] = []
  for (const path of Object.keys(treeOf({ project }))) {
    if (!path.startsWith(folder)) continue
    const [head, ...rest] = path.slice(folder.length).split('/')
    if (rest.length) folders.add(head)
    else files.push(head)
  }
  return [
    ...[...folders].sort().map((name): Entry => ({ id: folder + name + '/', name, file: { name, path: base + '/' + folder + name, kind: 'folder', project }, into: { project, folder: folder + name + '/' } })),
    ...files.sort().map((name): Entry => ({ id: folder + name, name, file: { name, path: base + '/' + folder + name, kind: /\.(svg|png)$/.test(name) ? 'image' : 'file', project } })),
  ]
}

/** Your files in the corner. Click one, or drag it, and the agent has it. */
export function Tray() {
  const target = useTarget()
  const projects = useData(s => s.projects)
  const [near] = useState(() => {
    const session = sessionInView()
    return projectInView() ?? (session ? data.get().sessions[session]?.project : undefined)
  })
  const [query, setQuery] = useState('')
  const [place, setPlace] = useState<Place | null>(null)
  const [at, setAt] = useState(0)
  const [said, say] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const entries = useMemo((): Entry[] => {
    if (query.trim()) return searchFiles(query, place?.project ?? near).slice(0, 40).map(({ inside, ...file }) => ({ id: file.path, name: file.name, note: inside, file }))
    if (place) return inFolder(place)
    const sorted = [...projects].filter(p => !p.offline).sort((a, b) => +(b.id === near) - +(a.id === near))
    return [
      ...lately().map(({ ago, ...file }) => ({ id: file.path, name: file.name, note: age(ago), group: 'Latest on this Mac', file })),
      ...sorted.map((p): Entry => ({ id: p.id, name: p.name, group: 'Projects', file: { name: nameOf(p.path), path: p.path, kind: 'folder', project: p.id }, into: { project: p.id, folder: '' } })),
    ]
  }, [query, place, near, projects])
  const chosen = Math.min(at, entries.length - 1)
  const project = projects.find(p => p.id === place?.project)

  useLayoutEffect(() => focusNext(() => input.current?.focus()), [])
  useLayoutEffect(() => { list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }) }, [chosen, entries])
  useEffect(() => { if (!said) return; const timer = setTimeout(() => say(''), 3000); return () => clearTimeout(timer) }, [said])

  const enter = (next: Place | null) => { setPlace(next); setQuery(''); setAt(0) }
  const up = () => {
    if (!place) return
    const parent = place.folder.replace(/[^/]+\/$/, '')
    enter(place.folder ? { ...place, folder: parent } : null)
  }
  const pick = (entry?: Entry) => {
    if (!entry) return
    give([entry.file], target)
    say(entry.name + ' goes to ' + target.name + '.')
  }
  const close = () => { ui.set({ tray: false }); focusNext(() => focusTarget(target)) }
  const keys = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (query) { setQuery(''); setAt(0) } else close(); return }
    if (e.target !== input.current || e.nativeEvent.isComposing) return
    const start = input.current!.selectionStart === 0 && !query
    const entry = entries[chosen]
    if (e.key === 'ArrowDown') setAt(Math.min(entries.length - 1, chosen + 1))
    else if (e.key === 'ArrowUp') setAt(Math.max(0, chosen - 1))
    else if (e.key === 'Enter') { if (e.repeat) return; if (entry?.into && !e.metaKey) enter(entry.into); else pick(entry) }
    else if (e.key === 'ArrowRight' && start && entry?.into) enter(entry.into)
    else if ((e.key === 'ArrowLeft' || e.key === 'Backspace') && start && place) up()
    else return
    e.preventDefault()
  }
  return (
    <aside className="tray" aria-label="Files" data-region onKeyDown={keys}>
      <header>
        {place && !query
          ? <button type="button" className="tray-up cut" onClick={up} aria-label={'Back from ' + (nameOf(place.folder) || project?.name)}><ChevronLeft size={13} strokeWidth={1.9} /><span className="cut">{nameOf(place.folder) || project?.name}</span></button>
          : <span className="tray-title">Files</span>}
        <span className="grow" />
        <IconButton icon={X} label="Close files" keys="⌘U" size={13} tip="top" onClick={close} />
      </header>
      <input ref={input} data-focus className="field" role="combobox" aria-expanded aria-controls="tray-list" aria-activedescendant={entries[chosen] ? 'tray-' + chosen : undefined}
        aria-label="Find a file" placeholder="Find a file" value={query} onChange={e => { setQuery(e.target.value); setAt(0) }} />
      <div className="tray-list" id="tray-list" role="listbox" aria-label="Files and folders" ref={list}>
        {entries.map((entry, i) => (
          <div key={entry.id}>
            {entry.group && entry.group !== entries[i - 1]?.group && <div className="tray-group">{entry.group}</div>}
            <div role="option" id={'tray-' + i} aria-selected={i === chosen} className="tray-row" title={entry.file.path} draggable
              onDragStart={e => { e.dataTransfer.setData(TYPE, JSON.stringify(entry.file)); e.dataTransfer.effectAllowed = 'copy' }}
              onMouseDown={e => { if (e.button === 0) setAt(i) }}
              onClick={() => { if (entry.into) { enter(entry.into); input.current?.focus() } else { pick(entry); focusTarget(target) } }}>
              <FileIcon kind={entry.file.kind} size={14} /><span className="cut grow">{entry.name}</span>
              {entry.note && <span className="cut faint tray-note">{entry.note}</span>}
              {entry.into && <ChevronRight size={13} strokeWidth={1.8} className="faint" />}
            </div>
          </div>
        ))}
        {!entries.length && <p className="tray-none">{query ? 'No file matches “' + query + '”.' : place && !Object.keys(treeOf(place)).length ? 'The prototype does not look into your own folders.' : 'This folder is empty.'}</p>}
      </div>
      <p className="tray-foot" role="status">{said || 'Click or drag a file. It goes to ' + target.name + '.'}</p>
    </aside>
  )
}

export function toggleTray() {
  const { tray } = ui.get()
  const el = document.querySelector<HTMLElement>('.tray')
  if (tray && el && !el.contains(document.activeElement)) { el.querySelector('input')?.focus(); return }
  ui.set({ tray: !tray })
  if (tray) focusNext(() => focusTarget())
}

export function TrayButton() {
  const on = useUi(s => s.tray)
  const more = useSettings(s => s.more)
  const projects = useData(s => s.projects.length)
  if (!more && !projects) return null
  return <button type="button" className="btn quiet foot-act tray-button" aria-expanded={on} title="Your files, to click or drag into a message (⌘U)" onClick={toggleTray}>Files<kbd>⌘U</kbd></button>
}
