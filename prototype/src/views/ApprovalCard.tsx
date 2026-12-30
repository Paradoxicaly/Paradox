import { useLayoutEffect, useRef, type KeyboardEvent } from 'react'
import { useData } from '../client'
import { answer, pending } from '../client/turns'
import type { Item } from '../model'
import { Mark } from '../ui'

type ApprovalItem = Extract<Item, { kind: 'approval' }>

export function ApprovalCard({ session, item, agent = 'Codex' }: { session: string; item: ApprovalItem; agent?: string }) {
  const { approval } = item
  const active = useData(() => pending(session) === item)
  const card = useRef<HTMLElement>(null)
  const result = useRef<HTMLParagraphElement>(null)
  const held = useRef(false)
  // The request disappears with its buttons. The keyboard goes on to the line that says what you answered.
  useLayoutEffect(() => {
    if (!active && held.current) result.current?.focus({ preventScroll: true })
    held.current = false
  }, [active])
  if (!active) {
    const words = { allowed: 'You allowed', denied: 'You refused', expired: 'Request expired' }[item.answer ?? 'expired']
    return <p className="answered" ref={result} tabIndex={-1}><b>{words}</b><code>{approval.command}</code></p>
  }
  const reply = (allowed: boolean) => {
    held.current = !!card.current?.contains(document.activeElement)
    answer(session, approval, allowed)
  }
  const keys = (e: KeyboardEvent<HTMLElement>) => {
    if (e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.nativeEvent.isComposing) return
    const key = e.key.toLowerCase()
    if (key === 'escape') {
      e.preventDefault()
      if (e.target instanceof HTMLElement) e.target.blur()
    } else if (key === 'y' || key === 'n') {
      e.preventDefault()
      reply(key === 'y')
    }
  }
  return (
    <section ref={card} className="approval" data-focus tabIndex={0} aria-label={approval.title} aria-keyshortcuts="Y N" onKeyDown={keys}
      onFocus={e => e.currentTarget.scrollIntoView({ block: 'nearest' })}>
      <h3><Mark state="needs" />{approval.title}</h3>
      <pre className="approval-command">{approval.command}</pre>
      <dl>
        <div><dt>Runs in</dt><dd className="mono">{approval.where}</dd></div>
        <div><dt>{agent} says</dt><dd>{approval.why}</dd></div>
        <div><dt>If you allow it</dt><dd>{approval.effect}</dd></div>
      </dl>
      <div className="approval-actions">
        <button type="button" className="btn main" onClick={() => reply(true)}>Allow once<kbd>Y</kbd></button>
        <button type="button" className="btn" onClick={() => reply(false)}>Refuse<kbd>N</kbd></button>
      </div>
    </section>
  )
}
