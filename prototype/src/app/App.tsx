import { ChevronDown, Ellipsis, PanelLeft, X } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import { Group, Panel, Separator, Workspace, useTabListOverflow, type KeyboardMoveAnnouncementArgs, type TabNode, type TabRenderProps, type TabsetNode, type WorkspaceNode } from 'react-resizable-panels'
import { data } from '../client'
import { allowTerminals } from '../client/cli'
import { startBackground } from '../client/turns'
import { focusPane } from '../ui/focus'
import { load } from '../state/store'
import { settings, useSettings } from '../state/settings'
import {
  activatePane, arrange, closePane, goToPane, initialModel, isDark, layoutChanged, narrow, open, openInHome, pairWidth, projectView, resizeSidebar, selected, sidebarWidth,
  showSidebar, splitPane, tabsets, ui, useUi, workspace, type Preset, type View,
} from '../state/ui'
import { IconButton, Menu, type MenuEntry } from '../ui'
import { Changes, ChangesTools } from '../views/Changes'
import { Evidence } from '../views/Evidence'
import { Files, FilesTools } from '../views/Files'
import { Links } from '../views/Links'
import { History } from '../views/knowledge/Versions'
import { Inbox } from '../views/Inbox'
import { Board } from '../views/orchestra/Board'
import { Home } from '../views/orchestra/Home'
import { Team } from '../views/orchestra/Team'
import { Tray } from '../views/orchestra/Tray'
import { NotePage, NoteTools } from '../views/NotePage'
import { PlanPage, PlanTools } from '../views/PlanPage'
import { Preview } from '../views/Preview'
import { Browser } from '../views/Browser'
import { connectBrowser } from '../state/browser'
import { ProjectPage } from '../views/ProjectPage'
import { SessionPane, SessionTools } from '../views/SessionPane'
import { Shell, ShellTools } from '../views/Shell'
import { Dialogs } from './Dialogs'
import { Foot } from './Foot'
import { Guide } from './Guide'
import { stage } from '../client/orchestra'
import { listenToDrops } from '../state/files'
import { listenToKeys } from './keys'
import { Launch } from './Launch'
import { Palette } from './Palette'
import { connectWindow } from './quit'
import { rememberScroll } from './scroll'
import { Sidebar } from './Sidebar'
import { Study } from './Study'
import { Title, titleOf } from './titles'
import './app.css'

function Pane({ view }: { view: View }) {
  switch (view.kind) {
    case 'session': return <SessionPane key={view.id} id={view.id} />
    case 'changes': return <Changes key={view.session} session={view.session} />
    case 'files': return <Files key={view.session} session={view.session} path={view.path} line={view.line} />
    case 'shell': return <Shell key={view.session} session={view.session} />
    case 'preview': return <Preview key={view.session} session={view.session} />
    case 'plan': return <PlanPage key={view.id} id={view.id} />
    case 'proof': return <Evidence key={view.plan} plan={view.plan} />
    case 'note': return <NotePage key={view.id} id={view.id} />
    case 'links': return <Links key={view.note} id={view.note} />
    case 'history': return <History key={view.note} id={view.note} />
    case 'project': return <ProjectPage key={view.id} id={view.id} />
    case 'inbox': return <Inbox />
    case 'browser': return <Browser />
    case 'home': return <Home />
    case 'board': return <Board />
    case 'team': return <Team key={view.id} id={view.id} />
  }
}

function Tools({ view }: { view: View }) {
  switch (view.kind) {
    case 'session': return <SessionTools id={view.id} />
    case 'changes': return <ChangesTools session={view.session} />
    case 'files': return <FilesTools session={view.session} />
    case 'shell': return <ShellTools session={view.session} />
    case 'plan': return <PlanTools id={view.id} />
    case 'note': return <NoteTools id={view.id} />
    case 'team': return settings.get().more ? <button type="button" className="btn quiet" onClick={() => openInHome({ kind: 'project', id: view.id })}>Access</button> : null
    default: return null
  }
}

const content = (tab: TabNode<View>) => <Pane view={tab.data} />

const renderTab = (tab: TabNode<View>, props: TabRenderProps) => (
  <div {...props} className={'tab ' + (props.className ?? '')} data-kind={tab.data.kind}>
    <Title view={tab.data} />
    <button type="button" className="tab-close" aria-label={'Close ' + titleOf(tab.data)} tabIndex={-1} title="Close tab. Work continues." onClick={e => { e.stopPropagation(); workspace.current?.closeTab(tab.id) }}>
      <X size={12} strokeWidth={1.9} />
    </button>
  </div>
)

