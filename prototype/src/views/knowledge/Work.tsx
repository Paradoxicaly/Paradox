import { useState, type FormEvent } from 'react'
import { agentName } from '../../app/titles'
import { data, keepRevision, runCheck, useData, worktreeOf, type Data } from '../../client'
import { compare, linksIn, workOf, type Work } from '../../client/evidence'
import { saveLines } from '../../client/vault'
import { blockAt } from '../../markdown/blocks'
import type { Note } from '../../model'
import { jumpTo, openBeside, tell } from '../../state/ui'
import { Dialog, stateWords } from '../../ui'
import { Excerpt } from '../Links'
import { editors, showPair } from './navigation'
import { SessionSelect } from './Share'

type Kind = 'Code' | 'Check' | 'Session'

export function LinkWork({ note, close }: { note: Note; close: () => void }) {
  const [kind, setKind] = useState<Kind>('Session')
  const [id, setId] = useState('')
  const [path, setPath] = useState('')
  const [start, setStart] = useState(1)
  const [end, setEnd] = useState(1)
  const session = useData(s => s.sessions[id])
  const tree = worktreeOf(id)
  const changes = useData(s => s.files[tree])
  const check = useData(s => s.checks[tree])
  const files = (changes ?? []).filter(f => f.after && !f.binary && !/[\s()]/.test(f.path))
  const lines = files.find(f => f.path === path)?.after?.split('\n') ?? []
  const valid = session && (kind === 'Code' ? start > 0 && start <= end && end <= lines.length : kind === 'Session' || !!check)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const editor = editors.get(note.id)
    if (!editor || !valid) return
    const { state } = editor
    const address = kind === 'Code' ? saveLines(tree, path, start, lines.slice(start - 1, end).join('\n'))
      : kind === 'Check' ? 'paradox://check/' + tree : 'paradox://session/' + id
    const label = (workOf(address)?.label ?? session.title).replace(/[\[\]\\]/g, '\\$&')
    const pos = state.selection.main.to
    const at = blockAt(state, pos)?.to ?? state.doc.lineAt(pos).to
    const insert = (at ? '\n\n' : '') + '[' + label + '](' + address + ')\n'
    keepRevision(note.id)
    editor.dispatch({ changes: { from: at, insert }, selection: { anchor: at + insert.length }, scrollIntoView: true, userEvent: 'input.link' })
    close()
    editor.focus()
  }
  return (
    <Dialog open close={close} title="Link work">
      <form className="form vault-form" onSubmit={submit}>
        <div className="note-modes">{(['Session', 'Code', 'Check'] as const).map(k =>
          <button type="button" key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>{k}</button>)}</div>
        <SessionSelect value={id} select={v => { setId(v); setPath(''); setStart(1); setEnd(1) }} />
        {session && kind === 'Session' && <p className="quiet">{agentName(session.agent)}, {stateWords[session.state]}. The link opens the session.</p>}
        {session && kind === 'Check' && <p>{check?.name}. {workOf('paradox://check/' + tree)?.detail}</p>}
        {session && kind === 'Code' && (files.length ? <>
          <select className="field" aria-label="Changed file" value={path} onChange={e => { setPath(e.target.value); setStart(1); setEnd(1) }}>
            <option value="">Choose a changed file</option>
            {files.map(f => <option key={f.path}>{f.path}</option>)}
          </select>
          {!!lines.length && <>
            <div className="line-range">Lines
              <input type="number" required className="field" aria-label="First line" min={1} max={lines.length} value={start || ''} onChange={e => { const n = +e.target.value; setStart(n); setEnd(Math.max(n, end)) }} />
              to
              <input type="number" required className="field" aria-label="Last line" min={start} max={lines.length} value={end || ''} onChange={e => setEnd(+e.target.value)} />
              <span className="quiet">of {lines.length}</span>
            </div>
            <pre className="share-text">{valid && lines.slice(start - 1, end).join('\n')}</pre>
          </>}
        </> : <p className="quiet">No changed text files in this session.</p>)}
        <p className="quiet">The link goes after the current line. No text goes to the agent.</p>
        <div className="form-end">
          <button type="button" className="btn quiet" onClick={close}>Cancel</button>
          <button className="btn main" disabled={!valid}>Insert link</button>
        </div>
      </form>
    </Dialog>
  )
}

// A named link can have an earlier excerpt in the examples, or just a live location.
// Freeze the supplied differences before the worktree changes again.
const earlier = new Map<string, string[]>()
for (const note of Object.values(data.get().notes)) {
  for (const address of linksIn(note.body)) {
    if (!address.startsWith('paradox://code/') || data.get().saved[address]) continue
    const work = workOf(address)
    if (work?.state === 'stale' && work.then) earlier.set(address, work.then)
  }
}

