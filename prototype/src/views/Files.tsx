import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete'
import { defaultKeymap, history, historyField, historyKeymap, indentWithTab } from '@codemirror/commands'
import { bracketMatching, foldGutter, indentOnInput, indentUnit } from '@codemirror/language'
import { highlightSelectionMatches, openSearchPanel, search, searchKeymap } from '@codemirror/search'
import { EditorState } from '@codemirror/state'
import { drawSelection, EditorView, highlightActiveLineGutter, keymap, lineNumbers } from '@codemirror/view'
import { ChevronRight, FileDiff, FolderTree, Search, WrapText } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { onReset, outOfReach, treeOf, useData, worktreeOf } from '../client'
import { pictureOf, sizeOf } from '../mock/pictures'
import { createStore, load, save, useSelect } from '../state/store'
import { jumpTo, openBeside, tell, useUi } from '../state/ui'
import { codeColors, codeTheme, languageOf } from '../text/theme'
import { combine, putBuffer, savedText, useBuffer, useBuffers, writeYours } from '../text/versions'
import { IconButton } from '../ui'
import { DiffEditor, External, syncText } from './DiffEditor'
import { useOpenFolders } from './folders'
import { previewFile } from './Preview'
import './files.css'

const opened = createStore({ path: load<Record<string, string>>('paths', {}), tree: load('tree', true), narrow: false, overlay: false })
const histories = new Map<string, { text: string; history: unknown; cursor: number; top: number }>()
const EMPTY: never[] = []

onReset(() => {
  opened.set({ path: {}, overlay: false })
  histories.clear()
  save('paths', {})
})

function toggleTree() {
  const { narrow, tree, overlay } = opened.get()
  if (narrow) opened.set({ overlay: !overlay })
  else { opened.set({ tree: !tree }); save('tree', !tree) }
}

interface Branch { name: string; path: string; children?: Branch[] }

function branches(paths: string[]): Branch[] {
  const root: Branch[] = []
  const nodes = new Map<string, Branch>()
  for (const path of paths) {
    let level = root
    const parts = path.split('/')
    parts.forEach((name, i) => {
      const here = parts.slice(0, i + 1).join('/')
      let node = nodes.get(here)
      if (!node) {
        node = { name, path: here, children: i < parts.length - 1 ? [] : undefined }
        nodes.set(here, node)
        level.push(node)
      }
      level = node.children ?? []
    })
  }
  const sort = (list: Branch[]) => {
    list.sort((a, b) => Number(!!b.children) - Number(!!a.children) || a.name.localeCompare(b.name))
    list.forEach(b => b.children && sort(b.children))
  }
  sort(root)
  return root
}

function go(editor: EditorView, line: number) {
  const { doc } = editor.state
  const at = doc.line(Math.max(1, Math.min(line, doc.lines)))
  editor.dispatch({ selection: { anchor: at.from }, effects: EditorView.scrollIntoView(at.from, { y: 'center' }) })
  editor.focus()
}

interface EditorProps {
  session: string
  path: string
  saved: string
  line?: number
  changed: boolean
  serial?: number
}

