import { createStore, load, save, useSelect } from './store'

export interface Settings {
  /** Agents run every command and change every file they can reach, without asking first. */
  free: boolean
  /** Code, terminal, plans and notes in the sidebar, for people who build software. */
  more: boolean
  /** You know the basics, or you said that you want to look around alone. */
  learned: boolean
  /** Only in this prototype: a window full of invented work. */
  examples: boolean
}

const start: Settings = { free: true, more: false, learned: false, examples: false }
const keys = Object.keys(start) as (keyof Settings)[]

export const settings = createStore<Settings>(Object.fromEntries(keys.map(key => [key, load(key, start[key])])) as unknown as Settings)
export const useSettings = <V,>(pick: (state: Settings) => V) => useSelect(settings, pick)

let previous = settings.get()
settings.subscribe(() => {
  const next = settings.get()
  for (const key of keys) if (next[key] !== previous[key]) save(key, next[key])
  previous = next
})
