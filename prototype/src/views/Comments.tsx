import { Pencil, Trash2 } from 'lucide-react'
import { useRef, useState, type KeyboardEvent } from 'react'
import { data, onReset } from '../client'
import type { Comment } from '../model'
import { IconButton, Menu } from '../ui'

// CodeMirror can recycle an offscreen widget while its author is still writing.
const drafts = new Map<string, string>()
onReset(() => drafts.clear())

const where = (from: number, to: number) => (from === to ? 'Line ' + from : `Lines ${from} to ${to}`)

/** Lines of code go into a note, with the version they had. */
function KeepIn({ onKeep }: { onKeep: (note: string | null) => void }) {
  const { notes, noteOrder } = data.get()
  const recent = noteOrder.map(id => notes[id]).sort((a, b) => a.ago - b.ago).slice(0, 6)
  return (
    <Menu
      align="start"
      trigger={<button type="button" className="btn quiet">Save to a note</button>}
      items={[...recent.map(n => ({ label: n.title, keys: n.folder, run: () => onKeep(n.id) })), 'line', { label: 'New note', run: () => onKeep(null) }]}
    />
  )
}

function Box({ id, label, first, action, onSave, onKeep, onCancel }: { id: string; label: string; first: string; action: string; onSave: (text: string) => void; onKeep?: (note: string | null) => void; onCancel: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const [text, setText] = useState(() => drafts.get(id) ?? first)
  function finish(save: boolean) {
    drafts.delete(id)
    box.current?.closest<HTMLElement>('[data-review]')?.focus({ preventScroll: true })
    if (save) onSave(text.trim())
    else onCancel()
  }
  const ready = text.trim().length > 0
  const keys = (e: KeyboardEvent) => {
    e.stopPropagation()
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Escape') { e.preventDefault(); finish(false) }
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && ready) { e.preventDefault(); finish(true) }
  }
  return (
    <div className="comment-box" ref={box} onKeyDown={keys}>
      <textarea autoFocus rows={2} aria-label={label} placeholder={label + '. What should change?'} value={text} onChange={e => { setText(e.target.value); drafts.set(id, e.target.value) }} />
      <div className="comment-actions">
        {onKeep && <><KeepIn onKeep={onKeep} /><span className="grow" /></>}
        <button type="button" className="btn quiet" onClick={() => finish(false)}>Cancel</button>
        <button type="button" className="btn main" disabled={!ready} onClick={() => finish(true)}>{action}<kbd>⌘↩</kbd></button>
      </div>
    </div>
  )
}

export function CommentDraft({ id, from, to, onAdd, onKeep, onCancel }: { id: string; from: number; to: number; onAdd: (text: string) => void; onKeep?: (note: string | null) => void; onCancel: () => void }) {
  return <Box id={id} label={where(from, to)} first="" action="Comment" onSave={onAdd} onKeep={onKeep} onCancel={onCancel} />
}

export function CommentCard({ comment, onSave, onDrop }: { comment: Comment; onSave: (text: string) => void; onDrop: () => void }) {
  const [editing, edit] = useState(false)
  if (editing) return <Box id={comment.id} label={where(comment.from, comment.to)} first={comment.text} action="Save" onSave={text => { onSave(text); edit(false) }} onCancel={() => edit(false)} />
  return (
    <div className="comment">
      <p>
        <span className="quiet">{where(comment.from, comment.to)}{comment.outdated && '. The original code is gone.'}</span>
        {comment.outdated && <code className="cut">{comment.code}</code>}
        {comment.text}
      </p>
      <IconButton icon={Pencil} label="Edit comment" size={13} onClick={() => edit(true)} />
      <IconButton icon={Trash2} label="Remove comment" size={13} onClick={onDrop} />
    </div>
  )
}