const separator = (orientation: string) => <Separator className={'divider ' + orientation} aria-label={orientation === 'horizontal' ? 'Resize panes left or right' : 'Resize panes up or down'} />

/** Panes keep running while you look at something else in the same place. */
const hidden = (tab: TabNode<View>) => (['home', 'team', 'session', 'shell', 'preview', 'browser', 'changes', 'files'].includes(tab.data.kind) ? 'keep-mounted' : 'unmount')

const classNames = { tabset: 'pane', header: 'pane-head', tabList: 'tabs', toolbar: 'tools', tabPanels: 'pane-body', dropIndicator: 'drop', dragPreview: 'drag-tab' }

function Toolbar({ tabset, preset }: { tabset: TabsetNode<View>; preset: Preset }) {
  const chosen = selected(tabset)
  const view = chosen?.data
  const others = tabset.tabs.length > 1
  const overflow = useTabListOverflow()
  const layout = useUi(s => s.layout)
  const single = useUi(s => s.single)
  const filled = useUi(s => s.filled)
  const more = useSettings(s => s.more)
  const panes = tabsets(layout?.root)
  useLayoutEffect(() => {
    if (!others) return
    const list = document.querySelector<HTMLElement>(`[data-tabset-id="${CSS.escape(tabset.id)}"] .tabs`)
    if (!list) return
    const reveal = () => {
      const tab = list.querySelector<HTMLElement>('[aria-selected="true"]')
      if (tab && !list.contains(document.activeElement)) tab.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    }
    reveal()
    const watch = new ResizeObserver(reveal)
    watch.observe(list)
    return () => watch.disconnect()
  }, [tabset.id, tabset.selectedId, others])
  const items: (MenuEntry | 'line' | { title: string })[] = [
    { label: 'Split right', keys: '⌘\\', run: () => splitPane('right') },
    { label: 'Split down', keys: '⇧⌘\\', run: () => splitPane('bottom') },
  ]
  if (panes.length > 1 && !single) items.push({
    label: filled ? 'Show all panes' : 'Fill the window', keys: '⇧⌘↩', run: () => arrange('focus'),
  })
  items.push('line', { title: 'Closing leaves work running' })
  if (others) items.push({ label: 'Close tab', keys: '⌘W', run: () => closePane() })
  items.push({ label: 'Close pane', keys: others ? undefined : '⌘W', run: () => closePane(true) })
  if (!chosen || !view) return null
  return (
    <>
      {others && (preset === 'instrument' || overflow.length > 0) && (
        <Menu
          align="start"
          trigger={<button type="button" className="icon switch" aria-label="Show all tabs"><ChevronDown size={14} strokeWidth={1.8} /></button>}
          items={tabset.tabs.map(t => ({ label: titleOf(t.data), checked: t.id === tabset.selectedId, run: () => workspace.current?.selectTab(t.id) }))}
        />
      )}
      <span className="grow" />
      <Tools key={chosen.id} view={view} />
      {(single || filled) && panes.length > 1 && (
        <Menu trigger={<button type="button" className="btn quiet pane-switch">Panes<ChevronDown size={12} /></button>}
          items={panes.map(p => ({
            label: titleOf(selected(p)!.data), checked: p.id === tabset.id, run: () => goToPane(p.id),
          }))} />
      )}
      {more && <Menu trigger={<button type="button" className="icon pane-menu" aria-label="Pane"><Ellipsis size={15} strokeWidth={1.8} /></button>} items={items} />}
    </>
  )
}

function Empty() {
  if (!settings.get().more) return (
    <div className="empty-pane">
      <h2>Nothing is open here</h2>
      <p>Your agents keep working.</p>
      <button type="button" className="btn main" data-focus onClick={() => open({ kind: 'home' })}>Back to the orchestrator</button>
    </div>
  )
  return (
    <div className="empty-pane">
      <h2>No open tabs</h2>
      <p>Closing a tab or window leaves agents running.</p>
      <button type="button" className="btn" data-focus onClick={() => ui.set({ palette: 'all' })}>Search or run<kbd>⌘K</kbd></button>
      <button type="button" className="btn quiet" onClick={() => arrange('pair')}>Open a pair</button>
    </div>
  )
}

