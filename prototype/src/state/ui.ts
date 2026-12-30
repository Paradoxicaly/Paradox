import type { WorkspaceChangedMeta, WorkspaceImperativeHandle, WorkspaceModel, WorkspaceModelInput, WorkspaceNode, TabNode, TabsetNodeInput, WorkspaceNodeInput } from 'react-resizable-panels'
import { addProject, createNote, createPlan, data, look, onReset } from '../client'
import { focusNext, focusPane } from '../ui/focus'
import { restore } from './restore'
import { view as visible } from '../client/turns'
import { stopRun } from '../client/orchestra'
import { settings } from './settings'
import { createStore, load, save, useSelect } from './store'

export type Preset = 'instrument' | 'console' | 'blend'
export type Theme = 'light' | 'dark' | 'system'
export type Serif = 'source' | 'newsreader' | 'literata' | 'system'
export type Ruler = 'alexander' | 'qin' | 'caesar' | 'genghis' | 'plain'
export type Space = 'workspace' | 'intelligence' | 'knowledge'

/** Everything a pane can hold. */
export type View =
  | { kind: 'session'; id: string }
  | { kind: 'changes'; session: string }
  | { kind: 'files'; session: string; path?: string; line?: number }
  | { kind: 'shell'; session: string }
  | { kind: 'preview'; session: string }
  | { kind: 'plan'; id: string }
  | { kind: 'proof'; plan: string }
  | { kind: 'note'; id: string }
  | { kind: 'links'; note: string }
  | { kind: 'history'; note: string }
  | { kind: 'inbox' }
  | { kind: 'project'; id: string }
  /** The conversation with the orchestrator, the overview, and one project's agents. */
  | { kind: 'home' }
  | { kind: 'board' }
  | { kind: 'team'; id: string }
  | { kind: 'browser' }

export type Frame = 'home' | 'session' | 'grid' | 'plan' | 'note' | 'alone'

export interface Ui {
  preset: Preset
  theme: Theme
  ruler: Ruler
  serif: Serif
  space: Space
  sidebar: boolean
  overlay: boolean
  pane: string
  layout: Model | null
  filled: boolean
  single: boolean
  talk: { width: number; hide: boolean } | null
  recent: string[]
  lastSession: string
  /** What the sidebar shows as chosen. */
  main: View
  frame: Frame
  palette: 'all' | 'files' | null
  dialog: 'keys' | 'new' | 'tour' | 'project' | 'settings' | 'help' | null
  quitting: boolean
  study: boolean
  /** The first screen, where you choose a look. */
  launch: boolean
  /** The small window with your files, in the corner. */
  tray: boolean
  big: boolean
  dark: boolean
  /** A place in a diff or a file that a link asked for. */
  jump: { session: string; path: string; line: number; serial: number } | null
  /** Selected criterion or task on a plan page. */
  focus: Record<string, string>
  /** Knowledge shows the Markdown source instead of live formatting. */
  source: boolean
  tag: string
  /** One short sentence that leaves by itself, with at most one thing to do. */
  notice: { text: string; action?: { label: string; run: () => void }; serial: number } | null
}

const prefersDark = matchMedia('(prefers-color-scheme: dark)')

type Location = Pick<Ui, 'space' | 'sidebar' | 'main' | 'frame' | 'pane' | 'filled' | 'focus' | 'big' | 'lastSession' | 'talk'>

const start: Location = {
  space: 'workspace', sidebar: true, main: { kind: 'home' }, frame: 'home',
  pane: 'main', filled: false, talk: null, focus: {}, big: false, lastSession: 'expired-seats',
}
const location = load<Location>('window', start)
restore(location.big)
if (!exists(location.main)) Object.assign(location, start)