function CodeEditor({ session, path, saved, line, changed, serial }: EditorProps) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const draft = useBuffer(session, path)
  const conflict = draft && draft.base !== saved && draft.text !== saved
  const text = draft?.text ?? saved
  const combined = useMemo(() => conflict ? combine(draft.base, saved, text) : null, [conflict, draft, saved, text])
  const lastSaved = useRef(saved)
  const [cursor, setCursor] = useState(1)
  const [jump, setJump] = useState(false)
  const [wrap, setWrap] = useState(() => load('wrap', true))
  const [updated, setUpdated] = useState(false)
  const key = worktreeOf(session) + '/' + path
  const preview = /\.(html|md)$/.test(path) || path === 'src/web/seat-map.tsx' || path === 'src/web/style.css'

  useLayoutEffect(() => {
    const language = languageOf(path)
    const old = histories.get(key)
    const same = old?.text === text
    const editor = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: text,
        selection: same ? { anchor: old.cursor } : undefined,
        extensions: [
          lineNumbers(), foldGutter({ openText: '', closedText: '›' }), highlightActiveLineGutter(),
          history(), same ? historyField.init(() => old.history) : [], drawSelection(), indentOnInput(),
          bracketMatching(), closeBrackets(), indentUnit.of('  '), wrap ? EditorView.lineWrapping : [],
          language?.extension ?? [], codeColors, codeTheme, search({ top: true }), highlightSelectionMatches(),
          EditorState.allowMultipleSelections.of(true),
          EditorView.contentAttributes.of({ 'aria-label': path, 'data-focus': '', spellcheck: 'false', autocorrect: 'off', autocapitalize: 'off' }),
          keymap.of([...closeBracketsKeymap, ...historyKeymap, ...searchKeymap, indentWithTab, ...defaultKeymap]),
          EditorView.updateListener.of(u => {
            if (u.selectionSet || u.docChanged) setCursor(u.state.doc.lineAt(u.state.selection.main.head).number)
            if (u.docChanged && !u.transactions.some(t => t.annotation(External))) putBuffer(session, path, u.state.doc.toString())
          }),
        ],
      }),
    })
    view.current = editor
    if (same) {
      editor.scrollDOM.scrollTop = old.top
      setCursor(editor.state.doc.lineAt(old.cursor).number)
    }
    return () => {
      const { state } = editor
      histories.set(key, { text: state.doc.toString(), history: state.field(historyField), cursor: state.selection.main.head, top: editor.scrollDOM.scrollTop })
      if (histories.size > 30) histories.delete(histories.keys().next().value!)
      view.current = null
      editor.destroy()
    }
  }, [session, path, wrap])

  useLayoutEffect(() => {
    const editor = view.current
    if (editor && editor.state.doc.toString() !== text) {
      syncText(editor, text)
      setUpdated(lastSaved.current !== saved)
    }
    if (draft && draft.text === saved) putBuffer(session, path, null)
    lastSaved.current = saved
  }, [text, saved])
  useEffect(() => {
    if (view.current && line) go(view.current, line)
  }, [line, path, serial])

  useEffect(() => {
    const header = host.current?.closest('.pane')?.querySelector<HTMLElement>('.pane-head')
    const command = (event: globalThis.KeyboardEvent) => {
      if (!host.current?.offsetWidth || !view.current || event.defaultPrevented) return
      if (event.metaKey && event.code === 'KeyF') openSearchPanel(view.current)
      else if (event.ctrlKey && event.code === 'KeyG') setJump(true)
      else return
      event.preventDefault()
    }
    header?.addEventListener('keydown', command)
    return () => header?.removeEventListener('keydown', command)
  }, [])

  function resolve(mine: boolean) {
    if (!draft || savedText(session, path) !== saved) return
    const gone = mine && outOfReach(session)
    if (gone) { tell(gone + '. Your text stays here, unsaved.'); return }
    if (mine) writeYours(session, path, draft.text)
    putBuffer(session, path, null)
    if (conflict || !mine) {
      const other = mine ? saved : draft.text
      tell(mine ? 'Saved your version.' : 'Kept the saved version.', {
        label: 'Recover other text',
        run: () => putBuffer(session, path, other),
      })
    }
    setUpdated(false)
    view.current?.focus()
  }

  function keys(event: KeyboardEvent) {
    if ((event.metaKey || event.ctrlKey) && event.code === 'KeyS' && !event.altKey) {
      event.preventDefault()
      if (!conflict) resolve(true)
      else tell('Compare both versions before saving.')
    }
    if ((event.ctrlKey || (event.altKey && event.metaKey)) && event.code === 'KeyG') {
      event.preventDefault()
      event.stopPropagation()
      setJump(true)
    }
    if (jump && event.key === 'Escape') {
      event.preventDefault()
      setJump(false)
      view.current?.focus()
    }
  }

  return (
    <div className="file-work" onKeyDownCapture={keys}>
      <div className="file-actions">
        <span className="cut grow meta" title={path}>{draft ? 'Unsaved' : path.split('/').pop()}</span>
        {draft && !conflict && <>
          <button type="button" className="btn quiet" onClick={() => resolve(false)}>Discard</button>
          <button type="button" className="btn" onClick={() => resolve(true)}>Save<kbd>⌘S</kbd></button>
        </>}
        {preview && <button type="button" className="btn quiet" onClick={() => previewFile(session, path)}>Preview</button>}
        <button type="button" className="btn quiet num" title="Go to line (⌃G)" onClick={() => setJump(!jump)}>Line {cursor}</button>
        <IconButton icon={Search} label="Find in file" keys="⌘F" onClick={() => openSearchPanel(view.current!)} />
        <IconButton icon={WrapText} label="Wrap lines" aria-pressed={wrap} onClick={() => { save('wrap', !wrap); setWrap(!wrap) }} />
        {changed && <IconButton icon={FileDiff} label="Review changes" onClick={() => jumpTo(session, path, cursor)} />}
      </div>
      {jump && (
        <form className="go-line" onSubmit={e => {
          e.preventDefault()
          go(view.current!, Number(new FormData(e.currentTarget).get('line')))
          setJump(false)
        }}>
          <input type="number" autoFocus min={1} max={view.current?.state.doc.lines} required name="line" className="field" aria-label="Go to line" placeholder={'1 to ' + view.current?.state.doc.lines} />
          <button type="submit" className="btn">Go</button>
          <button type="button" className="btn quiet" onClick={() => { setJump(false); view.current?.focus() }}>Cancel</button>
        </form>
      )}
      {conflict ? (
        <>
          <div className="files-note" role="status">
            <span className="grow">This file changed while you edited it. Compare the saved text with yours.</span>
            {combined !== null && <button type="button" className="btn" onClick={() => {
              putBuffer(session, path, null)
              putBuffer(session, path, combined)
              view.current?.focus()
            }}>Combine edits</button>}
            <button type="button" className="btn" onClick={() => resolve(false)}>Use saved</button>
            <button type="button" className="btn" onClick={() => resolve(true)}>Save mine</button>
          </div>
          <div className="conflict-diff">
            <DiffEditor file={{ path, before: saved, after: text }} readOnly breaks={undefined} comments={EMPTY} draft={null} current={null}
              onEdit={() => {}} onDraft={() => {}} onComment={() => {}} onCommentEdit={() => {}} onCommentDrop={() => {}} onReady={() => {}} />
          </div>
        </>
      ) : updated && (
        <div className="files-note" role="status">The saved file changed.<button type="button" className="btn quiet" onClick={() => setUpdated(false)}>Dismiss</button></div>
      )}
      <div ref={host} className="code-editor" />
    </div>
  )
}

