import type { EditorView } from '@codemirror/view'
import { Check, ChevronDown, ChevronRight, ChevronUp, Columns2, FileSymlink, ListTree, Rows2, Search, X } from 'lucide-react'
import { memo, useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { createNote, data, dropComment, filesOf, onReset, outOfReach, runCheck, saveComment, useData, verdict, worktreeOf } from '../client'
import { send } from '../client/turns'
import { cli } from '../client/cli'
import { keepInNote } from '../client/evidence'
import { pictureOf } from '../mock/pictures'
import type { Change, Comment } from '../model'
import { createStore, load, save, useSelect } from '../state/store'
import { jumpTo, openBeside, tell, useUi } from '../state/ui'
import { countLines } from '../text/diff'
import { added, findIn, since, stopsOf, type Hit, type Place } from '../text/review'
import { anchored, follow, relocate, turns, visits, writeYours, yourLines } from '../text/versions'
import { IconButton, Menu, plural } from '../ui'
import { DiffEditor, revealLine, type Draft } from './DiffEditor'
import './changes.css'

export type Scope = 'turn' | 'since' | 'uncommitted' | 'branch'
const scopeWords: Record<Scope, string> = {
  turn: 'Last turn', since: 'Since you last looked', uncommitted: 'Uncommitted', branch: 'Whole branch',
}
const options = createStore<{ scope: Scope; side: boolean; list: boolean }>({ scope: 'uncommitted', side: load('side', false), list: false })
options.subscribe(() => save('side', options.get().side))
const reviewed = new Map<string, Map<string, Change>>()
const positions = new Map<string, Place>()
onReset(() => {
  reviewed.clear()
  positions.clear()
  options.set({ scope: 'uncommitted', side: false, list: false })
})

const EMPTY: never[] = []

function keep(note: string | null, session: string, path: string, from: number, lines: string[]) {
  const project = data.get().sessions[session].project
  const folder = data.get().projects.find(p => p.id === project)?.name ?? ''
  const id = note ?? createNote(path.split('/').pop() + ' lines', folder)
  keepInNote(id, worktreeOf(session), path, from, lines)
  tell(`Saved in “${data.get().notes[id].title}”.`, { label: 'Open', run: () => openBeside({ kind: 'note', id }) })
}

const counts = new WeakMap<Change, { add: number; del: number }>()
export function countOf(file: Change) {
  let found = counts.get(file)
  if (!found) counts.set(file, (found = file.binary ? { add: 0, del: 0 } : countLines(file.before, file.after)))
  return found
}

function useFiles(session: string, scope: Scope) {
  const id = worktreeOf(session)
  const all = useData(s => s.files[id]) ?? EMPTY
  const items = useData(s => s.items[session]) ?? EMPTY
  const terminal = useData(s => s.terminals[session]) ?? EMPTY
  const snapshot = scope === 'turn' ? turns.get(id) : scope === 'since' ? visits.get(id) : undefined
  return useMemo(() => {
    if (snapshot || scope !== 'turn') return since(all, snapshot)
    const paths = new Set<string>()
    for (const item of items) {
      if (item.kind === 'you') paths.clear()
      if (item.kind === 'work') for (const step of item.steps) if (step.do === 'edit') paths.add(step.path)
    }
    for (const line of terminal) {
      if ('you' in line) paths.clear()
      if ('tool' in line && /^(Edit|Update|Write)$/.test(line.tool)) paths.add(line.target)
    }
    return all.filter(f => paths.has(f.path))
  }, [all, snapshot, scope, items, terminal])
}

export function ChangesTools({ session }: { session: string }) {
  const { scope, side, list } = useSelect(options, s => s)
  const files = useFiles(session, scope)
  const total = useMemo(() => files.reduce((sum, f) => {
    const c = countOf(f)
    return { add: sum.add + c.add, del: sum.del + c.del }
  }, { add: 0, del: 0 }), [files])
  return (
    <>
      {files.length > 0 && <span className="meta stats"><span className="plus">+{total.add}</span> <span className="minus">−{total.del}</span></span>}
      <Menu
        label={scopeWords[scope]}
        trigger={<button type="button" className="btn quiet scope" title={scopeWords[scope]}><span className="cut">{scopeWords[scope]}</span><ChevronDown size={12} strokeWidth={1.8} /></button>}
        items={(Object.keys(scopeWords) as Scope[]).map(key => ({ label: scopeWords[key], checked: key === scope, run: () => options.set({ scope: key }) }))}
      />
      <IconButton icon={ListTree} label="List of files" keys="T" aria-pressed={list} onClick={() => options.set({ list: !list })} />
      <IconButton icon={side ? Rows2 : Columns2} label={side ? 'One column' : 'Side by side'} aria-pressed={side} onClick={() => options.set({ side: !side })} />
    </>
  )
}

function Name({ file }: { file: Change }) {
  const cut = file.path.lastIndexOf('/') + 1
  const moved = file.from && file.from.slice(0, file.from.lastIndexOf('/') + 1) !== file.path.slice(0, cut)
  return (
    <span className="file-name" title={file.from ? file.from + ' → ' + file.path : file.path}>
      {file.from && <><span className="faint cut old-path">{moved ? file.from : file.from.split('/').pop()}</span><span className="faint"> → </span></>}
      <span className="faint cut">{file.path.slice(0, cut)}</span>
      <b className="cut"><bdi dir="ltr">{file.path.slice(cut)}</bdi></b>
    </span>
  )
}

function Stat({ file }: { file: Change }) {
  if (file.binary) return <span className="meta stats">{file.binary.before.toLocaleString()} → {file.binary.after.toLocaleString()} B</span>
  const { add, del } = countOf(file)
  return <span className="meta stats">{add > 0 && <span className="plus">+{add}</span>} {del > 0 && <span className="minus">−{del}</span>}</span>
}

interface SectionProps {
  file: Change
  session: string
  open: boolean
  side: boolean
  editing: boolean
  breaks?: number[]
  comments: Comment[]
  draft: Draft | null
  current: number | null
  match?: Hit
  done: boolean
  changed: boolean
  line: number
  toggle: (path: string) => void
  mark: (path: string) => void
  pick: (path: string, line: number, column?: number) => void
  setDraft: (path: string, draft: Draft | null) => void
  ready: (path: string, view: EditorView | null) => void
}

function Binary({ file }: { file: Change }) {
  if (!file.binary) return null
  const picture = pictureOf(file.path)
  if (picture) return <div className="pictures"><figure><figcaption>New, {file.binary.after.toLocaleString()} bytes</figcaption><img src={picture} alt={file.path} /></figure></div>
  if (file.path !== 'public/seat-legend.png') return <p className="file-note">Binary file. No text to compare.</p>
  return (
    <div className="pictures">
      <figure><figcaption>Before, {file.binary.before.toLocaleString()} bytes</figcaption><img src="./seat-legend-before.svg" alt="The seat legend before" /></figure>
      <figure><figcaption>Now, {file.binary.after.toLocaleString()} bytes</figcaption><img src="./seat-legend.svg" alt="The seat legend now" /></figure>
    </div>
  )
}

const Section = memo(function Section(props: SectionProps) {
  const { file, session, open, side, editing, breaks, comments, draft, current, match, done, changed, line, toggle, mark, pick, setDraft, ready } = props
  const path = file.path
  const lines = useMemo(() => (file.after ?? '').split('\n').length, [file.after])
  const [forced, force] = useState(false)
  const heavy = lines > 3000 && !forced && !current && !draft
  const yours = useMemo(() => yourLines(session, file), [session, file])
  const kind = file.after === null ? 'Deleted' : file.before === null ? 'New' : file.from ? 'Renamed' : /\.generated\./.test(path) ? 'Generated' : ''
  const text = !file.binary && file.after !== null
  const finish = () => setDraft(path, null)
  return (
    <section className="file" data-path={path} aria-label={path} data-current={!!current}>
      <header className="file-head">
        <button type="button" className="file-toggle" aria-expanded={open} onClick={() => toggle(path)}>
          {open ? <ChevronDown size={13} strokeWidth={1.8} /> : <ChevronRight size={13} strokeWidth={1.8} />}
          <Name file={file} />
        </button>
        {kind && <span className="meta">{kind}</span>}
        {changed && <span className="meta">Changed again</span>}
        <Stat file={file} />
        {text && <IconButton icon={FileSymlink} label="Open the whole file" size={14} onClick={() => jumpTo(session, path, line, 'files')} />}
        <button type="button" className="mark-file" aria-pressed={done} title={done ? 'Mark as unread (V)' : 'Mark as reviewed (V)'} onClick={() => mark(path)}>
          <span className="mark-box">{done && <Check size={11} strokeWidth={2} />}</span>Reviewed
        </button>
      </header>
      {open && file.binary && <Binary file={file} />}
      {open && heavy && (
        <div className="file-note">
          <span>{lines.toLocaleString()} lines. {plural(stopsOf(file).length, 'change')}.</span>
          <button type="button" className="btn" onClick={() => { force(true); pick(path, stopsOf(file)[0]) }}>Show it</button>
        </div>
      )}
      {open && !file.binary && !heavy && (
        <div className="file-body" data-editing={editing}>
          <DiffEditor
            file={file} session={session} side={side} readOnly={!editing} breaks={breaks} comments={comments} draft={draft} current={current}
            yours={yours} match={match}
            onEdit={value => writeYours(session, path, value)}
            onPick={text ? (n, column) => pick(path, n, column) : undefined}
            onDraft={d => setDraft(path, d)}
            onComment={(d, code, value) => {
              saveComment(session, anchored({ id: path + ':' + Date.now(), path, from: d.from, to: d.to, code, text: value }, file.after ?? ''))
              finish()
            }}
            onKeep={(d, lines, note) => { keep(note, session, path, d.from, lines); finish() }}
            onCommentEdit={(c, value) => { saveComment(session, { ...c, text: value }); finish() }}
            onCommentDrop={id => { dropComment(session, id); finish() }}
            onReady={view => ready(path, view)}
          />
          {(file.after ?? file.before) && !(file.after ?? file.before)?.endsWith('\n')
            ? <p className="no-newline">No newline at the end of the file</p>
            : file.before && !file.before.endsWith('\n') && file.after && <p className="no-newline">Added the final newline</p>}
          {file.after === '' && <p className="no-newline">Empty file</p>}
        </div>
      )}
    </section>
  )
})

function doneWith(checked: Map<string, Change>, file: Change) {
  const known = checked.get(file.path)
  return !!known && known.after === file.after && known.binary === file.binary
}

function List({ files, current, checked, choose, close }: {
  files: Change[]; current: Change; checked: Map<string, Change>; choose: (file: Change) => void; close: () => void
}) {
  const [filter, setFilter] = useState('')
  const shown = filter ? files.filter(f => f.path.toLowerCase().includes(filter.toLowerCase())) : files
  const [index, move] = useState(() => files.indexOf(current))
  useEffect(() => { if (!filter) move(files.indexOf(current)) }, [current, filter, files])
  const list = useRef<HTMLDivElement>(null)
  const active = shown[Math.min(index, shown.length - 1)]
  useLayoutEffect(() => {
    list.current?.querySelector('[data-active=true]')?.scrollIntoView({ block: 'nearest' })
  }, [active])
  const keys = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' && active) choose(active)
    else if (event.key === 'Escape') close()
    else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const next = Math.max(0, Math.min(shown.length - 1, shown.indexOf(active) + (event.key === 'ArrowUp' ? -1 : 1)))
      move(next)
    } else return
    event.preventDefault()
    event.stopPropagation()
  }
  return (
    <nav className="file-list" aria-label="Changed files">
      <div className="filter-row">
        <input className="field" placeholder={'Filter ' + plural(files.length, 'file')} aria-label="Filter files" value={filter} onKeyDown={keys} onChange={e => { setFilter(e.target.value); move(0) }} />
        <IconButton icon={X} label="Close file list" onClick={close} />
      </div>
      <span className="file-progress meta">{files.filter(f => doneWith(checked, f)).length} of {files.length} reviewed</span>
      <div className="file-list-rows" ref={list}>
        {shown.map(f => (
          <button type="button" key={f.path} className="list-row" data-active={active === f} onClick={() => choose(f)} title={f.path} tabIndex={f === active ? 0 : -1}>
            <span className="cut grow">{f.path.split('/').pop()}{files.length > 60 && <small className="cut">{f.path.slice(0, f.path.lastIndexOf('/'))}</small>}</span>
            {doneWith(checked, f) ? <Check aria-label="Reviewed" size={13} /> : <Stat file={f} />}
          </button>
        ))}
        {!shown.length && <p className="list-more quiet">No files match.</p>}
      </div>
    </nav>
  )
}