export const ui = createStore<Ui>({
  ...location,
  preset: load<Preset>('preset', 'blend'),
  theme: load<Theme>('theme', 'system'),
  ruler: load<Ruler>('ruler', 'caesar'),
  launch: !load('chosen', false),
  tray: false,
  serif: load<Serif>('serif', 'source'),
  study: load('strip', false),
  recent: load<string[]>('recent', []),
  overlay: false,
  single: false,
  layout: null,
  palette: null,
  dialog: null,
  quitting: false,
  dark: prefersDark.matches,
  jump: null,
  source: false,
  tag: '',
  notice: null,
})
export const useUi = <V,>(pick: (state: Ui) => V) => useSelect(ui, pick)

prefersDark.addEventListener('change', e => ui.set({ dark: e.matches }))
let previous = ui.get()
ui.subscribe(() => {
  const next = ui.get()
  for (const key of ['preset', 'theme', 'ruler', 'serif', 'recent'] as const) {
    if (next[key] !== previous[key]) save(key, next[key])
  }
  if (next.study !== previous.study) save('strip', next.study)
  if ((Object.keys(start) as (keyof Location)[]).some(key => next[key] !== previous[key])) {
    const { space, sidebar, main, frame, pane, filled, focus, big, lastSession, talk } = next
    save('window', { space, sidebar, main, frame, pane, filled, focus, big, lastSession, talk })
  }
  previous = next
})

let sideWidth = load<number>('sidebar', 0)
export const sidebarWidth = () => sideWidth || { instrument: 248, blend: 276, console: 296 }[ui.get().preset]
export function resizeSidebar(pixels: number) {
  const width = Math.round(pixels)
  if (width < 200 || width === sideWidth) return
  sideWidth = width
  save('sidebar', width)
}

export const pairWidth = () => ui.get().frame === 'session' && data.get().sessions[ui.get().lastSession]?.agent === 'claude' ? 1040 : 840
export const narrow = () => window.innerWidth <= sidebarWidth() + pairWidth()

export function showSidebar(show: boolean, space = ui.get().space) {
  const talk = ui.get().talk
  ui.set(narrow() ? { overlay: show, space } : { sidebar: show, space, talk: talk && { ...talk, hide: false } })
  if (show) focusNext(() => {
    const nav = document.querySelector<HTMLElement>('.sidebar')
    const row = nav?.querySelector<HTMLElement>('[aria-current]') ?? nav?.querySelector<HTMLElement>('.space[aria-pressed="true"]')
    row?.focus()
  })
  else focusPane(ui.get().pane)
}

export function toggleSidebar() {
  const { sidebar, overlay, talk } = ui.get()
  showSidebar(!(narrow() ? overlay : sidebar && !talk?.hide))
}

export function toggleStudy() {
  const { study, pane } = ui.get()
  if (study && document.activeElement?.closest('.study')) focusPane(pane)
  ui.set({ study: !study })
}

let noticeTimer = 0
export function tell(text: string, action?: { label: string; run: () => void }) {
  clearTimeout(noticeTimer)
  ui.set({ notice: { text, action, serial: Date.now() } })
  noticeTimer = window.setTimeout(() => ui.set({ notice: null }), action ? 7000 : 4000)
}

export const isDark = (s: Ui) => s.theme === 'dark' || (s.theme === 'system' && s.dark)

// Layout ---------------------------------------------------------------------

type Handle = WorkspaceImperativeHandle<View>
type Model = WorkspaceModel<View>
type NodeInput = WorkspaceNodeInput<View>
type Tabs = TabsetNodeInput<View>

export const workspace: { current: Handle | null } = { current: null }

/** Followers keep one identity, so choosing another session changes what they show and not where they are. */
const followers = new Set(['changes', 'files', 'shell', 'preview', 'proof', 'links', 'history'])
export const isFollower = (view: View) => followers.has(view.kind)

export function tabId(view: View): string {
  if (isFollower(view)) return 'side:' + view.kind
  if (view.kind === 'inbox' || view.kind === 'home' || view.kind === 'board' || view.kind === 'browser') return view.kind
  return view.kind + ':' + (view as { id: string }).id
}
const tab = (view: View, id = tabId(view)): TabNode<View> => ({ id, title: '', data: view })

