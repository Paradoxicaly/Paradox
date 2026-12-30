import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { data, useData } from '../client'
import { active, answerRun, asking, decide, undecided } from '../client/orchestra'
import { lesson, PRACTICE, practiceFiles } from '../mock/practice'
import type { Run } from '../model'
import { addChip, useChips } from '../state/files'
import { endGuide, guide, order, useGuide, write, type Step } from '../state/guide'
import { settings, useSettings } from '../state/settings'
import { open, openInHome, ui, useUi } from '../state/ui'
import { visible } from '../ui/focus'
import './guide.css'

type Side = 'top' | 'right' | 'bottom' | 'left'
interface Card {
  title: string
  text: ReactNode
  /** The first of these that you can see gets the frame. */
  at?: string[]
  /** The card stands beside this one instead, so that it covers nothing you need. */
  beside?: string
  sides: Side[]
  /** Does the step for you, or goes on. */
  main?: { name: string; run: () => void }
  other?: { name: string; run: () => void }
  /** Brings the place into view when you went somewhere else. */
  show: () => void
}

const GAP = 14
const EDGE = 10
const home = () => open({ kind: 'home' })
const project = () => openInHome({ kind: 'team', id: PRACTICE })
const inbox = () => openInHome({ kind: 'inbox' })
const go = (step: Step) => guide.set({ step })
const send = () => { document.querySelector<HTMLButtonElement>('.home .send')?.click(); ui.set({ tray: false }) }

function cardOf(step: Step, run: Run | undefined, picture: boolean, tray: boolean, free: boolean): Card {
  if (run && (step === 'watch' || step === 'answer' || step === 'decide') && (run.stopped || run.result && run.kept === undefined && !undecided(run, data.get()))) return {
    title: run.stopped ? 'You stopped it' : 'Nothing has changed',
    text: run.stopped ? 'That is fine. You can stop work at any time, and your page stays as it was.' : 'This practice only knows a few things, and that was not one of them. Ask for the opening hours instead.',
    at: ['.home .composer-box'], sides: ['top'], show: home,
    main: { name: 'Try again', run: () => { home(); write(lesson); go('picture') } },
  }
  switch (step) {
    case 'write': return {
      title: 'Say what you want',
      text: 'This is the page of a small bakery. It is only for practice. The opening hours are missing. Ask for them here, the way you would ask a person.',
      at: ['.home .composer-box'], sides: ['top'], show: home,
      main: { name: 'Write it for me', run: () => { write(lesson); go('picture') } },
    }
    case 'picture': return picture ? {
      title: 'Now send it',
      text: 'The picture goes along with your message. Press the arrow, or Return.',
      at: ['.home .send'], beside: '.home .composer-box', sides: ['top'], show: home,
      main: { name: 'Send it for me', run: send },
    } : {
      title: 'Add a picture',
      text: tray ? 'Click the picture of the bread. It goes to your message.' : 'Agents can use your files too. Open Files and click the picture of the bread.',
      at: ['.tray-row[title$="our-bread.jpg"]', '.sidebar-foot .files-row', '.tray-button', '.home .composer-box'], sides: ['right', 'top'], show: home,
      main: { name: 'Add it for me', run: () => { const { ago: _, ...file } = practiceFiles[0]; addChip('home', file) } },
      other: { name: 'No picture', run: send },
    }
    case 'watch': return {
      title: 'Agents do the work',
      text: <>Your wish was split into parts. Each part goes to an agent, an AI that works by itself. It works on a copy, and your page stays as it is until you say so.{free && ' It does not ask for permission at every step. You can change that in Settings.'}</>,
      at: ['.team .jobs'], sides: ['left', 'bottom', 'top'], show: project,
      main: { name: 'Next', run: () => { if (run?.jobs.some(j => j.asks) && run.question?.answer === undefined) { inbox(); go('answer') } else go('decide') } },
    }
    case 'answer': return run && asking(run) ? {
      title: 'Only you know this',
      text: 'Nothing on the page says when the bakery is open, so the agent asks. Everything that needs you waits here in the inbox. Choose an answer.',
      at: [`[data-entry="${run.id}"]`], sides: ['left', 'bottom', 'top'], show: inbox,
      main: { name: 'Choose for me', run: () => answerRun(run.id, 1) },
    } : {
      title: 'A question is coming',
      text: 'The first agent is still reading the page. Its question appears here in a moment.',
      at: ['.inbox-head'], sides: ['bottom', 'left'], show: inbox,
    }
    case 'decide': return run?.result ? {
      title: 'You decide what stays',
      text: 'Compare Before and After. Press Keep it, and the change goes into the project. You can undo it afterwards.',
      at: ['.team .result'], sides: ['left', 'bottom', 'top'], show: project,
      main: { name: 'Keep it for me', run: () => { decide(run.id, true) } },
    } : {
      title: 'Almost done',
      text: 'The agents finish the page and check it. This takes a few seconds, and you could do something else meanwhile.',
      at: ['.team .jobs'], sides: ['left', 'bottom', 'top'], show: project,
    }
    case 'end': return {
      title: 'That is all',
      text: 'You ask, agents work, you decide. Practice more with the bakery, or start with something of your own.',
      beside: '.home .composer-box', sides: ['top'], show: home,
      main: { name: 'Add my own project', run: () => { endGuide(); ui.set({ dialog: 'project' }) } },
      other: { name: 'Practice more', run: endGuide },
    }
  }
}