export function FilesTools({ session }: { session: string }) {
  const path = useSelect(opened, s => s.path[session])
  const tree = useSelect(opened, s => s.narrow ? s.overlay : s.tree)
  return (
    <>
      <span className="meta cut path-end" title={path}><bdi dir="ltr">{path}</bdi></span>
      <IconButton icon={FolderTree} label={tree ? 'Hide the tree' : 'Show the tree'} aria-pressed={tree} onClick={toggleTree} />
    </>
  )
}

export function Files({ session, path, line }: { session: string; path?: string; line?: number }) {
  const place = worktreeOf(session)
  const about = useData(s => s.sessions[place])
  const changed = useData(s => s.files[place]) ?? EMPTY
  const tree = treeOf(about)
  const stored = useSelect(opened, s => s.path[session])
  const showTree = useSelect(opened, s => s.narrow ? s.overlay : s.tree)
  const buffers = useBuffers()
  const jump = useUi(s => s.jump)
  const ref = useRef<HTMLDivElement>(null)
  const paths = useMemo(() => {
    const set = new Set(Object.keys(tree))
    for (const f of changed) {
      if (f.from) set.delete(f.from)
      if (f.after === null) set.delete(f.path)
      else set.add(f.path)
    }
    return [...set]
  }, [tree, changed])
  const list = useMemo(() => branches(paths), [paths])
  const folders = useOpenFolders('files.' + about.project, ['src', 'src/server', 'src/web'])
  const known = path && (paths.includes(path) ? path : changed.find(f => f.from === path)?.path ?? paths.find(p => p.endsWith('/' + path)))
  const current = known || (stored && paths.includes(stored) ? stored : changed.find(f => f.after !== null && !f.binary)?.path ?? paths[0])
  const change = changed.find(f => f.path === current)
  const marks = useMemo(() => new Map(changed.map(f => [f.path, f.before === null ? 'new' : f.from ? 'renamed' : 'edited'])), [changed])
  const parents = current?.split('/').slice(0, -1).map((_, i, parts) => parts.slice(0, i + 1).join('/')) ?? []
  const tabStop = parents.find(p => !folders.has(p)) ?? current

  useLayoutEffect(() => {
    const watch = new ResizeObserver(([entry]) => {
      if (!entry.contentRect.width) return
      opened.set({ narrow: entry.contentRect.width < 520 })
    })
    watch.observe(ref.current!)
    return () => watch.disconnect()
  }, [])
  useLayoutEffect(() => {
    if (!current) return
    opened.set(s => ({ path: { ...s.path, [session]: current }, overlay: false }))
    save('paths', opened.get().path)
    folders.show(parents)
  }, [current, line])
  useEffect(() => {
    if (path && !known) tell('This file is no longer here.')
    if (known && !line) ref.current?.querySelector<HTMLElement>('.code-editor .cm-content')?.focus({ preventScroll: true })
  }, [path, known, line])
  useEffect(() => {
    const row = ref.current?.querySelector<HTMLElement>('.tree-row[tabindex="0"]')
    row?.scrollIntoView({ block: 'nearest' })
    if (opened.get().overlay) row?.focus()
  }, [showTree, current, tabStop])

  function choose(next: string) {
    openBeside({ kind: 'files', session, path: next })
    opened.set({ overlay: false })
    requestAnimationFrame(() => ref.current?.querySelector<HTMLElement>('.code-editor .cm-content')?.focus({ preventScroll: true }))
  }

  const keys = (e: KeyboardEvent<HTMLElement>) => {
    if (e.metaKey && e.shiftKey && e.code === 'KeyE') {
      e.preventDefault()
      if (!showTree) toggleTree()
      requestAnimationFrame(() => ref.current?.querySelector<HTMLElement>('.tree-row[tabindex="0"]')?.focus())
      return
    }
    if (e.key === 'Escape' && (opened.get().overlay || (e.target as HTMLElement).closest('.tree'))) {
      opened.set({ overlay: false })
      ref.current?.querySelector<HTMLElement>('.code-editor .cm-content')?.focus({ preventScroll: true })
      return
    }
    if (!(e.target as HTMLElement).closest('.tree')) return
    const rows = [...e.currentTarget.querySelectorAll<HTMLElement>('[data-row]')]
    const at = rows.indexOf(document.activeElement as HTMLElement)
    if (at < 0) return
    const row = rows[at]
    const isOpen = row.getAttribute('aria-expanded')
    let next = at
    if (e.key === 'ArrowDown') next = at + 1
    else if (e.key === 'ArrowUp') next = at - 1
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = rows.length - 1
    else if (e.key === 'ArrowRight' && isOpen === 'false') row.click()
    else if (e.key === 'ArrowRight' && isOpen === 'true') next = at + 1
    else if (e.key === 'ArrowLeft' && isOpen === 'true') row.click()
    else if (e.key === 'ArrowLeft') {
      const parent = rows.findLastIndex((r, i) => i < at && Number(r.ariaLevel) < Number(row.ariaLevel))
      if (parent >= 0) next = parent
    } else return
    e.preventDefault()
    rows[Math.max(0, Math.min(rows.length - 1, next))]?.focus()
  }

  const draw = (nodes: Branch[], level: number): React.ReactNode => nodes.map(node => {
    const open = node.children && folders.has(node.path)
    const mark = buffers[place + '/' + node.path] ? 'unsaved' : marks.get(node.path)
    return (
      <div key={node.path} role="none">
        <button
          type="button" data-row role="treeitem" aria-level={level} aria-expanded={node.children ? !!open : undefined} aria-selected={node.path === current}
          tabIndex={node.path === tabStop ? 0 : -1}
          className="tree-row" data-mark={mark} data-long={node.name.length > 16} style={{ paddingLeft: 8 + (level - 1) * 12 }} title={node.path}
          onClick={() => node.children ? folders.toggle(node.path) : choose(node.path)}
        >
          {node.children ? <ChevronRight size={12} strokeWidth={1.8} className={open ? 'turned' : ''} /> : <span className="tree-gap" />}
          <span className="cut grow" title={node.name}><bdi dir="ltr">{node.name}</bdi></span>
          {mark && <span className="tree-mark">{mark}</span>}
        </button>
        {open && draw(node.children!, level + 1)}
      </div>
    )
  })

  return (
    <div className="files" data-session={session} ref={ref} onKeyDown={keys}>
      {showTree && <div className="tree" role="tree" aria-label="Files">{draw(list, 1)}</div>}
      <div className="files-main" onMouseDown={() => { if (opened.get().overlay) opened.set({ overlay: false }) }}>
        {!current ? <div className="blank">This project has no files.</div> : change?.binary || pictureOf(current) ? (
          <div className="blank">
            <div>
              {pictureOf(current) ? <img className="file-picture" src={pictureOf(current)} alt={current} /> : current === 'public/seat-legend.png' && <img src="./seat-legend.svg" alt="Seat legend" />}
              <p>{current.split('/').pop()}, {(change?.binary?.after ?? sizeOf(current)).toLocaleString()} bytes.</p>
              {change?.binary && <button type="button" className="btn" onClick={() => jumpTo(session, current, 1)}>Review changes</button>}
            </div>
          </div>
        ) : (
          <CodeEditor key={current} session={session} path={current} saved={savedText(session, current)} changed={!!change}
            line={known ? line : undefined} serial={jump?.session === session && jump.path === current ? jump.serial : undefined} />
        )}
      </div>
    </div>
  )
}
