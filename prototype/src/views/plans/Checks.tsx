import { useState } from 'react'
import { patchPlan, runPlanCheck, standing, useData } from '../../client'
import { pathsOf, type Requirement, type WorkPlan } from '../../client/manager'
import { ui, useUi } from '../../state/ui'
import { Proof } from '../../ui'

export function pick(plan: string, id: string) {
  if (ui.get().focus[plan] !== id) ui.set(s => ({ focus: { ...s.focus, [plan]: id } }))
}

export function Line({ value, label, change, hint, className = '' }: {
  value: string; label: string; change: (value: string) => void; hint?: string; className?: string
}) {
  return (
    <textarea
      className={'plan-line ' + className} rows={1} aria-label={label} placeholder={hint} value={value} spellCheck={false}
      onChange={e => change(e.target.value.replace(/\n/g, ' '))}
      onKeyDown={e => {
        if (e.nativeEvent.isComposing || !['Escape', 'Enter'].includes(e.key)) return
        e.preventDefault()
        e.currentTarget.blur()
      }}
    />
  )
}

function CheckEditor({ plan, criterion: c, save, remove, close }: {
  plan: WorkPlan; criterion: Requirement; save: (check: Requirement) => void; remove: () => void; close: () => void
}) {
  const task = plan.tasks.find(t => t.id === c.task)
  const session = task?.session ?? c.covers?.session ?? c.session
  const [path, setPath] = useState(c.find?.path ?? c.covers?.path ?? (task && pathsOf(task)[0]) ?? '')
  const [text, setText] = useState(c.find?.text ?? '')
  const base: Requirement = { id: c.id, task: c.task, text: c.text, proof: 'none' }
  const file = path.trim()
  return (
    <form className="check-editor" onSubmit={e => {
      e.preventDefault()
      if (!file || !text.trim()) return
      save({ ...base, check: 'Find text in ' + file, find: { path: file, text }, covers: session ? { path: file, session } : undefined })
    }} onKeyDown={e => { if (e.key === 'Escape') close() }}>
      <p>Look for exact text in a file on the task branch. This checks the text only.</p>
      <input autoFocus className="field" aria-label="File to check" placeholder="File path" value={path} onChange={e => setPath(e.target.value)} />
      <input className="field" aria-label="Text to find" placeholder="Text to find" value={text} onChange={e => setText(e.target.value)} />
      <div className="check-actions">
        <button type="submit" className="btn" disabled={!text.trim() || !file}>Use file check</button>
        <button type="button" className="btn" onClick={() => save(base)}>Ask a person</button>
        <button type="button" className="btn quiet" onClick={remove}>Remove</button>
        <button type="button" className="btn quiet" onClick={close}>Cancel</button>
      </div>
    </form>
  )
}

export function CheckLine({ plan, criterion: c }: { plan: WorkPlan; criterion: Requirement }) {
  const [edit, editing] = useState(false)
  const all = useData(s => s)
  const selected = useUi(s => s.focus[plan.id] === c.id)
  const now = standing(c, all)
  const run = c.check && (c.covers || c.session)
  const words = now.running ? 'Running' : {
    applies: 'Passed' + (now.at ? ', ' + now.at : ''), stale: 'Out of date', failed: 'Failed',
    none: c.check ? 'Not checked' : 'You decide',
  }[now.proof]
  const update = (next?: Requirement) => {
    patchPlan(plan.id, {
      criteria: plan.criteria.flatMap(item => item !== c ? item : next ?? []),
      tasks: plan.tasks.map(t => t.id === c.task ? { ...t, done: false } : t),
    })
    editing(false)
  }
  const change = (text: string) => update({
    id: c.id, text, task: c.task, proof: 'none',
    ...(c.find ? { find: c.find, check: c.check, covers: c.covers && { ...c.covers, seen: undefined } } : {}),
  })
  return (
    <li className="plan-check" data-chosen={selected || undefined} data-criterion={c.id}
      onClick={() => pick(plan.id, c.id)} onFocusCapture={() => pick(plan.id, c.id)}>
      <div className="check-sentence">
        <span className="check-proof"><Proof state={now.proof} /></span>
        {plan.state === 'done' ? <span className="grow">{c.text}</span> :
          <Line value={c.text} label="Done when" hint="What would show this is done?" change={change} />}
        <span className="check-word" data-proof={now.proof}>{words}</span>
      </div>
      {plan.state !== 'done' && (
        <div className="check-options">
          <button type="button" className="plan-link" aria-label="Change check" aria-expanded={edit}
            onClick={() => editing(!edit)}>{c.check || 'Ask a person'}</button>
          {run && <button type="button" className="plan-link" disabled={now.running}
            onClick={() => runPlanCheck(plan.id, c.id)}>{now.proof === 'none' ? 'Run' : 'Run again'}</button>}
        </div>
      )}
      {now.cause && (selected || now.proof === 'failed') && <p className="check-cause quiet">{now.cause}</p>}
      {edit && <CheckEditor plan={plan} criterion={c} save={update} close={() => editing(false)} remove={() => update()} />}
    </li>
  )
}
