import { useLayoutEffect, useMemo, useRef } from 'react'
import { data, treeOf, useData } from '../../client'
import { active, chooseProject, runState, tell, undecided, understand } from '../../client/orchestra'
import { PRACTICE, pointedTries, practiceOrders, tries } from '../../mock/practice'
import type { Said } from '../../model'
import { art } from '../../state/rulers'
import { pointIn } from '../../state/browser'
import { focusTarget, useChips } from '../../state/files'
import { startGuide, useGuide } from '../../state/guide'
import { useSettings } from '../../state/settings'
import { openInHome, projectInView, ui, useUi } from '../../state/ui'
import { Prose } from '../Prose'
import { Ask, Chips } from './Ask'
import { Meter, Progress, RunMark, runWords } from './parts'
import '../conversation.css'
import './orchestra.css'

function RunCard({ id }: { id: string }) {
  const run = useData(s => s.runs[id])
  const name = useData(s => s.projects.find(p => p.id === run?.project)?.name)
  const state = useData(s => (run ? runState(run, s) : 'finished'))
  const ready = useData(s => !!run && undecided(run, s))
  if (!run) return null
  return (
    <button type="button" className="run-card" onClick={() => openInHome({ kind: 'team', id: run.project })}>
      <span className="row-mark"><RunMark run={run} /></span>
      <span className="run-goal"><b>{name}</b> <span className="quiet">{run.goal}</span></span>
      <span className="run-state" data-state={ready ? 'needs' : state}>{ready ? 'Ready for you' : runWords[state]}</span>
      <Meter run={run} /><Progress run={run} />
    </button>
  )
}

function Finished({ id }: { id: string }) {
  const run = useData(s => s.runs[id])
  const ready = useData(s => !!run && undecided(run, s))
  if (!run) return null
  if (run.kept !== undefined) return <p className="quiet">{run.kept ? 'You kept it.' : 'You did not keep it.'}</p>
  return (
    <div className="which">
      <button type="button" className={ready ? 'btn main' : 'btn'} onClick={() => openInHome({ kind: 'team', id: run.project })}>{ready ? 'Look at the result' : 'Open the project'}</button>
    </div>
  )
}

function Message({ said, index }: { said: Said; index: number }) {
  const projects = useData(s => s.projects)
  if (said.by === 'you') {
    return (
      <article className="said you">
        <header><span>You</span><time className="meta">{said.at}</time></header>
        {said.text && <p>{said.text}</p>}
        <Chips files={said.files} />
      </article>
    )
  }
  return (
    <article className="said">
      <header><span>Orchestrator</span><time className="meta">{said.at}</time></header>
      <Prose text={said.text} />
      {said.which && (
        <div className="which">
          {projects.map(p => <button type="button" className="btn" key={p.id} onClick={() => { chooseProject(index, p.id); requestAnimationFrame(() => focusTarget({ key: 'home', name: '' })) }}>{p.name}</button>)}
        </div>
      )}
      {said.runs?.map(id => <RunCard key={id} id={id} />)}
      {said.done && <Finished id={said.done} />}
      {said.start && <div className="which"><button type="button" className="btn main" onClick={() => ui.set({ dialog: 'project' })}>Add a project</button></div>}
    </article>
  )
}

const examples = [
  { name: 'Two projects at once', text: 'In Ferrywell let people change the date of a ticket they paid for, and in Potting Shed show the harvest on the page.' },
  { name: 'One project', text: 'In Ferrywell let people change the date of a ticket they paid for.' },
  { name: 'What is going on?', text: 'What is going on?' },
]

function Suggestions({ list }: { list: { name: string; text: string }[] }) {
  return (
    <div className="blank-examples">
      {list.map(e => (
        <button type="button" className="btn" key={e.name} title={e.text} onClick={() => {
          data.set(s => ({ drafts: { ...s.drafts, home: e.text } }))
          requestAnimationFrame(() => focusTarget({ key: 'home', name: '' }))
        }}>{e.name}</button>
      ))}
    </div>
  )
}