export const frameOf = (view: View): Frame =>
  view.kind === 'home' ? 'home' : view.kind === 'session' ? 'session' : view.kind === 'plan' ? 'plan' : view.kind === 'note' ? 'note' : 'alone'

function companions(view: View): View[] {
  if (view.kind === 'session') {
    return [{ kind: 'changes', session: view.id }, { kind: 'files', session: view.id }, { kind: 'shell', session: view.id }, { kind: 'preview', session: view.id }]
  }
  if (view.kind === 'plan') return [{ kind: 'proof', plan: view.id }]
  // Without a project there is nothing to show beside the orchestrator.
  if (view.kind === 'home') return data.get().projects.length ? [{ kind: 'board' }, { kind: 'inbox' }] : []
  if (view.kind === 'note') return [{ kind: 'links', note: view.id }, { kind: 'history', note: view.id }]
  return []
}

const set = (id: string, views: View[], extra: Partial<Tabs> = {}): Tabs => ({
  type: 'tabset', id, tabs: views.map(v => tab(v)), selectedId: views[0] && tabId(views[0]), ...extra,
})

function talkWidth(view: View, preset: Preset) {
  if (view.kind === 'session' && data.get().sessions[view.id]?.agent === 'claude') return '640px'
  return preset === 'console' ? 46 : 48
}

/** The arrangement a frame starts with, before you move anything. */
function first(frame: Frame, view: View, preset: Preset): WorkspaceModelInput<View> {
  const side = companions(view)
  const main = set('main', [view], { size: frame === 'home' ? '50%' : frame === 'note' ? '66%' : frame === 'plan' ? '58%' : talkWidth(view, preset) })
  if (!side.length) return { version: 1, root: { type: 'split', id: 'row', orientation: 'horizontal', children: [main] } as NodeInput }
  const right: NodeInput = frame === 'session' && preset === 'console'
    ? { type: 'split', id: 'stack', orientation: 'vertical', children: [set('side', side.slice(0, 2), { size: '62%' }), set('dock', side.slice(2), { size: '38%' })] } as NodeInput
    : set('side', side)
  return { version: 1, root: { type: 'split', id: 'row', orientation: 'horizontal', children: [main, right] } as NodeInput }
}

export function four(ids: string[]): WorkspaceModelInput<View> {
  const pane = (id: string, i: number) => set('pane-' + i, [{ kind: 'session', id }], { size: '50%' })
  return {
    version: 1,
    root: {
      type: 'split', id: 'row', orientation: 'horizontal',
      children: [
        { type: 'split', id: 'left', orientation: 'vertical', size: '50%', children: [pane(ids[0], 0), pane(ids[2], 2)] },
        { type: 'split', id: 'right', orientation: 'vertical', size: '50%', children: [pane(ids[1], 1), pane(ids[3], 3)] },
      ],
    } as NodeInput,
  }
}

const KEY = 'layout.4.'
const keyFor = (frame: Frame) => KEY + ui.get().preset + '.' + frame

export function tabsets(node?: WorkspaceNode<View>): Extract<WorkspaceNode<View>, { type: 'tabset' }>[] {
  if (!node) return []
  return node.type === 'tabset' ? [node] : node.children.flatMap(child => tabsets(child))
}

type Pane = ReturnType<typeof tabsets>[number]
export const selected = (pane?: Pane) => pane?.tabs.find(t => t.id === pane.selectedId)

function owner(view: View): View {
  if ('session' in view) return { kind: 'session', id: view.session }
  if ('note' in view) return { kind: 'note', id: view.note }
  if ('plan' in view) return { kind: 'plan', id: view.plan }
  return view
}