function watchWidth(changed: () => void) {
  const unsubscribe = ui.subscribe(changed)
  window.addEventListener('resize', changed)
  return () => { unsubscribe(); window.removeEventListener('resize', changed) }
}

function minimum(node: WorkspaceNode<View>, axis: 'horizontal' | 'vertical'): number {
  if (node.type === 'tabset') return axis === 'horizontal' ? 284 : 172
  const sizes = node.children.map(child => minimum(child, axis))
  return node.orientation === axis ? sizes.reduce((a, b) => a + b + 1, -1) : Math.max(...sizes)
}

function announceMove({ type, tab, target, targetTabset, targetCount, targetIndex }: KeyboardMoveAnnouncementArgs<View>) {
  const title = titleOf(tab.data)
  let text = ''
  if (type === 'start') text = targetCount ? 'Move ' + title + '. Choose with arrows. Return moves it. Esc cancels.' : 'No other place for this tab.'
  if (type === 'target' && target) {
    const to = selected(targetTabset)
    const name = to ? titleOf(to.data) : 'window'
    const where = 'edge' in target ? target.edge : 'region' in target ? target.region : 'tab ' + (target.index + 1)
    text = name + ', ' + where + '. ' + (targetIndex + 1) + ' of ' + targetCount + '.'
  }
  const guide = document.querySelector<HTMLElement>('.move-guide')
  if (guide) guide.textContent = text
  return text || (type === 'drop' ? 'Moved ' : 'Cancelled moving ') + title
}

