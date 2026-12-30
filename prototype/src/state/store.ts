import { useSyncExternalStore } from 'react'

export interface Store<T> {
  get(): T
  set(patch: Partial<T> | ((state: T) => Partial<T>)): void
  subscribe(listener: () => void): () => void
}

export function createStore<T extends object>(initial: T): Store<T> {
  let state = initial
  const listeners = new Set<() => void>()
  return {
    get: () => state,
    set(patch) {
      state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) }
      for (const listener of [...listeners]) listener()
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

/** `pick` has to return something that is already in the state, never a new object. */
export function useSelect<T, V>(store: Store<T>, pick: (state: T) => V): V {
  return useSyncExternalStore(store.subscribe, () => pick(store.get()))
}

export function load<T>(key: string, fallback: T): T {
  try {
    const saved = localStorage.getItem('paradox.' + key)
    return saved === null ? fallback : (JSON.parse(saved) as T)
  } catch {
    return fallback
  }
}

export function save(key: string, value: unknown) {
  try {
    localStorage.setItem('paradox.' + key, JSON.stringify(value))
  } catch {
    // Private windows refuse storage. The prototype still works for this visit.
  }
}