/** With the practice project there is always something to try that really works. */
function Tries({ current }: { current?: string }) {
  const s = useData(x => x)
  const lesson = useGuide(g => g.step)
  const pointed = useChips('home').some(f => f.part && f.project === PRACTICE)
  const busy = lesson || s.drafts.home || s.thinking || (current ?? s.projects[0]?.id) !== PRACTICE || !s.projects.some(p => p.id === PRACTICE) ||
    s.runOrder.some(id => s.runs[id].project === PRACTICE && (active(s.runs[id]) || undecided(s.runs[id], s)))
  if (busy) return null
  const files = treeOf({ project: PRACTICE })
  if (pointed) return <div className="tries"><span className="quiet">Try</span><Suggestions list={pointedTries} /></div>
  return (
    <div className="tries">
      <span className="quiet">Try</span>
      <Suggestions list={tries.filter(t => !practiceOrders.some(o => o.match.test(t.text) && o.there?.(files))).slice(0, 2)} />
      <button type="button" className="btn" title="Click a part of the page, and it goes into your next message" onClick={() => pointIn(PRACTICE)}>Point at something</button>
    </div>
  )
}

function Blank() {
  const projects = useData(s => s.projects.length)
  const learned = useSettings(s => s.learned)
  const filled = useSettings(s => s.examples)
  const ruler = useUi(s => s.ruler)
  const dark = useUi(s => s.theme === 'dark' || (s.theme === 'system' && s.dark))
  return (
    <div className="blank">
      {ruler !== 'plain' && <div className="engraving" data-art={ruler} style={{ '--art': art(ruler, dark ? 'paper' : 'ink') } as React.CSSProperties} aria-hidden />}
      <div className="blank-middle">
        <h1>PARADOX</h1>
        <p>{projects ? 'Say what should get done. Agents do the work, and only what needs you comes to your inbox.' : 'Say what you want done. AI agents do the work, and you decide what stays.'}</p>
        {!projects ? (
          <div className="blank-start">
            <button type="button" className={learned ? 'btn' : 'btn main'} data-focus={!learned || undefined} onClick={startGuide}>Show me how it works</button>
            <button type="button" className={learned ? 'btn main' : 'btn'} data-focus={learned || undefined} onClick={() => ui.set({ dialog: 'project' })}>Add a project</button>
          </div>
        ) : filled && <Suggestions list={examples} />}
      </div>
    </div>
  )
}

/** Shows where a message goes before you send it. */
function GoesTo({ current }: { current?: string }) {
  const text = useData(s => s.drafts.home) ?? ''
  const projects = useData(s => s.projects)
  const files = useChips('home')
  const named = useMemo(() => [...new Set(understand(text).map(o => o.project))], [text])
  const from = files.map(f => f.project).find(Boolean) ?? current
  const ids = named.length ? named : from ? [from] : []
  const names = ids.map(id => projects.find(p => p.id === id)?.name).join(', ')
  return <span className="meta cut goes" role="status">{names ? 'For ' + names : 'Any project'}</span>
}

export function Home() {
  const said = useData(s => s.said)
  const thinking = useData(s => s.thinking)
  const current = useUi(projectInView)
  const projects = useData(s => s.projects.length)
  const pointed = useChips('home').some(f => f.part)
  const scroller = useRef<HTMLDivElement>(null)
  const follow = useRef(true)
  useLayoutEffect(() => {
    const box = scroller.current
    if (box && follow.current) box.scrollTop = box.scrollHeight
  }, [said, thinking])
  return (
    <div className="conversation home">
      {!said.length && !thinking ? <Blank /> : (
        <div className="talk" ref={scroller} tabIndex={0} role="log" aria-label="Conversation with the orchestrator" onScroll={e => {
          const box = e.currentTarget
          follow.current = box.scrollHeight - box.scrollTop - box.clientHeight < 40
        }}>
          <div className="column">
            {said.map((message, i) => <Message key={i} said={message} index={i} />)}
            {thinking && <p className="doing" role="status">{thinking}</p>}
          </div>
        </div>
      )}
      <Tries current={current} />
      {(projects > 0 || said.length > 0) && <Ask id="home" label="Message the orchestrator" hint={pointed ? 'What should happen with it?' : projects > 1 ? 'What should get done, and in which project?' : 'What should get done?'} near={current}
        submit={(text, files) => { follow.current = true; tell(text, files, current) }}>
        <GoesTo current={current ?? (projects === 1 ? data.get().projects[0].id : undefined)} />
      </Ask>}
    </div>
  )
}
