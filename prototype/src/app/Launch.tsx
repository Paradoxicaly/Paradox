import { useLayoutEffect, useRef, type KeyboardEvent } from 'react'
import { save } from '../state/store'
import { art, rulers } from '../state/rulers'
import { ui, useUi, type Ruler } from '../state/ui'
import { focusPane } from '../ui/focus'

function finish(ruler: Ruler) {
  save('chosen', true)
  ui.set({ ruler, launch: false })
  focusPane(ui.get().pane)
}

/** The first screen after a download. You can come back to it at any time. */
export function Launch() {
  const chosen = useUi(s => (s.ruler === 'plain' ? 'caesar' : s.ruler))
  const page = useRef<HTMLElement>(null)
  const focus = (id: string) => page.current?.querySelector<HTMLElement>(`[data-poster="${id}"] .poster-hit`)?.focus()
  useLayoutEffect(() => { focus(chosen) }, [])
  const choose = (id: Ruler) => ui.set({ ruler: id })
  const keys = (e: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
    if (step && !e.metaKey && !e.altKey) {
      e.preventDefault()
      const { id } = rulers[(rulers.findIndex(r => r.id === chosen) + step + rulers.length) % rulers.length]
      choose(id)
      focus(id)
    }
    if (e.key === 'Enter' && (e.target as HTMLElement).matches('.poster-hit')) { e.preventDefault(); finish(chosen) }
  }
  return (
    <main className="launch" ref={page} role="radiogroup" aria-label="Choose a look" onKeyDown={keys}>
      <div className="launch-drag" />
      {rulers.map(r => (
        <section className="poster" key={r.id} data-poster={r.id} data-on={r.id === chosen}>
          <div className="engraving" style={{ '--art': art(r.id, r.id === 'alexander' ? 'ink' : 'paper') } as React.CSSProperties} aria-hidden />
          <div className="poster-shade" />
          <div className="poster-word" aria-hidden>PARADOX</div>
          <button type="button" className="poster-hit" role="radio" aria-checked={r.id === chosen} aria-label={r.name} tabIndex={r.id === chosen ? 0 : -1} onClick={() => choose(r.id)} onDoubleClick={() => finish(r.id)} />
          <div className="poster-caption">
            <h2>{r.name}</h2>
            <p className="poster-own" aria-hidden>{r.own}</p>
            {r.id === chosen && <><p className="poster-line">{r.line}</p><button type="button" className="poster-go" onClick={() => finish(r.id)}>Continue</button></>}
          </div>
        </section>
      ))}
      <h1>Pick a look</h1>
      <button type="button" className="launch-plain" onClick={() => finish('plain')}>Something plainer</button>
    </main>
  )
}
