import { Plus } from 'lucide-react'
import { useEffect, useMemo, useRef } from 'react'
import { patchPlan, useData } from '../client'
import { cancelDraft, draftPlan, orderNote, shortTitle } from '../client/manager'
import { useUi } from '../state/ui'
import { Ask, Reading } from './plans/Assistant'
import { CheckLine, Line } from './plans/Checks'
import { SessionPreview } from './plans/Session'
import { addCheck, addTask, TaskLine } from './plans/Tasks'
import './plan.css'

export { startTask } from './plans/Session'

export function PlanPage({ id }: { id: string }) {
  const plan = useData(s => s.plans[id])
  const project = useData(s => s.projects.find(p => p.id === plan?.project))
  const focus = useUi(s => s.focus[id])
  const page = useRef<HTMLDivElement>(null)
  const goal = useRef<HTMLTextAreaElement>(null)
  const empty = plan?.state === 'draft' && !plan.tasks.length && !plan.sources && !plan.question
  useEffect(() => { if (empty) goal.current?.focus() }, [id, empty])
  useEffect(() => {
    page.current?.querySelector('[data-chosen]')?.scrollIntoView({ block: 'nearest' })
  }, [id])
  useEffect(() => {
    const box = page.current
    if (!box || !box.getClientRects().length) return
    if (document.activeElement === document.body || document.activeElement === goal.current) {
      box.querySelector<HTMLElement>('.planner [data-focus], .question [data-focus]')?.focus()
    }
  }, [plan?.drafting, plan?.question])
  const caption = useMemo(() => plan ? orderNote(plan) : '', [plan?.tasks])
  if (!plan) return null
  const grouped = !!plan.sources
  const draft = plan.state === 'draft'
  const done = plan.state === 'done'
  const ready = plan.goal.trim().length > 0
  const writing = !empty && !plan.drafting && (!!plan.tasks.length || !plan.question || plan.question.answer !== undefined)
  const manual = () => addTask({ ...plan, sources: [], title: shortTitle(plan.goal) })
  return (
    <div ref={page} className="plan" data-draft={draft || undefined} data-grouped={grouped || undefined} data-shared={id === 'seat-holds' || undefined}
      data-closed={done || undefined} data-waiting={plan.question && plan.question.answer === undefined || undefined}
      onKeyDown={e => {
        if (e.key !== 'Escape') return
        if (plan.drafting) cancelDraft(id)
        else if (e.target instanceof HTMLElement) {
          const details = e.target.closest('details')
          if (details) details.open = false
        }
      }}>
      <div className="plan-page">
        {!empty && (done ? <h1>{plan.title}</h1> :
          <Line className="plan-title" value={plan.title} label="Title" hint="Untitled plan" change={title => patchPlan(id, { title })} />)}
        <textarea ref={goal} data-focus={empty || undefined} className="plan-goal" data-empty={empty || undefined}
          rows={empty ? 2 : 1} aria-label="Goal" value={plan.goal} spellCheck={false} readOnly={done}
          placeholder={'What should change in ' + project?.name + '?'}
          onChange={e => {
            if (plan.drafting || (!plan.tasks.length && plan.question)) cancelDraft(id)
            patchPlan(id, { goal: e.target.value })
          }}
          onKeyDown={e => {
            if (e.key === 'Enter' && e.metaKey && !e.nativeEvent.isComposing) {
              e.preventDefault()
              if (empty && ready && !e.repeat) draftPlan(id)
            }
            if (e.key === 'Escape') e.currentTarget.blur()
          }} />
        {empty && (
          <div className="plan-start">
            <button type="button" className="btn main" disabled={!ready} onClick={() => draftPlan(id)}>Draft with Codex<kbd>⌘↩</kbd></button>
            <button type="button" className="btn" disabled={!ready} onClick={manual}>Write it yourself</button>
            <p className="quiet">Codex can read {project?.name}, its shared notes and earlier sessions. It cannot run commands or change files. A script answers in this prototype.</p>
            <button type="button" className="plan-link" onClick={() => {
              patchPlan(id, { goal: 'Waiting list for full crossings' })
              goal.current?.focus()
            }}>Try “Waiting list for full crossings”</button>
          </div>
        )}
        <Reading plan={plan} />
        {writing && (
          <>
            {(plan.assumption || caption) && (
              <div className="plan-reason">
                {plan.assumption && <p><b>Codex</b>　{plan.assumption}</p>}
                {caption && <p>{caption}</p>}
              </div>
            )}
            {grouped && !!plan.tasks.length && <Ask plan={plan} />}
            <section className="tasks">
              <header>
                <h2>Tasks</h2>
                <span className="quiet">{draft ? 'Nothing has started.' : done ? 'Marked done' :
                  plan.tasks.filter(t => t.done).length + ' of ' + plan.tasks.length + ' marked done'}</span>
                {!done && <span className="faint">{plan.id === 'seat-holds' ? 'One shared branch' : 'Each task gets its own branch'}</span>}
              </header>
              <ol>{plan.tasks.map((task, i) => <TaskLine key={task.id} plan={plan} task={task} index={i} grouped={grouped} />)}</ol>
              {!done && <button type="button" className="btn quiet plan-add" onClick={() => addTask(plan)}><Plus size={13} />Add task</button>}
            </section>
            {!grouped && (
              <section className="criteria">
                <header><h2>Done when</h2></header>
                <ul>{plan.criteria.map(c => <CheckLine key={c.id} plan={plan} criterion={c} />)}</ul>
                {!done && <button type="button" className="btn quiet plan-add" onClick={() => addCheck(plan, plan.tasks.find(t => t.id === focus))}><Plus size={13} />Add check</button>}
              </section>
            )}
          </>
        )}
      </div>
      <SessionPreview plan={plan} />
    </div>
  )
}

export function PlanTools({ id }: { id: string }) {
  const plan = useData(s => s.plans[id])
  const project = useData(s => s.projects.find(p => p.id === plan?.project))
  if (!plan) return null
  const state = plan.state === 'draft' ? 'draft' : plan.state === 'done' ? 'marked done' :
    plan.tasks.filter(t => t.done).length + ' of ' + plan.tasks.length + ' marked done'
  return <span className="meta cut">{project?.name}, {state}</span>
}
