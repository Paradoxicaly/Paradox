// Plays an agent's turn, beat by beat. Edits are real changes to the example
// files, so diffs, proof, plans and notes react as they would in the app.

import type { Approval, Item, State, Step } from '../model'
import { settings } from '../state/settings'
import { createStore, useSelect } from '../state/store'
import { countLines } from '../text/diff'
import { data, exampleTime, filesOf, onReset, outOfReach, patchSession, setItems, setState, treeOf, worktreeOf, writeFile } from '.'
import { judge } from './checks'
import { answered, background, reply } from './scripts'

export type Edit = [path: string, find: string, put: string]

export type Beat =
  | { wait: number }
  | { server: string | null }
  | { step: Exclude<Step, { do: 'edit' }>; ms?: number }
  | { edits: Edit[]; ms?: number }
  | { say: string }
  | { ask: Approval; yes: Beat[]; no: Beat[] }
  | { end: State; summary?: string }
  /** Runs the example's tests on the files as they are, and reports what really happened. */
  | { test: string; ms?: number }
  /** Decided when the turn gets there. */
  | (() => Beat[])

/** What each agent is doing right now, in words. */
export const doing = createStore<{ now: Record<string, string | undefined> }>({ now: {} })
export const useDoing = (id: string) => useSelect(doing, s => s.now[id])
export const report = (id: string, text?: string) => doing.set(s => ({ now: { ...s.now, [id]: text } }))
const now = report

/** The interface says which sessions are in view, so that finished work can be marked as unread. */
export const view = { shows: (_id: string) => false }

class Stopped extends Error {}
interface Turn { stopped: boolean; cancel?: () => void; answer?: (allowed: boolean) => void }
const turns = new Map<string, Turn>()

onReset(() => {
  for (const turn of turns.values()) { turn.stopped = true; turn.cancel?.() }
  turns.clear()
  doing.set({ now: {} })
  window.setTimeout(startBackground, 50)
})

const pause = (turn: Turn, ms: number) => new Promise<void>((resolve, reject) => {
  if (turn.stopped) { reject(new Stopped()); return }
  const timer = window.setTimeout(resolve, ms)
  turn.cancel = () => { clearTimeout(timer); reject(new Stopped()) }
})

const verb: Record<Step['do'], string> = { read: 'Reading', search: 'Searching', edit: 'Editing', run: 'Running' }

export function targetOf(step: Step): string {
  if (step.do === 'search') return step.query
  if (step.do === 'run') return step.command
  return step.path
}

function addStep(id: string, step: Step, seconds: number) {
  setItems(id, items => {
    const last = items.at(-1)
    if (last?.kind === 'work') return [...items.slice(0, -1), { ...last, steps: [...last.steps, step], seconds: last.seconds + seconds }]
    return [...items, { kind: 'work', steps: [step], seconds }]
  })
}

/** The current text of a file in this session's place of work. */
export function read(id: string, path: string): string {
  const file = filesOf(id).find(f => f.path === path)
  return file ? file.after ?? '' : treeOf(data.get().sessions[id])[path] ?? ''
}

/** Prepare the whole step before writing. A conflicting path stops both kinds of agent. */
export function applyEdits(id: string, edits: Edit[]): Step[] | string {
  const files = new Map<string, string>()
  for (const [path, find, put] of edits) {
    const text = files.get(path) ?? read(id, path)
    if (!text.includes(find)) return path
    files.set(path, text.replace(find, () => put))
  }
  const steps: Step[] = []
  for (const [path, after] of files) {
    const before = read(id, path)
    if (before === after) continue
    writeFile(id, path, after, 'agent')
    steps.push({ do: 'edit', path, ...countLines(before, after) })
  }
  return steps
}

async function run(id: string, turn: Turn, beats: Beat[]): Promise<void> {
  for (const beat of beats) {
    if (turn.stopped) throw new Stopped()
    if (typeof beat === 'function') {
      await run(id, turn, beat())
    } else if ('server' in beat) {
      if (beat.server) data.set(s => ({ running: { ...s.running, [id]: beat.server ?? undefined } }))
      else endCommand(id)
    } else if ('test' in beat) {
      now(id, 'Running ' + beat.test)
      const seconds = Math.round((beat.ms ?? 1700) / 1000)
      await pause(turn, beat.ms ?? 1700)
      const failure = judge(worktreeOf(id), filesOf(id))
      addStep(id, { do: 'run', command: beat.test, ok: !failure, seconds, output: failure?.output ?? 'All tests passed' }, seconds)
    } else if ('wait' in beat) {
      now(id, 'Thinking')
      await pause(turn, beat.wait)
    } else if ('edits' in beat) {
      const ms = beat.ms ?? 850
      now(id, 'Editing ' + beat.edits[0][0])
      await pause(turn, ms)
      const steps = applyEdits(id, beat.edits)
      if (typeof steps === 'string') {
        const text = `${steps} changed. The edit could not be applied. Review the files before trying again.`
        setItems(id, items => [...items, { kind: 'notice', tone: 'failed', text }])
        setState(id, 'failed', text)
        pauseQueue(id)
        throw new Stopped()
      }
      steps.forEach((step, i) => addStep(id, step, i ? 0 : Math.max(1, Math.round(ms / 1000))))
    } else if ('step' in beat) {
      const { step } = beat
      now(id, verb[step.do] + ' ' + targetOf(step))
      const ms = beat.ms ?? (step.do === 'run' ? step.seconds * 1000 : 520)
      await pause(turn, ms)
      addStep(id, step, Math.max(1, Math.round(ms / 1000)))
    } else if ('say' in beat) {
      now(id, 'Writing')
      let shown = 0
      while (shown < beat.say.length) {
        shown = Math.min(beat.say.length, shown + 4 + Math.floor(Math.random() * 7))
        const text = beat.say.slice(0, shown)
        data.set(s => ({ partial: { ...s.partial, [id]: text } }))
        await pause(turn, 24)
      }
      data.set(s => ({ partial: { ...s.partial, [id]: undefined } }))
      setItems(id, items => [...items, { kind: 'agent', text: beat.say, at: exampleTime() }])
    } else if ('ask' in beat) {
      // With all permissions open there is nobody to ask. The step runs, and the log shows it.
      if (settings.get().free) { await run(id, turn, beat.yes); return }
      now(id)
      setItems(id, items => [...items, { kind: 'approval', approval: beat.ask }])
      setState(id, 'needs', beat.ask.title)
      const allowed = await new Promise<boolean>((resolve, reject) => {
        turn.cancel = () => reject(new Stopped())
        turn.answer = resolve
      })
      if (turn.stopped) throw new Stopped()
      setState(id, 'working', 'Working')
      await run(id, turn, allowed ? beat.yes : beat.no)
      return
    } else {
      now(id)
      setState(id, beat.end, beat.summary)
      patchSession(id, { unread: beat.end === 'finished' && !view.shows(id) })
    }
  }
}

