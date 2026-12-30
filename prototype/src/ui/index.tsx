import { Dialog as BaseDialog } from '@base-ui/react/dialog'
import { Menu as BaseMenu } from '@base-ui/react/menu'
import { Popover as BasePopover } from '@base-ui/react/popover'
import { Tooltip } from '@base-ui/react/tooltip'
import { useRef, useState } from 'react'
import { X } from 'lucide-react'
import type { ButtonHTMLAttributes, ComponentType, ReactElement, ReactNode } from 'react'
import type { State } from '../model'

export type ProofState = 'applies' | 'stale' | 'failed' | 'none'

export const stateWords: Record<State, string> = {
  needs: 'Needs you',
  working: 'Working',
  finished: 'Finished',
  interrupted: 'Interrupted',
  failed: 'Failed',
  unknown: 'Outcome unknown',
  unreachable: 'Unreachable',
}

/** One mark for each state. None of them moves. A finished session has a dot until you look at it, and nothing after. */
export function Mark({ state, unread = true, label }: { state: State; unread?: boolean; label?: string }) {
  const shape = {
    needs: <><path d="M7 2.2v6" strokeWidth="2.1" /><circle cx="7" cy="11.4" r="1.25" fill="currentColor" stroke="none" /></>,
    working: <><circle cx="7" cy="7" r="4.6" strokeWidth="1.3" /><path d="M7 2.4a4.6 4.6 0 0 0 0 9.2z" fill="currentColor" stroke="none" /></>,
    finished: unread ? <circle cx="7" cy="7" r="3.2" fill="currentColor" stroke="none" /> : null,
    interrupted: <circle cx="7" cy="7" r="4.6" strokeWidth="1.4" strokeDasharray="4.2 3.03" />,
    failed: <path d="M3.4 3.4l7.2 7.2M10.6 3.4l-7.2 7.2" strokeWidth="1.8" />,
    unknown: <><path d="M4.7 5a2.4 2.4 0 1 1 3.6 2.1c-.8.5-1.3.9-1.3 1.8" strokeWidth="1.5" /><circle cx="7" cy="11.6" r="1" fill="currentColor" stroke="none" /></>,
    unreachable: <circle cx="7" cy="7" r="4.6" strokeWidth="1.1" />,
  }[state]
  const word = label ?? (state === 'finished' && unread ? 'Finished since you last looked' : stateWords[state])
  return (
    <svg className="mark" data-state={state} viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeLinecap="round" role="img" aria-label={word}>
      <title>{word}</title>
      {shape}
    </svg>
  )
}

const proofWords: Record<ProofState, string> = {
  applies: 'Proven on this version',
  stale: 'Out of date',
  failed: 'Failed on this version',
  none: 'Not checked',
}

/** The proof line, small. Solid and in color only while a check applies to what you see. */
export function Proof({ state, label }: { state: ProofState; label?: string }) {
  if (state === 'none') return null
  if (state === 'failed') {
    return (
      <svg className="proof" data-proof="failed" viewBox="0 0 12 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" role="img" aria-label={label ?? proofWords.failed}>
        <path d="M2.5 4.5l7 7M9.5 4.5l-7 7" />
      </svg>
    )
  }
  return <span className="proof" data-proof={state} role="img" aria-label={label ?? proofWords[state]} />
}