/** Only the part you can see: what lies under the message box gets no frame. */
function see(selector?: string) {
  const el = selector && [...document.querySelectorAll<HTMLElement>(selector)].find(visible)
  if (!el) return undefined
  const rect = el.getBoundingClientRect()
  const box = el.closest('.talk, .inbox, .tray-list')?.getBoundingClientRect()
  if (!box) return rect
  const top = Math.max(rect.top, box.top)
  const bottom = Math.min(rect.bottom, box.bottom - 5)
  return bottom - top > 12 ? new DOMRect(rect.left, top, rect.width, bottom - top) : undefined
}

function place(rect: DOMRect, sides: Side[], w: number, h: number, buttons: DOMRect[]) {
  const right = window.innerWidth - EDGE - w
  const bottom = window.innerHeight - EDGE - h
  const x = Math.max(EDGE, Math.min(right, rect.left))
  const y = Math.max(EDGE, Math.min(bottom, rect.top))
  for (const side of sides) {
    if (side === 'top' && rect.top - GAP - h >= EDGE) return { x, y: rect.top - GAP - h }
    if (side === 'bottom' && rect.bottom + GAP <= bottom) return { x, y: rect.bottom + GAP }
    if (side === 'left' && rect.left - GAP - w >= EDGE) return { x: rect.left - GAP - w, y }
    if (side === 'right' && rect.right + GAP <= right) return { x: rect.right + GAP, y }
  }
  // No side is free. It then lies where it hides the fewest things to press.
  const hidden = ({ x, y }: { x: number; y: number }) => buttons.filter(b => b.width && b.left < x + w && b.right > x && b.top < y + h && b.bottom > y).length
  return [54, EDGE, bottom].flatMap(y => [{ x: right, y }, { x: EDGE, y }]).reduce((best, spot) => hidden(spot) < hidden(best) ? spot : best)
}

