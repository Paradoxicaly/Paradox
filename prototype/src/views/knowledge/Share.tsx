import { useState } from 'react'
import { agentName } from '../../app/titles'
import { data, useData } from '../../client'
import { prepare, vault } from '../../client/vault'
import type { Note } from '../../model'
import { useSelect } from '../../state/store'
import { open, tell, ui } from '../../state/ui'
import { Dialog } from '../../ui'
import { editors } from './navigation'

export function SessionSelect({ value, select }: { value: string; select: (id: string) => void }) {
  const sessions = useData(s => s.sessions)
  const order = useData(s => s.order)
  const projects = useData(s => s.projects)
  return <select className="field" value={value} aria-label="Session" onChange={e => select(e.target.value)}>
    <option value="">Choose a session</option>
    {projects.map(p => <optgroup key={p.id} label={p.name} disabled={!!p.offline || p.trust !== 'trusted'}>
      {order.map(id => sessions[id]).filter(s => s.project === p.id).map(s =>
        <option key={s.id} value={s.id}>{s.title} ({agentName(s.agent)})</option>)}
    </optgroup>)}
  </select>
}

export function Share({ note, close }: { note: Note; close: () => void }) {
  const [id, setId] = useState('')
  const [failed, setFailed] = useState(false)
  const session = useData(s => s.sessions[id])
  const sent = useSelect(vault, s => s.sent).filter(d => d.note === note.id)
  const range = editors.get(note.id)?.state.selection.main
  const part = range && !range.empty ? note.body.slice(range.from, range.to) : ''
  const text = part || note.body
  const claude = session?.agent === 'claude'
  const give = async () => {
    if (!session || !text.trim()) return
    if (claude) {
      try { await navigator.clipboard.writeText(text) }
      catch { setFailed(true); return }
    } else {
      const { drafts } = data.get()
      data.set({ drafts: { ...drafts, [id]: (drafts[id] ? drafts[id] + '\n\n' : '') + text } })
    }
    prepare({ session: id, agent: agentName(session.agent), title: session.title, text, note: note.id, at: '' })
    close()
    open({ kind: 'session', id })
    if (claude) tell('Copied. Paste in the prompt and press Return when ready.')
    else ui.set({ notice: null })
  }
  return (
    <Dialog open close={close} title="Give to a session">
      <div className="form vault-form">
        <p>{part ? 'Selected text' : 'Whole note'} from <b>{note.title}</b></p>
        <pre className="share-text" tabIndex={0}>{text || 'This note is empty.'}</pre>
        <SessionSelect value={id} select={v => { setId(v); setFailed(false) }} />
        <p className="quiet">{claude ? 'You paste into Claude Code and press Return.' : 'You can edit the draft before sending.'}</p>
        {failed && <p role="alert">Could not copy. Select the excerpt and copy it yourself.</p>}
        {!!sent.length && <div className="sent-list">
          <b>Sent from this note</b>
          {sent.map((d, i) => <details key={i}>
            <summary>{d.agent}, {d.title}, {d.at}</summary><pre className="share-text">{d.text}</pre>
          </details>)}
        </div>}
        <div className="form-end">
          <button type="button" className="btn quiet" onClick={close}>Cancel</button>
          <button type="button" className="btn main" disabled={!session || !text.trim()} onClick={give}>{claude ? 'Copy and open terminal' : 'Add to draft'}</button>
        </div>
      </div>
    </Dialog>
  )
}
