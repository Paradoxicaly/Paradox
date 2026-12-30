import { ArrowUp, File, Folder, Image, MousePointerClick, X } from 'lucide-react'
import { useId, useLayoutEffect, useMemo, useRef, useState, type ClipboardEvent, type KeyboardEvent, type ReactNode } from 'react'
import { data, useData } from '../../client'
import type { Attached } from '../../model'
import { addChip, filesFrom, pastedPath, searchFiles, setChips, useChips } from '../../state/files'

const icons = { file: File, image: Image, folder: Folder, page: MousePointerClick }
export function FileIcon({ kind, size = 13 }: { kind: Attached['kind']; size?: number }) {
  const Icon = icons[kind]
  return <Icon size={size} strokeWidth={1.7} />
}

export function Chips({ files, remove }: { files: Attached[]; remove?: (file: Attached) => void }) {
  if (!files.length) return null
  return (
    <ul className="chips" aria-label="Files">
      {files.map(file => (
        <li key={file.path} className="chip" title={file.path}>
          <FileIcon kind={file.kind} /><span className="cut">{file.name}</span>
          {remove && <button type="button" aria-label={'Remove ' + file.name} onClick={() => remove(file)}><X size={11} strokeWidth={2} /></button>}
        </li>
      ))}
    </ul>
  )
}

/** A message box for the orchestrator and for the leads. A file is a small label in it, never a path. */
export function Ask({ id, label, hint, near, submit, children }: {
  id: string; label: string; hint: string
  /** The project whose files come first after @. */
  near?: string
  submit: (text: string, files: Attached[]) => void
  children?: ReactNode
}) {
  const text = useData(s => s.drafts[id]) ?? ''
  const files = useChips(id)
  const field = useRef<HTMLTextAreaElement>(null)
  const [cursor, setCursor] = useState(0)
  const caret = useRef<number | null>(null)
  const [at, setAt] = useState(0)
  const [hide, setHide] = useState(true)
  const choices = useId()
  const query = hide ? undefined : /(?:^|\s)@([^\s@]*)$/.exec(text.slice(0, cursor))?.[1]
  const list = useMemo(() => (query === undefined ? null : searchFiles(query, near).slice(0, 20)), [query, near])
  const chosen = list ? Math.min(at, list.length - 1) : -1
  const write = (value: string) => data.set(s => ({ drafts: { ...s.drafts, [id]: value } }))
  const ready = !!text.trim() || files.length > 0

  useLayoutEffect(() => {
    if (caret.current === null) return
    field.current?.setSelectionRange(caret.current, caret.current)
    caret.current = null
  }, [text])
  useLayoutEffect(() => {
    if (chosen >= 0) document.getElementById(choices + chosen)?.scrollIntoView({ block: 'nearest' })
  }, [chosen, choices])

  const send = () => {
    if (!ready) return
    write('')
    setChips(id, () => [])
    setHide(true)
    submit(text, files)
    field.current?.focus()
  }
  const choose = (file: Attached | undefined) => {
    if (!file || query === undefined) return
    const from = cursor - query.length - 1
    caret.current = from
    write(text.slice(0, from) + text.slice(cursor).replace(/^\s/, ''))
    setCursor(from)
    addChip(id, { name: file.name, path: file.path, kind: file.kind, project: file.project })
    setHide(true)
    field.current?.focus()
  }
  const keys = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return
    if (list && e.key === 'Escape') { e.preventDefault(); setHide(true); return }
    if (list?.length && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        setAt((chosen + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length)
        return
      }
      if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); if (!e.repeat) choose(list[chosen]); return }
    }
    if (e.key === 'Backspace' && !text && files.length) { e.preventDefault(); setChips(id, all => all.slice(0, -1)) }
    if (e.key === 'Enter' && !e.shiftKey && !e.altKey && !e.ctrlKey) { e.preventDefault(); if (!e.repeat) send() }
  }
  const paste = (e: ClipboardEvent) => {
    const path = pastedPath(e.clipboardData.getData('text/plain'))
    const found = e.clipboardData.files.length ? filesFrom(e.clipboardData) : path ? [path] : []
    if (!found.length) return
    e.preventDefault()
    for (const file of found) addChip(id, file)
  }
  return (
    <div className="composer">
      {list && (
        <div id={choices} className="mentions menu" role="listbox" aria-label="Files">
          {!list.length && <div className="menu-label">No matching files</div>}
          {list.map((file, i) => (
            <div key={file.path} id={choices + i} role="option" aria-selected={i === chosen} className="menu-item" title={file.path}
              onMouseDown={e => e.preventDefault()} onClick={() => choose(file)} onMouseMove={() => setAt(i)}>
              <FileIcon kind={file.kind} /><span className="cut grow">{file.name}</span><span className="cut faint">{file.inside}</span>
            </div>
          ))}
        </div>
      )}
      <div className="composer-box">
        <Chips files={files} remove={file => { setChips(id, all => all.filter(f => f !== file)); field.current?.focus() }} />
        <textarea
          ref={field} data-focus data-writes={id} rows={1} value={text} aria-label={label} placeholder={hint}
          aria-autocomplete="list" aria-controls={list ? choices : undefined} aria-activedescendant={chosen >= 0 ? choices + chosen : undefined}
          onChange={e => { write(e.target.value); setCursor(e.target.selectionStart); setAt(0); setHide(false) }}
          onSelect={e => setCursor(e.currentTarget.selectionStart)} onKeyDown={keys} onPaste={paste} onBlur={() => setHide(true)}
        />
        <div className="composer-row">
          {children}
          <span className="grow" />
          <button type="button" className="send" disabled={!ready} aria-label="Send" title="Send (↩)" onClick={send}><ArrowUp size={15} strokeWidth={2.2} /></button>
        </div>
      </div>
    </div>
  )
}
