import { outOfReach, runCheck, runPlanCheck, standing, useData, verdict, worktreeOf, type Check } from '../client'
import type { Session } from '../model'
import { activeView, jumpTo, sessionInView, useUi } from '../state/ui'
import { plural, Popover, Proof } from '../ui'
import { inboxCount } from '../views/Inbox'
import { TrayButton } from '../views/orchestra/Tray'

function Details({ session, check }: { session: Session; check: Check }) {
  const broken = Object.entries(check.breaks)
  const seen = Object.keys(check.seen ?? {})
  return (
    <div className="proof-details">
      <h3>{check.name}</h3>
      <p className="mono quiet">{check.command}</p>
      {check.at && <p>Ran at {check.at}{check.seconds ? `, ${check.seconds} seconds` : ''}, on {seen.length === 1 ? '1 changed file' : seen.length + ' changed files'} and everything committed below them.</p>}
      {check.failure && <pre className="raw">{check.failure.output}</pre>}
      {broken.length > 0 && (
        <>
          <h4>Changed since</h4>
          {broken.map(([path, lines]) => (
            <button type="button" className="detail-row" key={path} onClick={() => jumpTo(session.id, path, lines[0])}>
              <span className="cut grow">{path}</span><span className="faint num">{lines.length === 1 ? 'line ' + lines[0] : lines.length + ' lines'}</span>
            </button>
          ))}
        </>
      )}
      <h4>What this does not cover</h4>
      <p className="quiet">Installed packages, the .env file and the test database were not part of the version. Tests also only prove what they test.</p>
    </div>
  )
}

function SessionFoot({ id }: { id: string }) {
  const place = worktreeOf(id)
  const session = useData(s => s.sessions[id])
  const check = useData(s => s.checks[place])
  const files = useData(s => s.files[place])
  const look = useUi(s => s.preset)
  const view = useUi(activeView)
  const gone = useData(s => outOfReach(id, s))
  if (!session || !check) return null
  const { state, words } = verdict(session, check, files ?? [])
  const quiet = state === 'working' || state === 'running'
  const can = files.length > 0 && !quiet && !gone
  return (
    <>
      {!quiet && <Proof state={state} />}
      {quiet || state === 'none'
        ? <span className="foot-words cut quiet" role="status">{words}</span>
        : (
          <Popover width={400} trigger={<button type="button" className="foot-words cut" title="What this proves">{words}</button>}>
            <Details session={session} check={check} />
          </Popover>
        )}
      <span className="grow" />
      {look === 'console' && (
        <span className="foot-keys" aria-hidden>
          {view?.kind === 'changes' && files.length > 0 ? <><b>j k</b> change <b>c</b> comment <b>e</b> edit <b>r</b> run</>
            : <><b>F6</b> next region <b>⌘P</b> files <b>⌘K</b> commands</>}
        </span>
      )}
      {can && (
        <button type="button" className="btn quiet foot-act" onClick={() => runCheck(id)}>
          {state === 'applies' || state === 'stale' || state === 'failed' ? 'Run again' : 'Run the check'}
        </button>
      )}
    </>
  )
}

function PlanFoot({ id }: { id: string }) {
  const all = useData(s => s)
  const plan = all.plans[id]
  if (!plan) return null
  if (plan.drafting) return <span className="foot-words quiet">Codex is reading and drafting. It cannot change a file.</span>
  if (plan.state === 'draft') return <span className="foot-words quiet">A draft. Nothing starts before you start it.</span>
  const now = plan.criteria.map(c => ({ ...standing(c, all), id: c.id, check: c.check }))
  const proven = now.filter(c => c.proof === 'applies').length
  const broken = now.filter(c => c.check && c.proof !== 'applies')
  const running = now.some(c => c.running)
  const state = now.some(c => c.proof === 'failed') ? 'failed' : proven === now.length ? 'applies' : now.some(c => c.proof === 'stale') ? 'stale' : 'none'
  return (
    <>
      <Proof state={state} />
      <span className="foot-words cut">{proven} of {plan.criteria.length} criteria {proven === 1 ? 'has' : 'have'} evidence on this version.</span>
      <span className="grow" />
      {plan.state !== 'done' && broken.length > 0 && (
        <button type="button" className="btn quiet foot-act" disabled={running} onClick={() => broken.forEach(c => runPlanCheck(id, c.id))}>{running ? 'Running' : broken.length === 1 ? 'Run the check' : 'Run the checks'}</button>
      )}
    </>
  )
}

/** What goes on in all projects, in one quiet line. */
function StatusFoot() {
  const working = useData(s => s.order.filter(id => s.sessions[id].state === 'working').length)
  const waiting = useData(inboxCount)
  return (
    <>
      <span className="foot-words cut quiet">
        {working ? plural(working, 'agent') + ' working' : 'No agent is working'}. {waiting ? 'Your inbox has ' + waiting + '.' : 'Nothing needs you.'}
      </span>
      <span className="grow" />
    </>
  )
}

/** One line under the panes. It says what is proven, and offers one thing to do about it. */
export function Foot() {
  const view = useUi(activeView)
  const frame = useUi(s => s.frame)
  const session = useUi(sessionInView)
  const plan = view?.kind === 'plan' ? view.id : view?.kind === 'proof' ? view.plan : null
  const title = useData(s => (session ? s.sessions[session]?.title : ''))
  if (session) {
    return (
      <footer className="foot" tabIndex={-1} data-region aria-label="Proof">
        {frame === 'grid' && <span className="foot-title cut">{title}</span>}
        <SessionFoot id={session} />
        <TrayButton />
      </footer>
    )
  }
  if (plan) return <footer className="foot" tabIndex={-1} data-region aria-label="Proof"><PlanFoot id={plan} /><TrayButton /></footer>
  return <footer className="foot" tabIndex={-1} data-region aria-label="Status"><StatusFoot /><TrayButton /></footer>
}