export function evidenceFor(address: string, s: Data = data.get()): Work | null {
  const name = new URLSearchParams(address.split('?')[1]).get('in')
  if (name && !/^[\p{L}\p{N}_$]+$/u.test(name)) return null
  const work = workOf(address, s)
  if (!work?.session) return work
  const session = s.sessions[work.session]
  if (work.kind === 'session') return { ...work, detail: agentName(session.agent) + ', ' + stateWords[session.state], action: 'Open session' }
  if (work.kind === 'check') return { ...work, action: 'View check' }
  if (!work.now?.length || !work.then) return { ...work, state: 'none' as const, action: undefined }
  const then = s.saved[address] ? work.then : earlier.get(address)
  const changed = then && then.join('\n') !== work.now.join('\n')
  const check = s.checks[work.session]
  const file = s.files[work.session]?.find(f => f.path === work.path)
  const checked = file && check?.seen && file.path in check.seen && (check.state === 'passed' || check.state === 'failed')
  const stale = checked && (check.cause || check.seen![file.path] !== file.after)
  const proof = !checked ? 'none' : stale ? 'stale' : changed ? 'none' : check.state === 'passed' ? 'applies' : 'failed'
  return {
    ...work,
    then, proof,
    state: changed ? 'stale' : then ? 'applies' : 'none',
    excerpt: { path: work.path!, from: work.line!, ...compare(then ?? work.now, work.now) },
    detail: changed ? 'The code changed. Review what the note says.'
      : then ? 'These lines match the saved code.' : 'Current code. This link has no saved version.',
    action: changed ? 'Review change' : 'Open code',
  }
}

export function Review({ address, position, note, close }: { address: string; position: number; note: Note; close: () => void }) {
  const all = useData(s => s)
  const work = evidenceFor(address, all)
  const [original] = useState(note.body)
  const start = original.lastIndexOf('\n', position - 1) + 1
  const at = original.indexOf('](' + address + ')', start) + 2
  const before = original.slice(0, start).trimEnd()
  const lineStart = before.lastIndexOf('\n') + 1
  const previous = before.slice(lineStart)
  const standalone = !previous || /^(?:---|~~~|```|#|\||\[.*\]\(paradox:)/.test(previous)
  const from = standalone ? start : lineStart
  const prior = standalone ? '' : previous
  const [text, change] = useState(prior)
  if (!work?.session) return null
  const { path, session, now, line = 1 } = work
  const check = all.checks[session]
  const update = () => {
    const editor = editors.get(note.id)
    if (!editor || !path || !now?.length || at < 2 || original !== note.body) return
    const next = saveLines(session, path, line, now.join('\n'))
    keepRevision(note.id)
    const insert = standalone && text ? text + '\n\n' : text
    editor.dispatch({
      changes: [{ from, to: from + prior.length, insert }, { from: at, to: at + address.length, insert: next }],
      selection: { anchor: from + text.length }, scrollIntoView: true, userEvent: 'input.review',
    })
    keepRevision(note.id)
    close()
    tell('Updated the link. The earlier version is in history.')
  }
  return (
    <Dialog open close={close} title={path ? 'Review the code change' : work.label} className="wide">
      <div className="form vault-form">
        {path ? <>
          <div className="review-path">
            <button type="button" className="work-name" onClick={() => { close(); jumpTo(session, path, line); showPair() }}>{path}</button>
            <span className="minus">− Saved</span><span className="plus">+ Now</span>
          </div>
          <Excerpt work={work} />
          <label htmlFor="review-edit">Text above the link in “{note.title}”</label>
          <textarea id="review-edit" rows={4} className="field" value={text} onChange={e => change(e.target.value)} />
          <p className="quiet">Edit the text if needed. The link will point to the lines shown here.</p>
          {original !== note.body && <p role="alert">The note changed. Close and review it again.</p>}
        </> : <>
          <p>{work.detail}</p><code>{check.command}</code>
          {check.failure && <pre className="share-text">{check.failure.output}</pre>}
        </>}
        <div className="form-end">
          <button type="button" className="btn quiet" onClick={close}>{path ? 'Cancel' : 'Close'}</button>
          {path ? <button type="button" className="btn main" disabled={original !== note.body || !now?.length || at < 2} onClick={update}>
            {text === prior ? 'Update link' : 'Update note and link'}
          </button> : <>
            <button type="button" className="btn" onClick={() => { close(); openBeside({ kind: 'session', id: session }); showPair() }}>Open session</button>
            <button type="button" className="btn main" disabled={check.state === 'running'} onClick={() => runCheck(session)}>Run check</button>
          </>}
        </div>
      </div>
    </Dialog>
  )
}
