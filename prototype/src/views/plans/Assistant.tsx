import { useRef, useState } from 'react'
import { patchPlan } from '../../client'
import { answerPlan, cancelDraft, choice, manualCheck, reply, type WorkPlan } from '../../client/manager'
import { Mark, plural } from '../../ui'

export function Question({ plan, onAnswer }: { plan: WorkPlan; onAnswer?: () => void }) {
  const q = plan.question
  if (!q || q.answer !== undefined) return null
  const choose = (index?: number) => {
    answerPlan(plan.id, index)
    onAnswer?.()
  }
  return (
    <div className="question" onKeyDown={e => { if (e.repeat && ['Enter', ' '].includes(e.key)) e.preventDefault() }}>
      <h3><Mark state="needs" />{q.text}</h3>
      <p>{q.why}</p>
      <p className="quiet">Codex suggests {plan.advice ?? '“' + q.options[0] + '”.'}</p>
      <div className="question-options">
        {q.options.map((o, i) => (
          <button type="button" className="btn" data-focus={!i || undefined} key={o} onClick={() => choose(i)}>{o}</button>
        ))}
        <button type="button" className="btn quiet" onClick={() => choose()}>You decide</button>
      </div>
    </div>
  )
}

export function Reading({ plan }: { plan: WorkPlan }) {
  const { sources, drafting, question } = plan
  const read = (
    <ol className="plan-sources">
      {sources?.map((source, i) => (
        <li key={i}>
          <span className="meta">{i + 1}　{source.kind}</span>
          <div>
            <b>{source.title}</b>
            {!drafting && <p className={source.kind === 'File' ? 'mono quiet' : 'quiet'}>{source.excerpt}</p>}
          </div>
        </li>
      ))}
    </ol>
  )
  if (drafting) return (
    <div className="planner" role="status">
      <b>Codex is reading</b>
      {read}
      <button type="button" data-focus className="btn" onClick={() => cancelDraft(plan.id)}>Cancel draft<kbd>Esc</kbd></button>
    </div>
  )
  return (
    <>
      {!!sources?.length && (
        <details className="planner">
          <summary>Codex read {plural(sources.length, 'source')} and changed nothing.</summary>
          {read}
        </details>
      )}
      {question && (question.answer === undefined
        ? <Question plan={plan} onAnswer={() => requestAnimationFrame(() => document.querySelector<HTMLElement>('.plan .ask button')?.focus())} />
        : <p className="decision">{question.text} <b>{choice(plan)}.</b>{plan.delegated && ' Chosen by Codex.'}</p>)}
    </>
  )
}

export function Ask({ plan }: { plan: WorkPlan }) {
  const [question, write] = useState('')
  const [response, show] = useState<ReturnType<typeof reply>>()
  const [editing, edit] = useState(false)
  const start = useRef<HTMLButtonElement>(null)
  const change = response?.change
  const close = () => {
    show(undefined)
    edit(false)
    start.current?.focus()
  }
  const ask = (text: string) => {
    if (!text.trim()) return
    show(reply(plan, text))
    edit(false)
    write('')
    requestAnimationFrame(() => start.current?.parentElement?.querySelector<HTMLElement>('.answer')?.focus())
  }
  const apply = () => {
    if (!change || !plan.tasks.includes(change.task)) return
    patchPlan(plan.id, {
      tasks: plan.tasks.map(t => t === change.task ? { ...t, detail: change.detail, brief: undefined } : t),
      criteria: [...plan.criteria, manualCheck(change.task.id, change.test)],
    })
    close()
  }
  return (
    <div className="ask" onKeyDown={e => { if (e.key === 'Escape') close() }}>
      <button type="button" ref={start} data-focus className="plan-link" onClick={() => ask('why')}>Why this order?</button>
      <button type="button" className="plan-link" onClick={() => ask('suggest')}>Suggest a change</button>
      <button type="button" className="plan-link" onClick={() => { edit(true); show(undefined) }}>Ask Codex</button>
      {editing && (
        <form onSubmit={e => { e.preventDefault(); ask(question) }}>
          <input className="field grow" aria-label="Ask about the plan" autoFocus value={question} placeholder="Why this way?" onChange={e => write(e.target.value)} />
          <button type="submit" className="btn" disabled={!question.trim()}>Ask</button>
          <button type="button" className="btn quiet" onClick={close}>Cancel</button>
        </form>
      )}
      {response && (
        <div className="answer" tabIndex={-1} role="status">
          <p><b>Codex</b>　{response.text}</p>
          {change && (
            <>
              <b>{change.task.title}</b>
              <div className="plan-diff">
                {change.task.detail && <del>− {change.task.detail}</del>}
                <ins>+ {change.detail}</ins>
                <ins>+ Ask the reviewer　{change.test}</ins>
              </div>
              {plan.tasks.includes(change.task)
                ? <button type="button" className="btn main" onClick={apply}>Apply change</button>
                : <span>The task changed. Ask again.</span>}
            </>
          )}
          <button type="button" className="btn quiet" onClick={close}>{change ? 'Keep my plan' : 'Close'}</button>
        </div>
      )}
    </div>
  )
}
