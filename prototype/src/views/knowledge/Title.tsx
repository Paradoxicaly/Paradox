import { useEffect, useMemo, useRef, useState } from 'react'
import { useData } from '../../client'
import { revise } from '../../client/vault'
import { fold, pathOf, references, renamedLink } from '../../markdown/notes'
import type { Note } from '../../model'
import { tell } from '../../state/ui'
import { plural } from '../../ui'

export function NoteTitle({ note, down }: { note: Note; down: () => void }) {
  const [title, setTitle] = useState(note.title)
  const field = useRef<HTMLTextAreaElement>(null)
  const notes = useData(s => s.notes)
  const next = title.trim() || 'Untitled'
  const changed = next !== note.title
  const all = useMemo(() => Object.values(notes), [notes])
  const refs = useMemo(() => changed ? references(all, note).filter(r => r.linked) : [], [changed, all, note])
  useEffect(() => setTitle(note.title), [note.title])
  const edits = refs.map(r => {
    const before = r.note.body.slice(r.from, r.to)
    const after = renamedLink(all, note, r, next)
    return { ...r, before, after }
  }).filter(r => r.before !== r.after)
  const invalid = /[\[\]|#\/]/.test(next)
  const duplicate = changed && all.some(n => n.id !== note.id && fold(n.folder) === fold(note.folder) && fold(n.title) === fold(next))
  const cancel = () => {
    setTitle(note.title)
    field.current?.focus()
  }
  const rename = (links: boolean) => {
    if (invalid || duplicate) return
    if (!changed) { setTitle(next); return }
    const changes = new Map([[note.id, { ...note, title: next }]])
    if (links) {
      for (const r of edits.reverse()) {
        const source = changes.get(r.note.id) ?? r.note
        const body = source.body.slice(0, r.from) + r.after + source.body.slice(r.to)
        changes.set(source.id, { ...source, body })
      }
    }
    revise([...changes.values()])
    if (links && edits.length) tell('Renamed. Updated ' + plural(edits.length, 'link') + '.')
  }
  return (
    <div onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); cancel() } }}>
      <textarea
        ref={field} className="note-title" rows={1} aria-label="Title" value={title} spellCheck={false}
        autoFocus={note.title === 'Untitled' && !note.body} onFocus={e => { if (title === 'Untitled') e.target.select() }}
        onChange={e => setTitle(e.target.value.replace(/[\n\r]/g, ''))}
        onBlur={() => { if (!edits.length) rename(false) }}
        onKeyDown={e => {
          if (e.nativeEvent.isComposing || e.key !== 'Enter' && (e.key !== 'ArrowDown' || e.shiftKey)) return
          e.preventDefault()
          if (invalid || duplicate) return
          if (edits.length) { field.current?.nextElementSibling?.querySelector('button')?.focus(); return }
          e.currentTarget.blur()
          down()
        }}
      />
      {(duplicate || invalid) ? <p className="title-error">{duplicate ? 'Another note in this folder has that title.' : 'Leave out slashes, brackets, # and |.'}</p> :
        !!edits.length && <div className="note-ask">
          <b>Update {plural(edits.length, 'link')}?</b>
          <ul>{edits.map(r => <li key={r.note.id + ':' + r.from}>
            <span className="quiet">{pathOf(r.note)}</span>
            <code>{r.before} → {r.after}</code>
          </li>)}</ul>
          <button type="button" className="btn main" onClick={() => { rename(true); down() }}>Rename and update links</button>
          <button type="button" className="btn" onClick={() => { rename(false); down() }}>Rename only</button>
          <button type="button" className="btn quiet" onClick={cancel}>Cancel</button>
        </div>}
    </div>
  )
}