export function Tip({ text, keys, side = 'bottom', children }: { text: string; keys?: string; side?: 'top' | 'bottom' | 'left' | 'right'; children: ReactElement }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger render={children} delay={450} />
      <Tooltip.Portal>
        <Tooltip.Positioner side={side} sideOffset={6} style={{ zIndex: 60 }}>
          <Tooltip.Popup className="tip">
            {text}
            {keys && <span className="kbd">{keys}</span>}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

type IconType = ComponentType<{ size?: number; strokeWidth?: number }>

export function IconButton({ icon: Icon, label, keys, size = 15, tip = 'bottom', ...rest }: {
  icon: IconType; label: string; keys?: string; size?: number; tip?: 'top' | 'bottom' | 'left' | 'right'
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'>) {
  return (
    <Tip text={label} keys={keys} side={tip}>
      <button type="button" aria-label={label} {...rest} className={'icon' + (rest.className ? ' ' + rest.className : '')}>
        <Icon size={size} strokeWidth={1.7} />
      </button>
    </Tip>
  )
}

export interface MenuEntry {
  label: string
  icon?: IconType
  keys?: string
  /** Why it cannot be used right now. */
  blocked?: string
  checked?: boolean
  run: () => void
}

export function Menu({ trigger, items, label, align = 'end', side = 'bottom' }: {
  trigger: ReactElement; items: (MenuEntry | 'line' | { title: string })[]; label?: string; align?: 'start' | 'center' | 'end'; side?: 'top' | 'bottom'
}) {
  // A pointer press opens on the next frame. Esc can arrive before then.
  const dismissed = useRef(-1)
  return (
    <BaseMenu.Root modal={false} onOpenChange={(open, details) => {
      if (open && details.event.timeStamp <= dismissed.current) details.cancel()
    }}>
      <BaseMenu.Trigger render={trigger} aria-label={label} onKeyDown={e => {
        if (e.key === 'Escape') dismissed.current = e.timeStamp
      }} />
      <BaseMenu.Portal>
        <BaseMenu.Positioner align={align} side={side} sideOffset={5} style={{ zIndex: 50 }}>
          <BaseMenu.Popup className="menu">
            {items.map((item, i) => {
              if (item === 'line') return <div key={i} className="menu-sep" role="separator" />
              if ('title' in item) return <div key={i} className="menu-label">{item.title}</div>
              const Icon = item.icon
              return (
                <BaseMenu.Item key={i} className="menu-item" aria-label={item.checked ? item.label + ', selected' : item.label} disabled={!!item.blocked} onClick={item.run} title={item.blocked}>
                  {Icon && <Icon size={14} strokeWidth={1.7} />}
                  <span className="cut">{item.label}</span>
                  {item.blocked && <span className="kbd">{item.blocked}</span>}
                  {item.checked && <span className="kbd" aria-label="Selected">✓</span>}
                  {item.keys && <span className="kbd">{item.keys}</span>}
                </BaseMenu.Item>
              )
            })}
          </BaseMenu.Popup>
        </BaseMenu.Positioner>
      </BaseMenu.Portal>
    </BaseMenu.Root>
  )
}

export function Popover({ trigger, children, align = 'start', side = 'top', width }: { trigger: ReactElement; children: ReactNode; align?: 'start' | 'center' | 'end'; side?: 'top' | 'bottom'; width?: number }) {
  return (
    <BasePopover.Root>
      <BasePopover.Trigger render={trigger} />
      <BasePopover.Portal>
        <BasePopover.Positioner align={align} side={side} sideOffset={7} style={{ zIndex: 50 }}>
          <BasePopover.Popup className="popover" style={{ width }}>{children}</BasePopover.Popup>
        </BasePopover.Positioner>
      </BasePopover.Portal>
    </BasePopover.Root>
  )
}

interface DialogProps {
  open: boolean
  afterClose?: () => void
  close: () => void
  title: string
  hideTitle?: boolean
  className?: string
  children: ReactNode
}

function Popup({ close, title, hideTitle, className = '', children }: Omit<DialogProps, 'open'>) {
  const [from] = useState(() => document.activeElement as HTMLElement | null)
  const back = () => {
    if (from && from !== document.body && from.isConnected) return from
    return document.querySelector<HTMLElement>('.pane:not([inert] *) [role="tab"][aria-selected="true"], .empty-pane button') ?? true
  }
  return (
    <BaseDialog.Popup className={'dialog ' + className} finalFocus={back} style={{ zIndex: 41 }}>
      <BaseDialog.Title className={hideTitle ? 'sr' : 'dialog-title'}>{title}</BaseDialog.Title>
      {children}
      {!hideTitle && className !== 'quit-dialog' && (
        <button type="button" className="icon dialog-close" aria-label="Close" onClick={close}><X size={17} strokeWidth={1.7} /></button>
      )}
    </BaseDialog.Popup>
  )
}

export function Dialog({ open, afterClose, ...props }: DialogProps) {
  return (
    <BaseDialog.Root open={open} onOpenChangeComplete={next => { if (!next) afterClose?.() }} onOpenChange={next => { if (!next) props.close() }}>
      <BaseDialog.Portal>
        <BaseDialog.Backdrop className="scrim" style={{ zIndex: 40 }} />
        <Popup {...props} />
      </BaseDialog.Portal>
    </BaseDialog.Root>
  )
}

export function age(minutes: number): string {
  if (minutes < 1) return 'now'
  if (minutes < 60) return Math.round(minutes) + 'm'
  if (minutes < 60 * 24) return Math.round(minutes / 60) + 'h'
  if (minutes < 60 * 24 * 14) return Math.round(minutes / 60 / 24) + 'd'
  return Math.round(minutes / 60 / 24 / 7) + 'w'
}

export const plural = (n: number, one: string, many = one + 's') => n + ' ' + (n === 1 ? one : many)

export function clockTime(date = new Date()) {
  return date.toTimeString().slice(0, 5)
}
