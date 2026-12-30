import { useMemo } from 'react'
import { askOpinion, patchPlan, runPlanCheck, standing, useData } from '../client'
import type { Criterion, Plan, Task } from '../model'
import { open, openBeside, useUi } from '../state/ui'
import { plural, Proof } from '../ui'
import { agentName } from '../app/titles'
import { countOf } from './Changes'
import { startTask } from './PlanPage'
import './plan.css'

function Uses({ plan }: { plan: Plan }) {
  const notes = useData(s => s.notes)
  const known = plan.uses.map(id => notes[id]).filter(Boolean)
  if (!known.length) return null
  return (
    <section>
      <h3>Notes the plan uses</h3>
      <ul>{known.map(n => <li key={n.id}><button type="button" className="back" onClick={() => openBeside({ kind: 'note', id: n.id })}>{n.title}</button></li>)}</ul>
    </section>
  )
}

function OfCriterion({ plan, criterion }: { plan: Plan; criterion: Criterion }) {
  const all = useData(s => s)
  const now = standing(criterion, all)
  const running = now.running || criterion.running
  const sentence = {
    applies: `The check passed on this version${now.at ? ', ' + now.at : ''}.`,
    stale: 'There is no evidence for this version.',
    failed: 'The check failed on this version.',
    none: criterion.check ? 'Nothing has checked this yet.' : 'No check covers this, so it is yours to judge.',
  }[now.proof]
  const { opinion } = criterion
  return (
    <>
      <section className="lead">
        <h2>{criterion.text}</h2>
        <p>{running ? 'Running the check.' : sentence}</p>
        {!running && now.proof !== 'applies' && now.cause && <p className="quiet">{now.cause}</p>}
      </section>
      {criterion.check && (
        <section>
          <h3>Check</h3>
          <div className="check-row">
            <Proof state={running ? 'none' : now.proof} />
            <span className="grow">{criterion.check}</span>
            <button type="button" className="btn" disabled={running} onClick={() => runPlanCheck(plan.id, criterion.id)}>{running ? 'Running' : now.proof === 'none' ? 'Run' : 'Run again'}</button>
          </div>
          {criterion.session && <p className="quiet"><button type="button" className="code-link" onClick={() => open({ kind: 'session', id: criterion.session! })}>{all.sessions[criterion.session]?.title}</button> changed the files it looks at.</p>}
        </section>
      )}
      <section>
        <h3>Second opinion</h3>
        {opinion ? (
          <div className="opinion">
            <p><b>{opinion.verdict}</b>, says {opinion.model}. {opinion.reason}</p>
            <p className="quiet">It read {opinion.looked}. An opinion is not evidence, so the line stays as it is.</p>
          </div>
        ) : <p className="quiet">Another model reads the code and says whether this is met. It changes nothing.</p>}
        {!opinion && <button type="button" className="btn" disabled={criterion.asking} onClick={() => askOpinion(plan.id, criterion.id)}>{criterion.asking ? 'Codex is reading' : 'Ask Codex'}</button>}
      </section>
    </>
  )
}

function OfTask({ plan, task }: { plan: Plan; task: Task }) {
  const session = useData(s => (task.session ? s.sessions[task.session] : undefined))
  const files = useData(s => (task.session ? s.files[session?.shares ?? task.session] : undefined))
  const sum = useMemo(() => (files ?? []).reduce((t, f) => { const c = countOf(f); return [t[0] + c.add, t[1] + c.del] }, [0, 0]), [files])
  return (
    <>
      <section className="lead">
        <h2>{task.title}</h2>
        <textarea className="task-detail" aria-label="What the agent is told" rows={2} value={task.detail ?? ''} placeholder="Tell the agent what matters." onChange={e => patchPlan(plan.id, p => ({ tasks: p.tasks.map(t => (t.id === task.id ? { ...t, detail: e.target.value } : t)) }))} />
      </section>
      {session ? (
        <section>
          <h3>What happened</h3>
          <p className="quiet">{session.summary || 'It has just started.'}</p>
          <button type="button" className="back" onClick={() => open({ kind: 'session', id: session.id })}><span>{session.title}</span><span className="faint">{agentName(session.agent)}{files?.length ? <>, {plural(files.length, 'file')} in the shared worktree, +{sum[0]} −{sum[1]}</> : null}</span></button>
        </section>
      ) : (
        <section>
          <h3>What {agentName(task.agent)} gets</h3>
          <p className="quiet">The text above, the goal, and what the earlier tasks changed. It works in the same worktree.</p>
          <button type="button" className="btn main" onClick={() => startTask(plan, task)}>Start with {agentName(task.agent)}</button>
        </section>
      )}
    </>
  )
}

/** What stands behind the chosen task or criterion. */
export function Evidence({ plan: id }: { plan: string }) {
  const plan = useData(s => s.plans[id])
  const focus = useUi(s => s.focus[id])
  if (!plan) return null
  const criterion = plan.criteria.find(c => c.id === focus)
  const task = plan.tasks.find(t => t.id === focus)
  const first = plan.criteria.find(c => c.proof === 'stale') ?? plan.criteria[0]
  return (
    <div className="side-page evidence">
      {task ? <OfTask plan={plan} task={task} /> : criterion ?? first ? <OfCriterion plan={plan} criterion={(criterion ?? first)!} />
        : <p className="quiet">Choose a task or a criterion to see what stands behind it.</p>}
      <Uses plan={plan} />
    </div>
  )
}
