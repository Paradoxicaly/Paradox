// Handing files to an agent without ever typing a path. A file comes from the
// small window in the corner, from the Mac's Finder, from the clipboard or
// from @, and it goes to whoever you are talking to.

import { data, treeOf } from '../client'
import { cli } from '../client/cli'
import { latest } from '../mock/orders'
import { PRACTICE, practiceFiles } from '../mock/practice'
import type { Attached } from '../model'
import { settings } from './settings'
import { createStore, useSelect } from './store'
import { activeView, openInHome, selected, tabsets, tell, ui, type View } from './ui'
import { focusNext, paneElement } from '../ui/focus'

const chips = createStore<{ by: Record<string, Attached[]> }>({ by: {} })
const NONE: Attached[] = []
export const useChips = (key: string) => useSelect(chips, s => s.by[key] ?? NONE)
export const setChips = (key: string, change: (files: Attached[]) => Attached[]) => chips.set(s => ({ by: { ...s.by, [key]: change(s.by[key] ?? []) } }))
export const addChip = (key: string, file: Attached) => setChips(key, files => files.some(f => f.path === file.path) ? files : [...files, file])

export const nameOf = (path: string) => path.replace(/\/$/, '').split('/').pop() || path
const isImage = (name: string) => /\.(png|jpe?g|gif|webp|svg|heic)$/i.test(name)

/** What you saved or changed last on this Mac. The prototype has only invented files. */
export const lately = () => settings.get().examples ? latest : data.get().projects.some(p => p.id === PRACTICE) ? practiceFiles : []

/** Every file an agent could need, with a name for you and a path for the agent. */
export function everyFile(): (Attached & { inside: string })[] {
  return [
    ...lately().map(({ ago: _, ...file }) => ({ ...file, inside: file.path.split('/')[1] })),
    ...data.get().projects.filter(p => !p.offline).flatMap(p => Object.keys(treeOf({ project: p.id })).map(path => ({
      name: nameOf(path), path: p.path + '/' + path, kind: isImage(path) ? 'image' as const : 'file' as const, project: p.id,
      inside: p.name + (path.includes('/') ? ' / ' + path.slice(0, path.lastIndexOf('/')) : ''),
    }))),
  ]
}

/** Words in any order. A hit in the name counts more than one in the folder. */
export function searchFiles(query: string, first?: string) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const found: { file: ReturnType<typeof everyFile>[number]; score: number }[] = []
  for (const file of everyFile()) {
    const name = file.name.toLowerCase()
    const path = file.path.toLowerCase()
    let score = file.project === first ? 30 : 0
    for (const word of words) {
      const at = name.indexOf(word)
      if (at >= 0) score += at ? 60 : 100
      else if (path.includes(word)) score += 20
      else { score = -1; break }
    }
    if (score >= 0) found.push({ file, score: score - name.length / 10 })
  }
  return found.sort((a, b) => b.score - a.score).map(f => f.file)
}

// Who gets the file --------------------------------------------------------------

export interface Target { key: string; name: string; session?: string }

function targetOf(view?: View): Target {
  const s = data.get()
  // The browser beside a session belongs to that session.
  if (view?.kind === 'browser' && ui.get().frame === 'session') view = { kind: 'session', id: ui.get().lastSession }
  if (view?.kind === 'team') return { key: 'team:' + view.id, name: s.projects.find(p => p.id === view.id)?.name ?? '' }
  const id = view?.kind === 'session' ? view.id : view && 'session' in view ? view.session : undefined
  const session = id ? s.sessions[id] : undefined
  return session ? { key: session.id, name: session.agent === 'codex' ? 'Codex' : 'Claude Code', session: session.id } : { key: 'home', name: 'the orchestrator' }
}
export const targetNow = () => targetOf(activeView(ui.get()))
export const useTarget = () => {
  const view = useSelect(ui, activeView)
  return targetOf(view)
}

/** An agent in a project knows its own files by their short path. */
function mention(file: Attached, session: string) {
  if (file.part) return file.name + ' (' + file.path + ') '
  const { project } = data.get().sessions[session]
  const home = data.get().projects.find(p => p.id === project)?.path + '/'
  const path = file.path.startsWith(home) ? file.path.slice(home.length) : file.path
  return '@' + (/\s/.test(path) ? '"' + path + '"' : path) + ' '
}

