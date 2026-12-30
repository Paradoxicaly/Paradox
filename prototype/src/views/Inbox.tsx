import { Fragment, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { agentName } from '../app/titles'
import { data, runCheck, runPlanCheck, standing, useData, verdict, type Data } from '../client'
import type { Requirement, WorkPlan } from '../client/manager'
import { cliAsks } from '../client/scripts'
import { answerRun, asking, todoDone, undecided } from '../client/orchestra'
import type { Item, Run, Session, Todo } from '../model'
import { open, openBeside, openInHome, talkOrReview, ui, workspace } from '../state/ui'
import { age, Mark, plural, Proof, stateWords } from '../ui'
import { ApprovalCard } from './ApprovalCard'
import { Question } from './plans/Assistant'
import './inbox.css'

type Approval = Extract<Item, { kind: 'approval' }>
type Decision =
  | { key: string; session: Session; approval?: Approval }
  | { key: string; plan: WorkPlan; criterion?: Requirement }
  | { key: string; run: Run }
  | { key: string; todo: Todo }

/** What kind of thing it is, so that you can do all quick ones first. */
const groupOf = (d: Decision) => 'todo' in d ? 'Do yourself' : 'run' in d && !d.run.result || 'plan' in d && !d.criterion ? 'Answer'
  : 'approval' in d && d.approval || 'session' in d && d.session.state === 'needs' ? 'Allow or refuse' : 'Look at'

const reviewed = new WeakSet<Session>()

function decisions(s: Data) {
  const approvals: Decision[] = []
  const terminals: Decision[] = []
  const questions: Decision[] = []
  const failures: Decision[] = []
  for (const id of new Set(s.order)) {
    const session = s.sessions[id]
    if (reviewed.has(session)) continue
    if (session.state === 'needs') {
      const items = s.items[id]?.filter((i): i is Approval => i.kind === 'approval') ?? []
      const pending = items.filter(i => !i.answer)
      if (session.agent === 'codex' && pending.length) {
        for (const approval of pending) approvals.push({ key: id + '/' + approval.approval.id, session, approval })
      } else if (session.agent === 'claude' || !items.length) terminals.push({ key: id, session })
    } else if (session.state === 'failed' || session.state === 'unknown' ||
      session.state === 'interrupted' && !session.summary.startsWith('You stopped') ||
      session.state === 'finished' && !session.shares && s.checks[id]?.state === 'failed') {
      failures.push({ key: id, session })
    }
  }
  for (const id of s.runOrder) if (asking(s.runs[id])) questions.push({ key: id, run: s.runs[id] })
  const todos: Decision[] = s.todos.map(todo => ({ key: 'todo/' + todo.id, todo }))
  for (const id of s.planOrder) {
    const plan = s.plans[id]
    if (plan.question && plan.question.answer === undefined && !plan.drafting) questions.push({ key: 'plan/' + id, plan })
    for (const criterion of plan.criteria) {
      if (criterion.session || (!criterion.running && standing(criterion, s).proof !== 'failed')) continue
      if (criterion.proof === 'failed') failures.push({ key: id + '/' + criterion.id, plan, criterion })
    }
  }
  const results: Decision[] = s.runOrder.filter(id => undecided(s.runs[id], s)).map(id => ({ key: id, run: s.runs[id] }))
  return [...approvals, ...terminals, ...questions, ...todos, ...results, ...failures]
}

export const inboxCount = (s: Data) => decisions(s).length

export function openForReview(id: string) {
  open({ kind: 'session', id })
  requestAnimationFrame(() => {
    const { main } = ui.get()
    if (main.kind !== 'session' || main.id !== id) return
    openBeside({ kind: 'changes', session: id })
    const root = workspace.current?.getModel().root
    if (root?.type === 'split' && parseFloat(String(root.children[0].size ?? 50)) > 42) talkOrReview()
  })
}

function openSession(session: Session) {
  open({ kind: 'session', id: session.id })
  if (session.agent !== 'claude') return
  requestAnimationFrame(() => {
    const { main } = ui.get()
    if (main.kind !== 'session' || main.id !== session.id) return
    const fields = document.querySelectorAll<HTMLElement>('.term .xterm-helper-textarea')
    Array.from(fields).find(el => el.getClientRects().length)?.focus()
  })
}

function SessionDecision({ session: s, approval }: { session: Session; approval?: Approval }) {
  const check = useData(state => state.checks[s.shares ?? s.id])
  const go = () => openSession(s)
  const claude = s.state === 'needs' && s.agent === 'claude'
  const ask = claude ? cliAsks[s.id] : undefined
  const retry = s.state !== 'needs' && (check?.state === 'failed' || check?.state === 'running')
  if (approval) return <ApprovalCard session={s.id} item={approval} />
  const failure = check?.failure
  const acknowledge = () => {
    reviewed.add(s)
    data.set({})
  }
  return (
    <>
      {retry ? (
        <>
          <p>{check.cause ? 'Files changed after the last failure.' : failure?.summary ?? s.summary}</p>
          <p className="mono quiet">{check.command}{check.at && '　' + check.at}</p>
          {failure && <details><summary>Test output</summary><pre className="raw">{failure.output}</pre></details>}
        </>
      ) : (
        <>
          <p>{ask?.title ?? s.summary}</p>
          {ask && <pre className="approval-command">{ask.command}</pre>}
        </>
      )}
      <div className="inbox-actions">
        <button type="button" className="btn" onClick={go}>{claude ? ask ? 'Answer in Claude Code' : 'Open Claude Code' : 'Open session'}</button>
        {(s.state === 'unknown' || s.state === 'interrupted') &&
          <button type="button" className="btn" onClick={acknowledge}>Dismiss from inbox</button>}
        {retry && <button type="button" className="btn again" disabled={check.state === 'running'}
          onClick={() => runCheck(s.id)}>{check.state === 'running' ? 'Running' : 'Run again'}<kbd>R</kbd></button>}
      </div>
    </>
  )
}

function RunQuestion({ run }: { run: Run }) {
  const q = run.question!
  return (
    <div className="question">
      <h3>{q.text}</h3>
      <p>{q.why}</p>
      <div className="question-options">
        {q.options.map((o, i) => <button type="button" className="btn" key={o} onClick={() => answerRun(run.id, i)}>{o}</button>)}
      </div>
    </div>
  )
}

function Waiting({ entry }: { entry: Decision }) {
  return 'run' in entry || 'todo' in entry ? <FromProject entry={entry} /> : <FromAgent entry={entry} />
}

/** A question, a result, or something only you can do. */
function FromProject({ entry }: { entry: Extract<Decision, { run: Run } | { todo: Todo }> }) {
  const { project: id } = 'run' in entry ? entry.run : entry.todo
  const project = useData(s => s.projects.find(p => p.id === id)?.name)
  return (
    <>
      <header>
        <Mark state="needs" label={'todo' in entry ? 'Only you can do this' : entry.run.result ? 'Ready for you to look at' : 'Has a question for you'} />
        <button type="button" className="inbox-title" onClick={() => openInHome({ kind: 'team', id })}>{'run' in entry ? entry.run.goal : entry.todo.title}</button>
        <span className="meta">{project}</span>
      </header>
      {'run' in entry ? entry.run.result ? (
        <>
          <p>{entry.run.result}</p>
          <div className="inbox-actions"><button type="button" className="btn" onClick={() => openInHome({ kind: 'team', id })}>Look at it</button></div>
        </>
      ) : <RunQuestion run={entry.run} /> : (
        <>
          <p>{entry.todo.why}</p>
          <div className="inbox-actions"><button type="button" className="btn again" onClick={() => todoDone(entry.todo.id)}>Done</button></div>
        </>
      )}
    </>
  )
}

function FromAgent({ entry }: { entry: Exclude<Decision, { run: Run } | { todo: Todo }> }) {
  const session = 'session' in entry ? entry.session : undefined
  const plan = 'plan' in entry ? entry.plan : undefined
  const criterion = 'plan' in entry ? entry.criterion : undefined
  const project = useData(s => s.projects.find(p => p.id === (session ?? plan)?.project)?.name)
  const goal = useData(s => (session?.run ? s.runs[session.run]?.goal : undefined))
  const state = criterion ? 'failed' : session && session.state !== 'finished' ? session.state : session ? 'failed' : 'needs'
  const go = () => {
    if (plan && criterion) ui.set(s => ({ focus: { ...s.focus, [plan.id]: criterion.id } }))
    if (plan) open({ kind: 'plan', id: plan.id })
    else if (session) openSession(session)
  }
  return (
    <>
      <header>
        <Mark state={state} />
        <button type="button" className="inbox-title" onClick={go}>{(session ?? plan)?.title}</button>
        <span className="meta">{project}, {session ? agentName(session.agent) : 'plan'}</span>
        {state !== 'needs' && <span className="meta">{stateWords[state]}</span>}
        {session && <span className="meta inbox-age">{age(session.ago)}</span>}
        {goal && <span className="meta inbox-goal">For “{goal}”</span>}
      </header>
      {'session' in entry ? <SessionDecision session={entry.session} approval={entry.approval} /> : criterion ? (
        <>
          <p>{criterion.text}</p>
          <p className="quiet">{criterion.cause}</p>
          <div className="inbox-actions">
            <button type="button" className="btn" onClick={go}>Open plan</button>
            <button type="button" className="btn again" disabled={criterion.running} onClick={() => runPlanCheck(entry.plan.id, criterion.id)}>
              {criterion.running ? 'Running' : 'Run again'}<kbd>R</kbd>
            </button>
          </div>
        </>
      ) : <Question plan={entry.plan} />}
    </>
  )
}

function Finished({ session }: { session: Session }) {
  const s = useData(state => state)
  const place = session.shares ?? session.id
  const files = s.files[place] ?? []
  const { state } = verdict(session, s.checks[place], files)
  const result = { applies: 'Passed', failed: 'Failed', stale: 'Out of date', none: 'Not checked', working: 'Working', running: 'Running' }[state]
  const project = s.projects.find(p => p.id === session.project)
  return (
    <li>
      <button type="button" className="away" onClick={() => openForReview(session.id)}>
        <span className="away-proof"><Proof state={state === 'running' || state === 'working' ? 'none' : state} /></span>
        <span className="grow">
          <b>{session.title}</b> <span className="meta">{project?.name}, {agentName(session.agent)}</span>
          <span className="away-summary quiet">{session.summary || plural(files.length, 'changed file')}</span>
        </span>
        <span className="meta">{files.length || state !== 'none' ? result : 'No changes'}</span>
        <span className="meta inbox-age">{age(session.ago)}</span>
      </button>
    </li>
  )
}

export function Inbox() {
  const s = useData(state => state)
  const waiting = decisions(s)
  const seen = new Set(waiting.map(w => w.key))
  // The parts of an order are the lead's business. You see the order when it is done.
  const finished = s.order.map(id => s.sessions[id]).filter(x => x.unread && !x.run && x.state === 'finished' && !seen.has(x.id))
  const page = useRef<HTMLDivElement>(null)
  const [message, say] = useState('')
  const current = useRef({ key: '', index: 0 })
  const rows = () => [...page.current?.querySelectorAll<HTMLElement>('[data-entry]') ?? []]
  const select = (index: number) => {
    const list = rows()
    const el = list[Math.max(0, Math.min(list.length - 1, index))] ?? page.current?.querySelector<HTMLElement>('h2')
    el?.focus({ preventScroll: true })
    el?.scrollIntoView({ block: 'nearest' })
  }
  useLayoutEffect(() => {
    const { key, index } = current.current
    if (!key) {
      if (ui.get().main.kind !== 'inbox') return
      select(0)
      // A narrow workspace restores its active pane after the new content mounts.
      const frame = requestAnimationFrame(() => {
        if (document.activeElement === document.body && ui.get().main.kind === 'inbox') select(0)
      })
      return () => cancelAnimationFrame(frame)
    }
    if (!seen.has(key) && document.activeElement === document.body) select(index)
  })
  const keys = (e: KeyboardEvent<HTMLElement>) => {
    if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return
    const target = e.target as HTMLElement
    const row = target.closest<HTMLElement>('[data-entry]')
    const index = row ? rows().indexOf(row) : -1
    const to = { ArrowDown: index + 1, ArrowUp: index - 1, j: index + 1, k: index - 1, Home: 0, End: waiting.length - 1 }[e.key]
    if (to !== undefined && waiting.length) {
      e.preventDefault()
      select(to)
      return
    }
    if (!row) return
    if (e.key === 'Escape') {
      if (target === row) page.current?.querySelector<HTMLElement>('h2')?.focus()
      else row.focus()
      return
    }
    if (e.repeat) {
      if (e.key !== 'Tab') e.preventDefault()
      e.stopPropagation()
      return
    }
    const action = { y: '.approval-actions .main', n: '.approval-actions button:last-child', r: '.again', Enter: '.inbox-title' }[e.key]
    const option = /^[1-9]$/.test(e.key) && row.querySelector<HTMLButtonElement>('.question-options button:nth-child(' + e.key + ')')
    const button = option || (action && row.querySelector<HTMLButtonElement>(action))
    if (!button || (e.key === 'Enter' && row !== target)) return
    e.preventDefault()
    e.stopPropagation()
    button.click()
  }
  return (
    <div className="inbox" ref={page} onKeyDownCapture={keys}>
      <div className="inbox-page">
        <div className="inbox-head">
          <h2 tabIndex={-1} data-focus={!waiting.length || undefined}>
            {waiting.length ? <>Needs you<span className="quiet num">{waiting.length}</span></> : 'Nobody needs you.'}
          </h2>
          {waiting.length > 0 && <span className="meta">↑ ↓ to move　↩ to open{waiting.some(w => groupOf(w) === 'Answer') && '　Number to choose'}</span>}
        </div>
        <p className="inbox-feedback quiet" role="status">{message}</p>
        {waiting.map((entry, index) => (
          <Fragment key={entry.key}>
          {groupOf(entry) !== (index ? groupOf(waiting[index - 1]) : '') && <h3 className="inbox-group">{groupOf(entry)}</h3>}
          <article className="inbox-item" tabIndex={0} data-focus={!index || undefined} data-entry={entry.key}
            onFocusCapture={() => { current.current = { key: entry.key, index } }}
            onClickCapture={e => {
              const button = (e.target as HTMLElement).closest('button')
              if (button?.closest('.approval-actions')) {
                const title = 'session' in entry && entry.session.title
                say((button.classList.contains('main') ? 'You allowed one request in ' : 'You refused the request in ') + title + '.')
              } else if (button?.closest('.question-options') && 'run' in entry) {
                say('You decided: ' + button.textContent + ' The work goes on.')
              } else if (button?.closest('.question-options') && 'plan' in entry) {
                say(entry.plan.title + ' updated. ' + (button.classList.contains('quiet') ? 'Codex chose “' + entry.plan.question?.options[0] : 'You chose “' + button.textContent) + '”.')
              }
            }}>
            <Waiting entry={entry} />
          </article>
          </Fragment>
        ))}
        {finished.length > 0 && (
          <section className="finished">
            <h2>While you were away</h2>
            <ul>{finished.map(session => <Finished key={session.id} session={session} />)}</ul>
          </section>
        )}
      </div>
    </div>
  )
}
