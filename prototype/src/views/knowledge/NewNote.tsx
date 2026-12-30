import { useState, type FormEvent } from 'react'
import { createNote, useData } from '../../client'
import { fold } from '../../markdown/notes'
import { ui } from '../../state/ui'
import { Dialog } from '../../ui'
import { showNote } from './navigation'

export const decisionText = '## Decision\n\n\n\n## Why\n\n\n\n## Alternatives\n\n\n\n## Follow up\n\n- [ ] '

export function NewNote({ folder, decision, close, done }: { folder: string; decision: boolean; close: () => void; done?: () => void }) {
  const notes = Object.values(useData(s => s.notes))
  const [name, setName] = useState('')
  const [path, setPath] = useState(folder)
  const where = path.trim().split('/').map(s => s.trim()).filter(Boolean).join('/')
  const title = name.trim() || 'Untitled'
  const folders = [...new Set(notes.map(n => n.folder).filter(Boolean))].sort()
  const invalid = /[\[\]|#]/.test(where + title) || title.includes('/') || where.split('/').some(s => s === '.' || s === '..')
  const taken = notes.some(n => fold(n.title) === fold(title) && fold(n.folder) === fold(where))
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (invalid || taken) return
    close()
    done?.()
    ui.set({ tag: '' })
    const id = createNote(title, where, decision ? decisionText : '')
    requestAnimationFrame(() => showNote({ id, from: decision ? '## Decision\n\n'.length : 0 }))
  }
  return (
    <Dialog open title={decision ? 'New decision' : 'New note'} close={close}>
      <form className="form" onSubmit={submit}>
        <div className="form-grid">
          <label htmlFor="new-title">Title</label>
          <input autoFocus className="field" id="new-title" value={name} placeholder="Untitled" onChange={e => setName(e.target.value)} />
          <label htmlFor="new-folder">Folder</label>
          <input className="field" id="new-folder" value={path} list="vault-folders" placeholder="Top level" onChange={e => setPath(e.target.value)} />
          <datalist id="vault-folders">{folders.map(f => <option key={f} value={f} />)}</datalist>
        </div>
        <p className="quiet">Pick a folder or type a new path. Use / for nested folders.</p>
        {where === 'Ferrywell' && <p className="quiet">Ferrywell agents may read this folder.</p>}
        {decision && <p className="quiet">Includes the decision, reasons, alternatives and a follow up task.</p>}
        {taken && <p role="alert">This folder already has a note with that title.</p>}
        {invalid && <p role="alert">Use a plain name without link marks or a slash.</p>}
        <div className="form-end">
          <button type="button" className="btn quiet" onClick={close}>Cancel</button>
          <button className="btn main" disabled={invalid || taken}>Create note</button>
        </div>
      </form>
    </Dialog>
  )
}
