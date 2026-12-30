import { BookOpen, ChevronRight, CornerDownLeft, File, Folder, Route, Search } from 'lucide-react'
import { useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { createNote, createPlan, data, filesOf, runCheck, treeOf } from '../client'
import { plain } from '../text/plain'
import { settings } from '../state/settings'
import { activePane, arrange, choosePreset, closePane, jumpTo, open, openBeside, projectView, recordRecent, sessionInView, splitPane, tabsets, talkOrReview, toggleSidebar, toggleStudy, ui, useUi, type View } from '../state/ui'
import { age, Dialog, Mark } from '../ui'
import { requestQuit } from './quit'
import { flipTheme } from './keys'
import { agentName } from './titles'
import { toggleTray } from '../views/orchestra/Tray'

interface Hit { id: string; group: string; label: string; detail?: string; icon: ReactNode; keys?: string; score: number; view?: View; run: () => void }

/** Every word has to be found. Earlier and at the start of a word is better. */
function match(text: string, words: string[]): number {
  const lower = text.toLowerCase()
  if (lower === words.join(' ')) return 500
  let score = 0
  for (const word of words) {
    const at = lower.indexOf(word)
    if (at < 0) return 0
    score += 100 - Math.min(at, 60) + (at === 0 || /[\s/._-]/.test(lower[at - 1]) ? 40 : 0) - Math.min(lower.length, 80) / 8
  }
  return Math.max(1, score)
}

function mark(text: string, words: string[]): ReactNode {
  const at = words.length ? text.toLowerCase().indexOf(words[0]) : -1
  if (at < 0) return text
  return <>{text.slice(0, at)}<b>{text.slice(at, at + words[0].length)}</b>{text.slice(at + words[0].length)}</>
}

/** Without “Show more tools” the list has only what everybody needs. */
const basic = new Set(['Orchestrator', 'Browser', 'Files', 'Add a project', 'Settings', 'Help', 'Choose a look', 'Light or dark', 'Show or hide the sidebar', 'Keyboard shortcuts', 'Quit Paradox'])

function commands() {
  const list = everything()
  return settings.get().more ? list : list.filter(c => basic.has(c.label))
}

function everything(): Omit<Hit, 'score' | 'group' | 'icon' | 'id'>[] {
  const session = sessionInView()
  const { single, filled, frame, layout } = ui.get()
  const pane = activePane()
  const multiple = tabsets(layout?.root).length > 1
  const group = pane?.tabs.length > 1
  return [
    { label: 'Orchestrator', detail: 'All projects', keys: '⌘0', run: () => open({ kind: 'home' }) },
    { label: 'Files', detail: 'Click or drag one into a message', keys: '⌘U', run: toggleTray },
    { label: 'Browser', detail: 'Open a page and point at it', keys: '⌘L', run: () => open({ kind: 'browser' }) },
    { label: 'Choose a look', detail: 'Four rulers, or plain', run: () => ui.set({ launch: true, tray: false }) },
    { label: 'Add a project', run: () => ui.set({ dialog: 'project' }) },
    { label: 'Settings', keys: '⌘,', run: () => ui.set({ dialog: 'settings' }) },
    { label: 'Help', detail: 'And a short lesson', run: () => ui.set({ dialog: 'help' }) },
    { label: 'New session', keys: '⌘N', run: () => ui.set({ dialog: data.get().projects.length ? 'new' : 'project' }) },
    { label: 'New goal', detail: 'Codex drafts a plan and changes nothing', run: () => open({ kind: 'plan', id: createPlan() }) },
    { label: 'New note', run: () => open({ kind: 'note', id: createNote('Untitled') }) },
    ...(session ? [{ label: 'Run the check', detail: data.get().sessions[session].title, keys: 'R', run: () => runCheck(session) }] : []),
    ...(multiple && (single || filled || frame !== 'grid') ? [{ label: single || filled ? 'Next pane' : 'Room to talk or review', keys: '⌘J', run: talkOrReview }] : []),
    ...(pane?.selectedId ? [
      { label: 'Split right', keys: '⌘\\', run: () => splitPane('right') },
      { label: 'Split down', keys: '⇧⌘\\', run: () => splitPane('bottom') },
      ...(group ? [{ label: 'Close tab', keys: '⌘W', detail: 'Work continues', run: () => closePane() }] : []),
      { label: 'Close pane', keys: group ? undefined : '⌘W', detail: 'Work continues', run: () => closePane(true) },
    ] : []),
    { label: 'Arrange four agents', keys: '⌥⌘3', run: () => arrange('four') },
    { label: 'Arrange a pair', run: () => arrange('pair') },
    ...(multiple && !single ? [{ label: filled ? 'Show all panes' : 'Fill the window with this pane', keys: '⇧⌘↩', run: () => arrange('focus') }] : []),
    { label: 'Light or dark', keys: '⇧⌘L', run: flipTheme },
    { label: 'Show or hide the sidebar', keys: '⌃⌘S', run: toggleSidebar },
    { label: 'Keyboard shortcuts', keys: '⌘/', run: () => ui.set({ dialog: 'keys' }) },
    { label: 'Use Instrument', run: () => choosePreset('instrument') },
    { label: 'Use Blend', run: () => choosePreset('blend') },
    { label: 'Use Console', run: () => choosePreset('console') },
    { label: 'Show or hide the design study', keys: '⌥⌘0', run: toggleStudy },
    { label: 'What to try', run: () => ui.set({ dialog: 'tour' }) },
    { label: 'Quit Paradox', keys: '⌘Q', run: requestQuit },
  ]
}

/** The index lives for one visit. Typing only scores names and renders the best matches. */
function index(files: boolean) {
  const s = data.get()
  const { recent, lastSession } = ui.get()
  const session = s.sessions[sessionInView() ?? lastSession] ?? s.sessions[s.order[0]]
  const project = (id: string) => s.projects.find(p => p.id === id)?.name ?? ''
  const hits: Hit[] = []
  const go = (view: View) => ({ view, run: () => open(view) })
  if (session) {
    const tree = treeOf(session)
    const changes = filesOf(session.id).filter(f => f.after !== null)
    const paths = new Set(Object.keys(tree))
    for (const f of filesOf(session.id)) {
      if (f.after === null || f.binary) paths.delete(f.path)
      else paths.add(f.path)
    }
    // Files limits its tree to the first 300 changes. Later entries open at their diff.
    const available = new Set(changes.slice(0, 300).map(f => f.path))
    const icon = <File size={14} strokeWidth={1.7} />
    for (const path of paths) {
      const at = path.lastIndexOf('/')
      const view: View = { kind: 'files', session: session.id, path }
      const diff = !(path in tree) && !available.has(path)
      hits.push({
        id: 'file:' + session.id + ':' + path, group: 'Files', label: path.slice(at + 1),
        detail: [project(session.project), at < 0 ? '' : path.slice(0, at), diff ? 'Changes' : ''].filter(Boolean).join(', '),
        icon, score: files ? 80 - Math.min(path.length, 150) / 4 : 0,
        run: () => diff ? jumpTo(session.id, path, 1) : openBeside(view),
      })
    }
  }
  if (!files) {
    for (const id of s.order) {
      const x = s.sessions[id]
      hits.push({
        id: 'session:' + id, group: 'Sessions', label: x.title, detail: project(x.project) + ', ' + agentName(x.agent),
        icon: x.state === 'finished' && !x.unread ? null : <Mark state={x.state} unread={x.unread} />,
        keys: age(x.ago), score: Math.max(0, 200 - x.ago), ...go({ kind: 'session', id }),
      })
    }
    for (const p of s.projects) {
      hits.push({ id: 'team:' + p.id, group: 'Projects', label: p.name, detail: p.path, icon: <Folder size={14} strokeWidth={1.7} />, score: 0, ...go(projectView(p.id)) })
    }
    for (const id of s.planOrder) {
      const plan = s.plans[id]
      hits.push({ id: 'plan:' + id, group: 'Plans', label: plan.title, detail: project(plan.project),
        icon: <Route size={14} strokeWidth={1.7} />, score: 0, ...go({ kind: 'plan', id }) })
    }
    for (const id of s.noteOrder) {
      const note = s.notes[id]
      hits.push({ id: 'note:' + id, group: 'Notes', label: note.title, detail: note.folder,
        icon: <BookOpen size={14} strokeWidth={1.7} />, score: 0, ...go({ kind: 'note', id }) })
    }
    for (const command of commands()) {
      hits.push({ id: 'run:' + command.label, group: 'Commands', icon: <ChevronRight size={14} strokeWidth={1.7} />, score: 1, ...command })
    }
  }
  const bodies = new Map<string, string>()
  return (query: string) => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean)
    const matches: Hit[] = []
    for (const hit of hits) {
      const rank = recent.indexOf(hit.id)
      const bonus = rank < 0 ? 0 : 30 - rank
      if (!query) {
        if (bonus || hit.score) {
          const recent = bonus > 0 || hit.group === 'Sessions'
          const detail = recent ? [hit.group.slice(0, -1), hit.detail].filter(Boolean).join(', ') : hit.detail
          matches.push({ ...hit, detail, group: recent ? 'Recent' : hit.group, score: bonus ? 500 + bonus : hit.score })
        }
        continue
      }
      let score = match(hit.label, words)
      let detail = hit.detail
      if (!score && hit.group !== 'Commands') {
        const path = hit.view ? [hit.label, detail, hit.group].join(' ') : hit.id.slice(hit.id.indexOf(':', 5) + 1)
        score = match(path, words) * 0.55
      }
      if (!score && hit.view?.kind === 'note' && query.length >= 3) {
        const text = bodies.get(hit.id) ?? plain(s.notes[hit.view.id].body)
        bodies.set(hit.id, text)
        const at = text.toLowerCase().indexOf(query.toLowerCase())
        if (at >= 0) { score = 20; detail = (at > 24 ? '…' : '') + text.slice(at > 24 ? text.lastIndexOf(' ', at - 24) + 1 : 0, at + 72) }
      }
      if (score) matches.push({ ...hit, score: score + bonus / 3, detail })
    }
    const groups = new Map<string, Hit[]>()
    for (const hit of matches.sort((a, b) => b.score - a.score)) {
      const list = groups.get(hit.group) ?? []
      const limit = hit.group === 'Files' ? 50 : hit.group === 'Commands' ? 30 : hit.group === 'Recent' ? 6 : 12
      if (list.length < limit) list.push(hit)
      groups.set(hit.group, list)
    }
    return [...groups.values()].flat()
  }
}

