import { useData } from '../../client'
import { jobState, runState, waitsFor, type JobState, type RunState } from '../../client/orchestra'
import type { Job, Run } from '../../model'
import { useDoing } from '../../client/turns'
import { agentName } from '../../app/titles'
import { Mark, stateWords } from '../../ui'

export const runWords: Record<RunState, string> = { needs: 'Needs you', working: 'Working', finished: 'Done', failed: 'Stuck', interrupted: 'Stopped' }

export const doneOf = (run: Run, s: Parameters<typeof jobState>[1]) => run.jobs.filter(j => jobState(j, s) === 'finished').length

/** One short bar for each job. It says how far an order is without reading. */
export function Meter({ run }: { run: Run }) {
  const s = useData(x => x)
  return <span className="meter" aria-hidden>{run.jobs.map(j => <i key={j.id} data-state={jobState(j, s)} />)}</span>
}

export function Progress({ run }: { run: Run }) {
  const s = useData(x => x)
  return <span className="meta num">{doneOf(run, s)} of {run.jobs.length} done</span>
}

/** What one agent does, in the words it reports itself. */
export function JobLine({ job, run }: { job: Job; run: Run }) {
  const s = useData(x => x)
  const state: JobState = jobState(job, s)
  const doing = useDoing(job.session ?? '')
  const words = state === 'waiting' ? waitsFor(job, run, s) : state === 'working' ? doing ?? 'Working' : stateWords[state]
  return (
    <>
      <span className="row-mark">{state === 'waiting' ? <span className="mark-wait" /> : state === 'finished' ? <Done /> : <Mark state={state} />}</span>
      <span className="job-title cut">{job.title}</span>
      <span className="job-agent">{agentName(job.agent)}</span>
      <span className="job-now cut" data-state={state} title={words}>{words}</span>
    </>
  )
}

function Done() {
  return <svg className="mark" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M2.8 7.6l2.7 2.7 5.7-6.2" /></svg>
}

export const RunMark = ({ run }: { run: Run }) => {
  const state = useData(s => runState(run, s))
  return state === 'finished' ? run.unread ? <Mark state="finished" /> : <Done /> : <Mark state={state} />
}
