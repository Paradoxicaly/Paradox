import { data, manySessions, onReset, started, type Data } from '../client'
import { load, save } from './store'

type Created = Pick<Data, 'sessions' | 'items' | 'terminals' | 'notes' | 'plans'>

// Only save the extra objects a layout can refer to. Never restart a turn on reload.
export function restore(big: boolean) {
  if (big) manySessions(true)
  const saved = load<Created | null>('created', null)
  const drafts = load<Data['drafts']>('drafts', {})
  data.set({ drafts })
  if (saved) {
    const ids = Object.keys(saved.sessions).filter(id => !started.with.sessions[id])
    const files: Data['files'] = {}
    const checks: Data['checks'] = {}
    for (const id of ids) {
      files[id] = []
      checks[id] = { state: 'none', name: 'All tests', command: 'pnpm vitest run', breaks: {} }
      const session = saved.sessions[id]
      if (session.state === 'working' || session.state === 'needs') {
        session.state = 'interrupted'
        session.summary = 'This turn ended when the prototype reloaded.'
      }
    }
    data.set(s => ({
      sessions: { ...saved.sessions, ...s.sessions }, order: [...ids, ...s.order],
      items: { ...saved.items, ...s.items }, terminals: { ...saved.terminals, ...s.terminals },
      files: { ...files, ...s.files }, checks: { ...checks, ...s.checks },
      notes: { ...saved.notes, ...s.notes }, noteOrder: [...new Set([...Object.keys(saved.notes), ...s.noteOrder])],
      plans: { ...saved.plans, ...s.plans }, planOrder: [...new Set([...Object.keys(saved.plans), ...s.planOrder])],
    }))
  }
  let previous = drafts
  data.subscribe(() => {
    const { drafts } = data.get()
    if (drafts !== previous) save('drafts', previous = drafts)
  })
  onReset(() => save('created', null))
  window.addEventListener('pagehide', saveCreated)
}

export function saveCreated() {
  const s = data.get()
  const created: Created = { sessions: {}, items: {}, terminals: {}, notes: {}, plans: {} }
  for (const id of s.order) {
    if (started.with.sessions[id] || id.startsWith('more-')) continue
    created.sessions[id] = s.sessions[id]
    created.items[id] = s.items[id]
    created.terminals[id] = s.terminals[id]
  }
  for (const id of s.noteOrder) if (!started.with.notes[id]) created.notes[id] = s.notes[id]
  for (const id of s.planOrder) if (!started.with.plans[id]) created.plans[id] = { ...s.plans[id], drafting: false }
  save('created', created)
}