function Results({ files, choose }: { files: boolean; choose: (run: () => void) => void }) {
  const [query, setQuery] = useState('')
  const [at, setAt] = useState(0)
  const search = useMemo(() => index(files), [files])
  const hits = useMemo(() => search(query.trim()), [query, search])
  const pointer = useRef('')
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const input = useRef<HTMLInputElement>(null)
  useLayoutEffect(() => { input.current?.focus() }, [])
  const list = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => { if (list.current) list.current.scrollTop = 0 }, [query])
  useLayoutEffect(() => { list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }) }, [at, query])
  const pick = (hit: Hit | undefined, beside: boolean) => {
    if (!hit) return
    choose(() => {
      if (beside && hit.view) openBeside(hit.view)
      else hit.run()
      if (!hit.id.startsWith('run:')) recordRecent(hit.id)
    })
  }
  const keys = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing || !hits.length) return
    if (e.key === 'ArrowDown' || (e.ctrlKey && e.key === 'n')) setAt(Math.min(hits.length - 1, at + 1))
    else if (e.key === 'ArrowUp' || (e.ctrlKey && e.key === 'p')) setAt(Math.max(0, at - 1))
    else if (e.key === 'PageDown') setAt(Math.min(hits.length - 1, at + 8))
    else if (e.key === 'PageUp') setAt(Math.max(0, at - 8))
    else if (e.key === 'Enter') pick(hits[at], e.metaKey)
    else return
    e.preventDefault()
  }
  return (
    <>
      <div className="palette-field">
        <Search size={15} strokeWidth={1.8} />
        <input ref={input} role="combobox" aria-expanded aria-controls="palette-list" aria-activedescendant={hits[at] ? 'hit-' + at : undefined}
          aria-label={files ? 'Open a file' : 'Search or run a command'} placeholder={files ? 'Open a file' : 'Search sessions, files, notes and commands'}
          value={query} onChange={e => { setQuery(e.target.value); setAt(0) }} onKeyDown={keys} />
      </div>
      <div className="palette-list" id="palette-list" role="listbox" ref={list} aria-label="Results">
        {hits.map((hit, i) => (
          <div key={hit.id}>
            {hit.group !== hits[i - 1]?.group && <div className="palette-group">{hit.group}</div>}
            <div role="option" id={'hit-' + i} aria-selected={i === at} className="palette-row" title={[hit.label, hit.detail].filter(Boolean).join(', ')}
              onPointerMove={e => {
                const point = e.clientX + ',' + e.clientY
                if (point === pointer.current || (!e.movementX && !e.movementY)) return
                pointer.current = point
                if (at !== i) setAt(i)
              }} onClick={e => pick(hit, e.metaKey)}>
              <span className="row-mark">{hit.icon}</span>
              <span className="palette-label">{mark(hit.label, words)}</span>
              {hit.detail && <span className="palette-detail cut">{hit.detail}</span>}
              <span className="grow" />
              {hit.keys && <span className="kbd">{hit.keys}</span>}
            </div>
          </div>
        ))}
        {!hits.length && <p className="palette-none">{query ? 'Nothing matches “' + query + '”.' : 'No files in this project.'}</p>}
      </div>
      <div className="palette-foot">
        <span><CornerDownLeft size={11} strokeWidth={2} /> Open</span>{hits[at]?.view && <span>⌘↩ Open beside</span>}<span>Esc Close</span>
      </div>
    </>
  )
}

export function Palette() {
  const palette = useUi(s => s.palette)
  const action = useRef<(() => void) | null>(null)
  const close = () => ui.set({ palette: null })
  function afterClose() {
    const run = action.current
    action.current = null
    if (run) requestAnimationFrame(run)
  }
  return (
    <Dialog open={palette !== null} close={close} afterClose={afterClose} title="Search" hideTitle className="palette">
      {palette && <Results key={palette} files={palette === 'files'} choose={run => { action.current = run; close() }} />}
    </Dialog>
  )
}
