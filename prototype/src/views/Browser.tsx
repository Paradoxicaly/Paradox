import { ArrowLeft, ArrowRight, ExternalLink, Globe, MousePointerClick, RotateCw, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { useData } from '../client'
import { addressOf, back, browser, forward, go, outside, pageLoaded, reload, startPointing, stopPointing, understand, useBrowser, wake, type WebState } from '../state/browser'
import { IconButton } from '../ui'
import { pageOf } from './orchestra/Site'
import './browser.css'

/** Everything that can lie over a pane. A web page is drawn above this window, so a picture has to take its place then. */
const LAYERS = '.menu, .popover, .scrim, .dialog, .launch, .guide, .sidebar-over, .tray, .notice-area'

/** Keeps the web page exactly where the empty box is. */
function useWebPage(box: RefObject<HTMLDivElement | null>, on: boolean) {
  const [still, setStill] = useState('')
  useLayoutEffect(() => {
    const web = window.paradox?.web
    const el = box.current
    if (!on || !web || !el) return
    let frame = 0
    let turn = 0
    let clear = 0
    let covered = false
    let last = 'none'
    const fit = () => {
      frame = 0
      const r = el.getBoundingClientRect()
      const seen = r.width > 1 && r.height > 1 && el.checkVisibility({ visibilityProperty: true })
      const over = seen && [...document.querySelectorAll(LAYERS)].some(layer => {
        const a = layer.getBoundingClientRect()
        return a.width > 0 && a.left < r.right && a.right > r.left && a.top < r.bottom && a.bottom > r.top
      })
      if (over) {
        if (covered) return
        covered = true
        last = 'none'
        const mine = ++turn
        clearTimeout(clear)
        void web.still().then(picture => {
          if (mine !== turn) return
          setStill(picture ?? '')
          requestAnimationFrame(() => { if (mine === turn) web.place(null) })
        })
        return
      }
      if (covered) { covered = false; turn++; clear = window.setTimeout(() => setStill(''), 200) }
      const place = seen ? { x: r.x, y: r.y, width: r.width, height: r.height } : null
      const next = JSON.stringify(place)
      if (next === last) return
      last = next
      web.place(place)
    }
    const soon = () => { frame ||= requestAnimationFrame(fit) }
    const sizes = new ResizeObserver(soon)
    sizes.observe(el)
    const changes = new MutationObserver(soon)
    changes.observe(document.body, { childList: true, subtree: true, attributes: true })
    window.addEventListener('resize', soon)
    document.addEventListener('transitionend', soon)
    fit()
    return () => {
      turn++
      cancelAnimationFrame(frame)
      clearTimeout(clear)
      sizes.disconnect()
      changes.disconnect()
      window.removeEventListener('resize', soon)
      document.removeEventListener('transitionend', soon)
      setStill('')
      web.place(null)
    }
  }, [on])
  return still
}

function why({ code, url }: NonNullable<WebState['failed']>): [title: string, text: string] {
  let host = url
  try { host = new URL(url).host } catch { /* an address nobody could read */ }
  const here = /^(localhost|127\.|\[::1\])/.test(host)
  if (code === 0) return ['This page stopped working', 'Load it again to go on.']
  if (code === -106) return ['You are offline', 'Check your connection, then try again.']
  if (code === -105 || code === -137) return ['There is no site at ' + host, 'Check the address for a typing mistake.']
  if (here && (code === -102 || code === -324)) return ['Nothing is running at ' + host, 'Start your project’s server, then try again.']
  if (code <= -200 && code > -300) return [host + ' is not safe to open', 'It cannot prove that it is the site it claims to be, so Paradox does not open it.']
  return [host + ' does not answer', 'Try again in a moment.']
}

function Start() {
  const projects = useData(s => s.projects)
  const base = useData(s => s.base)
  const pages = useMemo(() => projects.filter(p => pageOf(p.id)), [projects, base])
  return (
    <div className="browser-start">
      <div className="browser-start-page">
        <h2>Open a page</h2>
        <p className="quiet">Type an address or a few words above. Then point at a part of the page and say what you want.</p>
        {pages.length > 0 && <>
          <h3>Your pages</h3>
          <div className="choices">
            {pages.map(p => (
              <button type="button" className="choice" key={p.id} onClick={() => go({ at: 'project', id: p.id })}>
                <span className="tile"><Globe size={18} strokeWidth={1.7} /></span>
                <span className="grow"><b>{p.name}</b><span className="quiet">As it is now</span></span>
              </button>
            ))}
          </div>
        </>}
      </div>
    </div>
  )
}

/** A page of one of your projects. No script runs in it, so Paradox may look inside. */
function OwnPage({ project, load }: { project: string; load: number }) {
  const base = useData(s => s.base[project])
  const name = useData(s => s.projects.find(p => p.id === project)?.name) ?? ''
  const page = useMemo(() => pageOf(project), [project, base])
  if (!page) return <div className="blank"><div><p><b>{name} has no page yet</b></p><p>When agents make one, you can look at it here.</p></div></div>
  return <iframe title={name} sandbox="allow-same-origin" srcDoc={page} onLoad={e => {
    pageLoaded(load)
    // What you pressed to get here is gone, so the keyboard goes on in the page.
    if (document.activeElement === document.body) e.currentTarget.focus()
  }} />
}

export function Browser() {
  const { place, web, pointing, keyboard, refused, loads } = useBrowser(s => s)
  const field = useRef<HTMLInputElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const [text, setText] = useState<string | null>(null)
  const host = window.paradox?.web
  const failed = place.at === 'web' ? web?.failed : undefined
  const live = place.at === 'web' && !failed
  const still = useWebPage(box, live)
  const address = addressOf(place)
  useEffect(wake, [])
  useEffect(() => { if (failed) stopPointing() }, [failed])

  const submit = () => {
    const next = understand(text ?? address)
    go(next)
    setText(null)
    // The keyboard goes on in the page. Without a page it stays in the address.
    if (next.at === 'project') field.current?.blur()
    else if (next.at === 'web') host?.go('focus')
  }
  const keys = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape' && pointing) { e.stopPropagation(); stopPointing(); return }
    if (!e.metaKey || e.altKey || e.ctrlKey || e.shiftKey) return
    const run = { KeyR: reload, BracketLeft: back, BracketRight: forward }[e.code]
    if (!run) return
    e.preventDefault()
    run()
    // The keyboard goes back to the page it came from.
    if (!e.nativeEvent.isTrusted) host?.go('focus')
  }
  return (
    <div className="browser" data-keyboard={keyboard || undefined} onKeyDown={keys}>
      <div className="browser-bar">
        <IconButton icon={ArrowLeft} label="Back" keys="⌘[" tip="top" disabled={place.at === 'start'} onClick={back} />
        <IconButton icon={ArrowRight} label="Forward" keys="⌘]" tip="top" className="browser-forward" disabled={!web?.forward} onClick={forward} />
        <IconButton icon={web?.loading ? X : RotateCw} label={web?.loading ? 'Stop loading' : 'Reload'} keys="⌘R" tip="top" disabled={place.at === 'start'} onClick={reload} />
        <form className="browser-address" onSubmit={e => { e.preventDefault(); submit() }}>
          <input ref={field} className="field" data-focus aria-label="Address" placeholder="Search or type an address" spellCheck={false} autoCapitalize="off" autoCorrect="off"
            value={text ?? address} onChange={e => setText(e.target.value)} onFocus={e => { e.currentTarget.select() }} onBlur={() => setText(null)}
            onKeyDown={e => { if (e.key === 'Escape' && text !== null) { e.stopPropagation(); setText(null) } }} />
        </form>
        {place.at === 'web' && host && <IconButton icon={ExternalLink} label="Open in your own browser" tip="top" className="browser-outside" onClick={outside} />}
        <button type="button" className="btn browser-point" aria-pressed={pointing} disabled={place.at === 'start' || !!failed || place.at === 'web' && !host} onClick={() => void startPointing()}
          title="Click a part of the page, and it goes into your next message">
          <MousePointerClick size={15} strokeWidth={1.8} /><span>{pointing ? 'Stop' : 'Point'}</span>
        </button>
      </div>
      {pointing && <p className="browser-hint" role="status"><b>Click the part you mean.</b> It goes into your next message. Esc stops.</p>}
      {refused && !pointing && <p className="browser-hint browser-refused" role="status">
        <span className="grow"><b>“{refused}” was not downloaded.</b> Use your own browser for that.</span>
        <button type="button" className="btn" onClick={() => { outside(); browser.set({ refused: undefined }) }}>Open there</button>
        <IconButton icon={X} label="Close this note" size={14} tip="top" onClick={() => browser.set({ refused: undefined })} />
      </p>}
      <div className="browser-page" ref={box}>
        {place.at === 'start' ? <Start />
          : place.at === 'project' ? <OwnPage key={place.id + loads} project={place.id} load={loads} />
          : !host ? <div className="blank"><div><p><b>Web pages open in the Mac window</b></p><p>This is Paradox in an ordinary browser, where one site cannot show another. Start it with npm start.</p></div></div>
          : failed ? <div className="blank" role="alert"><div>{why(failed).map((line, i) => <p key={i}>{i ? line : <b>{line}</b>}</p>)}<button type="button" className="btn" onClick={reload}>Try again</button></div></div>
          : still && <img src={still} alt="" />}
      </div>
    </div>
  )
}

/** ⌘L from anywhere: the browser, with the keyboard in the address. */
export function focusAddress() {
  requestAnimationFrame(() => requestAnimationFrame(() => document.querySelector<HTMLInputElement>('.browser-address input')?.focus()))
}
