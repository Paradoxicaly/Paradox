import { useRef, useState, type ReactNode } from 'react'
import { createSession, data, fill, outsideEdit, unplug, useData } from '../client'
import { cli } from '../client/cli'
import { send } from '../client/turns'
import type { AgentId } from '../model'
import { arrange, choosePreset, jumpTo, make, open, openBeside, ui, useUi } from '../state/ui'
import { settings } from '../state/settings'
import { Dialog } from '../ui'
import { ShieldOff } from 'lucide-react'
import { AddProject } from './AddProject'
import { shortcuts } from './keys'
import { keepWorking, requestQuit, stopAndQuit, working } from './quit'
import { Access, HelpPage, SettingsPage } from './Settings'
import { agentName } from './titles'

function close() {
  const { project, ...focus } = ui.get().focus
  ui.set({ dialog: null, focus })
}

type Finish = { finish: (run: () => void) => void }

function NewSession({ finish }: Finish) {
  const projects = useData(s => s.projects)
  const wanted = useUi(s => s.focus.project)
  const main = useUi(s => s.main)
  const current = main.kind === 'project' ? main.id : main.kind === 'session' ? data.get().sessions[main.id]?.project : undefined
  const [project, setProject] = useState(wanted ?? current ?? projects[0]?.id ?? '')
  const [agent, setAgent] = useState<AgentId>('codex')
  const [place, setPlace] = useState<'worktree' | 'checkout'>('worktree')
  const [text, setText] = useState('')
  const chosen = projects.find(p => p.id === project)
  const ready = text.trim().length > 0 && chosen?.trust === 'trusted' && !chosen.offline
  const directions = (event: React.KeyboardEvent) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return
    const group = (event.target as HTMLElement).closest('[role="radiogroup"]')
    const next = group?.querySelector<HTMLElement>('[aria-checked="false"]')
    if (!next) return
    event.preventDefault()
    next.click()
    next.focus()
  }
  const start = () => {
    if (!ready) return
    const title = (text.trim().split(/[.\n?!]/)[0] || text.trim()).slice(0, 58)
    finish(() => {
      const id = createSession({ project, title, agent, place })
      open({ kind: 'session', id })
      if (agent === 'codex') send(id, text)
      else cli(id).paste(text.trim())
    })
  }
  return (
    <form className="form" onKeyDown={directions} onSubmit={e => { e.preventDefault(); start() }}>
      <textarea className="field" rows={4} aria-label="What do you want to change?" placeholder="What do you want to change?" value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && e.metaKey && !e.nativeEvent.isComposing) { e.preventDefault(); start() } }} />
      <div className="form-grid">
        <label htmlFor="new-project">Project</label>
        <select id="new-project" className="field" value={project} onChange={e => setProject(e.target.value)}>{projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        <span id="new-agent">Agent</span>
        <div className="segments" role="radiogroup" aria-labelledby="new-agent">
          {(['codex', 'claude'] as const).map(a => <button type="button" key={a} role="radio" tabIndex={agent === a ? 0 : -1} aria-checked={agent === a} onClick={() => setAgent(a)}>{agentName(a)}</button>)}
        </div>
        <span id="new-place">Works in</span>
        <div className="segments" role="radiogroup" aria-labelledby="new-place">
          <button type="button" role="radio" tabIndex={place === 'worktree' ? 0 : -1} aria-checked={place === 'worktree'} onClick={() => setPlace('worktree')}>Its own copy</button>
          <button type="button" role="radio" tabIndex={place === 'checkout' ? 0 : -1} aria-checked={place === 'checkout'} onClick={() => setPlace('checkout')}>Your checkout</button>
        </div>
      </div>
      {chosen?.trust === 'unasked' ? (
        <p className="form-note">You have not decided whether agents may work in this folder. <button type="button" className="code-link" onClick={() => finish(() => open({ kind: 'project', id: project }))}>Look at what it contains</button></p>
      ) : chosen?.offline ? <p className="form-note">{chosen.offline}. A session can start when it is back.</p>
        : agent === 'claude' && <p className="form-note">Your text goes to Claude Code’s prompt. You press Return there.</p>}
      {ready && <Access icon={ShieldOff} where={place === 'worktree' ? 'in a copy' : 'in your own folder'} finish={finish} />}
      <div className="form-end">
        <button type="button" className="btn quiet" onClick={close}>Cancel</button>
        <button type="submit" className="btn main" disabled={!ready}>{agent === 'codex' ? 'Start' : 'Start and paste'}<kbd>⌘↩</kbd></button>
      </div>
    </form>
  )
}

