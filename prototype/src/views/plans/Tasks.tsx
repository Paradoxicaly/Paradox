import { Ellipsis, Plus } from 'lucide-react'
import { useState } from 'react'
import { agentName } from '../../app/titles'
import { data, patchPlan, standing, useData } from '../../client'
import { canMark, checksFor, dependencies, manualCheck, pathsOf, type Work, type WorkPlan } from '../../client/manager'
import { open, tell, useUi } from '../../state/ui'
import { Mark, Menu, plural, stateWords, type MenuEntry } from '../../ui'
import { CheckLine, Line, pick } from './Checks'
import { startTask } from './Session'

const unique = (ids: string[]) => [...new Set(ids)]
const newTask = (): Work => ({ id: crypto.randomUUID(), title: '', agent: 'codex', done: false })

function focusLine(id: string) {
  requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-task="${id}"] .plan-line, [data-criterion="${id}"] .plan-line`)?.focus())
}

export function addTask(plan: WorkPlan, after = plan.tasks.length) {
  const task = newTask()
  const tasks = plan.tasks.toSpliced(after, 0, task)
  patchPlan(plan.id, { tasks, sources: plan.sources, title: plan.title || 'Untitled plan' })
  focusLine(task.id)
}

export function addCheck(plan: WorkPlan, task?: Work) {
  const c = manualCheck(task?.id ?? '')
  patchPlan(plan.id, { criteria: [...plan.criteria, c], tasks: plan.tasks.map(t => t === task ? { ...t, done: false } : t) })
  focusLine(c.id)
}

function actions(plan: WorkPlan, index: number, expand: () => void): (MenuEntry | 'line')[] {
  const { tasks, criteria } = plan
  const t = tasks[index]
  const next = tasks[index + 1]
  const move = (by: number) => {
    const list = tasks.toSpliced(index, 1).toSpliced(index + by, 0, t)
    patchPlan(plan.id, { tasks: list })
    focusLine(t.id)
  }
  const split = () => {
    const second = { ...newTask(), agent: t.agent, needs: [t.id], paths: t.paths }
    const [title, ...rest] = t.title.split(/ and |, /)
    second.title = rest.join(' and ')
    const first = { ...t, title: second.title ? title : t.title }
    const list = tasks.map(item => item.needs?.includes(t.id)
      ? { ...item, needs: item.needs.map(id => id === t.id ? second.id : id) } : item)
    patchPlan(plan.id, { tasks: list.toSpliced(index, 1, first, second) })
    focusLine(second.id)
  }
  const merge = () => {
    const merged = {
      ...t, title: t.title + ' and ' + next.title, detail: [t.detail, next.detail].filter(Boolean).join(' '),
      paths: unique([...pathsOf(t), ...pathsOf(next)]).join(', '),
      needs: unique([...(t.needs ?? []), ...(next.needs ?? [])]).filter(id => id !== t.id),
      sources: [...new Set([...(t.sources ?? []), ...(next.sources ?? [])])],
    }
    const list = tasks.map(item => item.needs?.includes(next.id)
      ? { ...item, needs: unique(item.needs.map(id => id === next.id ? t.id : id)) } : item)
    patchPlan(plan.id, {
      tasks: list.toSpliced(index, 2, merged),
      criteria: criteria.map(c => c.task === next.id ? { ...c, task: t.id } : c),
    })
    focusLine(t.id)
  }
  const remove = () => {
    const keep = tasks.filter(item => item !== t).map(item => item.needs?.includes(t.id)
      ? { ...item, needs: unique(item.needs.flatMap(id => id === t.id ? t.needs ?? [] : id)) } : item)
    patchPlan(plan.id, { tasks: keep, criteria: criteria.filter(c => c.task !== t.id) })
    const changed = data.get().plans[plan.id]
    tell('Removed the task and its checks.', { label: 'Undo', run: () => {
      if (data.get().plans[plan.id] === changed) patchPlan(plan.id, { tasks, criteria })
    } })
    const other = keep[index] ?? keep[index - 1]
    if (other) focusLine(other.id)
  }
  const options: (MenuEntry | 'line')[] = [
    { label: 'Edit details', run: expand },
    { label: 'Add a check', run: () => addCheck(plan, t) },
    { label: 'Insert task below', run: () => addTask(plan, index + 1) },
  ]
  if (t.session) return options
  return [
    ...options, 'line',
    { label: 'Split task', run: split },
    { label: 'Merge with next', run: merge, blocked: !next ? 'Last task' : next.session ? 'Started' : undefined },
    { label: 'Move up', run: () => move(-1), blocked: !index ? 'First task' : t.needs?.includes(tasks[index - 1].id) ? 'Needs previous task' : undefined },
    { label: 'Move down', run: () => move(1), blocked: !next ? 'Last task' : next.needs?.includes(t.id) ? 'Needed by next task' : undefined },
    'line', { label: 'Remove task', run: remove },
  ]
}

function SessionLink({ plan, task }: { plan: WorkPlan; task: Work }) {
  const s = useData(state => state)
  const session = task.session && s.sessions[task.session]
  if (!session) {
    if (plan.state === 'done' || (plan.question && plan.question.answer === undefined)) return null
    return <button type="button" className="btn" disabled={!task.title.trim() || !plan.goal.trim()} onClick={() => startTask(plan, task)}>Start</button>
  }
  return <button type="button" className="btn" onClick={() => open({ kind: 'session', id: session.id })}>Open</button>
}

function Progress({ plan, task }: { plan: WorkPlan; task: Work }) {
  const s = useData(state => state)
  const session = task.session && s.sessions[task.session]
  if (!session) return null
  const files = s.files[session.shares ?? session.id] ?? []
  const sent = s.items[session.id]?.some(i => i.kind === 'you') || s.terminals[session.id]?.some(i => 'you' in i)
  const ready = canMark(plan, task, s)
  const branchCheck = s.checks[session.id]
  const problem = checksFor(plan, task).find(c => c.check && standing(c, s).proof !== 'applies')
  const mark = () => patchPlan(plan.id, { tasks: plan.tasks.map(t => t === task ? { ...t, done: !t.done } : t) })
  return (
    <div className="task-progress">
      {!sent && task.brief !== undefined ? 'Brief ready' :
        session.state === 'finished' ? agentName(session.agent) + ' reports Finished' :
        <><Mark state={session.state} />{stateWords[session.state]}</>}
      <span className="quiet">{plural(files.length, 'changed file')}{plan.id === 'seat-holds' && ' on shared branch'}</span>
      {!sent && task.agent === 'claude' && task.brief && (
        <details><summary>Show brief</summary><p>{task.brief}</p></details>
      )}
      {branchCheck?.cause && <span>Session check out of date</span>}
      {problem && <span>{standing(problem, s).proof === 'stale' ? 'Check out of date' : 'Check needed'}</span>}
      {(ready || task.done) && (
        <button type="button" className="plan-link" aria-pressed={task.done} onClick={mark}>{task.done ? 'Marked done' : 'Mark done'}</button>
      )}
    </div>
  )
}

export function TaskLine({ plan, task, index, grouped }: { plan: WorkPlan; task: Work; index: number; grouped: boolean }) {
  const selected = useUi(s => s.focus[plan.id] === task.id)
  const [edit, editing] = useState(false)
  const done = plan.state === 'done'
  const number = index + 1
  const update = (patch: Partial<Work>) => patchPlan(plan.id, {
    tasks: plan.tasks.map(t => t === task ? { ...t, ...patch, done: false } : t),
  })
  const needs = dependencies(plan, task)
  const ref = task.sources?.filter(i => plan.sources?.[i])
  const criteria = checksFor(plan, task)
  const show = () => {
    editing(true)
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-task="${task.id}"] .task-notes textarea`)?.focus())
  }
  return (
    <li className="plan-task" data-task={task.id} data-chosen={selected || undefined}>
      <div className="task-row" onFocusCapture={() => pick(plan.id, task.id)} onClick={() => pick(plan.id, task.id)}>
        <span className="task-number num">{number}</span>
        {done ? <span className="grow">{task.title}</span> :
          <Line value={task.title} label={'Task ' + number} hint="Describe the task" change={title => update({ title })} />}
        <div className="task-actions">
          {task.session || done ? <span className="quiet">{agentName(task.agent)}</span> :
            <Menu trigger={<button type="button" className="btn quiet plan-agent">{agentName(task.agent)}</button>}
              items={(['codex', 'claude'] as const).map(agent => ({ label: agentName(agent), checked: task.agent === agent, run: () => update({ agent }) }))} />}
          <SessionLink task={task} plan={plan} />
          {!done && <Menu trigger={<button type="button" className="icon" aria-label={'Options for task ' + number}><Ellipsis size={15} /></button>}
            items={actions(plan, index, show)} />}
        </div>
      </div>
      {(grouped || edit) && (
        <div className="task-notes" onFocusCapture={() => pick(plan.id, task.id)}
          onKeyDown={e => { if (e.key === 'Escape') editing(false) }}>
          {(edit || task.detail) && <Line className="task-copy" value={task.detail ?? ''} label={'Details for task ' + number}
            hint="What should the agent know?" change={detail => update({ detail })} />}
          {(edit || task.paths) && <Line className="task-paths" value={task.paths ?? ''} label={'Files for task ' + number}
            hint="File paths, separated by commas" change={paths => update({ paths })} />}
          <div className="task-needs">
            {needs.length > 0 && <span>Needs {needs.map(t => 'task ' + (plan.tasks.indexOf(t) + 1)).join(' and ')}</span>}
            {!!ref?.length && <details>
              <summary>Sources {unique(ref.map(i => String(i + 1))).join(', ')}</summary>
              {ref.map(i => <p key={i}><b>{plan.sources![i].title}</b>　{plan.sources![i].excerpt}</p>)}
            </details>}
            {edit && index > 0 && !task.session && <Menu trigger={<button type="button" className="plan-link">Change dependencies</button>}
              items={plan.tasks.slice(0, index).map((t, i) => ({
                label: i + 1 + '. ' + t.title, checked: needs.includes(t),
                run: () => update({ needs: needs.includes(t) ? task.needs?.filter(id => id !== t.id) : [...(task.needs ?? []), t.id] }),
              }))} />}
            {edit && <button type="button" className="plan-link" onClick={() => editing(false)}>Close details</button>}
          </div>
        </div>
      )}
      {task.session && <Progress task={task} plan={plan} />}
      {grouped && (criteria.length
        ? <ul className="task-checks">{criteria.map(c => <CheckLine key={c.id} plan={plan} criterion={c} />)}</ul>
        : <button type="button" className="plan-link add-check" onClick={() => addCheck(plan, task)}><Plus size={12} />How will you know?</button>)}
    </li>
  )
}
