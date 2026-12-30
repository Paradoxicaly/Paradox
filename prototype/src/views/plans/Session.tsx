import { useEffect, useState } from 'react'
import { agentName } from '../../app/titles'
import { createSession, data, onReset, patchPlan, patchSession, worktreeOf } from '../../client'
import { cli } from '../../client/cli'
import { briefFor, dependencies, type Work, type WorkPlan } from '../../client/manager'
import type { Plan, Task } from '../../model'
import { createStore, useSelect } from '../../state/store'
import { open, tell, ui } from '../../state/ui'
import { Dialog } from '../../ui'

const preview = createStore<{ plan?: string; task?: string; opener?: HTMLElement }>({})
const close = () => {
  const { opener } = preview.get()
  preview.set({ plan: undefined, task: undefined, opener: undefined })
  if (opener) requestAnimationFrame(() => {
    if (opener.isConnected && opener.getClientRects().length) opener.focus({ preventScroll: true })
  })
}
onReset(close)

function blocked(plan: WorkPlan, task: Work) {
  const project = data.get().projects.find(p => p.id === plan.project)
  if (project?.trust !== 'trusted') return 'Decide whether to trust this folder first.'
  if (project.offline) return project.offline + '. A session can start when it is back.'
  if (task.session || plan.state === 'done') return 'This task already has a session or is marked done.'
  if (plan.drafting || (plan.question && plan.question.answer === undefined)) return 'Answer the question on the plan first.'
  if (!plan.goal.trim() || !task.title.trim()) return 'Write a goal and a task title first.'
  if (plan.id === 'seat-holds' && plan.tasks.some(t => t.session && data.get().sessions[t.session]?.state === 'working')) {
    return 'Another task is working on this branch. Wait for it to stop.'
  }
}

export function startTask(plan: Plan, task: Task) {
  const live = data.get().plans[plan.id]
  const work = live.tasks.find(t => t.id === task.id)
  if (!work) return
  const reason = blocked(live, work)
  if (reason) return tell(reason)
  ui.set({ notice: null })
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : undefined
  preview.set({ plan: plan.id, task: task.id, opener })
}

function branchFor(task: Work) {
  const stem = task.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40).replace(/^-|-$/g, '') || 'task'
  const all = new Set(Object.values(data.get().sessions).map(s => s.branch))
  let branch = 'plan/' + stem
  for (let i = 2; all.has(branch); i++) branch = 'plan/' + stem + '-' + i
  return branch
}

function Brief({ plan, task }: { plan: WorkPlan; task: Work }) {
  const original = briefFor(plan, task)
  const [brief, setBrief] = useState(() => task.revision?.original === original ? task.revision.text : original)
  const write = (text: string) => {
    setBrief(text)
    patchPlan(plan.id, { tasks: plan.tasks.map(t => t === task ? { ...t, revision: { original, text } } : t) })
  }
  useEffect(() => close, [])
  const codex = task.agent === 'codex'
  const inputs = dependencies(plan, task)
  const shared = plan.id === 'seat-holds' ? plan.tasks.find(t => t.session)?.session : undefined
  const branch = shared ? data.get().sessions[shared].branch : branchFor(task)
  const inputsByPath = inputs.flatMap(t => t.session ? data.get().files[worktreeOf(t.session)] ?? [] : [])
  const files = new Map(inputsByPath.map(f => [f.path, f]))
  const conflict = inputsByPath.find(f => files.get(f.path)?.after !== f.after)
  const start = () => {
    if (!brief.trim() || conflict || preview.get().task !== task.id) return
    const reason = blocked(plan, task)
    if (reason) return tell(reason)
    const id = createSession({ project: plan.project, title: task.title, agent: task.agent, place: 'worktree', shares: shared })
    patchSession(id, { branch, summary: 'Waiting for you to send the brief.' })
    if (!shared) {
      data.set(s => ({ files: { ...s.files, [id]: [...files.values()] } }))
    }
    if (codex) data.set(s => ({ drafts: { ...s.drafts, [id]: brief } }))
    patchPlan(plan.id, {
      state: 'progress',
      tasks: plan.tasks.map(t => t.id === task.id ? { ...t, session: id, brief, revision: undefined } : t),
      criteria: plan.criteria.map(c => c.task === task.id && c.find
        ? { ...c, covers: { session: shared ?? id, path: c.find.path }, cause: undefined } : c),
    })
    close()
    open({ kind: 'session', id })
    if (!codex) cli(id).paste(brief)
    requestAnimationFrame(() => {
      const current = ui.get().main
      if (current.kind !== 'session' || current.id !== id) return
      const fields = document.querySelectorAll<HTMLElement>(codex ? '.composer textarea' : '.term .xterm-helper-textarea')
      Array.from(fields).find(el => el.getClientRects().length)?.focus()
    })
  }
  return (
    <Dialog open close={close} title={'New session with ' + agentName(task.agent)} className="brief">
      <div className="brief-page">
        <p>{shared ? 'Shared branch' : 'New branch'}　<code>{branch}</code></p>
        {!!inputs.length && <p className="quiet">Copies the current files from earlier tasks that have a branch. Later changes stay on their own branch.</p>}
        {inputs.filter(t => !t.done).map(t => <p key={t.id}>Still needed　{t.title}</p>)}
        {conflict && <p role="alert">Two earlier branches changed {conflict.path}. Make those copies agree before starting this task.</p>}
        <textarea autoFocus className="field" rows={10} aria-label="Task brief" value={brief} onChange={e => write(e.target.value)} />
        <p>{codex ? 'Review the brief in the session. You send it.' : 'Paste places this text at Claude Code’s prompt. You press Return there.'}</p>
        <div className="brief-actions">
          <button type="button" className="btn" onClick={close}>Cancel</button>
          <button type="button" className="btn main" disabled={!brief.trim() || !!conflict} onClick={start}>{codex ? 'Open session' : 'Paste into Claude'}</button>
        </div>
      </div>
    </Dialog>
  )
}

export function SessionPreview({ plan }: { plan: WorkPlan }) {
  const target = useSelect(preview, s => s.plan === plan.id ? s.task : undefined)
  const task = plan.tasks.find(t => t.id === target)
  return task && <Brief key={task.id} plan={plan} task={task} />
}
