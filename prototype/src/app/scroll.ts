import { load, save } from '../state/store'
import { visible } from '../ui/focus'

function readers() {
  const boxes = new Map<string, HTMLElement>()
  const sidebar = document.querySelector<HTMLElement>('.sidebar-list')
  if (sidebar) boxes.set('sidebar:' + sidebar.dataset.space, sidebar)
  for (const pane of document.querySelectorAll<HTMLElement>('[data-tabset]')) {
    const tab = pane.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
    const pages = pane.querySelectorAll<HTMLElement>('.talk, .changes-scroll, .note, .plan, .inbox')
    const page = [...pages].find(visible)
    if (tab && page) boxes.set(pane.dataset.tabsetId + '/' + tab.dataset.tabId, page)
  }
  return boxes
}

/** The views keep their own scroll state while mounted. This covers a reload. */
export function rememberScroll() {
  const restore = load<Record<string, number>>('scroll', {})
  // Conversations follow the end on their first resize. Restore after that layout.
  const frame = requestAnimationFrame(() => {
    if (!Object.keys(restore).length) return
    const first = new ResizeObserver(() => {
      first.disconnect()
      for (const [key, page] of readers()) {
        if (restore[key] !== undefined) page.scrollTop = restore[key]
      }
    })
    first.observe(document.documentElement)
  })
  const store = () => {
    const positions: Record<string, number> = {}
    for (const [key, page] of readers()) {
      if (page.matches('.talk') && page.scrollHeight - page.clientHeight - page.scrollTop < 40) continue
      positions[key] = page.scrollTop
    }
    save('scroll', positions)
  }
  window.addEventListener('pagehide', store)
  return () => {
    cancelAnimationFrame(frame)
    window.removeEventListener('pagehide', store)
  }
}