function Keys() {
  return (
    <div className="keys" tabIndex={0}>
      {shortcuts.map(group => (
        <section key={group.title}>
          <h3>{group.title}</h3>
          <dl>{group.rows.map(([keys, what]) => <div key={what}><dt>{keys}</dt><dd>{what}</dd></div>)}</dl>
        </section>
      ))}
    </div>
  )
}

const tour: { what: string; how: ReactNode; go: () => void }[] = [
  {
    what: 'Run two projects at once', how: <>Send the message that is waiting for you. Both projects open as tabs, agents start by themselves, and one question lands in the inbox.</>,
    go: () => { data.set(s => ({ drafts: { ...s.drafts, home: 'In Ferrywell let people change the date of a ticket they paid for, and in Potting Shed show the harvest on the page.' } })); open({ kind: 'home' }) },
  },
  { what: 'Hand over a file', how: <>⌘U opens your files in the corner. Click one or drag it. <code>@</code> works too, and so does a drag from the Mac’s Finder or a pasted screenshot.</>, go: () => { open({ kind: 'home' }); setTimeout(() => ui.set({ tray: true }), 80) } },
  { what: 'Choose a look', how: <>The first screen after a download. Four rulers of history, or something plainer.</>, go: () => ui.set({ launch: true, tray: false }) },
  {
    what: 'Break the proof', how: <>In <code>holds.ts</code>, change <code>left &lt;= 0</code> to <code>left &lt; 0</code>. The line breaks where you typed. Run the check, undo with ⌘Z, run it again.</>,
    go: () => { open({ kind: 'session', id: 'expired-seats' }, { screen: true }); setTimeout(() => jumpTo('expired-seats', 'src/server/holds.ts', holdsLine()), 60) },
  },
  {
    what: 'Review without the mouse', how: <>J and K move between changes, C comments, E edits, S sends the comments. Codex then changes the code.</>,
    go: () => { open({ kind: 'session', id: 'expired-seats' }, { screen: true }); setTimeout(() => { openBeside({ kind: 'changes', session: 'expired-seats' }); document.querySelector<HTMLElement>('[data-review]')?.focus() }, 60) },
  },
  { what: 'Open Claude Code', how: <>When Claude Code asks for permission, use the arrows and Return in its terminal.</>, go: () => { open({ kind: 'session', id: 'midnight' }, { screen: true }) } },
  { what: 'Start the day in the Inbox', how: <>Answer Codex in place, then open finished work for review.</>, go: () => open({ kind: 'inbox' }) },
  { what: 'Watch four agents', how: <>Drag a tab to an edge, drag the dividers, fill the window with one pane. Does anything pull your eye that should not?</>, go: () => arrange('four') },
  { what: 'Repair a plan', how: <>One criterion lost its evidence. Find out why, and get it back.</>, go: () => { ui.set(s => ({ focus: { ...s.focus, 'seat-holds': 'c2' } })); open({ kind: 'plan', id: 'seat-holds' }) } },
  { what: 'Let Codex draft a plan', how: <>Write a goal in one or two sentences. It reads, asks one question and changes nothing.</>, go: () => { ui.set({ space: 'intelligence' }); make() } },
  { what: 'Write a note', how: <>Type <code>[[</code> to link. The link to the code is out of date, so compare it. ⌘E shows the Markdown.</>, go: () => open({ kind: 'note', id: 'seat-holds' }) },
  { what: 'Lose nothing', how: <>Another program changes the same note while you write.</>, go: () => { open({ kind: 'note', id: 'refund-rules' }); setTimeout(() => outsideEdit('refund-rules'), 1200) } },
  { what: 'Take a disk away', how: <>Potting Shed is on another disk. Read its sessions and write a draft without it. Choose this again to bring it back.</>, go: () => { unplug('potting-shed'); open({ kind: 'project', id: 'potting-shed' }) } },
  { what: 'Quit Paradox', how: <>See which sessions are working. Closing the window leaves them running. Choose whether to stop them when you quit.</>, go: requestQuit },
  { what: 'Compare the directions', how: <>⌥⌘\ switches between Instrument, Blend and Console on the screen you are on. ⇧⌘L switches light and dark.</>, go: () => { const next = { instrument: 'blend', blend: 'console', console: 'instrument' } as const; choosePreset(next[ui.get().preset]) } },
]

const holdsLine = () => {
  const file = data.get().files['expired-seats']?.find(f => f.path.endsWith('server/holds.ts'))
  return Math.max(1, (file?.after ?? '').split('\n').findIndex(l => l.includes('if (left')) + 1)
}

function Tour({ finish }: Finish) {
  return (
    <div className="tour">
      <p className="quiet">Everything here runs on invented data. Agents answer from a script, files are only in memory, and nothing leaves this window. Edits, checks, links and layouts really work.</p>
      <ul>
        {tour.map(t => (
          <li key={t.what}><button type="button" onClick={() => finish(() => {
            // The tasks need the invented projects.
            if (settings.get().examples) t.go()
            else { fill(true); setTimeout(t.go, 120) }
          })}><b>{t.what}</b><span>{t.how}</span></button></li>
        ))}
      </ul>
    </div>
  )
}

const cancelQuit = () => ui.set({ quitting: false })

function Quit() {
  const sessions = useData(s => s.sessions)
  const active = working(sessions)
  const projects = useData(s => s.projects)
  return (
    <div className="quit">
      <p>{active.length ? 'Keep these sessions working without the window, or stop them and quit. You can find running sessions in the menu bar.' : 'No sessions are working now.'}</p>
      {active.length > 0 && (
        <ul tabIndex={active.length > 3 ? 0 : -1} aria-label="Working sessions">
          {active.map(({ id, title, agent, project }) => (
            <li key={id}><b>{title}</b><span>{projects.find(p => p.id === project)?.name}, {agentName(agent)}</span></li>
          ))}
        </ul>
      )}
      <div className="form-end">
        <button type="button" className="btn quiet" onClick={cancelQuit}>Go back</button>
        <span className="grow" />
        <button type="button" className="btn" onClick={stopAndQuit}>{active.length ? 'Stop and quit' : 'Quit Paradox'}</button>
        {active.length > 0 && <button type="button" className="btn main" onClick={keepWorking}>Keep working</button>}
      </div>
    </div>
  )
}

export function Dialogs() {
  const dialog = useUi(s => s.dialog)
  const quitting = useUi(s => s.quitting)
  const notice = useUi(s => s.notice)
  const action = useRef<(() => void) | null>(null)
  const finish = (run: () => void) => {
    action.current = run
    close()
  }
  const afterClose = () => {
    const run = action.current
    action.current = null
    if (run) requestAnimationFrame(run)
  }
  return (
    <>
      <Dialog open={dialog === 'new'} close={close} afterClose={afterClose} title="New session"><NewSession finish={finish} /></Dialog>
      <Dialog open={dialog === 'project'} close={close} afterClose={afterClose} title="Add a project"><AddProject finish={finish} /></Dialog>
      <Dialog open={dialog === 'settings'} close={close} afterClose={afterClose} title="Settings"><SettingsPage finish={finish} /></Dialog>
      <Dialog open={dialog === 'help'} close={close} afterClose={afterClose} title="Help"><HelpPage finish={finish} /></Dialog>
      <Dialog open={dialog === 'keys'} close={close} title="Keyboard shortcuts" className="wide"><Keys /></Dialog>
      <Dialog open={dialog === 'tour'} close={close} afterClose={afterClose} title="What to try" className="wide"><Tour finish={finish} /></Dialog>
      <Dialog open={quitting} close={cancelQuit} title="Quit Paradox?" className="quit-dialog"><Quit /></Dialog>
      <div className="notice-area" role="status" aria-live="polite">
        {notice && (
          <div className="toast" key={notice.serial}>
            <span>{notice.text}</span>
            {notice.action && <button type="button" className="toast-act" onClick={() => { notice.action!.run(); ui.set({ notice: null }) }}>{notice.action.label}</button>}
          </div>
        )}
      </div>
    </>
  )
}