function exists(view: View) {
  const item = owner(view)
  const s = data.get()
  switch (item.kind) {
    case 'session': return !!s.sessions[item.id]
    case 'plan': return !!s.plans[item.id]
    case 'note': return !!s.notes[item.id]
    case 'team':
    case 'project': return s.projects.some(p => p.id === item.id)
    default: return ['inbox', 'home', 'board', 'browser'].includes(item.kind)
  }
}

function remembered(frame: Frame) {
  // Without a project the orchestrator stands alone, whatever was beside it before.
  if (frame === 'home' && !data.get().projects.length) return null
  const model = load<Model | null>(keyFor(frame), null)
  if (!model?.root || !tabsets(model.root).every(p => p.tabs.every(t => exists(t.data)))) return null
  return model
}

const fourAgents = () => {
  const { sessions, order } = data.get()
  const known = ['expired-seats', 'frost-alerts', 'fare-table', 'refund-window']
  return four(known.every(id => sessions[id]) ? known : order.slice(0, 4)) as Model
}

export function initialModel(): Model {
  const { main, frame, preset } = ui.get()
  return remembered(frame) ?? (frame === 'grid' ? fourAgents() : first(frame, frame === 'home' ? { kind: 'home' } : main, preset) as Model)
}

export function activePane(state = ui.get()) {
  const all = tabsets(state.layout?.root)
  return all.find(p => p.id === state.pane) ?? all[0]
}

export const activeView = (state: Ui) => selected(activePane(state))?.data
export function sessionInView(state = ui.get()): string | null {
  const view = activeView(state)
  const item = view && owner(view)
  return item?.kind === 'session' ? item.id : null
}

export function recordRecent(id: string) {
  const { recent } = ui.get()
  if (recent[0] !== id) ui.set({ recent: [id, ...recent.filter(key => key !== id)].slice(0, 30) })
}

/** Keep the last pane while a menu, the sidebar or the palette has the keyboard. */
export function activatePane(id: string) {
  const state = ui.get()
  const pane = tabsets(state.layout?.root).find(p => p.id === id)
  if (!pane) return
  const view = selected(pane)?.data
  const item = view && owner(view)
  if (item?.kind === 'session') look(item.id)
  if (id !== state.pane || item && tabId(item) !== tabId(state.main)) {
    ui.set({ pane: id, main: item ?? state.main, lastSession: item?.kind === 'session' ? item.id : state.lastSession })
  }
  if (view && !isFollower(view) && (id !== state.pane || tabId(view) !== tabId(state.main))) recordRecent(tabId(view))
}

export function goToPane(id: string, tab = false) {
  const handle = workspace.current
  if (!handle) return
  activatePane(id)
  if (handle.getModel().maximizedTabsetId && handle.getModel().maximizedTabsetId !== id) handle.maximizeTabset(id)
  focusPane(id, tab)
}

function follow(model: Model, view: View) {
  const root = model.root
  if (view.kind === 'session' && root.type === 'split' && root.children.length === 2 && !load('manual.' + ui.get().preset, false)) {
    const width = talkWidth(view, ui.get().preset)
    root.children[0].size = width
    root.children[1].size = typeof width === 'number' ? 100 - width : undefined
  }
  const side = new Map(companions(view).map(v => [tabId(v), v]))
  for (const pane of tabsets(model.root)) {
    for (const t of pane.tabs) {
      const next = side.get(t.id)
      if (next && tabId(owner(t.data)) !== tabId(view)) t.data = next
    }
  }
}