export function give(files: Attached[], target = targetOf(activeView(ui.get()))) {
  if (!files.length) return
  const { session, key } = target
  if (!session) {
    for (const file of files) addChip(key, file)
    if (key === 'home' && ui.get().frame !== 'home') tell('Added to your next message to the orchestrator.', { label: 'Open', run: () => openInHome({ kind: 'board' }) })
    return
  }
  const text = files.map(f => mention(f, session)).join('')
  if (data.get().sessions[session].agent === 'claude') cli(session).mention(text)
  else data.set(s => {
    const draft = s.drafts[session] ?? ''
    return { drafts: { ...s.drafts, [session]: draft + (draft && !/\s$/.test(draft) ? ' ' : '') + text } }
  })
}

// The Mac's Finder and the clipboard ----------------------------------------------

export const TYPE = 'application/x-paradox-file'
const pathOf = (file: File) => window.paradox?.pathOf?.(file) || file.name

export function filesFrom(transfer: DataTransfer): Attached[] {
  const own = transfer.getData(TYPE)
  if (own) return [JSON.parse(own) as Attached]
  return [...transfer.items].flatMap(item => {
    const file = item.kind === 'file' ? item.getAsFile() : null
    if (!file) return []
    const folder = item.webkitGetAsEntry?.()?.isDirectory
    return [{ name: file.name, path: pathOf(file), kind: folder ? 'folder' as const : file.type.startsWith('image/') ? 'image' as const : 'file' as const }]
  })
}

/** A path you pasted anyway becomes a file as well. */
export function pastedPath(text: string): Attached | null {
  const path = text.trim().replace(/^file:\/\//, '').replace(/^(['"])(.+)\1$/, '$2').replaceAll('\\ ', ' ')
  if (!/^(~|\/[^/\s]+)\/[^\n]+$/.test(path)) return null
  return { name: nameOf(path), path, kind: isImage(path) ? 'image' : /\.[a-z0-9]{1,8}$/i.test(path) ? 'file' : 'folder' }
}

/** One listener for the whole window: the pane under the pointer gets the file. */
export function listenToDrops() {
  let over: HTMLElement | null = null
  const mark = (el: HTMLElement | null) => {
    if (el === over) return
    over?.removeAttribute('data-dropping')
    el?.setAttribute('data-dropping', '')
    over = el
  }
  const paneOf = (e: DragEvent) => (e.target as HTMLElement).closest?.<HTMLElement>('[data-tabset-id]') ?? null
  const viewIn = (el: HTMLElement | null) => selected(tabsets(ui.get().layout?.root).find(p => p.id === el?.dataset.tabsetId))?.data
  const ours = (e: DragEvent) => !!e.dataTransfer && (e.dataTransfer.types.includes('Files') || e.dataTransfer.types.includes(TYPE))
  const move = (e: DragEvent) => {
    if (!ours(e) || ui.get().launch) return
    e.preventDefault()
    e.dataTransfer!.dropEffect = 'copy'
    const view = viewIn(paneOf(e))
    // The overview has nothing to write in, so the conversation beside it takes the file.
    const { key, session } = targetOf(view)
    const pane = session || key !== 'home' ? paneOf(e) : paneElement('main') ?? paneOf(e)
    mark(ui.get().frame === 'home' || session || key !== 'home' ? pane : null)
  }
  const drop = (e: DragEvent) => {
    if (!ours(e)) return
    e.preventDefault()
    e.stopPropagation()
    mark(null)
    if (ui.get().launch) return
    const target = targetOf(viewIn(paneOf(e)))
    give(filesFrom(e.dataTransfer!), target)
    focusNext(() => focusTarget(target))
  }
  const leave = (e: DragEvent) => { if (!e.relatedTarget) mark(null) }
  const end = () => mark(null)
  document.addEventListener('dragover', move, true)
  document.addEventListener('drop', drop, true)
  document.addEventListener('dragleave', leave, true)
  document.addEventListener('dragend', end, true)
  return () => {
    document.removeEventListener('dragover', move, true)
    document.removeEventListener('drop', drop, true)
    document.removeEventListener('dragleave', leave, true)
    document.removeEventListener('dragend', end, true)
  }
}

/** Back to the place where you write. */
export function focusTarget(target = targetOf(activeView(ui.get()))) {
  const field = document.querySelector<HTMLElement>(`[data-writes="${CSS.escape(target.key)}"]`)
  if (field?.getClientRects().length) { field.focus(); return }
  if (target.session) { const c = cli(target.session); if (data.get().sessions[target.session].agent === 'claude') c.focus() }
}