function Panes() {
  const preset = useUi(s => s.preset)
  const first = useMemo(initialModel, [])
  const layout = useUi(s => s.layout) ?? first
  const pane = useUi(s => s.pane)
  const filled = useUi(s => s.filled)
  const box = useRef<HTMLDivElement>(null)
  const toolbar = useCallback((tabset: TabsetNode<View>) => <Toolbar tabset={tabset} preset={preset} />, [preset])
  const width = minimum(layout.root, 'horizontal')
  const height = minimum(layout.root, 'vertical')
  useLayoutEffect(() => {
    const model = workspace.current!.getModel()
    layoutChanged(model, { reason: 'set-model', isUserInteraction: false })
    focusPane(ui.get().pane)
  }, [])
  useLayoutEffect(() => {
    const el = box.current!
    const handle = workspace.current!
    const fit = () => {
      const model = handle.getModel()
      const all = tabsets(model.root)
      const agent = ui.get().frame === 'session' && data.get().sessions[ui.get().lastSession]?.agent
      const single = all.length > 1 && (el.clientWidth < Math.max(width, pairWidth()) || el.clientHeight < height)
      if (single !== ui.get().single) ui.set({ single })
      const root = model.root
      if (!single && agent === 'claude' && root.type === 'split' && root.children.length === 2 &&
        !ui.get().talk && !load('manual.' + ui.get().preset, false)) {
        const [left, right] = root.children
        const terminal = 64000 / (el.clientWidth - 1)
        if (typeof left.size !== 'number' || Math.abs(left.size - terminal) > 0.05) {
          handle.resizeSplit(root.id, { [left.id]: terminal, [right.id]: 100 - terminal })
        }
      }
      const target = all.length > 1 && (single || filled) ? pane : undefined
      if (target === model.maximizedTabsetId) return
      const inside = el.contains(document.activeElement)
      if (target) handle.maximizeTabset(target)
      else handle.restoreTabset()
      if (inside) focusPane(pane)
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(el)
    return () => observer.disconnect()
  }, [width, height, filled, pane, layout])
  return (
    <div className="pane-box" ref={box} style={{ '--layout-width': width + 'px', '--layout-height': height + 'px' } as React.CSSProperties}>
      <Workspace<View>
        className="panes"
        workspaceRef={workspace}
        defaultModel={first}
        renderTabContent={content}
        renderTab={renderTab}
        renderTabsetToolbar={toolbar}
        renderSeparator={separator}
        renderEmptyTabset={Empty}
        renderDragPreview={t => titleOf(t.data)}
        getKeyboardMoveAnnouncement={announceMove}
        hiddenTabBehavior={hidden}
        lazyTabContent
        tabsetMinWidth="280px"
        tabsetMinHeight="124px"
        classNames={classNames}
        onModelChanged={layoutChanged}
        tabRemovalSelectionBehavior="recent"
      />
      <div className="move-guide" aria-hidden />
    </div>
  )
}

export function App() {
  const preset = useUi(s => s.preset)
  const theme = useUi(s => s.theme)
  const dark = useUi(isDark)
  const serif = useUi(s => s.serif)
  const ruler = useUi(s => s.ruler)
  const launch = useUi(s => s.launch)
  const tray = useUi(s => s.tray)
  const sidebar = useUi(s => s.sidebar && !s.talk?.hide)
  const study = useUi(s => s.study)
  const more = useSettings(s => s.more)
  const small = useSyncExternalStore(watchWidth, narrow)
  const overlay = useUi(s => s.overlay)
  const docked = sidebar && !small
  const sideWidth = sidebarWidth()

  useLayoutEffect(() => {
    const root = document.documentElement.dataset
    root.theme = dark ? 'dark' : 'light'
    root.look = preset === 'console' ? 'console' : 'instrument'
    root.density = preset === 'instrument' ? 'regular' : 'dense'
    root.preset = preset
    root.serif = serif
    if (ruler === 'plain') delete root.ruler
    else root.ruler = ruler
    if (window.paradox) root.window = 'mac'
    window.paradox?.look({ theme, dense: preset !== 'instrument', clear: preset !== 'console' && ruler === 'plain' })
  }, [preset, theme, dark, serif, ruler])
  useEffect(listenToKeys, [])
  useEffect(listenToDrops, [])
  useEffect(() => {
    stage.show = (id, front) => openInHome(projectView(id), { quietly: true, front })
    stage.inbox = () => openInHome({ kind: 'inbox' }, { quietly: true })
  }, [])
  useEffect(connectWindow, [])
  useEffect(connectBrowser, [])
  useEffect(rememberScroll, [])
  useEffect(() => { const timer = window.setTimeout(() => { startBackground(); if (settings.get().free) allowTerminals() }, 900); return () => clearTimeout(timer) }, [])
  useLayoutEffect(() => {
    if (!small && ui.get().overlay) showSidebar(true)
    if (!small) ui.set({ overlay: false })
  }, [small])
  useEffect(() => {
    const active = (event: Event) => {
      const target = event.target as HTMLElement
      const pane = target.closest?.<HTMLElement>('[data-tabset]')
      if (!pane || pane.closest('[inert]')) return
      // A hidden approval can ask for focus while the grid is mounting.
      if ((ui.get().single || ui.get().filled) && pane.dataset.tabsetId !== ui.get().pane) return
      activatePane(pane.dataset.tabsetId!)
    }
    document.addEventListener('pointerdown', active, true)
    document.addEventListener('focusin', active, true)
    return () => {
      document.removeEventListener('pointerdown', active, true)
      document.removeEventListener('focusin', active, true)
    }
  }, [])

  const work = (
    <main className="work">
      <Panes />
      <Foot />
      {tray && !docked && <Tray />}
    </main>
  )
  return (
    <div className="app" data-launch={launch || undefined} data-tools={more ? 'all' : 'few'} data-sidebar={docked ? 'open' : 'closed'}>
      {!docked && !overlay && !launch && (
        <div className="reveal"><IconButton icon={PanelLeft} label="Show sidebar" keys="⌃⌘S" onClick={() => showSidebar(true)} /></div>
      )}
      <Group orientation="horizontal" className="split" inert={overlay || launch}>
        {docked && (
          <>
            <Panel
              id="sidebar" className="sidebar-panel" defaultSize={sideWidth + 'px'} minSize="200px" maxSize="420px" groupResizeBehavior="preserve-pixel-size"
              onResize={size => resizeSidebar(size.inPixels)}
            >
              <Sidebar />
            </Panel>
            <Separator className="divider horizontal" aria-label="Resize the sidebar" />
          </>
        )}
        <Panel id="work" minSize={docked ? "320px" : undefined}>{work}</Panel>
      </Group>
      {/* Of all areas that move the window, the last one in the page wins. This one frees the button above again. */}
      {!docked && !overlay && <div className="reveal-area" aria-hidden="true" />}
      {overlay && small && (
        <>
          <div className="scrim side-scrim" onClick={() => showSidebar(false)} />
          <div className="sidebar-over" style={{ width: Math.max(268, sideWidth) }} role="dialog" aria-label="Browse" aria-modal="true"><Sidebar done={() => ui.set({ overlay: false })} /></div>
        </>
      )}
      {launch && <Launch />}
      {study && <Study />}
      <Guide />
      <Palette />
      <Dialogs />
    </div>
  )
}
