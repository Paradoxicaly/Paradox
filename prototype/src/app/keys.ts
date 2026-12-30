import { focusIn, focusPane, paneElement, visible } from '../ui/focus'
import { settings } from '../state/settings'
import { toggleTray } from '../views/orchestra/Tray'
import { focusAddress } from '../views/Browser'
import { arrange, choosePreset, closePane, goToPane, isDark, make, open, showSidebar, splitPane, talkOrReview, toggleSidebar, toggleStudy, ui, type Preset, type Space } from '../state/ui'

/** The list in the shortcuts window. Keep it next to the code that listens. */
export const shortcuts: { title: string; rows: [keys: string, what: string][] }[] = [
  {
    title: 'Everywhere',
    rows: [
      ['⌘K', 'Find anything, run a command'], ['⌘P', 'Open a file'], ['⌘N', 'New session, goal or note'], ['⌘I', 'Inbox'],
      ['⌘0', 'Orchestrator, with all projects'], ['⌘U', 'Your files, to click or drag into a message'],
      ['⌘L', 'Browser, with the cursor in the address'],
      ['⌘1  ⌘2  ⌘3', 'Workspace, Intelligence, Knowledge'], ['⌃⌘S', 'Show or hide the sidebar'], ['F6  ⇧F6', 'Next or previous region'],
      ['⌘,', 'Settings'], ['⌘/', 'Keyboard shortcuts'], ['⌘Q', 'Quit Paradox'],
    ],
  },
  {
    title: 'Panes',
    rows: [
      ['⌘J', 'Room to talk, room to review'], ['⌘\\  ⇧⌘\\', 'Split right, split down'], ['⌥⌘ arrows', 'Go to the pane on that side'],
      ['⇧⌘↩', 'Fill the window with a pane'], ['⌘W', 'Close a tab. Work continues.'],
      ['⌃M', 'On a tab, choose a position with arrows. Return moves it. Esc cancels.'],
      ['Arrows', 'On a divider, resize the panes'], ['⇧⌘W', 'Close the window. Work continues.'],
    ],
  },
  {
    title: 'Changes',
    rows: [
      ['J  K', 'Next change, previous change'], ['N  P', 'Next file, previous file'], ['C', 'Comment on this line'],
      ['E', 'Edit this line'], ['R', 'Run the check'], ['S', 'Send the comments'], ['T', 'List of files'], ['Esc', 'Stop editing'],
    ],
  },
  {
    title: 'Writing',
    rows: [
      ['↩', 'Send'], ['⇧↩', 'New line'], ['Y  N', 'Allow or refuse a request that has focus'],
      ['[[', 'Link a note'], ['⌘E', 'Markdown source'], ['⌘B  ⌘I', 'Bold, italic in a note'], ['⌘↩', 'Follow the link at the cursor'],
    ],
  },
]

const presets: Preset[] = ['instrument', 'blend', 'console']

export const screens: { name: string; go: () => void }[] = [
  { name: 'Codex and its changes', go: () => open({ kind: 'session', id: 'expired-seats' }, { screen: true }) },
  { name: 'Claude Code and its changes', go: () => open({ kind: 'session', id: 'midnight' }, { screen: true }) },
  { name: 'Four agents', go: () => arrange('four') },
  { name: 'A plan', go: () => { ui.set(s => ({ focus: { ...s.focus, 'seat-holds': 'c2' } })); open({ kind: 'plan', id: 'seat-holds' }, { screen: true }) } },
  { name: 'A note', go: () => open({ kind: 'note', id: 'seat-holds' }, { screen: true }) },
  { name: 'The orchestrator', go: () => open({ kind: 'home' }, { screen: true }) },
  { name: 'First start', go: () => ui.set({ launch: true, tray: false }) },
]

function moveFocus(key: string) {
  const { pane, layout } = ui.get()
  const from = paneElement(pane)
  if (!from) return
  const panels = [...document.querySelectorAll<HTMLElement>('.panes [data-panel]')]
  const origin = layout?.maximizedTabsetId ? panels.find(p => p.id.endsWith(':' + pane)) : from
  if (!origin) return
  const a = origin.getBoundingClientRect()
  const horizontal = key === 'ArrowLeft' || key === 'ArrowRight'
  let best = ''
  let nearest = Infinity
  for (const other of document.querySelectorAll<HTMLElement>('[data-tabset]')) {
    if (other === from) continue
    const b = other.getBoundingClientRect()
    const gap = { ArrowLeft: a.left - b.right, ArrowRight: b.left - a.right, ArrowUp: a.top - b.bottom, ArrowDown: b.top - a.bottom }[key]
    if (gap === undefined || gap < -2) continue
    const overlap = horizontal ? Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) : Math.min(a.right, b.right) - Math.max(a.left, b.left)
    const offset = horizontal ? a.top + a.height / 2 - b.top - b.height / 2 : a.left + a.width / 2 - b.left - b.width / 2
    const distance = gap + Math.abs(offset) / 2 + (overlap <= 0 ? window.innerWidth + window.innerHeight : 0)
    if (distance < nearest) { nearest = distance; best = other.dataset.tabsetId! }
  }
  if (best) goToPane(best)
}

