import { Plus } from 'lucide-react'
import { useData, type Data } from '../../client'
import { active, going, runState, undecided } from '../../client/orchestra'
import type { Project } from '../../model'
import { open, openInHome, projectView, ui } from '../../state/ui'
import { age, Mark, plural } from '../../ui'
import { Meter, Progress, RunMark, runWords } from './parts'
import './orchestra.css'

export function stateOf({ working, needs }: { working: number; needs: number }) {
  return [needs && (needs === 1 ? '1 needs you' : needs + ' need you'), working && working + ' working'].filter(Boolean) as string[]
}

function Entry({ project, s }: { project: Project; s: Data }) {
  const { runs, working, needs, direct, latest } = going(project.id, s)
  const words = stateOf({ working, needs })
  const show = runs.filter((r, i) => active(r) || r.unread || undecided(r, s) || !i).slice(0, 3)
  return (
    <article className="board-project">
      <header>
        <button type="button" className="board-name" onClick={() => openInHome(projectView(project.id))}><h2>{project.name}</h2></button>
        <span className="grow" />
        {project.offline ? <span className="meta">{project.offline}</span>
          : project.trust === 'unasked' ? <span className="meta">Not decided yet</span>
          : words.length ? words.map(w => <span className="meta board-state" data-needs={w.includes('need') || undefined} key={w}>{w}</span>)
          : <span className="meta">{!Number.isFinite(latest) ? 'Quiet' : latest < 1 ? 'Just finished' : 'Quiet for ' + age(latest)}</span>}
      </header>
      {show.map(run => (
        <button type="button" className="board-run" key={run.id} onClick={() => openInHome({ kind: 'team', id: project.id })}>
          <span className="row-mark"><RunMark run={run} /></span>
          <span className="cut grow" title={run.goal}>{run.goal}</span>
          <span className="sr">{runWords[runState(run, s)]}</span>
          <Meter run={run} /><Progress run={run} />
        </button>
      ))}
      {direct.map(x => (
        <button type="button" className="board-run" key={x.id} onClick={() => open({ kind: 'session', id: x.id })}>
          <span className="row-mark"><Mark state={x.state} /></span>
          <span className="cut grow" title={x.title}>{x.title}</span>
          <span className="meta">{x.agent === 'codex' ? 'Codex' : 'Claude Code'}, {age(x.ago)}</span>
        </button>
      ))}
      {!show.length && !direct.length && <p className="quiet board-none">{
        project.trust === 'unasked' ? 'Look at what is in this folder before agents may work in it.'
          : project.offline ? 'You can read its sessions and write a message for later.' : 'Nothing is running. Tell the orchestrator what you want here.'}</p>}
    </article>
  )
}

/** All projects at once. A project you open becomes a tab beside this one. */
export function Board() {
  const s = useData(x => x)
  const total = s.projects.map(p => going(p.id, s)).reduce((sum, g) => ({ working: sum.working + g.working, needs: sum.needs + g.needs }), { working: 0, needs: 0 })
  return (
    <div className="board" tabIndex={0} role="region" aria-label="All projects">
      <div className="board-page">
        <div className="board-head">
          <h1>{plural(s.projects.length, 'project')}</h1>
          <p className="quiet">{total.working ? plural(total.working, 'agent') + ' working.' : 'No agent is working.'}</p>
        </div>
        {s.projects.map(project => <Entry key={project.id} project={project} s={s} />)}
        <button type="button" className="board-add" onClick={() => ui.set({ dialog: 'project' })}><Plus size={16} strokeWidth={1.7} />Add a project</button>
      </div>
    </div>
  )
}
