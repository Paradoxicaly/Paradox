// The first lesson. You do the work yourself on a small practice page, and a
// card says what to do next. It looks at what you really did, so it never
// runs ahead and never has to be right about the order.

import { data } from '../client'
import { practice, PRACTICE } from '../mock/practice'
import { setChips } from './files'
import { settings } from './settings'
import { createStore, useSelect } from './store'
import { focusNext } from '../ui/focus'
import { forgetProject, open, startProject, ui } from './ui'

export type Step = 'write' | 'picture' | 'watch' | 'answer' | 'decide' | 'end'
export const order: Step[] = ['write', 'picture', 'watch', 'answer', 'decide']

export const guide = createStore<{ step: Step | null }>({ step: null })
export const useGuide = <V,>(pick: (state: { step: Step | null }) => V) => useSelect(guide, pick)

/** What you were writing before the lesson. You get it back afterwards. */
let draft = ''
export const write = (text: string) => data.set(s => ({ drafts: { ...s.drafts, home: text } }))

export function startGuide() {
  draft = data.get().drafts.home ?? ''
  write('')
  setChips('home', () => [])
  // A lesson starts with a fresh page, also the second time.
  if (data.get().projects.some(p => p.id === PRACTICE)) forgetProject(PRACTICE)
  startProject(practice)
  ui.set({ tray: false, dialog: null })
  guide.set({ step: 'write' })
}

export function endGuide() {
  guide.set({ step: null })
  settings.set({ learned: true })
  if (draft && !data.get().drafts.home) write(draft)
  draft = ''
  open({ kind: 'home' })
  focusNext(() => document.querySelector<HTMLElement>('[data-writes="home"]')?.focus())
}