export async function play(id: string, beats: Beat[]) {
  if (turns.has(id)) return
  const turn: Turn = { stopped: false }
  turns.set(id, turn)
  setState(id, 'working', 'Working')
  try {
    await run(id, turn, beats)
    if (turn.stopped) return
    if (data.get().sessions[id]?.state === 'working') setState(id, 'finished')
  } catch (error) {
    if (!(error instanceof Stopped)) throw error
    return
  } finally {
    if (turns.get(id) === turn) { turns.delete(id); now(id) }
  }
  const next = data.get().queued[id]?.find(item => item.auto)
  if (next && data.get().sessions[id]?.state === 'finished') {
    removeQueued(id, next)
    send(id, next.text)
  } else pauseQueue(id)
}

export function removeQueued(id: string, message: { text: string }) {
  data.set(s => ({ queued: { ...s.queued, [id]: s.queued[id].filter(m => m !== message) } }))
}

function pauseQueue(id: string) {
  if (!data.get().queued[id]?.length) return
  data.set(s => ({ queued: { ...s.queued, [id]: s.queued[id].map(m => ({ ...m, auto: false })) } }))
}

export function send(id: string, text: string, now = false) {
  const message = text.trim()
  const session = data.get().sessions[id]
  if (!message || !session || session.agent !== 'codex') return
  const busy = session.state === 'working'
  const offline = !!outOfReach(id)
  if (offline || session.state === 'needs' || (busy && !now)) {
    data.set(s => ({ queued: { ...s.queued, [id]: [...(s.queued[id] ?? []), { text: message, auto: !offline }] } }))
    return
  }
  setItems(id, items => [...items, { kind: 'you', text: message, at: exampleTime() }])
  if (busy) {
    setItems(id, items => [...items, { kind: 'notice', tone: 'plain', text: 'Sent during this turn.' }])
  } else void play(id, reply(id, message))
}

export function endCommand(id: string) {
  const command = data.get().running[id]
  if (!command) return
  data.set(s => ({ running: { ...s.running, [id]: undefined } }))
  if (data.get().sessions[id].state === 'interrupted') patchSession(id, { summary: 'You stopped the turn and ended the development server.' })
  setItems(id, items => [...items, { kind: 'notice', tone: 'plain', text: `The development server (${command}) ended.` }])
}

/** An open request that you did not answer cannot be answered later. */
const expire = (item: Item): Item => (item.kind === 'approval' && !item.answer ? { ...item, answer: 'expired' } : item)

export function stop(id: string) {
  const state = data.get().sessions[id]?.state
  if (state !== 'working' && state !== 'needs') return
  const turn = turns.get(id)
  const partial = data.get().partial[id]
  if (turn) { turn.stopped = true; turn.cancel?.(); turns.delete(id) }
  pauseQueue(id)
  data.set(s => ({ partial: { ...s.partial, [id]: undefined } }))
  const text = 'You stopped this turn. Any edits are still in the files.'
  setItems(id, items => [
    ...items.map(expire),
    ...(partial ? [{ kind: 'agent', text: partial, at: exampleTime() } as Item] : []),
    { kind: 'notice', tone: 'plain', text },
  ])
  now(id)
  setState(id, 'interrupted', data.get().running[id] ? 'You stopped the turn. The development server is still running.' : text)
}

export function pending(id: string) {
  const s = data.get()
  if (s.sessions[id]?.state !== 'needs') return
  const item = s.items[id]?.at(-1)
  return item?.kind === 'approval' && !item.answer ? item : undefined
}

export function answer(id: string, approval: Approval, allowed: boolean) {
  const item = pending(id)
  if (!item || item.approval !== approval) return
  setItems(id, items => [...items.slice(0, -1), { ...item, answer: allowed ? 'allowed' : 'denied' }])
  const turn = turns.get(id)
  if (turn?.answer) turn.answer(allowed)
  else void play(id, answered(id, approval, allowed))
}

/** You opened all permissions while somebody was waiting for one. */
export function allowAll() {
  for (const id of data.get().order) {
    const item = pending(id)
    if (item) answer(id, item.approval, true)
  }
}

export function startBackground() {
  if (settings.get().free) allowAll()
  for (const [id, beats] of Object.entries(background())) {
    if (data.get().sessions[id]?.state === 'working') void play(id, beats)
  }
}
