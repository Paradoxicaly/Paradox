import { BookOpen, CalendarDays, ChevronRight, CircleHelp, Crown, Diamond, FileText, Folder, FolderPlus, Globe, Inbox as InboxIcon, Paperclip, PanelLeft, Plus, Route, Search, Settings as SettingsIcon, SquareTerminal } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { standing, useData, worktreeOf } from '../client'
import { active, going, runState, undecided } from '../client/orchestra'
import { useSettings } from '../state/settings'
import type { Note, Plan, Project, Run, Session } from '../model'
import { coin, rulerName, rulers } from '../state/rulers'
import { make, open, openBeside, projectView, showSidebar, tabId, ui, useUi, type Space, type View } from '../state/ui'
import { age, IconButton, Mark, Proof, stateWords } from '../ui'
import { inboxCount } from '../views/Inbox'
import { countOf } from '../views/Changes'
import { useOpenFolders } from '../views/folders'
import { vault } from '../client/vault'
import { pathOf, tagsOf } from '../markdown/notes'
import { load, save, useSelect } from '../state/store'
import { find, FindNotes } from '../views/knowledge/Find'
import { toggleTray, Tray } from '../views/orchestra/Tray'
import { doneOf, RunMark, runWords } from '../views/orchestra/parts'
import { NewNote } from '../views/knowledge/NewNote'
import { showNote, today } from '../views/knowledge/navigation'

const spaces: { id: Space; name: string; icon: typeof Search; key: string }[] = [
  { id: 'workspace', name: 'Workspace', icon: SquareTerminal, key: '⌘1' },
  { id: 'intelligence', name: 'Intelligence', icon: Route, key: '⌘2' },
  { id: 'knowledge', name: 'Knowledge', icon: BookOpen, key: '⌘3' },
]

function rove(root: HTMLElement, row: HTMLElement) {
  root.querySelector<HTMLElement>('[data-row][tabindex="0"]')?.setAttribute('tabindex', '-1')
  row.tabIndex = 0
}