/** Only a pair follows its main tab. A moved tab belongs to a fixed grid. */
export function layoutChanged(model: Model, { reason, isUserInteraction }: WorkspaceChangedMeta) {
  const state = ui.get()
  const all = tabsets(model.root)
  const old = tabsets(state.layout?.root)
  const current = all.find(p => p.id === state.pane)
  const changed = all.find(p => p.selectedId && !old.find(o => o.id === p.id)?.tabs.some(t => t.id === p.selectedId))
  const moved = reason === 'move' && !!changed || reason === 'add' && all.length > old.length
  // The orchestrator keeps its arrangement when you put two projects side by side.
  const frame = moved && state.frame !== 'home' ? 'grid' : state.frame
  const fallback = all[Math.max(0, old.findIndex(p => p.id === state.pane) - 1)]
  const next = (moved && changed) || current || fallback || all[0]
  if (frame === 'session' && reason === 'resize' && isUserInteraction) save('manual.' + state.preset, true)
  const resized = reason === 'resize' && isUserInteraction
  ui.set({ frame, layout: model, pane: next.id, filled: state.filled && all.length > 1,
    talk: moved || resized || reason === 'close' ? null : state.talk })
  if (reason === 'resize' || reason === 'maximize' || reason === 'restore') {
    if (reason === 'resize') save(keyFor(frame), model)
    return
  }
  if (frame !== 'grid' && (reason === 'select' || reason === 'close' || reason === 'move')) {
    const view = selected(all.find(p => p.id === 'main'))?.data
    const before = selected(old.find(p => p.id === 'main'))
    if (view && frameOf(view) === frame && tabId(view) !== before?.id) {
      const copy = structuredClone(model)
      follow(copy, view)
      workspace.current?.setModel(copy)
      if (reason === 'close') focusPane(next.id, true)
      return
    }
  }
  save(keyFor(frame), model)
  activatePane(next.id)
  const chosen = selected(next)
  if (chosen && !isFollower(chosen.data)) recordRecent(chosen.id)
  if (moved || reason === 'close') goToPane(next.id, true)
}

const spaceOf: Partial<Record<View['kind'], Space>> = { home: 'workspace', board: 'workspace', browser: 'workspace', team: 'workspace', session: 'workspace', project: 'workspace', plan: 'intelligence', note: 'knowledge' }

function replaceLayout(model: Model, frame: Frame, pane: string, space: Space) {
  ui.set({ frame, pane, space, overlay: false, filled: false, talk: null })
  delete model.maximizedTabsetId
  workspace.current?.setModel(model)
  goToPane(pane)
}

function choose(pane: Pane, view: View, keep: boolean) {
  const id = tabId(view)
  if (!pane.tabs.some(t => t.id === id)) {
    const index = pane.tabs.findIndex(t => t.id === pane.selectedId)
    if (keep || index < 0) pane.tabs.push(tab(view))
    else pane.tabs[index] = tab(view)
  }
  pane.selectedId = id
}

export function open(view: View, options: { space?: boolean; screen?: boolean } = {}) {
  const handle = workspace.current
  if (!handle || !exists(view)) return
  if (view.kind === 'browser' && ui.get().frame === 'session') { openBeside(view); return }
  if (view.kind === 'team' || view.kind === 'board' || view.kind === 'browser' || view.kind === 'inbox' && ui.get().frame === 'home') { openInHome(view); return }
  const { preset, frame, space: current } = ui.get()
  const space = options.space === false ? current : spaceOf[view.kind] ?? current
  if (frame === 'grid' && view.kind === 'session' && !options.screen) {
    const model = structuredClone(handle.getModel())
    const all = tabsets(model.root)
    const home = all.find(p => p.tabs.some(t => t.id === tabId(view))) ?? all.find(p => p.id === ui.get().pane) ?? all[0]
    choose(home, view, preset === 'console')
    ui.set({ pane: home.id, space, overlay: false })
    handle.setModel(model)
    goToPane(home.id)
    return
  }

  const target = frameOf(view)
  const base = frame === target ? structuredClone(handle.getModel()) : remembered(target)
  const main = tabsets(base?.root).find(p => p.id === 'main')
  if (!base || !main || !main.tabs.length || options.screen && tabsets(base.root).length < 2) {
    replaceLayout(first(target, view, preset) as Model, target, 'main', space)
    return
  }
  const existing = tabsets(base.root).find(p => p.id !== 'main' && p.tabs.some(t => t.id === tabId(view)))
  if (existing) existing.tabs = existing.tabs.filter(t => t.id !== tabId(view))
  choose(main, view, preset === 'console')
  follow(base, view)
  if (options.screen) {
    const side = tabsets(base.root).find(p => p.id === 'side')
    const companion = companions(view)[0]
    if (side && companion) choose(side, companion, true)
  }
  replaceLayout(base, target, main.id, space)
}