function place(view: EditorView, point: Place, edit = false) {
  const box = view.dom.closest<HTMLElement>('.changes-scroll')
  if (!box) return
  const { doc } = view.state
  const line = doc.line(Math.max(1, Math.min(point.line, doc.lines)))
  const column = Math.max(0, Math.min(point.column ?? line.length, line.length))
  revealLine(view, line.from)
  if (edit) {
    view.dispatch({ selection: { anchor: line.from + column } })
    view.focus()
  }
  const align = () => {
    if (!view.dom.isConnected || !box.offsetHeight) return
    const area = box.getBoundingClientRect()
    const top = view.documentTop + view.lineBlockAt(line.from).top
    if (top > area.top + 48 && top < area.bottom - 72) return
    box.scrollTop += top - area.top - Math.max(48, area.height * 0.32)
  }
  align()
}

export function Changes({ session }: { session: string }) {
  const id = worktreeOf(session)
  const all = useData(s => s.files[id]) ?? EMPTY
  const about = useData(s => s.sessions[session])
  const owner = useData(s => s.sessions[id])
  const check = useData(s => s.checks[id])
  const saved = useData(s => s.comments[id]) ?? (EMPTY as Comment[])
  const comments = useMemo(() => saved.map(c => follow(c, all.find(f => f.path === c.path)?.after ?? '')), [saved, all])
  const { scope, side, list } = useSelect(options, s => s)
  const jump = useUi(s => s.jump)
  const files = useFiles(session, scope)
  const many = files.length > 60
  const [closed, setClosed] = useState(new Set<string>())
  const [draft, setDraft] = useState<{ path: string; at: Draft } | null>(null)
  const [current, setCurrent] = useState<Place | null>(() => positions.get(id) ?? null)
  const [editing, setEditing] = useState<string | null>(null)
  const [checked, checkOff] = useState(() => reviewed.get(id) ?? new Map<string, Change>())
  const [narrow, setNarrow] = useState(false)
  const [find, setFind] = useState<'file' | 'all' | null>(null)
  const [query, setQuery] = useState('')
  const [at, setAt] = useState(0)
  const pane = useRef<HTMLDivElement>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const views = useRef(new Map<string, EditorView>())
  const input = useRef<HTMLInputElement>(null)
  const tracking = useRef(false)
  const visible = useRef(false)
  const skipScroll = useRef(false)
  const i = Math.max(0, files.findIndex(f => f.path === current?.path))
  const file = files[i]
  const point = file && file.path === current?.path ? current : null
  const prior = useRef(file)
  const line = point?.line ?? (file && stopsOf(file)[0])
  const proof = verdict(owner, check, all)
  const mine = useMemo(() => file ? yourLines(session, file) : EMPTY, [session, file])
  const gone = useData(s => outOfReach(session, s))
  const readOnly = owner?.state === 'working' || about?.state === 'working' || !!gone
  const canEdit = file && !file.binary && file.after !== null
  const split = side && !narrow
  const hits = useMemo(() => find && file ? findIn(find === 'file' ? [file] : all, query) : [], [find, query, file, all])
  const hit = hits[at]
  const focus = useCallback(() => pane.current?.focus({ preventScroll: true }), [])

  useLayoutEffect(() => {
    const area = scroller.current
    if (!area) return
    const watch = new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width
      if ((!width && visible.current) || (width && !visits.has(id))) visits.set(id, filesOf(id))
      visible.current = !!width
      if (width) setNarrow(width < 490)
    })
    watch.observe(area)
    return () => watch.disconnect()
  }, [files.length > 0])

  useEffect(() => () => { if (data.get().sessions[id]) visits.set(id, filesOf(id)) }, [id])
  useEffect(() => {
    if (point) positions.set(id, point)
  }, [point])
  useEffect(() => {
    if (readOnly) setEditing(null)
  }, [readOnly])
  useEffect(() => {
    if (!list) return
    const filter = pane.current?.querySelector<HTMLInputElement>('.file-list input')
    if (filter?.offsetWidth) filter.focus()
  }, [list])

  const ready = useCallback((path: string, view: EditorView | null) => {
    if (view) views.current.set(path, view)
    else views.current.delete(path)
  }, [])

  const pick = useCallback((path: string, line: number, column?: number) => {
    setCurrent({ path, line, column })
    const view = views.current.get(path)
    if (view?.state.readOnly) {
      tracking.current = false
      setEditing(null)
      if (!window.getSelection()?.toString()) focus()
    }
  }, [focus])

  const reveal = useCallback((path: string) => {
    setClosed(old => {
      if (!old.has(path)) return old
      const next = new Set(old)
      next.delete(path)
      return next
    })
  }, [])

  function trackScroll() {
    const box = scroller.current
    if (!box || !tracking.current || editing || draft || find) return
    const area = box.getBoundingClientRect()
    const current = box.querySelector('.d-current')?.getBoundingClientRect()
    if (current && current.bottom > area.top + 30 && current.top < area.bottom) return
    const y = area.top + Math.min(110, area.height / 3)
    const section = document.elementFromPoint(area.left + area.width / 2, y)?.closest<HTMLElement>('.file')
    const path = section?.dataset.path
    if (!path || !box.contains(section)) return
    const editor = views.current.get(path)
    const at = editor ? editor.lineBlockAtHeight(Math.max(0, y - editor.documentTop)).from : 0
    skipScroll.current = true
    setCurrent({ path, line: editor?.state.doc.lineAt(at).number ?? 1 })
  }

  function go(next: Place, typing = false) {
    tracking.current = false
    skipScroll.current = false
    reveal(next.path)
    setCurrent(next)
    setEditing(typing ? next.path : null)
    if (!typing && !find) focus()
  }

  useLayoutEffect(() => {
    const before = prior.current
    prior.current = file
    if (!point || editing || find || !before || before.path !== point.path || before.after === file.after) return
    const original = { text: before.after ?? '', from: point.line, to: point.line }
    const next = relocate(original, file.after ?? '')
    setCurrent({ ...point, line: next.from })
    if (draft && draft.path === file.path) {
      const moved = relocate({ text: original.text, ...draft.at }, file.after ?? '')
      setDraft({ path: draft.path, at: { ...draft.at, from: moved.from, to: moved.to } })
    }
  }, [file])

  useLayoutEffect(() => {
    if (!point) return
    if (skipScroll.current) { skipScroll.current = false; return }
    const editor = views.current.get(point.path)
    if (!editor) {
      scroller.current?.querySelector(`[data-path="${CSS.escape(point.path)}"]`)?.scrollIntoView({ block: 'nearest' })
      return
    }
    const edit = editing === point.path
    const head = editor.state.selection.main.head
    const here = editor.state.doc.lineAt(head)
    if (edit && editor.hasFocus && here.number === point.line && head - here.from === point.column) return
    place(editor, point, edit)
    const frame = requestAnimationFrame(() => {
      if (!editor.dom.isConnected) return
      place(editor, point)
      if (hit?.path === point.path) editor.dom.closest('.file')?.querySelector('.d-match')?.scrollIntoView({ block: 'nearest' })
    })
    return () => cancelAnimationFrame(frame)
  }, [point, editing, split, file?.before])

  useEffect(() => {
    if (!jump || worktreeOf(jump.session) !== id || !jump.path) return
    const target = all.find(f => f.path === jump.path || f.path.endsWith('/' + jump.path))
    if (!target) return
    if (!files.some(f => f.path === target.path)) options.set({ scope: 'uncommitted' })
    go({ path: target.path, line: Math.max(1, jump.line) })
  }, [jump])

  const toggle = useCallback((path: string) => {
    setEditing(null)
    setClosed(old => {
      const next = new Set(old)
      if (!next.delete(path)) next.add(path)
      return next
    })
  }, [])

  const mark = useCallback((path: string) => {
    const item = all.find(f => f.path === path)
    if (!item) return
    const next = new Map(checked)
    if (doneWith(next, item)) next.delete(path)
    else next.set(path, item)
    reviewed.set(id, next)
    checkOff(next)
  }, [all, checked, id])

  const draftIn = useCallback((path: string, at: Draft | null) => {
    setEditing(null)
    setDraft(at && { path, at: { ...at, id: path + ':' + at.from + ':' + at.to } })
    if (at) {
      reveal(path)
      setCurrent({ path, line: at.to })
    } else focus()
  }, [focus, reveal])

  function step(by: 1 | -1, byFile = false) {
    const here = stopsOf(file)
    if (!byFile) {
      const next = !point ? here[0] : by > 0 ? here.find(l => l > line) : here.findLast(l => l < line)
      if (next !== undefined) { go({ path: file.path, line: next }); return }
    }
    const next = files[i + by]
    if (next) go({ path: next.path, line: stopsOf(next).at(byFile || by > 0 ? 0 : -1)! })
  }

  function choose(next: Change) {
    if (pane.current && pane.current.clientWidth < 640) options.set({ list: false })
    go({ path: next.path, line: stopsOf(next)[0] })
    focus()
  }

  function edit() {
    if (editing) { setEditing(null); focus(); return }
    if (find) closeFind()
    if (!canEdit || readOnly) return
    go(point ? { ...point } : { path: file.path, line }, true)
  }

  function comment() {
    if (!canEdit) return
    if (find) closeFind()
    draftIn(file.path, { from: line, to: line })
  }

  function submit() {
    if (!comments.length || !about) return
    if (gone || about.state === 'unknown') { tell((gone ?? 'The session is unavailable') + '. Your comments are here.'); return }
    if (about.state === 'needs') { tell('Answer the open request first. Your comments are here.'); return }
    if (about.state === 'working' && (about.agent === 'claude' || data.get().queued[session])) {
      tell('Wait for this turn to finish. Your comments are here.')
      return
    }
    const text = comments.map(c => {
      const where = c.outdated ? `earlier version, “${c.code.trim()}”` : c.from === c.to ? 'line ' + c.from : `lines ${c.from} to ${c.to}`
      return `${c.path}, ${where}: ${c.text}`
    }).join('\n')
    if (about.agent === 'claude') cli(session).paste(text)
    else { send(session, text); focus() }
    dropComment(session)
  }

  function search(scope: 'file' | 'all') {
    setEditing(null)
    setFind(scope)
    setAt(0)
    requestAnimationFrame(() => { input.current?.focus(); input.current?.select() })
  }

  function closeFind() {
    setFind(null)
    focus()
  }

  useEffect(() => {
    if (!hit) return
    if (!files.some(f => f.path === hit.path)) options.set({ scope: 'uncommitted' })
    go({ ...hit })
  }, [hit])

  function nextHit(by: number) {
    if (hits.length) setAt((at + hits.length + by) % hits.length)
  }

  function keys(event: globalThis.KeyboardEvent) {
    const target = event.target as HTMLElement
    if (target.closest('.d-thread textarea') || event.isComposing) return
    if ((event.metaKey || event.ctrlKey) && event.code === 'KeyF') {
      event.preventDefault()
      search(event.shiftKey ? 'all' : 'file')
      return
    }
    if (event.key === 'Escape') {
      if (find) closeFind()
      else if (editing) setEditing(null)
      else if (draft) setDraft(null)
      else if (list) options.set({ list: false })
      event.preventDefault()
      focus()
      return
    }
    if (target === input.current) {
      if (event.key === 'Enter') { event.preventDefault(); nextHit(event.shiftKey ? -1 : 1) }
      return
    }
    if (target.closest('[contenteditable=true], textarea, input') || event.metaKey || event.ctrlKey || event.altKey) return
    const act: Record<string, () => void> = {
      j: () => step(1), k: () => step(-1), ArrowDown: () => step(1), ArrowUp: () => step(-1),
      n: () => step(1, true), p: () => step(-1, true), c: comment, e: edit,
      v: () => mark(file.path), r: () => { if (!readOnly) runCheck(session) },
      t: () => options.set({ list: !list }), s: submit,
    }
    const run = act[event.key] ?? act[event.key.toLowerCase()]
    if (!run || (event.repeat && !['j', 'k', 'n', 'p', 'ArrowUp', 'ArrowDown'].includes(event.key))) return
    event.preventDefault()
    run()
  }

  const headerKey = useEffectEvent((event: globalThis.KeyboardEvent) => {
    if (file && pane.current?.offsetWidth && !event.defaultPrevented && event.key.length === 1) keys(event)
  })
  useEffect(() => {
    const header = pane.current?.closest('.pane')?.querySelector<HTMLElement>('.pane-head')
    header?.addEventListener('keydown', headerKey)
    return () => header?.removeEventListener('keydown', headerKey)
  }, [])

  if (!file) {
    return (
      <div className="blank" data-review data-focus tabIndex={0} ref={pane}>
        <div>
          <p>{all.length ? scope === 'since' ? 'No changes since your last visit.' : 'No file edits were recorded for this turn.' : readOnly ? 'Nothing changed yet. Edits appear here while the agent works.' : 'This session changed no files.'}</p>
          {!!all.length && <button type="button" className="btn" onClick={() => options.set({ scope: 'uncommitted' })}>Show uncommitted files</button>}
        </div>
      </div>
    )
  }
  const stops = stopsOf(file)
  const number = stops.filter(n => n <= line).length
  const count = files.filter(f => doneWith(checked, f)).length
  const closeList = () => { options.set({ list: false }); focus() }
  const by = mine.includes(line) ? 'You' : added(file, line) ? 'Agent' : ''
  const outdated = comments.filter(c => c.outdated).length
  return (
    <div className="changes" data-review data-focus ref={pane} tabIndex={0} role="region" aria-label="Changes" onKeyDown={event => keys(event.nativeEvent)} data-proof={proof.state} data-result={check?.failure ? 'failed' : check?.state}>
      {list && <List files={files} current={file} checked={checked} choose={choose} close={closeList} />}
      <div className="changes-main">
        <div className="review-tools">
          <IconButton icon={ChevronUp} size={14} label="Previous change" keys="K" onClick={() => step(-1)} disabled={!i && line <= stops[0]} />
          <IconButton icon={ChevronDown} size={14} label="Next change" keys="J" onClick={() => step(1)} disabled={!!point && i === files.length - 1 && line >= stops.at(-1)!} />
          <span className="meta cut grow" role="status">
            {editing ? 'Editing line ' + line : point ? `File ${i + 1} of ${files.length}` : plural(files.length, 'file')}
            {point && !editing && <span className="change-index">{number ? `, change ${number} of ${stops.length}` : ', line ' + line}</span>}
            {!editing && <span className={point ? 'review-count' : ''}>, {count} reviewed</span>}
          </span>
          {point && !editing && canEdit && <span className="meta cut line-credit">Line {line}{by && ' · ' + by}</span>}
          {!editing && canEdit && <button type="button" className="btn quiet" onClick={comment}>Comment<kbd>C</kbd></button>}
          {canEdit && <button type="button" className="btn quiet" onClick={edit} disabled={readOnly}>{editing ? 'Done' : 'Edit'}<kbd>{editing ? 'Esc' : 'E'}</kbd></button>}
          <IconButton icon={Search} size={14} label="Find in changes" keys="⌘F" onClick={() => search('file')} />
        </div>
        {find && (
          <div className="review-find">
            <input className="field" ref={input} aria-label="Find in changes" placeholder={find === 'file' ? file.path.split('/').pop() : 'All changed files'}
              value={query} onChange={e => { setQuery(e.target.value); setAt(0) }} />
            <button type="button" className="btn quiet" aria-pressed={find === 'all'} title="Search all changed files (⇧⌘F)" onClick={() => search(find === 'file' ? 'all' : 'file')}>All files</button>
            <span className="meta" role="status">{query && (hits.length ? `${at + 1} of ${hits.length}` : 'No matches')}</span>
            <IconButton icon={ChevronUp} size={14} label="Previous match" keys="⇧↩" disabled={!hits.length} onClick={() => nextHit(-1)} />
            <IconButton icon={ChevronDown} size={14} label="Next match" keys="↩" disabled={!hits.length} onClick={() => nextHit(1)} />
            <IconButton icon={X} size={14} label="Close find" onClick={closeFind} />
          </div>
        )}
        {scope === 'turn' && !turns.has(id) && <p className="review-notice">Files the agent reported editing. Showing their full changes.</p>}
        {scope === 'branch' && <p className="review-notice">Only uncommitted changes are available in this example.</p>}
        {side && narrow && <p className="review-notice">Widen this pane for side by side.</p>}
        <div className="changes-scroll" ref={scroller} onScroll={trackScroll}
          onWheel={() => { tracking.current = true }} onPointerDown={e => { tracking.current = e.target === scroller.current }}>
          <div className="changes-body">
            {(many ? [file] : files).map(f => (
              <Section
                key={f.path} file={f} session={session} open={!closed.has(f.path)} side={split && f.after !== null && f.before !== null}
                editing={editing === f.path && !readOnly} breaks={check?.breaks[f.path]} match={hit?.path === f.path ? hit : undefined}
                comments={comments.length ? comments.filter(c => c.path === f.path) : (EMPTY as Comment[])}
                draft={draft?.path === f.path ? draft.at : null}
                current={point?.path === f.path ? point.line : null}
                line={point?.path === f.path ? point.line : stopsOf(f)[0]}
                done={doneWith(checked, f)} changed={checked.has(f.path) && !doneWith(checked, f)}
                toggle={toggle} mark={mark} pick={pick} setDraft={draftIn} ready={ready}
              />
            ))}
          </div>
        </div>
        {comments.length > 0 && about && (
          <div className="comment-bar">
            <button type="button" className="cut grow" onClick={() => {
              const next = comments.find(c => c.path !== file.path || c.from > line) ?? comments[0]
              if (!files.some(f => f.path === next.path)) options.set({ scope: 'uncommitted' })
              go({ path: next.path, line: next.from })
            }}>{plural(comments.length, 'comment')}{outdated > 0 && <span className="quiet">, {outdated} on earlier code</span>}</button>
            <button type="button" className="btn quiet" onClick={() => {
              dropComment(session)
              focus()
              tell('Comments discarded.', { label: 'Undo', run: () => comments.forEach(c => saveComment(session, c)) })
            }}>Discard</button>
            <button type="button" className="btn main" onClick={submit}>{about.agent === 'claude' ? 'Paste into Claude' : about.state === 'working' ? 'Send when finished' : 'Send to Codex'}<kbd>S</kbd></button>
          </div>
        )}
      </div>
    </div>
  )
}