function useNavigation(space: Space) {
  const ref = useRef<HTMLElement>(null)
  const typed = useRef({ text: '', time: 0 })
  useLayoutEffect(() => {
    const root = ref.current!
    const update = () => {
      const rows = root.querySelectorAll<HTMLElement>('[data-row]')
      const chosen = root.querySelector<HTMLElement>('[aria-current]') ?? root.querySelector<HTMLElement>('.space[aria-pressed="true"]')
      const active = [...rows].find(r => r === document.activeElement) ?? chosen
      for (const row of rows) row.tabIndex = row === active ? 0 : -1
    }
    update()
    const observer = new MutationObserver(update)
    observer.observe(root, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [space])
  function arrows(e: KeyboardEvent<HTMLElement>) {
    if (e.metaKey || e.ctrlKey || e.altKey || e.nativeEvent.isComposing) return
    const rows = [...e.currentTarget.querySelectorAll<HTMLElement>('[data-row]')]
    const at = rows.indexOf(e.target as HTMLElement)
    if (at < 0) return
    const row = rows[at]
    const folder = row.closest('.group')?.querySelector<HTMLElement>('[aria-expanded]')
    let to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows.length - 1 }[e.key]
    if (e.key === 'ArrowLeft' && folder) {
      if (row === folder && folder.ariaExpanded === 'true') folder.click()
      else folder.focus()
      e.preventDefault()
      return
    }
    if (e.key === 'ArrowRight' && row.hasAttribute('aria-expanded')) {
      if (row.ariaExpanded === 'false') row.click()
      else rows[at + 1]?.focus()
      e.preventDefault()
      return
    }
    if (e.key.length === 1 && e.key !== ' ') {
      const now = performance.now()
      const letter = e.key.toLowerCase()
      const text = now - typed.current.time < 800 ? typed.current.text + letter : letter
      typed.current = { text, time: now }
      const order = rows.slice(at + 1).concat(rows.slice(0, at + 1))
      const match = order.find(r => (r.querySelector('.grow') ?? r).textContent?.trim().toLowerCase().startsWith(text))
      if (!match) return
      to = rows.indexOf(match)
    }
    if (to === undefined) return
    e.preventDefault()
    rows[Math.max(0, Math.min(rows.length - 1, to))]?.focus()
  }
  return { ref, onKeyDown: arrows, onFocus: (e: React.FocusEvent<HTMLElement>) => {
    if (e.target.matches('[data-row]')) rove(e.currentTarget, e.target)
  } }
}

function go(view: View, e: { metaKey: boolean; ctrlKey: boolean }, done?: () => void) {
  if (e.metaKey || e.ctrlKey) openBeside(view)
  else open(view)
  done?.()
}

function Row({ view, chosen, done, children, title, className = '' }: { view: View; chosen: boolean; done?: () => void; children: ReactNode; title?: string; className?: string }) {
  return (
    <button type="button" data-row className={'row ' + className} aria-current={chosen || undefined} title={title} onClick={e => go(view, e, done)}>
      {children}
    </button>
  )
}

function Numbers({ session }: { session: Session }) {
  const files = useData(s => s.files[worktreeOf(session.id)])
  const sum = useMemo(() => (files ?? []).slice(0, 1200).reduce((t, f) => { const c = countOf(f); return [t[0] + c.add, t[1] + c.del] }, [0, 0]), [files])
  if (!sum[0] && !sum[1]) return null
  const short = (n: number) => (n > 999 ? Math.round(n / 1000) + 'k' : n)
  return <span className="row-numbers"><span className="plus">+{short(sum[0])}</span><span className="minus">−{short(sum[1])}</span></span>
}

function SessionRow({ session, chosen, done, part }: { session: Session; chosen: boolean; done?: () => void; part?: boolean }) {
  const status = session.state === 'needs' || session.state === 'working'
  const quiet = session.state === 'finished' && !session.unread
  return (
    <Row view={{ kind: 'session', id: session.id }} chosen={chosen} done={done} title={session.title + ', ' + stateWords[session.state]} className={(status ? 'active-session' : '') + (part ? ' part' : '')}>
      <span className="row-mark">{!quiet && <Mark state={session.state} unread={session.unread} />}</span>
      <span className="cut grow">{session.title}</span>
      <span className="row-agent">{session.agent === 'codex' ? 'Codex' : 'Claude'}</span>
      <Numbers session={session} />
      {status ? <span className="row-state" data-state={session.state}>{stateWords[session.state]}</span> : (
        <span className="row-age">{quiet && <span className="sr">Finished, </span>}{age(session.ago)}</span>
      )}
    </Row>
  )
}

/** An order and the agents its lead started. They fold away when the work is done. */
function RunRows({ run, sessions, chosen, done }: { run: Run; sessions: Session[]; chosen: string; done?: () => void }) {
  const state = useData(s => runState(run, s))
  const count = useData(s => doneOf(run, s))
  const ready = useData(s => undecided(run, s))
  return (
    <>
      <Row view={{ kind: 'team', id: run.project }} chosen={false} done={done} title={run.goal + ', ' + (ready ? 'ready for you' : runWords[state])} className="run-row">
        <span className="row-mark"><RunMark run={run} /></span>
        <span className="cut grow">{run.goal}</span>
        {ready ? <span className="row-state" data-state="needs">Ready</span> : <span className="row-age">{active(run) ? count + ' of ' + run.jobs.length : runWords[state]}</span>}
      </Row>
      {active(run) && sessions.map(s => <SessionRow key={s.id} session={s} chosen={'session:' + s.id === chosen} done={done} part />)}
    </>
  )
}

const SHOWN = 9

function ProjectGroup({ project, sessions: every, chosen, done }: { project: Project; sessions: Session[]; chosen: string; done?: () => void }) {
  const runs = useData(s => s.runs)
  const runOrder = useData(s => s.runOrder)
  const mine = runOrder.map(id => runs[id]).filter(r => r.project === project.id)
  const sessions = every.filter(s => !s.run || !runs[s.run])
  const view = projectView(project.id)
  const [all, showAll] = useState(() => load('older.' + project.id, false))
  const [collapsed, collapse] = useState(() => load('fold.' + project.id, false))
  // What needs you or runs is never folded away.
  const visible = sessions.filter((s, i) => s.state === 'needs' || s.state === 'working' ||
    (!collapsed && (all || i < SHOWN || (s.state !== 'finished' && s.ago < 60 * 24) || 'session:' + s.id === chosen)))
  const rest = sessions.length - visible.length
  return (
    <section className="group">
      <header className="group-head">
        <button type="button" data-row className="fold" aria-label={(collapsed ? 'Expand ' : 'Collapse ') + project.name} aria-expanded={!collapsed}
          onClick={() => { save('fold.' + project.id, !collapsed); collapse(!collapsed) }}>
          <ChevronRight size={13} strokeWidth={1.8} className={collapsed ? '' : 'turned'} />
        </button>
        <button type="button" data-row className="group-name cut" aria-current={chosen === 'project:' + project.id || chosen === 'team:' + project.id || undefined} title={project.name + ', ' + project.path} onClick={e => go(view, e, done)}>{project.name}</button>
        {project.offline && <span className="group-note">{project.offline}</span>}
        <IconButton icon={Plus} label={'New session in ' + project.name} size={14} onClick={() => ui.set({ dialog: 'new', focus: { ...ui.get().focus, project: project.id } })} />
      </header>
      {mine.filter((r, i) => active(r) || r.unread || !i).map(run => <RunRows key={run.id} run={run} chosen={chosen} done={done} sessions={every.filter(s => s.run === run.id).reverse()} />)}
      {visible.map(s => <SessionRow key={s.id} session={s} chosen={'session:' + s.id === chosen} done={done} />)}
      {!collapsed && !sessions.length && !mine.length && <p className="group-empty">{project.trust === 'unasked' ? 'No sessions. You have not decided whether to trust it.' : 'No sessions yet.'}</p>}
      {!collapsed && (rest > 0 || all) && sessions.length > SHOWN && (
        <button type="button" data-row className="row more" onClick={() => { save('older.' + project.id, !all); showAll(!all) }}>{all ? 'Show fewer' : rest + ' older'}</button>
      )}
    </section>
  )
}

function Sessions({ chosen, done }: { chosen: string; done?: () => void }) {
  const projects = useData(s => s.projects)
  const order = useData(s => s.order)
  const sessions = useData(s => s.sessions)
  return (
    <>
      {projects.map(project => (
        <ProjectGroup key={project.id} project={project} chosen={chosen} done={done} sessions={order.map(id => sessions[id]).filter(s => s.project === project.id)} />
      ))}
    </>
  )
}

/** Only the projects and what is going on in them. */
function Projects({ chosen, done }: { chosen: string; done?: () => void }) {
  const s = useData(x => x)
  return (
    <section className="group">
      <header className="group-head"><span className="group-name">Projects</span></header>
      {s.projects.map(project => {
        const { runs, needs, working } = going(project.id, s)
        const view = projectView(project.id)
        return (
          <div key={project.id}>
            <Row view={view} chosen={chosen === tabId(view)} done={done} title={project.name}>
              <span className="row-mark"><Folder size={16} strokeWidth={1.7} /></span>
              <span className="cut grow">{project.name}</span>
              {needs > 0 ? <span className="row-state" data-state="needs">Needs you</span> : working > 0 && <span className="row-state">Working</span>}
            </Row>
            {runs.filter(r => active(r) || r.unread || undecided(r, s)).map(run => <RunRows key={run.id} run={run} chosen={chosen} done={done} sessions={[]} />)}
          </div>
        )
      })}
      <button type="button" data-row className="row add-project" onClick={() => { done?.(); ui.set({ dialog: 'project' }) }}>
        <span className="row-mark"><Plus size={16} strokeWidth={1.7} /></span><span className="grow">Add a project</span>
      </button>
    </section>
  )
}

const planStates: { state: Plan['state']; name: string }[] = [
  { state: 'progress', name: 'In progress' }, { state: 'draft', name: 'Drafts' }, { state: 'done', name: 'Done' },
]

function Plans({ chosen, done }: { chosen: string; done?: () => void }) {
  const all = useData(s => s)
  const { plans, planOrder: order } = all
  return (
    <>
      {planStates.map(({ state, name }) => {
        const list = order.map(id => plans[id]).filter(p => p.state === state)
        if (!list.length) return null
        return (
          <section className="group" key={state}>
            <header className="group-head"><span className="group-name">{name}</span></header>
            {list.map(plan => {
              const proofs = plan.criteria.map(c => standing(c, all).proof)
              const broken = proofs.includes('failed') ? 'failed' : proofs.includes('stale') ? 'stale' : 'none'
              return (
                <Row key={plan.id} view={{ kind: 'plan', id: plan.id }} chosen={chosen === 'plan:' + plan.id} done={done} title={plan.title}>
                  <span className="row-mark">{plan.question && plan.question.answer === undefined ? <Mark state="needs" label="Has a question for you" /> : <Proof state={broken} />}</span>
                  <span className="cut grow">{plan.title}</span>
                  <span className="row-age">{plan.state === 'progress' ? plan.tasks.filter(t => t.done).length + ' of ' + plan.tasks.length : ''}</span>
                </Row>
              )
            })}
          </section>
        )
      })}
    </>
  )
}

export { tagsOf }

function Notes({ chosen, done }: { chosen: string; done?: () => void }) {
  const notes = useData(s => s.notes)
  const order = useData(s => s.noteOrder)
  const tag = useUi(s => s.tag)
  const recent = useSelect(vault, s => s.recent)
  const [allTags, showAllTags] = useState(false)
  const [showRecent, setRecent] = useState(false)
  const [creating, create] = useState<{ folder: string; decision: boolean }>()
  const folders = useOpenFolders('notes', ['Ferrywell'])
  const all = useMemo(() => order.map(id => notes[id]).filter(Boolean), [order, notes])
  const current = chosen.startsWith('note:') ? notes[chosen.slice(5)] : undefined
  const folder = current?.folder ?? notes[recent[0]]?.folder ?? ''
  const [limits, setLimits] = useState<Record<string, number>>({})
  const { groups, tags } = useMemo(() => {
    const counts = new Map<string, number>()
    const groups = new Map<string, Note[]>()
    for (const note of all) {
      const tags = tagsOf(note)
      for (const t of tags) counts.set(t, (counts.get(t) ?? 0) + 1)
      if (tag && !tags.includes(tag)) continue
      if (!groups.has(note.folder)) groups.set(note.folder, [])
      groups.get(note.folder)!.push(note)
    }
    for (const list of groups.values()) list.sort((a, b) => a.title.localeCompare(b.title))
    return { groups: [...groups].sort(([a], [b]) => !a ? 1 : !b ? -1 : a.localeCompare(b)), tags: [...counts].sort((a, b) => b[1] - a[1]) }
  }, [all, tag])
  useEffect(() => {
    save('note.folder', folder)
    if (current?.folder) folders.show([current.folder])
  }, [folder, current?.id])
  const row = (note: Note, recent = false) => (
    <button type="button" data-row key={note.id} title={pathOf(note)} className={note.folder || recent ? 'row inside' : 'row'}
      aria-current={!recent && chosen === 'note:' + note.id || undefined}
      onClick={e => { showNote({ id: note.id }, e.metaKey || e.ctrlKey); done?.() }}>
      <span className="cut grow">{note.title}</span>
      <span className="row-age cut">{recent ? note.folder : age(note.ago)}</span>
    </button>
  )
  return (
    <>
      <div className="vault-actions">
        <button type="button" data-row className="row" onClick={() => find('Notes')}>
          <span className="row-mark"><Search size={14} /></span><span className="grow">Find notes</span><span className="kbd">⌘O</span>
        </button>
        <button type="button" data-row className="row" onClick={() => { today(); done?.() }}>
          <span className="row-mark"><CalendarDays size={14} /></span><span className="grow">Daily note</span>
        </button>
        <button type="button" data-row className="row" onClick={() => create({ folder, decision: true })}>
          <span className="row-mark"><FileText size={14} /></span>New decision
        </button>
        {!current && <FindNotes done={done} />}
        {creating && <NewNote {...creating} close={() => create(undefined)} done={done} />}
      </div>
      {!all.length && <div className="empty-vault">
        <b>No notes yet</b>
        <p className="quiet">Start a note or use the decision template. You can create a folder as you write.</p>
        <button className="btn" type="button" onClick={() => create({ folder: '', decision: false })}>Create a note</button>
      </div>}
      {!!all.length && <>
        <div className="group-head vault-head">
          <span className="group-name">{tag ? 'Filtered notes' : 'Folders'}</span>
          {tag && <button className="cut" type="button" data-row onClick={() => ui.set({ tag: '' })}>Clear #{tag}</button>}
          <IconButton icon={FolderPlus} size={14} label="New note in a folder" onClick={() => create({ folder: '', decision: false })} />
        </div>
        {tag && !groups.length && <p className="group-empty">No notes with this tag.</p>}
        {groups.map(([name, inside]) => {
          const shown = !name || !!tag || folders.has(name)
          const count = limits[name] ?? 80
          return (
            <section className="group vault-folder" key={name}>
              {!!name && <div className="vault-folder-head">
                <button type="button" data-row className="row folder grow" aria-expanded={shown} title={name} onClick={() => folders.toggle(name)}>
                  <span className="row-mark"><ChevronRight size={13} strokeWidth={1.8} className={shown ? 'turned' : ''} /></span>
                  <span className="cut grow">{name}</span>
                  {name === 'Ferrywell' && <Diamond size={11} strokeWidth={2} aria-label="Agents in Ferrywell may read this folder" />}
                  <span className="row-age">{inside.length}</span>
                </button>
                <IconButton icon={Plus} label={'New note in ' + name} size={14} onClick={() => create({ folder: name, decision: false })} />
              </div>}
              {shown && inside.slice(0, count).map(n => row(n))}
              {shown && inside.length > count && <>
                {current?.folder === name && inside.indexOf(current) >= count && row(current)}
                <button type="button" data-row className="row more" onClick={() => setLimits({ ...limits, [name]: count + 80 })}>
                  Show {Math.min(80, inside.length - count)} more
                </button>
              </>}
            </section>
          )
        })}
        {!tag && !!recent.length && <section className="group">
          <button type="button" data-row className="row folder" aria-expanded={showRecent} onClick={() => setRecent(!showRecent)}>
            <span className="row-mark"><ChevronRight size={13} className={showRecent ? 'turned' : ''} /></span>Recent notes
          </button>
          {showRecent && recent.filter(id => notes[id]).slice(0, 6).map(id => row(notes[id], true))}
        </section>}
        {!!tags.length && <section className="group tag-list" aria-label="Tags">
          {(allTags ? tags : tags.slice(0, 9)).map(([name, count]) => (
            <button type="button" key={name} data-row className="tag" aria-pressed={tag === name} onClick={() => ui.set({ tag: tag === name ? '' : name })}>
              <span className="cut">#{name}</span><span className="faint">{count}</span>
            </button>
          ))}
          {tags.length > 9 && <button type="button" data-row className="tag faint" onClick={() => showAllTags(!allTags)}>{allTags ? 'Fewer' : 'All tags'}</button>}
        </section>}
      </>}
    </>
  )
}

const making: Record<Space, string> = { workspace: 'New session', intelligence: 'New goal', knowledge: 'New note' }

export function Sidebar({ done }: { done?: () => void }) {
  const more = useSettings(s => s.more)
  const wanted = useUi(s => s.space)
  const space = more ? wanted : 'workspace'
  const projects = useData(s => s.projects.length)
  const main = useUi(s => s.main)
  const waiting = useData(inboxCount)
  const ruler = useUi(s => s.ruler)
  const tray = useUi(s => s.tray)
  const person = rulers.find(r => r.id === ruler)
  const empty = useUi(s => s.layout?.root.type === 'tabset' && !s.layout.root.tabs.length)
  const chosen = empty ? '' : tabId(main)
  const navigation = useNavigation(space)
  useLayoutEffect(() => {
    const row = navigation.ref.current?.querySelector('.sidebar-list [aria-current]')
    row?.scrollIntoView({ block: 'nearest' })
  }, [chosen, space])
  return (
    <nav {...navigation} className="sidebar" aria-label="Sidebar" data-region>
      <div className="sidebar-top">
        <span className="grow" />
        <IconButton icon={PanelLeft} label="Hide sidebar" keys="⌃⌘S" onClick={() => showSidebar(false)} />
      </div>
      <div className="sidebar-fixed">
        {more && <button type="button" data-row className="row search" onClick={() => { ui.set({ palette: 'all' }) }}>
          <span className="row-mark"><Search size={16} strokeWidth={1.7} /></span><span className="grow">Search or run</span><span className="kbd">⌘K</span>
        </button>}
        <button type="button" data-row className="row" aria-current={chosen === 'home' || chosen === 'board' || undefined} onClick={() => { open({ kind: 'home' }); done?.() }}>
          <span className="row-mark"><Crown size={16} strokeWidth={1.7} /></span><span className="grow">Orchestrator</span><span className="kbd">⌘0</span>
        </button>
        <button type="button" data-row className="row" aria-current={chosen === 'inbox' || undefined} onClick={() => { open({ kind: 'inbox' }); done?.() }}>
          <span className="row-mark"><InboxIcon size={16} strokeWidth={1.7} /></span><span className="grow">Inbox</span>
          {waiting > 0 && <span className="waiting" aria-label={waiting + ' need you'}>{waiting}</span>}
        </button>
        {(more || projects > 0) && <button type="button" data-row className="row" aria-current={chosen === 'browser' || undefined} onClick={() => { open({ kind: 'browser' }); done?.() }}>
          <span className="row-mark"><Globe size={16} strokeWidth={1.7} /></span><span className="grow">Browser</span><span className="kbd">⌘L</span>
        </button>}
        {more && <div className="spaces" role="group" aria-label="Spaces">
          {spaces.map(s => (
            <button type="button" key={s.id} data-row className="row space" aria-pressed={space === s.id} title={s.key} onClick={() => ui.set({ space: s.id })}>
              <span className="row-mark"><s.icon size={16} strokeWidth={1.7} /></span><span className="cut grow">{s.name}</span>
            </button>
          ))}
        </div>}
      </div>
      <div className="sidebar-list" data-space={space}>
        {!more ? <Projects chosen={chosen} done={done} /> : space === 'workspace' ? <Sessions chosen={chosen} done={done} /> : space === 'intelligence' ? <Plans chosen={chosen} done={done} /> : <Notes chosen={chosen} done={done} />}
      </div>
      {tray && !done && <Tray />}
      <div className="sidebar-foot">
        {(more || projects > 0) && <button type="button" className="row files-row" aria-expanded={tray} title="Your files, to click or drag into a message" onClick={() => { toggleTray(); done?.() }}>
          <span className="row-mark"><Paperclip size={16} strokeWidth={1.7} /></span><span className="grow">Files</span><span className="kbd">⌘U</span>
        </button>}
        <div className="sidebar-last">
        {more ? <button type="button" className="row" onClick={() => { make(); if (space !== 'workspace') done?.() }}>
          <span className="row-mark"><Plus size={16} strokeWidth={1.7} /></span><span className="cut grow">{making[space]}</span><span className="kbd">⌘N</span>
        </button> : <button type="button" className="row" onClick={() => { done?.(); ui.set({ dialog: 'help' }) }}>
          <span className="row-mark"><CircleHelp size={16} strokeWidth={1.7} /></span><span className="grow">Help</span>
        </button>}
        <IconButton icon={SettingsIcon} label="Settings" keys="⌘," tip="top" onClick={() => { done?.(); ui.set({ dialog: 'settings' }) }} />
        {person && <button type="button" className="icon look-coin" aria-label={'Change look, now ' + rulerName(ruler)} title={rulerName(ruler) + '. Change look.'} onClick={() => ui.set({ launch: true, tray: false, overlay: false })}><span className="coin" style={coin(person)} /></button>}
        </div>
      </div>
    </nav>
  )
}