function nextRegion(back: boolean) {
  const regions = [...document.querySelectorAll<HTMLElement>('.sidebar, .reveal, [data-tabset], .foot, .tray, .guide, .launch, .study')].filter(visible)
  // The files lie inside the sidebar and are a region of their own.
  let at = regions.findLastIndex(r => r.contains(document.activeElement))
  if (at < 0 && back) at = 0
  focusIn(regions[(at + (back ? -1 : 1) + regions.length) % regions.length])
}

export const nextPreset = () => choosePreset(presets[(presets.indexOf(ui.get().preset) + 1) % presets.length])
export const flipTheme = () => ui.set(s => ({ theme: isDark(s) ? 'light' : 'dark' }))

const inText = (el: HTMLElement) => !!el.closest('input, textarea, [contenteditable="true"], .xterm')

function handle(e: KeyboardEvent): boolean {
  const target = e.target as HTMLElement
  const cmd = e.metaKey
  const { code, shiftKey: shift, altKey: alt, ctrlKey: ctrl } = e
  const digit = /^Digit(\d)$/.exec(code)?.[1]
  const spaces: Space[] = ['workspace', 'intelligence', 'knowledge']

  const state = ui.get()
  if (state.launch && !(cmd && alt)) return code === 'F6' ? (nextRegion(shift), true) : false
  if (e.isComposing || target.closest('.menu, .popover')) return false
  if (state.quitting || state.palette || state.dialog || target.closest('.dialog')) {
    if (state.palette && cmd && !alt && !ctrl && (code === 'KeyK' || code === 'KeyP')) {
      ui.set({ palette: code === 'KeyP' && !shift ? 'files' : 'all' })
      return true
    }
    return code === 'F6'
  }
  if (state.overlay && code === 'Tab') {
    const stops = [...document.querySelectorAll<HTMLElement>('.sidebar-over button:not([disabled], [tabindex="-1"])')].filter(visible)
    if (target === (shift ? stops[0] : stops.at(-1))) {
      const next = shift ? stops.at(-1) : stops[0]
      next?.focus()
      return true
    }
  }
  if (state.overlay && (code === 'Escape' || code === 'F6' || (cmd && alt && code.startsWith('Arrow')))) {
    showSidebar(false)
    return true
  }
  if (target.closest('.sidebar') && !target.closest('.tray') && code === 'Escape') { focusPane(state.pane); return true }
  if (cmd && alt && !ctrl) {
    if (digit && screens[+digit - 1]) { if (state.launch) ui.set({ launch: false }); screens[+digit - 1].go(); return true }
    if (digit === '0') { toggleStudy(); return true }
    if (code === 'Backslash') { nextPreset(); return true }
    if (code === 'ArrowRight' && target.closest('.sidebar, .reveal')) {
      const first = [...document.querySelectorAll<HTMLElement>('[data-tabset]')].find(visible)
      if (first) goToPane(first.dataset.tabsetId!)
      return true
    }
    if (code.startsWith('Arrow')) { moveFocus(code); return true }
    return false
  }
  if (digit === '0' && cmd && !alt && !shift && !ctrl) { open({ kind: 'home' }); return true }
  if (digit && spaces[+digit - 1] && settings.get().more && !alt && !shift && cmd && !ctrl) { showSidebar(true, spaces[+digit - 1]); return true }
  if (code === 'F6') { nextRegion(shift); return true }
  if (cmd && ctrl && code === 'KeyS') { toggleSidebar(); return true }
  if (!cmd || ctrl || alt) return false

  switch (code) {
    case 'KeyK': if (shift) return false; ui.set({ palette: 'all' }); return true
    case 'KeyP': ui.set({ palette: shift ? 'all' : 'files' }); return true
    case 'KeyN': make(); return true
    case 'KeyI': if (target.closest('.note')) return false; open({ kind: 'inbox' }); return true
    case 'KeyJ': talkOrReview(); return true
    case 'KeyU': if (shift) return false; toggleTray(); return true
    case 'KeyB': if (inText(target)) return false; toggleSidebar(); return true
    case 'KeyL': if (shift) flipTheme(); else { open({ kind: 'browser' }); focusAddress() } return true
    case 'KeyW': if (shift) return false; if (!e.repeat) closePane(); return true
    case 'Backslash': if (!e.repeat) splitPane(shift ? 'bottom' : 'right'); return true
    case 'Slash': ui.set({ dialog: shift ? 'help' : 'keys' }); return true
    case 'Comma': if (shift) return false; ui.set({ dialog: 'settings' }); return true
    case 'Enter': if (!shift) return false; arrange('focus'); return true
  }
  return false
}

export function listenToKeys() {
  const down = (e: KeyboardEvent) => {
    if (handle(e)) { e.preventDefault(); e.stopPropagation(); return }
    if (e.key.length !== 1 || e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return
    // After you answer a request, its result has the focus. Typing there starts a message too.
    if (e.target !== document.body && !(e.target as HTMLElement).matches('.answered, [role="tab"]')) return
    const state = ui.get()
    if (state.dialog || state.palette || state.overlay) return
    // A project without a message box of its own has the orchestrator beside it.
    const field = paneElement(state.pane)?.querySelector<HTMLElement>('.composer textarea') ??
      (state.frame === 'home' ? document.querySelector<HTMLElement>('[data-writes="home"]') : null)
    if (field && visible(field)) field.focus()
  }
  window.addEventListener('keydown', down, true)
  return () => window.removeEventListener('keydown', down, true)
}
