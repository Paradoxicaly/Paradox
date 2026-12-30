import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useData } from '../../client'
import { active, asking, decide, finalOf, going, jobState, runState, seeRun, stopRun, tellLead, todoDone, undecided } from '../../client/orchestra'
import type { Run } from '../../model'
import { useSettings } from '../../state/settings'
import { forgetProject, open, openBeside, openInHome, useUi } from '../../state/ui'
import { age, Mark, plural, stateWords } from '../../ui'
import { openForReview } from '../Inbox'
import { Ask, Chips } from './Ask'
import { JobLine, Meter, Progress, RunMark, runWords } from './parts'
import { Site } from './Site'
import { agentName } from '../../app/titles'
import '../conversation.css'
import './orchestra.css'

const enter = (id: string) => (e: React.MouseEvent) => (e.metaKey ? openBeside : open)({ kind: 'session', id })

/** What came out of an order, and your decision about it. */
function Result({ run, latest }: { run: Run; latest: boolean }) {
  const last = finalOf(run)!
  const files = useData(s => s.files[last])
  const [clash, setClash] = useState('')
  const end = useRef<HTMLDivElement>(null)
  const moved = useRef(false)
  // The buttons change with your decision. The keyboard stays beside them and not on one,
  // so that pressing Return twice never takes back what you just decided.
  useLayoutEffect(() => {
    if (moved.current && document.activeElement === document.body) end.current?.focus({ preventScroll: true })
    moved.current = false
  }, [run.kept])
  if (!files?.length) return <p className="order-result">{run.result}</p>
  const choose = (kept: boolean | undefined) => { moved.current = true; setClash(decide(run.id, kept) ?? '') }
  const open_ = run.kept === undefined
  return (
    <div className="result" data-open={open_ || undefined}>
      <p className="order-result">{run.result}</p>
      {(open_ || latest) && <Site project={run.project} changes={files} name={run.goal} kept={run.kept} words={run.files.find(f => f.part)?.part?.words} />}
      <div className="result-end" ref={end} tabIndex={-1} role="group" aria-label="Your decision">
        {open_ ? (
          <>
            <button type="button" key="keep" className="btn main" onClick={() => choose(true)}>Keep it</button>
            <button type="button" key="drop" className="btn" onClick={() => choose(false)}>Don’t keep it</button>
          </>
        ) : (
          <>
            <span role="status">{run.kept ? 'Kept. It is in your project now.' : 'Not kept. Your project is as it was.'}</span>
            <button type="button" key="undo" className="btn" onClick={() => choose(undefined)}>{run.kept ? 'Undo' : 'Decide again'}</button>
          </>
        )}
        <span className="grow" />
        <button type="button" className="btn quiet" onClick={() => openForReview(last)}>See every change<span className="meta">{plural(files.length, 'file')}</span></button>
      </div>
      {clash && <p className="result-clash" role="alert">{clash} has changed in the same place since then, so this cannot be done by itself. Ask for it again, and the agents start from the version you have now.</p>}
      {open_ && !clash && <p className="quiet result-more">Not quite right? Say what should be different, and the agents go on.</p>}
    </div>
  )
}

function Order({ run, latest }: { run: Run; latest: boolean }) {
  const s = useData(x => x)
  const state = runState(run, s)
  const approvals = run.jobs.filter(j => jobState(j, s) === 'needs').length
  const questions = asking(run) ? 1 : 0
  const waiting = undecided(run, s)
  // When everything is done, the parts are history. They fold away and leave the result.
  const [parts, showParts] = useState(false)
  const shown = active(run) || run.stopped || parts
  return (
    <section className="order" aria-label={run.goal}>
      <header>
        <span className="row-mark"><RunMark run={run} /></span>
        <h2>{run.goal}</h2>
        {active(run) && <button type="button" className="btn quiet" onClick={() => stopRun(run.id)}>Stop</button>}
      </header>
      <div className="order-facts">
        <span className="run-state" data-state={waiting ? 'needs' : state}>{waiting ? 'Ready for you to look at' : runWords[state]}</span><Meter run={run} /><Progress run={run} /><span className="meta">Asked at {run.at}</span>
      </div>
      <Chips files={run.files} />
      {run.question?.answer !== undefined && <p className="quiet order-choice">You decided: {run.question.options[run.question.answer]}</p>}
      {questions + approvals > 0 && (
        <p className="order-waits">
          <Mark state="needs" /><span className="grow">{questions ? 'One question for you.' : 'One step needs your permission.'} Everything else goes on.</span>
          <button type="button" className="btn" onClick={() => openInHome({ kind: 'inbox' })}>Open inbox</button>
        </p>
      )}
      {run.result && <Result run={run} latest={latest} />}
      {!active(run) && !run.stopped && <button type="button" className="btn quiet order-parts" aria-expanded={parts} onClick={() => showParts(!parts)}>{parts ? 'Hide how it was done' : 'How it was done'}</button>}
      {shown && <ol className="jobs">
        {run.jobs.map(job => (
          <li key={job.id}>
            {job.session
              ? <button type="button" className="job" onClick={enter(job.session)}><JobLine job={job} run={run} /></button>
              : <div className="job"><JobLine job={job} run={run} /></div>}
          </li>
        ))}
      </ol>}
    </section>
  )
}

