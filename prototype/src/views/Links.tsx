import { Diamond } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useData, type Data } from '../client'
import { acceptCode, linksIn, workOf, type Work } from '../client/evidence'
import type { Note } from '../model'
import { open, openBeside, tell } from '../state/ui'
import { plain } from '../text/plain'
import { Proof } from '../ui'
import { follow } from './NotePage'
import { Code } from './Prose'
import './note.css'

export function Excerpt({ work }: { work: Work }) {
  if (!work.excerpt) return null
  const { lines, marks, path } = work.excerpt
  const ending = path.split('.').pop() ?? ''
  return (
    <pre className="excerpt" aria-label="What changed">
      {lines.map((line, i) => (
        <div key={i} data-mark={marks?.[i] ?? undefined}><span aria-hidden>{marks?.[i] === 'add' ? '+' : marks?.[i] === 'del' ? '−' : ' '}</span><Code text={line || ' '} name={ending} /></div>
      ))}
    </pre>
  )
}

function WorkRow({ work }: { work: Work }) {
  const [shown, show] = useState(false)
  const stale = work.kind === 'code' && work.state === 'stale'
  return (
    <li className="work-item">
      <Proof state={work.state} />
      <div className="grow">
        <button type="button" className="work-name cut" title={work.path} onClick={() => follow({ kind: 'evidence', to: work.address }, 'beside')}>{work.label}</button>
        <p className="quiet">{work.detail}</p>
        {stale && work.then && (
          <p className="work-actions">
            <button type="button" className="btn" aria-expanded={shown} onClick={() => show(!shown)}>{shown ? 'Hide' : 'Compare'}</button>
            {shown && <button type="button" className="btn quiet" onClick={() => { acceptCode(work.address); tell('The note now points at the code as it is.') }}>Accept the new code</button>}
          </p>
        )}
        {shown && stale && <Excerpt work={work} />}
      </div>
    </li>
  )
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function backlinks(s: Pick<Data, 'notes' | 'noteOrder'>, note: Note): { note: Note; line: string }[] {
  const names = [note.title, ...(/aliases:\s*\[(.*)\]/.exec(note.body)?.[1].split(',').map(a => a.trim()) ?? [])].filter(Boolean)
  const pattern = new RegExp(`\\[\\[(?:[^\\]|#]*/)?(?:${names.map(escape).join('|')})(?:[#|][^\\]]*)?\\]\\]`, 'i')
  return s.noteOrder.map(id => s.notes[id]).filter(n => n.id !== note.id && pattern.test(n.body)).map(n => ({
    note: n,
    line: plain(n.body.split('\n').find(l => pattern.test(l)) ?? ''),
  }))
}

/** Work and notes that belong to the open note. */
export function Links({ id }: { id: string }) {
  const all = useData(s => s)
  const note = all.notes[id]
  const works = useMemo(() => (note ? [...new Set(linksIn(note.body))].map(a => workOf(a, all)).filter(w => w !== null) : []), [note?.body, all.files, all.checks, all.saved, all.sessions])
  const back = useMemo(() => (note ? backlinks(all, note) : []), [all.notes, note])
  const headings = useMemo(() => (note ? [...note.body.replace(/```[\s\S]*?```/g, '').matchAll(/^(#{1,4})\s+(.+)$/gm)].map(m => ({ level: m[1].length, text: m[2] })) : []), [note?.body])
  if (!note) return null
  return (
    <div className="side-page">
      <section>
        <h3>Work</h3>
        {works.length > 0 ? <ul>{works.map(w => <WorkRow key={w.address} work={w} />)}</ul>
          : <p className="quiet">No code or check yet. In Changes, choose lines and pick “Save to a note”.</p>}
      </section>
      <section>
        <h3>Linked from</h3>
        {back.length > 0 ? (
          <ul>{back.map(b => (
            <li key={b.note.id}><button type="button" className="back" onClick={e => (e.metaKey ? openBeside : open)({ kind: 'note', id: b.note.id })}>
              <span>{b.note.title}</span><span className="faint back-line">{b.line}</span>
            </button></li>
          ))}</ul>
        ) : <p className="quiet">No other note links here.</p>}
      </section>
      {headings.length > 1 && (
        <section>
          <h3>On this page</h3>
          <ul>{headings.map((h, i) => (
            <li key={i}><button type="button" className="heading-link cut" style={{ paddingLeft: 8 + (h.level - 2 > 0 ? (h.level - 2) * 12 : 0) }} onClick={() => window.dispatchEvent(new CustomEvent('paradox:heading', { detail: { note: id, heading: h.text } }))}>{h.text}</button></li>
          ))}</ul>
        </section>
      )}
      <p className="reading quiet">
        {note.folder === 'Ferrywell'
          ? <><Diamond size={12} strokeWidth={2} /><span>Agents in Ferrywell may read this folder. Notes in other folders stay private.</span></>
          : <span>Private. No agent reads this unless you send it an excerpt.</span>}
      </p>
    </div>
  )
}