/** A project opens as a tab beside the orchestrator. `quietly` leaves the keyboard where it is. */
export function openInHome(view: View, { quietly = false, front = true } = {}) {
  const handle = workspace.current
  if (!handle || !exists(view)) return
  const id = tabId(view)
  if (ui.get().frame === 'home') {
    const all = tabsets(handle.getModel().root)
    const home = all.find(p => p.tabs.some(t => t.id === id))
    const side = home ?? all.find(p => p.id === 'side') ?? all.find(p => p.id !== 'main')
    if (ui.get().overlay) ui.set({ overlay: false })
    if (!home && side) handle.addTab(tab(view), { tabsetId: side.id, select: front })
    else if (!home) {
      // The first project brings the place on the right with it.
      const model = first('home', { kind: 'home' }, ui.get().preset) as Model
      const right = tabsets(model.root).find(p => p.id === 'side')
      if (!right) handle.addTab(tab(view), { target: { region: 'right', tabsetId: all[0].id }, select: front })
      else {
        if (!right.tabs.some(t => t.id === id)) right.tabs.push(tab(view))
        if (front) right.selectedId = id
        handle.setModel(model)
      }
    } else if (front) handle.selectTab(id)
    const now = tabsets(handle.getModel().root).find(p => p.tabs.some(t => t.id === id))
    if (front && !quietly && now) goToPane(now.id)
    return
  }
  const before = remembered('home')
  const model = before && tabsets(before.root).length > 1 ? before : first('home', { kind: 'home' }, ui.get().preset) as Model
  const all = tabsets(model.root)
  const side = all.find(p => p.tabs.some(t => t.id === id)) ?? all.find(p => p.id === 'side') ?? all.at(-1)!
  if (!side.tabs.some(t => t.id === id)) side.tabs.push(tab(view))
  if (front) side.selectedId = id
  // You went somewhere else while the orchestrator was thinking. The project waits for you there.
  if (quietly) save(keyFor('home'), model)
  else replaceLayout(model, 'home', side.id, 'workspace')
}

/** Only Paradox forgets a project. The folder stays where it is. */
export function forgetProject(id: string) {
  const handle = workspace.current
  for (const run of data.get().runOrder) if (data.get().runs[run].project === id) stopRun(run)
  if (ui.get().frame !== 'home') open({ kind: 'home' })
  for (const pane of tabsets(handle?.getModel().root)) for (const t of pane.tabs) {
    if ((t.data.kind === 'team' || t.data.kind === 'project') && t.data.id === id) handle?.closeTab(t.id)
  }
  data.set(s => ({
    projects: s.projects.filter(p => p.id !== id), order: s.order.filter(x => s.sessions[x].project !== id),
    runOrder: s.runOrder.filter(x => s.runs[x].project !== id), todos: s.todos.filter(t => t.project !== id),
    runs: Object.fromEntries(Object.entries(s.runs).filter(([, run]) => run.project !== id)),
    base: Object.fromEntries(Object.entries(s.base).filter(([key]) => key !== id)),
  }))
  if (!data.get().projects.length) replaceLayout(first('home', { kind: 'home' }, ui.get().preset) as Model, 'home', 'main', 'workspace')
}

/** A new project opens at once, with the keyboard where you write. */
export function startProject(project: Parameters<typeof addProject>[0]) {
  addProject(project)
  openInHome({ kind: 'team', id: project.id }, { quietly: true })
  open({ kind: 'home' })
}