/** One project: what you ordered, which agents do it, and a line to their lead. */
export function Team({ id }: { id: string }) {
  const s = useData(x => x)
  const more = useSettings(x => x.more)
  const single = useUi(u => u.single)
  const project = s.projects.find(p => p.id === id)
  const { runs, direct } = going(id, s)
  const seen = useUi(u => u.main.kind === 'team' && u.main.id === id)
  const news = runs.find(r => r.unread)?.id
  useEffect(() => { if (seen && news) seeRun(news) }, [seen, news])
  if (!project) return null
  const todos = s.todos.filter(t => t.project === id)
  const others = s.order.map(x => s.sessions[x]).filter(x => x.project === id && !x.run && !direct.includes(x)).slice(0, 4)
  return (
    <div className="conversation team">
      <div className="talk" tabIndex={0} role="region" aria-label={'Work in ' + project.name}>
        <div className="column team-page">
          <h1>{project.name}</h1>
          {more && <p className="mono quiet">{project.path}</p>}
          {project.practice && <p className="quiet team-none">A practice project. Try anything, nothing of yours is in it. <button type="button" className="text-link" onClick={() => forgetProject(id)}>Remove it</button></p>}
          {project.offline && <p className="order-waits">{project.offline}. New work can start when it is back.</p>}
          {!runs.length && <p className="quiet team-none">{'Nothing is going on here yet. ' + (more || single ? 'Write below what you want, in your own words.' : 'Tell the orchestrator what you want, in your own words.')}</p>}
          {!runs.length && <Site project={id} name={'The page of ' + project.name} />}
          {runs.map((run, i) => <Order key={run.id} run={run} latest={!i} />)}
          {todos.length > 0 && (
            <section>
              <h3>For you to do</h3>
              {todos.map(t => (
                <div className="todo" key={t.id}>
                  <div className="grow"><b>{t.title}</b><p className="quiet">{t.why}</p></div>
                  <button type="button" className="btn" onClick={() => todoDone(t.id)}>Done</button>
                </div>
              ))}
            </section>
          )}
          {direct.length + others.length > 0 && (
            <section>
              <h3>Sessions you started</h3>
              <ul className="jobs">
                {[...direct, ...others].map(x => (
                  <li key={x.id}>
                    <button type="button" className="job" onClick={enter(x.id)}>
                      <span className="row-mark">{(x.state !== 'finished' || x.unread) && <Mark state={x.state} unread={x.unread} />}</span>
                      <span className="job-title cut">{x.title}</span><span className="job-agent">{agentName(x.agent)}</span>
                      <span className="job-now cut" data-state={x.state}>{x.state === 'finished' ? age(x.ago) : stateWords[x.state]}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
      {/* With few tools there is one place to write: the orchestrator. It knows which project you look at. */}
      {(more || single) && <Ask id={'team:' + id} label={'Message for ' + project.name} hint={'What should happen in ' + project.name + '?'} near={id} submit={(text, files) => tellLead(id, text || 'Look at the files', files)}>
        <span className="meta cut goes">{runs.some(active) ? 'Joins the work that is going on' : 'Agents start right away'}</span>
      </Ask>}
    </div>
  )
}
