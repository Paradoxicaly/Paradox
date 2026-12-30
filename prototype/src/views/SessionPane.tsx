import { useCallback, useState } from 'react'
import { useData, worktreeOf } from '../client'
import { cli } from '../client/cli'
import { useDoing } from '../client/turns'
import { agentName, placeOf } from '../app/titles'
import { ui } from '../state/ui'
import { Popover, stateWords } from '../ui'
import { Conversation, Outcome } from './Conversation'
import { Term } from './Term'
import './terminal.css'

export function SessionPane({ id }: { id: string }) {
  const session = useData(s => s.sessions[id])
  const attach = useCallback<Parameters<typeof Term>[0]['attach']>(term => cli(id).attach(term), [id])
  const [opened, setOpened] = useState(() => session?.state === 'unknown' && !cli(id).ended)
  if (!session) return null
  if (session.agent === 'codex') return <Conversation session={session} />
  const unknown = session.state === 'unknown'
  return (
    <div className="term-frame">
      <Term label={'Claude Code, ' + session.title} attach={attach} focus={ui.get().frame === 'session' && session.state === 'needs'} />
      {unknown && !opened ? (
        <div className="term-end">
          <span>The terminal closed without a report. Review the changes before trying again. Nothing was resent.</span>
          <button type="button" className="btn" data-focus onClick={() => { cli(id).resume(); setOpened(true) }}>New prompt</button>
        </div>
      ) : <Outcome session={session} />}
    </div>
  )
}

/** The right end of the header: state, agent and place. The rest is one click away. */
export function SessionTools({ id }: { id: string }) {
  const session = useData(s => s.sessions[id])
  const project = useData(s => s.projects.find(p => p.id === session?.project))
  const files = useData(s => s.files[worktreeOf(id)])
  const doing = useDoing(id)
  if (!session || !project) return null
  const codex = session.agent === 'codex'
  const loud = session.state !== 'finished' && session.state !== 'working'
  const state = stateWords[session.state]
  return (
    <>
      {loud && <span className="state-word" data-state={session.state}>{state}</span>}
      {!codex && session.state === 'working' && <span className="state-word cut" title={doing}>{doing ?? 'Working'}</span>}
      <Popover side="bottom" align="end" width={340} trigger={
        <button type="button" className="btn quiet where" title={agentName(session.agent) + ', ' + project.name + ', ' + placeOf(session) + ', ' + state}>
          <span>{agentName(session.agent)}</span><span className="faint where-place cut">{project.name}, {placeOf(session)}</span>
        </button>
      }>
        <dl className="facts">
          <div><dt>Agent</dt><dd>{agentName(session.agent)}{session.model ? ', ' + session.model : ''}</dd></div>
          <div><dt>Status</dt><dd>{state}{session.state === 'needs' && !codex ? '. Answer in the terminal.' : ''}</dd></div>
          <div><dt>Example</dt><dd>A script plays the agent. Only the example files can change.</dd></div>
          <div><dt>Paid by</dt><dd>{codex ? 'Your ChatGPT plan' : 'Your Claude subscription'}</dd></div>
          <div><dt>Project</dt><dd>{project.name}</dd></div>
          <div><dt>Folder</dt><dd className="mono">{session.place === 'worktree' ? project.path + '-' + placeOf(session) : project.path}</dd></div>
          <div><dt>Branch</dt><dd className="mono">{session.branch}</dd></div>
          <div><dt>May do</dt><dd>{codex ? 'Edit files in this folder. It asks before it uses the network or leaves the folder.' : 'What Claude Code’s own permission mode allows. Paradox does not change it.'}</dd></div>
          <div><dt>Closing</dt><dd>Closing a tab, pane or window leaves work running.</dd></div>
          <div><dt>Changed</dt><dd>{files?.length ? files.length + (files.length === 1 ? ' file' : ' files') : 'Nothing yet'}</dd></div>
        </dl>
      </Popover>
    </>
  )
}