/** The project whose tab you see beside the orchestrator. */
export function projectInView(state = ui.get()): string | undefined {
  if (state.frame !== 'home') return undefined
  const views = tabsets(state.layout?.root).map(p => selected(p)?.data)
  const view = views.find(v => v?.kind === 'team' || v?.kind === 'project')
  return view && 'id' in view ? view.id : undefined
}

/** A folder you have not decided about shows the question first. */
export const projectView = (id: string): View =>
  ({ kind: data.get().projects.find(p => p.id === id)?.trust === 'trusted' ? 'team' : 'project', id })

/** A grid may have a Changes tab for more than one session. */
export function openBeside(view: View) {
  const handle = workspace.current
  if (!handle || !exists(view)) return
  const { pane, frame } = ui.get()
  if (ui.get().overlay) ui.set({ overlay: false })
  const all = tabsets(handle.getModel().root)
  const matches = (t: TabNode<View>) => tabId(t.data) === tabId(view) &&
    (frame !== 'grid' || tabId(owner(view)) === tabId(owner(t.data)))
  const existing = all.find(p => p.tabs.some(matches))
  if (existing) {
    const id = existing.tabs.find(matches)!.id
    if (isFollower(view)) handle.updateTab(id, { data: view })
    handle.selectTab(id)
    goToPane(existing.id)
    return
  }
  const side = frame === 'grid' ? all.find(p => p.id !== pane) : all.find(p => p.id === 'side')
  if (!selected(activePane()) && all.length === 1) {
    handle.addTab(tab(view), { tabsetId: pane, select: true })
    goToPane(pane)
    return
  }
  const id = frame === 'grid' && isFollower(view) ? tabId(view) + ':' + tabId(owner(view)) : tabId(view)
  if (side) handle.addTab(tab(view, id), { tabsetId: side.id, select: true })
  else handle.addTab(tab(view, id), { target: { region: 'right', tabsetId: pane }, select: true })
  const home = tabsets(handle.getModel().root).find(p => p.selectedId === id)
  if (home) goToPane(home.id)
}

export function make() {
  const { space } = ui.get()
  if (!settings.get().more) { open({ kind: 'home' }); return }
  if (space === 'workspace') ui.set({ dialog: data.get().projects.length ? 'new' : 'project' })
  else if (space === 'intelligence') open({ kind: 'plan', id: createPlan() })
  else open({ kind: 'note', id: createNote('Untitled', load('note.folder', 'Ferrywell')) })
}

export function jumpTo(session: string, path: string, line: number, where: 'changes' | 'files' = 'changes') {
  ui.set({ jump: { session, path, line, serial: Date.now() } })
  openBeside({ kind: where, session, ...(where === 'files' ? { path, line } : {}) } as View)
}

export function arrange(kind: 'pair' | 'four' | 'focus') {
  const handle = workspace.current
  if (!handle) return
  const { preset, pane, single, filled, lastSession } = ui.get()
  if (kind === 'focus') {
    if (single) { cyclePane(1); return }
    if (tabsets(handle.getModel().root).length < 2) return
    ui.set({ filled: !filled })
    if (filled) handle.restoreTabset()
    else handle.maximizeTabset(pane)
    focusPane(pane)
    return
  }
  if (data.get().order.length < (kind === 'four' ? 4 : 1)) { open({ kind: 'home' }); return }
  if (kind === 'four') {
    const saved = remembered('grid')
    const panes = tabsets(saved?.root)
    const model = saved && panes.length === 4 && panes.every(p => selected(p)?.data.kind === 'session') ? saved : fourAgents()
    replaceLayout(model, 'grid', tabsets(model.root)[0].id, 'workspace')
    return
  }
  const view: View = { kind: 'session', id: data.get().sessions[lastSession] ? lastSession : data.get().order[0] }
  replaceLayout(first('session', view, preset) as Model, 'session', 'main', 'workspace')
}

