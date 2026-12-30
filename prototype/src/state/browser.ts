// The browser beside your work. Pages of your projects are shown by Paradox
// itself. Everything else is a real web page, which only the Mac window can open.

import { data, onReset } from '../client'
import { point, type Pointed } from '../browser/point'
import { focusTarget, give, targetNow } from './files'
import { createStore, load, save, useSelect } from './store'
import { activatePane, goToPane, open, tabsets, tell, ui } from './ui'
import { focusNext } from '../ui/focus'

export type Place = { at: 'start' } | { at: 'project'; id: string } | { at: 'web'; url: string }

export interface WebState {
  url: string
  title: string
  loading: boolean
  back: boolean
  forward: boolean
  failed?: { code: number; reason: string; url: string }
}

interface Browser {
  place: Place
  web: WebState | null
  pointing: boolean
  /** The keyboard is in the page itself. This window cannot see that from its own focus. */
  keyboard: boolean
  /** A file the page wanted to save. */
  refused?: string
  /** Counts up when a page of a project should load again. */
  loads: number
}

const start: Place = { at: 'start' }
const exists = (place: Place) => place.at !== 'project' || data.get().projects.some(p => p.id === place.id)
const last = load<Place>('web', start)
export const browser = createStore<Browser>({ place: exists(last) ? last : start, web: null, pointing: false, keyboard: false, loads: 0 })
export const useBrowser = <V,>(pick: (state: Browser) => V) => useSelect(browser, pick)
onReset(() => go(start))
data.subscribe(() => { if (!exists(browser.get().place)) go(start) })

const view = () => window.paradox?.web
/** Pointing starts as soon as the page of the project has loaded. */
let wanted = false
/** The view was asked to open this. After a reload of the window it has to be asked again. */
let asked = ''

