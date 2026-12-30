import { createStore, load, save, useSelect } from '../state/store'

const store = createStore<{ open: Record<string, string[]> }>({ open: load('folders', {}) })

/** Which folders of a tree are open. Shared by every place that shows the same tree. */
export function useOpenFolders(tree: string, first: string[]) {
  const open = useSelect(store, s => s.open[tree]) ?? first
  return {
    has: (name: string) => open.includes(name),
    toggle(name: string) {
      const next = open.includes(name) ? open.filter(n => n !== name) : [...open, name]
      store.set(s => ({ open: { ...s.open, [tree]: next } }))
      save('folders', store.get().open)
    },
    show(names: string[]) {
      const missing = names.filter(n => !open.includes(n))
      if (!missing.length) return
      store.set(s => ({ open: { ...s.open, [tree]: [...open, ...missing] } }))
      save('folders', store.get().open)
    },
  }
}
