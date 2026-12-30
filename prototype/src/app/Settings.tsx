import { BookOpen, CircleHelp, FlaskConical, Globe, LayoutGrid, SunMoon, Zap } from 'lucide-react'
import { useId, type KeyboardEvent, type ReactNode } from 'react'
import { fill } from '../client'
import { allowTerminals } from '../client/cli'
import { allowAll } from '../client/turns'
import { forget } from '../state/browser'
import { startGuide } from '../state/guide'
import { coin, rulerName, rulers } from '../state/rulers'
import { settings, useSettings, type Settings as All } from '../state/settings'
import { ui, useUi, type Theme } from '../state/ui'

type Icon = typeof Zap
const Tile = ({ icon: Icon }: { icon: Icon }) => <span className="tile"><Icon size={17} strokeWidth={1.7} /></span>

function Switch({ id, icon, name, children, change }: { id: keyof All; icon: Icon; name: string; children: ReactNode; change?: (on: boolean) => void }) {
  const on = useSettings(s => s[id])
  const label = useId()
  const text = useId()
  return (
    <div className="setting">
      <Tile icon={icon} />
      <div className="grow"><h3 id={label}>{name}</h3><p id={text}>{children}</p></div>
      <button type="button" role="switch" className="switch-box" aria-checked={on} aria-labelledby={label} aria-describedby={text}
        onClick={() => { if (change) change(!on); else settings.set({ [id]: !on }) }}><i /></button>
    </div>
  )
}

const themes: [Theme, string][] = [['light', 'Light'], ['dark', 'Dark'], ['system', 'Like the Mac']]

/** Arrow keys move inside a group of choices, as in every Mac window. */
export function chooseWithArrows(e: KeyboardEvent<HTMLElement>) {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
  if (!step) return
  e.preventDefault()
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')]
  const next = all[(all.indexOf(e.target as HTMLElement) + step + all.length) % all.length]
  next.click()
  next.focus()
}

/** Agents start with everything allowed. This is the one place that changes it. */
export function setFree(free: boolean) {
  settings.set({ free })
  if (free) { allowAll(); allowTerminals() }
}

export function SettingsPage({ finish }: { finish: (run: () => void) => void }) {
  const theme = useUi(s => s.theme)
  const ruler = useUi(s => s.ruler)
  const free = useSettings(s => s.free)
  const person = rulers.find(r => r.id === ruler)
  return (
    <div className="settings">
      <div className="choices">
        <Switch id="free" icon={Zap} name="Agents work without asking" change={setFree}>
          {free ? 'All permissions are open. Agents run programs and change files by themselves, also outside the project. Fast, but nothing stops a mistake.'
            : 'Agents ask before a risky step. The request waits in your inbox until you allow or refuse it.'}
        </Switch>
        <Switch id="more" icon={LayoutGrid} name="Show more tools">Search, plans, notes, sessions and code, for people who build software.</Switch>
      </div>
      <h4>How it looks</h4>
      <div className="choices">
        <div className="setting">
          <Tile icon={SunMoon} />
          <div className="grow"><h3 id="set-theme">Light or dark</h3></div>
          <div className="segments" role="radiogroup" aria-labelledby="set-theme" onKeyDown={chooseWithArrows}>
            {themes.map(([id, name]) => <button type="button" key={id} role="radio" aria-checked={theme === id} tabIndex={theme === id ? 0 : -1} onClick={() => ui.set({ theme: id })}>{name}</button>)}
          </div>
        </div>
        <div className="setting">
          {person ? <span className="tile coin" style={coin(person)} aria-hidden /> : <Tile icon={SunMoon} />}
          <div className="grow"><h3>Look</h3><p>{rulerName(ruler)}</p></div>
          <button type="button" className="btn" onClick={() => finish(() => ui.set({ launch: true, tray: false }))}>Change</button>
        </div>
      </div>
      <h4>More</h4>
      <div className="choices">
        <div className="setting">
          <Tile icon={CircleHelp} />
          <div className="grow"><h3>Help</h3><p>A short lesson and answers</p></div>
          <button type="button" className="btn" onClick={() => finish(() => ui.set({ dialog: 'help' }))}>Open help</button>
        </div>
        <div className="setting">
          <Tile icon={Globe} />
          <div className="grow"><h3>Browser</h3><p>Sites keep you signed in here, apart from your own browser. Agents never see it.</p></div>
          <button type="button" className="btn" onClick={() => finish(() => void forget())}>Forget all sites</button>
        </div>
        <Switch id="examples" icon={FlaskConical} name="Fill with invented work" change={on => finish(() => fill(on))}>Only in this prototype. Shows three projects with many agents and starts over.</Switch>
      </div>
    </div>
  )
}

const answers: { ask: string; say: ReactNode }[] = [
  { ask: 'What is an agent?', say: 'An AI that does a whole task by itself. It reads files, writes, runs programs and tells you when it is done. Paradox uses Codex from OpenAI and Claude Code from Anthropic.' },
  { ask: 'What do I write?', say: 'What should be different in the end, the way you would tell a person. “Put our opening hours on the page” is enough. The orchestrator splits the work and asks if something is missing.' },
  { ask: 'When do I have to do something?', say: 'When a number stands next to Inbox. There you answer questions, look at results and see what only you can do. Everything else goes on without you.' },
  { ask: 'What is the browser for?', say: 'To look at your page, or any other, beside your work. Press Point, click the part you mean, and say what should be different. You do not have to describe where it is.' },
  { ask: 'Can it break something?', say: 'Agents work on a copy, and a result comes into your project only when you press Keep it. You can undo that. But a copy is not a wall. While all permissions are open, an agent can also reach other files and programs on your Mac. If you do not want that, let agents ask first. The switch is in Settings.' },
  { ask: 'Is this real?', say: 'Not yet. This is a prototype. The agents follow a script, no AI is connected, and nothing on your Mac is read or changed. Only the browser is real. It opens the sites you ask for.' },
]

export function HelpPage({ finish }: { finish: (run: () => void) => void }) {
  return (
    <div className="settings">
      <div className="choices">
        <div className="setting">
          <Tile icon={BookOpen} />
          <div className="grow"><h3>Learn by doing</h3><p>Five short steps with a practice page</p></div>
          <button type="button" className="btn main" onClick={() => finish(startGuide)}>Show me how it works</button>
        </div>
      </div>
      <h4>Questions</h4>
      <div className="choices">{answers.map(({ ask, say }) => <details key={ask}><summary>{ask}</summary><p>{say}</p></details>)}</div>
      <div className="help-more">
        <button type="button" className="btn quiet" onClick={() => finish(() => ui.set({ dialog: 'settings' }))}>Settings</button>
        <button type="button" className="btn quiet" onClick={() => finish(() => ui.set({ dialog: 'keys' }))}>Keyboard shortcuts</button>
      </div>
    </div>
  )
}

/** What agents may do, wherever you start some. */
export function Access({ icon: Icon, where, note, finish }: { icon: Icon; where: string; note?: string; finish: (run: () => void) => void }) {
  const free = useSettings(s => s.free)
  return (
    <div className="access">
      <Icon size={16} strokeWidth={1.7} />
      <p>
        {free ? `Agents work ${where} without asking you first. They can also reach other files on your Mac.` : `Agents work ${where} and ask you before a risky step.`}{' '}
        <button type="button" className="text-link" onClick={() => finish(() => ui.set({ dialog: 'settings' }))}>Change this</button>
        {note && <><br />{note}</>}
      </p>
    </div>
  )
}