export const addressOf = (place: Place) => place.at === 'start' ? '' : place.at === 'project' ? place.id + '/index.html' : place.url.replace(/^https:\/\//, '').replace(/\/$/, '')
const search = (words: string) => 'https://duckduckgo.com/?q=' + encodeURIComponent(words)

/** What people type: an address, the name of a project, or words to search for. */
export function understand(text: string): Place {
  const said = text.trim()
  if (!said) return start
  const project = data.get().projects.find(p => [p.id, p.id + '/index.html', p.name.toLowerCase()].includes(said.toLowerCase()))
  if (project) return { at: 'project', id: project.id }
  const local = /^(localhost|127\.0\.0\.1|\[::1\]|\d{1,3}(\.\d{1,3}){3}|[\w-]+:\d{2,5})([:/?#]|$)/i.test(said)
  const guess = /^https?:\/\//i.test(said) ? said : /\s/.test(said) ? '' : local ? 'http://' + said : /^[^/?#@:]+\.[^\s/?#@:.]{2,}(:\d+)?([/?#]|$)/.test(said) ? 'https://' + said : ''
  try { return { at: 'web', url: new URL(guess).href } } catch { return { at: 'web', url: search(said) } }
}

export function go(place: Place) {
  stopPointing()
  wanted = false
  if (place.at === 'web') { asked = place.url; view()?.open(place.url) }
  else if (asked) { asked = ''; view()?.go('close') }
  browser.set(s => ({ place, web: null, refused: undefined, keyboard: false, loads: s.loads + 1 }))
  save('web', place)
}

/** The page of the last visit opens when you look at it, not before. */
export function wake() {
  const { place } = browser.get()
  if (place.at === 'web' && !asked) { asked = place.url; view()?.open(place.url) }
}

export function back() {
  const { web, place } = browser.get()
  stopPointing()
  if (place.at === 'web' && web?.back) view()?.go('back')
  else go(start)
}
export const forward = () => { stopPointing(); view()?.go('forward') }
export function reload() {
  const { place, web } = browser.get()
  stopPointing()
  if (place.at === 'web') view()?.go(web?.loading ? 'stop' : 'reload')
  else browser.set(s => ({ loads: s.loads + 1 }))
}
export const outside = () => view()?.go('outside')
export async function forget() {
  await view()?.forget()
  go(start)
  tell('Sites and sign-ins are forgotten.')
}

export function openBrowser(place?: Place) {
  if (place) go(place)
  open({ kind: 'browser' })
}

// Pointing -----------------------------------------------------------------------

/** The page of a project, when that is what you see. It stands in this window, so no help from outside is needed. */
const inside = () => document.querySelector<HTMLIFrameElement>('.browser-page iframe')?.contentDocument ?? null

export function stopPointing() {
  if (!browser.get().pointing) return
  browser.set({ pointing: false })
  const page = inside()?.defaultView as { paradoxStopPointing?: () => void } | null | undefined
  page?.paradoxStopPointing?.()
  void view()?.point(false)
}

export async function startPointing() {
  if (browser.get().pointing) { stopPointing(); return }
  const { place, web } = browser.get()
  const page = inside()
  if (place.at === 'start' || place.at === 'project' && !page) return
  if (page && page.readyState !== 'complete') { wanted = true; return }
  browser.set({ pointing: true })
  if (page) {
    const focus = () => document.querySelector<HTMLIFrameElement>('.browser-page iframe')?.focus()
    focus()
    // The tab was perhaps opened just now, and the keyboard is still on its way to the address.
    focusNext(focus)
  }
  const found = page ? await point(page) : await view()?.point(true)
  // Another page or a second click ended it already.
  if (!browser.get().pointing) return
  browser.set({ pointing: false })
  if (found) take(found, place.at === 'web' ? { at: 'web', url: web?.url || place.url } : place)
}

/** The part goes into your next message, like a file. */
function take(found: Pointed, place: Place) {
  const target = targetNow()
  give([{
    name: found.name, path: addressOf(place) + ' › ' + found.path, kind: 'page', project: place.at === 'project' ? place.id : undefined,
    part: { kind: found.kind, words: found.words, path: found.path, html: found.html },
  }], target)
  // In a small window the message box is behind this pane.
  const { single, filled, layout } = ui.get()
  if (single || filled) {
    const pane = tabsets(layout?.root).find(p => p.id === 'main')
    if (pane) goToPane(pane.id)
  }
  focusNext(() => requestAnimationFrame(() => focusTarget(target)))
}

/** Opens a page of yours and waits until you can point at something in it. */
export function pointIn(project: string) {
  openBrowser({ at: 'project', id: project })
  wanted = true
}

/** A page of a project is there. The one before it can report late, and then it no longer matters. */
export function pageLoaded(load: number) {
  if (load !== browser.get().loads) return
  stopPointing()
  const frame = document.querySelector<HTMLIFrameElement>('.browser-page iframe')
  browser.set({ keyboard: !!frame && document.activeElement === frame })
  frame?.contentWindow?.addEventListener('focus', () => browser.set({ keyboard: true }))
  frame?.contentWindow?.addEventListener('blur', () => browser.set({ keyboard: false }))
  if (wanted) void startPointing()
  wanted = false
}

// The Mac window -------------------------------------------------------------------

export function connectBrowser() {
  const host = view()
  if (!host) return
  const off = [
    host.onState(web => {
      const { place } = browser.get()
      if (place.at !== 'web') return
      const url = web?.url || place.url
      browser.set({ web, place: { at: 'web', url } })
      if (web && !web.failed) save('web', { at: 'web', url })
    }),
    host.onNote(({ download }) => browser.set({ refused: download })),
    host.onFocus(() => {
      browser.set({ keyboard: true })
      const pane = tabsets(ui.get().layout?.root).find(p => p.selectedId === 'browser')
      if (pane) activatePane(pane.id)
    }),
    // A shortcut pressed while the keyboard was in the page.
    host.onKey(key => (document.querySelector('.browser') ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { ...key, bubbles: true, cancelable: true }))),
  ]
  const here = () => { if (browser.get().place.at === 'web') browser.set({ keyboard: false }) }
  window.addEventListener('focus', here)
  return () => { off.forEach(stop => stop()); window.removeEventListener('focus', here) }
}
