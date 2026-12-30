import { data, type Data } from '../client'
import { cli } from '../client/cli'
import { stop } from '../client/turns'
import { saveCreated } from '../state/restore'
import { open, tell, ui, type Theme } from '../state/ui'
import type { Pointed } from '../browser/point'
import type { WebState } from '../state/browser'

declare global {
  interface Window {
    paradox?: {
      look: (look: { theme: Theme; dense: boolean; clear: boolean }) => void
      working: (sessions: { id: string; title: string }[]) => void
      onQuit: (request: () => void) => () => void
      onSession: (show: (id: string) => void) => () => void
      showQuit: () => void
      hide: () => void
      quit: () => void
      /** The Mac's own window for choosing a folder. */
      pickFolder?: () => Promise<string | null>
      /** Where a file lies that you dropped on the window. */
      pathOf?: (file: File) => string
      /** Real web pages. They lie above this window in a view of their own and know nothing of it. */
      web?: {
        open: (url: string) => void
        place: (box: { x: number; y: number; width: number; height: number } | null) => void
        go: (where: 'back' | 'forward' | 'reload' | 'stop' | 'close' | 'focus' | 'outside') => void
        still: () => Promise<string | null>
        point: (on: boolean) => Promise<Pointed | null>
        forget: () => Promise<void>
        onState: (receive: (state: WebState | null) => void) => () => void
        onNote: (receive: (note: { download: string }) => void) => () => void
        onKey: (receive: (key: KeyboardEventInit) => void) => () => void
        onFocus: (receive: () => void) => () => void
      }
    }
  }
}

export const working = (sessions: Data['sessions']) => Object.values(sessions).filter(session => session.state === 'working')

function quit() {
  saveCreated()
  if (window.paradox) window.paradox.quit()
  else tell('Paradox would quit now. This browser tab stays open.')
}

export function requestQuit() {
  if (!working(data.get().sessions).length) { quit(); return }
  ui.set({ quitting: true })
  window.paradox?.showQuit()
}

export function keepWorking() {
  ui.set({ quitting: false })
  if (window.paradox) window.paradox.hide()
  else tell('The window would close. Agents would keep working in the menu bar.')
}

export function stopAndQuit() {
  for (const session of working(data.get().sessions)) {
    if (session.agent === 'claude') cli(session.id).dispose()
    stop(session.id)
  }
  ui.set({ quitting: false })
  quit()
}

export function connectWindow() {
  const host = window.paradox
  if (!host) return
  const offQuit = host.onQuit(requestQuit)
  const offSession = host.onSession(id => open({ kind: 'session', id }))
  let previous = ''
  let last: Data['sessions'] | undefined
  const report = () => {
    if (last === data.get().sessions) return
    last = data.get().sessions
    const sessions = working(last).map(({ id, title }) => ({ id, title }))
    const key = JSON.stringify(sessions)
    if (key === previous) return
    previous = key
    host.working(sessions)
  }
  report()
  const unsubscribe = data.subscribe(report)
  return () => { offQuit(); offSession(); unsubscribe() }
}