export function cyclePane(by: number) {
  const panes = tabsets(ui.get().layout?.root)
  const index = panes.findIndex(p => p.id === ui.get().pane)
  if (panes.length > 1) goToPane(panes[(index + by + panes.length) % panes.length].id)
}

export function talkOrReview() {
  const handle = workspace.current
  if (!handle) return
  const { frame, single, filled } = ui.get()
  if (single || filled) { cyclePane(1); return }
  const { root } = handle.getModel()
  if (frame === 'grid' || root.type !== 'split' || root.children.length !== 2) return
  const [left, right] = root.children
  const { talk, lastSession } = ui.get()
  const claude = frame === 'session' && data.get().sessions[lastSession]?.agent === 'claude'
  const container = document.querySelector<HTMLElement>('.pane-box')
  const firstPane = container?.querySelector<HTMLElement>('.pane')
  if (!container || !firstPane) return
  const width = firstPane.getBoundingClientRect().width / (container.clientWidth - 1) * 100
  ui.set({ talk: talk ? null : { width, hide: claude } })
  const next = talk?.width ?? (claude ? 50 : 36)
  handle.resizeSplit(root.id, { [left.id]: next, [right.id]: 100 - next })
}

export function splitPane(region: 'right' | 'bottom') {
  const handle = workspace.current
  const active = activePane()
  const chosen = selected(active)
  if (!handle || !chosen) return
  if (ui.get().filled) arrange('focus')
  const target = { region, tabsetId: active.id }
  if (active.tabs.length > 1) { handle.moveTab(chosen.id, target); return }
  const shown = new Set(tabsets(handle.getModel().root).flatMap(t => t.tabs.map(x => x.id)))
  const next = data.get().order.find(id => !shown.has('session:' + id))
  if (next) handle.addTab(tab({ kind: 'session', id: next }), { target, select: true })
  else tell('All sessions are open. Move a tab to split this pane.')
}

export function closePane(whole = false) {
  const active = activePane()
  if (!active?.selectedId) return
  if (whole) workspace.current?.closeTabset(active.id)
  else workspace.current?.closeTab(active.selectedId)
}

export function resetLayouts() {
  for (const project of data.get().projects) {
    save('fold.' + project.id, false)
    save('older.' + project.id, false)
  }
  for (const preset of ['instrument', 'console', 'blend']) {
    save('manual.' + preset, false)
    for (const frame of ['home', 'session', 'grid', 'plan', 'note', 'alone']) save(KEY + preset + '.' + frame, null)
  }
}

export function choosePreset(preset: Preset) {
  const state = ui.get()
  if (preset === state.preset) return
  const { frame, layout, pane, main } = state
  ui.set({ preset })
  if (!layout) return
  if (frame === 'grid') {
    workspace.current?.setModel(layout)
    goToPane(pane)
    return
  }
  const primary = selected(tabsets(layout.root).find(p => p.id === 'main'))?.data ?? main
  const model = remembered(frame) ?? first(frame, primary, preset) as Model
  const all = tabsets(model.root)
  const home = all.find(p => p.id === 'main')
  if (!home) { replaceLayout(first(frame, primary, preset) as Model, frame, 'main', state.space); return }
  choose(home, primary, preset === 'console')
  follow(model, primary)
  const current = selected(activePane(state))
  const target = all.find(p => p.tabs.some(t => t.id === current?.id))
  if (target && current) target.selectedId = current.id
  replaceLayout(model, frame, target?.id ?? home.id, state.space)
}

visible.shows = id => {
  const model = ui.get().layout
  return !!model && !document.hidden && tabsets(model.root).some(p =>
    (!model.maximizedTabsetId || p.id === model.maximizedTabsetId) && p.selectedId === 'session:' + id)
}

onReset(() => {
  resetLayouts()
  ui.set({ ...start, jump: null, overlay: false, recent: [], notice: null, tag: '', source: false })
  workspace.current?.setModel(initialModel())
  focusPane('main')
})