function Lesson({ step }: { step: Step }) {
  const run = useData(s => s.runs[s.runOrder.find(id => s.runs[id].project === PRACTICE) ?? ''])
  const text = useData(s => s.drafts.home) ?? ''
  const files = useChips('home')
  const tray = useUi(s => s.tray)
  const free = useSettings(s => s.free)
  useData(s => run && undecided(run, s))
  const picture = files.some(f => f.kind === 'image')
  const card = cardOf(step, run, picture, tray, free)
  const box = useRef<HTMLElement>(null)
  const held = useRef(false)
  const [spot, setSpot] = useState<{ x: number; y: number; ring?: { left: number; top: number; width: number; height: number }; lost?: boolean }>({ x: -999, y: 0 })

  // What you did decides where the lesson is.
  const answered = run?.question?.answer !== undefined
  const inInbox = useUi(s => s.main.kind === 'inbox')
  useEffect(() => {
    if (step === 'write' || step === 'picture') {
      if (run && active(run)) { ui.set({ tray: false }); go('watch'); return }
      if (step === 'write' && text.trim().length > 11) { const timer = setTimeout(() => go('picture'), 1100); return () => clearTimeout(timer) }
    }
    // You were faster and went to the inbox alone.
    if (step === 'watch' && inInbox && run && asking(run)) go('answer')
    if ((step === 'answer' || step === 'watch' && inInbox) && answered) {
      // The keyboard follows only if it was in the inbox, which closes now.
      openInHome({ kind: 'team', id: PRACTICE }, { quietly: !document.activeElement?.closest('.inbox') })
      go('decide')
    }
    if (step === 'decide' && run?.kept !== undefined) { settings.set({ learned: true }); go('end') }
  }, [step, run, text, answered, inInbox])

  useLayoutEffect(() => {
    const find = () => {
      const el = box.current
      if (!el) return
      const ring = card.at?.map(see).find(Boolean)
      const beside = see(card.beside) ?? ring
      const spot = beside ? place(beside, card.sides, el.offsetWidth, el.offsetHeight, card.at ? [...document.querySelectorAll(card.at.map(at => at + ' button').join())].map(b => b.getBoundingClientRect()) : []) : { x: Math.max(EDGE, (window.innerWidth - el.offsetWidth) / 2), y: window.innerHeight - el.offsetHeight - 60 }
      // The message box stays free while you write in it.
      const message = step === 'picture' ? see('.home .composer-box') : undefined
      if (message && spot.x < message.right && spot.x + el.offsetWidth > message.left && spot.y + el.offsetHeight > message.top - 8) spot.y = Math.max(EDGE, message.top - GAP - el.offsetHeight)
      const next = { ...spot, ring: ring && { left: ring.left - 8, top: ring.top - 8, width: ring.width + 16, height: ring.height + 16 }, lost: !beside && step !== 'end' }
      setSpot(old => JSON.stringify(old) === JSON.stringify(next) ? old : next)
    }
    find()
    const timer = setInterval(find, 200)
    window.addEventListener('resize', find)
    document.addEventListener('scroll', find, true)
    return () => { clearInterval(timer); window.removeEventListener('resize', find); document.removeEventListener('scroll', find, true) }
  }, [step, card.title])

  // A button that goes away with its step hands the keyboard to the next one.
  useLayoutEffect(() => {
    if (held.current && document.activeElement === document.body) (box.current?.querySelector<HTMLElement>('[data-focus]') ?? box.current)?.focus()
    held.current = false
  }, [card.title])

  const act = (run: () => void) => () => { held.current = true; run() }
  const at = order.indexOf(step)
  const { main, other } = card
  return (
    <>
      {spot.ring && <div className="guide-ring" style={spot.ring} aria-hidden />}
      <aside className="guide" ref={box} tabIndex={-1} aria-label="Guide" data-region style={{ left: spot.x, top: spot.y }}>
        <header>
          <span className="guide-steps" role="img" aria-label={at < 0 ? 'Done' : 'Step ' + (at + 1) + ' of ' + order.length}>{order.map((x, i) => <i key={x} data-done={at < 0 || i <= at || undefined} />)}</span>
          <span className="grow" />
          {at >= 0 && <button type="button" className="guide-skip" onClick={endGuide}>Skip</button>}
        </header>
        <div role="status"><h2>{card.title}</h2><p>{card.text}</p></div>
        {(main || spot.lost) && (
          <div className="guide-end">
            {spot.lost ? <button type="button" className="btn main" data-focus onClick={card.show}>Show me</button> : (
              <>
                {other && <button type="button" className="btn" onClick={act(other.run)}>{other.name}</button>}
                {main && <button type="button" className="btn main" data-focus onClick={act(main.run)}>{main.name}</button>}
              </>
            )}
          </div>
        )}
      </aside>
    </>
  )
}

/** Stands beside the thing it talks about and never blocks it. */
export function Guide() {
  const step = useGuide(s => s.step)
  const busy = useUi(s => !!s.dialog || !!s.palette || s.launch || s.overlay || s.quitting)
  return step && !busy ? <Lesson step={step} /> : null
}
