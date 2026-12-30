import { ArrowLeft, Code2, RotateCw } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { onReset, useData, worktreeOf } from '../client'
import { createStore, useSelect } from '../state/store'
import { openBeside } from '../state/ui'
import { savedText, useBuffer } from '../text/versions'
import { IconButton } from '../ui'
import { Prose } from './Prose'
import './preview.css'

const map = 'src/web/seat-map.tsx'
const style = 'src/web/style.css'
const address = 'localhost:8080/#heron-1130'
const pages = createStore<{ paths: Record<string, string>; stopped: Record<string, boolean> }>({ paths: {}, stopped: {} })
onReset(() => pages.set({ paths: {}, stopped: {} }))

export function previewFile(session: string, path: string) {
  pages.set(s => ({ paths: { ...s.paths, [session]: path } }))
  openBeside({ kind: 'preview', session })
}

// The simulated site gets its own document, with no scripts or network access.
// Only this component supplies markup and event handlers.
const frame = `<!doctype html><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<style>
* { box-sizing: border-box; }
body { margin: 0; padding: 20px 24px; overflow-wrap: anywhere; }
button { color: inherit; }
button.seat { background-color: white; }
.legend { flex-wrap: wrap; }
.legend li { display: flex; align-items: center; gap: 6px; }
.legend i { flex: none; }
.seats { margin: 18px 0; }
@media (max-width: 470px) {
  body { padding: 12px; font-size: 14px; }
  body .legend { gap: 8px 16px; }
  body .legend i { width: 20px; height: 20px; }
}
</style><body></body>`

function Page({ children }: { children: ReactNode }) {
  const [body, setBody] = useState<HTMLElement | null>(null)
  return (
    <>
      <iframe title="Seat map" className="preview-page" sandbox="allow-same-origin" srcDoc={frame} onLoad={e => setBody(e.currentTarget.contentDocument?.body ?? null)} />
      {body && createPortal(children, body)}
    </>
  )
}

const taken: Record<string, 'held' | 'sold'> = { A1: 'sold', B1: 'sold', C2: 'sold', D2: 'sold', A3: 'held', B3: 'held', C5: 'sold', D6: 'held', A7: 'sold' }
const seats = Array.from({ length: 32 }, (_, n) => 'ABCD'[n % 4] + (Math.floor(n / 4) + 1))

