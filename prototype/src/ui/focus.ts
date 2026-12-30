export const visible = (el: HTMLElement) => !el.closest('[inert], [hidden]') && !!el.getClientRects().length

export function paneElement(id: string) {
  return document.querySelector<HTMLElement>(`[data-tabset-id="${CSS.escape(id)}"]`)
}

// A terminal appears a moment after its pane. Until then the focus rests on the tab.
let expected: { root: Element; since: number } | null = null

/** True when the focus was meant for something in this place that did not exist yet. */
export function wasExpected(host: Element) {
  const yes = !!expected?.root.contains(host) && performance.now() - expected.since < 2000 && !!document.activeElement?.matches('[role="tab"]')
  expected = null
  return yes
}

/** Changes has its own review keys. Entering the editor would type those keys into the file. */
export function focusIn(root: Element | null | undefined) {
  expected = null
  if (!root) return
  const wanted = ['[data-review]', '.approval:not(:has([disabled]))', '[data-focus]', '.xterm-helper-textarea', '.cm-content',
    '[data-row][aria-current="true"]', '.study-set [aria-checked="true"]', '[role="tab"][aria-selected="true"]', '[data-row]', 'button:not(:disabled)']
  for (const selector of wanted) {
    const found = [...root.querySelectorAll<HTMLElement>(selector)].find(visible)
    if (found) {
      found.focus({ preventScroll: true })
      if (found.matches('[role="tab"]')) expected = { root, since: performance.now() }
      if (found.matches('[data-row], [role="tab"]')) found.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      return
    }
  }
  if (root instanceof HTMLElement) root.focus({ preventScroll: true })
}

let pending = 0
export function focusNext(place: () => void) {
  cancelAnimationFrame(pending)
  pending = requestAnimationFrame(place)
}

export function focusPane(id: string, tab = false) {
  focusNext(() => {
    const pane = paneElement(id)
    if (!pane || !visible(pane) || document.querySelector('.dialog:not([data-ending-style]), .sidebar-over')) return
    const title = tab && pane.querySelector<HTMLElement>('[aria-selected="true"][role="tab"]')
    if (title) title.focus()
    else focusIn(pane)
  })
}
