import { presentableDiff } from '@codemirror/merge'
import { useDeferredValue, useMemo, useState, type ReactNode } from 'react'
import { data, resolveConflict, restoreNote, useData, type Revision } from '../../client'
import type { Note } from '../../model'
import { tell } from '../../state/ui'
import { partly } from '../../text/diff'
import { diffLines } from '../../text/lines'
import { Dialog, plural } from '../../ui'

function comparison(before: string, after: string) {
  if (before === after) return []
  const old = before.split('\n')
  const now = after.split('\n')
  const rows: ReactNode[] = []
  let line = 0
  function context(end: number, last = false) {
    if (end <= line) return
    const start = line ? Math.min(end, line + 2) : line
    const tail = last ? end : Math.max(start, end - 2)
    if (start > line) rows.push(<p key={rows.length}>{now.slice(line, start).join('\n')}</p>)
    if (tail > start) rows.push(
      <details key={rows.length}>
        <summary>{plural(tail - start, 'unchanged line')}</summary>
        <p>{now.slice(start, tail).join('\n')}</p>
      </details>,
    )
    if (tail < end) rows.push(<p key={rows.length}>{now.slice(tail, end).join('\n')}</p>)
  }
  for (const [a, b, c, d] of diffLines(old, now)) {
    context(c)
    const left = old.slice(a, b).join('\n')
    const right = now.slice(c, d).join('\n')
    const edits = presentableDiff(left, right, { scanLimit: 300, timeout: 40 })
    const changed = (text: string, add: boolean) => {
      let pos = 0
      const parts: ReactNode[] = []
      for (const { from, to } of partly({ from: 0, to: text.length, text }, edits.map(e => (add ? { from: e.fromB, to: e.toB } : { from: e.fromA, to: e.toA })))) {
        parts.push(text.slice(pos, from), <mark key={from}>{text.slice(from, to)}</mark>)
        pos = to
      }
      return <p key={rows.length} data-change={add ? 'add' : 'del'}><span>{add ? '+' : '−'}</span>{parts}{text.slice(pos)}</p>
    }
    if (a !== b) rows.push(changed(left, false))
    if (c !== d) rows.push(changed(right, true))
    line = d
  }
  context(now.length, true)
  return rows
}

/** Earlier versions of the note beside it. */
export function History({ id }: { id: string }) {
  const body = useDeferredValue(useData(s => s.notes[id]?.body))
  const history = useData(s => s.history[id])
  const [chosen, choose] = useState<Revision>()
  const list = history?.filter(r => r.body !== body) ?? []
  const selected = list.find(r => r === chosen) ?? list[0]
  const rows = useMemo(() => (selected && body !== undefined ? comparison(selected.body, body) : []), [selected?.body, body])
  if (!selected) return <div className="blank"><p>No earlier versions yet. Paradox keeps one when you pause or leave the note.</p></div>
  return (
    <div className="history">
      <ul className="history-list" aria-label="Versions" onKeyDown={e => {
        const by = { ArrowDown: 1, ArrowUp: -1 }[e.key]
        if (!by) return
        e.preventDefault()
        const rows = [...e.currentTarget.querySelectorAll('button')]
        rows[rows.indexOf(e.target as HTMLButtonElement) + by]?.focus()
      }}>
        {list.map(r => (
          <li key={r.at + r.body.length}><button type="button" className="list-row" data-active={r === selected} data-focus={r === selected || undefined}
            aria-pressed={r === selected} onFocus={() => choose(r)} onClick={() => choose(r)}>
            <span className="grow cut">{r.at}</span><span className="faint cut">{r.by}</span>
          </button></li>
        ))}
      </ul>
      <div className="history-bar">
        <span className="quiet grow cut">Changed since then</span>
        <button type="button" className="btn" onClick={() => { restoreNote(id, selected.body); tell('Restored. The newer text is in the history.') }}>Restore</button>
      </div>
      <div className="version-diff" tabIndex={0} key={list.indexOf(selected)}>{rows}</div>
    </div>
  )
}

/** Two edits of the same note. Neither may be lost. */
export function Compare({ note, close }: { note: Note; close: () => void }) {
  const { id, body } = note
  const theirs = useData(s => s.conflicts[id]) ?? body
  const rows = useMemo(() => comparison(body, theirs), [body, theirs])
  const resolve = (keep: 'mine' | 'theirs') => {
    resolveConflict(id, keep)
    if (keep === 'mine') data.set(s => {
      const [other, mine, ...older] = s.history[id]
      return { history: { ...s.history, [id]: [mine, other, ...older] } }
    })
    close()
    tell('Both versions are in the history.')
  }
  return (
    <Dialog open close={close} title="Compare the two edits" className="wide versions">
      <div className="version-note cut">{note.title}</div>
      <div className="version-key"><span className="minus">− Your text</span><span className="plus">+ Another program</span></div>
      <div className="version-diff" tabIndex={0}>{rows.length ? rows : <p className="quiet">The text is the same.</p>}</div>
      <div className="version-actions">
        <span className="quiet grow">Both versions stay in the history.</span>
        <button type="button" className="btn quiet" onClick={close}>Decide later</button>
        <button type="button" className="btn" onClick={() => resolve('theirs')}>Use the other text</button>
        <button type="button" className="btn main" onClick={() => resolve('mine')}>Keep mine</button>
      </div>
    </Dialog>
  )
}