function SeatPage({ source, paid, pay }: { source: string; paid: boolean; pay: (paid: boolean) => void }) {
  const [chosen, setChosen] = useState(['B4'])
  const [left, setLeft] = useState(9 * 60 + 42)
  useEffect(() => {
    if (paid || !chosen.length) return
    const timer = setInterval(() => setLeft(l => Math.max(0, l - 1)), 1000)
    return () => clearInterval(timer)
  }, [paid, chosen])
  useEffect(() => { if (!left) setChosen([]) }, [left])
  const legend = useMemo(() => {
    const labels = /LEGEND\s*=\s*\{([^}]*)\}/.exec(source)?.[1] ?? ''
    return [...labels.matchAll(/(\w+):\s*(['"])(.*?)\2/g)].map(m => [m[1], m[3]])
  }, [source])
  const timer = /className=["']timer["']>([^<{]*)\{/.exec(source)?.[1] ?? ''
  const button = /onPay\(hold\)\}>([^<{]*)\{/.exec(source)?.[1] ?? ''
  if (paid) return (
    <>
      <p>Thank you. Your ticket is FW-7Q2K, seat {chosen.join(', ')}.</p>
      <button type="button" onClick={() => { pay(false); setLeft(600); setChosen([]) }}>Choose again</button>
    </>
  )
  return (
    <>
      <ul className="legend">{legend.map(([state, label], i) => <li key={i}><i className="seat" data-state={state} />{label}</li>)}</ul>
      <div className="seats">
        {seats.map(seat => (
          <button key={seat} type="button" className="seat" data-state={chosen.includes(seat) ? 'chosen' : taken[seat] ?? 'free'} disabled={seat in taken}
            aria-pressed={chosen.includes(seat)} onClick={() => { setChosen(chosen.includes(seat) ? chosen.filter(s => s !== seat) : [...chosen, seat]); setLeft(600) }}>{seat}</button>
        ))}
      </div>
      {chosen.length > 0 && <>
        <p className="timer">{timer}{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</p>
        <button type="button" onClick={() => pay(true)}>{button}{chosen.join(', ')}</button>
      </>}
    </>
  )
}

function StaticHtml({ text }: { text: string }) {
  const html = useMemo(() => {
    const source = document.createElement('template')
    source.innerHTML = text
    const clean = document.createElement('div')
    function copy(node: Node, parent: HTMLElement) {
      if (node.nodeType === Node.TEXT_NODE) parent.append(node.textContent ?? '')
      if (!(node instanceof Element) || /^(script|style|title|noscript|template)$/i.test(node.tagName)) return
      const el = document.createElement(/^(div|p|h[1-6]|ul|li|ol|b|i|em|strong|button|span|br|pre|code|section|article|main)$/i.test(node.tagName) ? node.tagName : 'div')
      parent.append(el)
      node.childNodes.forEach(child => copy(child, el))
    }
    source.content.childNodes.forEach(node => copy(node, clean))
    return clean.textContent?.trim() ? clean.innerHTML : ''
  }, [text])
  return html ? <iframe title="HTML preview" sandbox="" className="preview-page" srcDoc={html} /> : <div className="blank">No static content. Scripts do not run in this preview.</div>
}

export function Preview({ session }: { session: string }) {
  const id = worktreeOf(session)
  const site = useData(s => s.sessions[id]?.project === 'ferrywell')
  useData(s => s.files[id])
  const path = useSelect(pages, s => s.paths[session]) ?? map
  const stopped = useSelect(pages, s => s.stopped[id])
  const [loads, reload] = useState(0)
  const [paid, pay] = useState(false)
  const [missing, setMissing] = useState('')
  const local = path !== map && path !== style
  const source = useBuffer(session, map)
  const styles = useBuffer(session, style)
  const file = useBuffer(session, path)
  const text = file?.text ?? savedText(session, path)
  const live = site && !local
  const unsaved = local ? file : source || styles
  const url = missing || (local ? path : paid ? 'localhost:8080/#ticket' : address)
  function backToCode() {
    openBeside({ kind: 'files', session, path })
    requestAnimationFrame(() => {
      const editor = document.querySelector<HTMLElement>(`.files[data-session="${CSS.escape(session)}"] .code-editor .cm-content`)
      editor?.focus({ preventScroll: true })
    })
  }
  function reset() {
    pay(false)
    setMissing('')
    reload(n => n + 1)
  }
  function run(stop: boolean) {
    reset()
    pages.set(s => ({ stopped: { ...s.stopped, [id]: stop } }))
  }
  return (
    <div className="preview">
      <div className="preview-bar">
        <IconButton icon={ArrowLeft} label="Back" size={14} disabled={!paid && !local && !missing} onClick={() => {
          if (missing) setMissing('')
          else if (local) previewFile(session, map)
          else pay(false)
        }} />
        <IconButton icon={RotateCw} label="Reload" size={14} onClick={() => { pay(false); reload(n => n + 1) }} />
        <input key={url} aria-label="Preview address" className="preview-address mono" defaultValue={url} readOnly={local}
          onFocus={e => e.currentTarget.select()} onKeyDown={e => {
            if (e.key === 'Escape') { e.currentTarget.value = url; e.currentTarget.blur() }
            if (e.key !== 'Enter' || local) return
            const value = e.currentTarget.value.trim().replace(/^http:\/\//, '')
            if (!value || value === url) { e.currentTarget.value = url; return }
            if (/^(localhost|127\.0\.0\.1):8080\/?(#heron-1130)?$/.test(value)) { reset(); e.currentTarget.value = address }
            else setMissing(value)
          }} />
        {(site || local) && <IconButton icon={Code2} label="Back to code" size={15} onClick={backToCode} />}
        {live && <button type="button" className="btn quiet" onClick={() => run(!stopped)}>{stopped ? 'Start' : 'Stop'}<span> the server</span></button>}
      </div>
      <p className="preview-info meta">
        {local ? path.endsWith('.md') ? 'Markdown preview' : 'Static HTML. Scripts are off.' : 'Development server'}
        {live && !stopped && !missing && <span>Seat labels, button text and styles follow your edits.</span>}
        {unsaved && <b>Unsaved</b>}
      </p>
      {local ? path.endsWith('.md') ? <article key={loads} className="preview-note"><Prose text={text} /></article> : <StaticHtml key={loads} text={text} />
        : live && !stopped && !missing ? (
          <Page key={loads}>
            <style>{styles?.text ?? savedText(session, style)}</style>
            <SeatPage source={source?.text ?? savedText(session, map)} paid={paid} pay={pay} />
          </Page>
        ) : (
          <div className="blank">
            <div>
              <p><b>{!site ? 'This project has no development server.' : missing ? 'Paradox opens only the address of this project.' : 'The server is stopped.'}</b></p>
              {!site ? <p>Open a Markdown or HTML file to preview it.</p> : missing
                ? <button type="button" className="btn" onClick={reset}>Return to the seat map</button>
                : <button type="button" className="btn" onClick={() => run(false)}>Start the server</button>}
            </div>
          </div>
        )}
    </div>
  )
}
