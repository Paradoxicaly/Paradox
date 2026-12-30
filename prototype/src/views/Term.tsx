import { FitAddon } from '@xterm/addon-fit'
import { Terminal, type ITheme } from '@xterm/xterm'
import '@xterm/xterm/css/xterm.css'
import { useEffect, useRef, useState } from 'react'
import { Copy } from './Prose'
import { isDark, ui, useUi } from '../state/ui'
import { wasExpected } from '../ui/focus'

/** The terminal's palette comes from the same tokens as everything else. The proof color is never in it. */
function theme(): ITheme {
  const css = getComputedStyle(document.documentElement)
  const v = (name: string) => css.getPropertyValue('--' + name).trim()
  const dark = isDark(ui.get())
  return {
    background: v('canvas'), foreground: v('ink'), cursor: v('ink'), cursorAccent: v('canvas'), selectionBackground: v('selected'),
    black: dark ? '#4b4f57' : '#202124', red: v('failed'), green: v('added'), yellow: v('needs'),
    blue: dark ? '#b7bfca' : '#475063', magenta: dark ? '#d3bfe0' : '#6d4a7e', cyan: dark ? '#a9cfd0' : '#2c6264', white: dark ? '#d8dbe1' : '#5a606b',
    brightBlack: v('ink-3'), brightRed: v('failed'), brightGreen: v('added'), brightYellow: v('needs'),
    brightBlue: dark ? '#cdd4de' : '#38404f', brightMagenta: dark ? '#e2d2ec' : '#59396a', brightCyan: dark ? '#c2e0e1' : '#1f4d4f', brightWhite: v('ink'),
    scrollbarSliderBackground: dark ? '#ffffff22' : '#20212422', scrollbarSliderHoverBackground: dark ? '#ffffff38' : '#20212438', scrollbarSliderActiveBackground: dark ? '#ffffff4a' : '#2021244a',
  }
}

function Find({ term, close }: { term: Terminal; close: () => void }) {
  const [query, setQuery] = useState('')
  const [index, setIndex] = useState(0)
  const matches = useRef<{ row: number; col: number }[]>([])
  const find = (value: string, next = 0) => {
    if (value !== query) {
      matches.current = []
      const buffer = term.buffer.active
      const word = value.toLowerCase()
      for (let row = 0; word && row < buffer.length; row++) {
        const line = buffer.getLine(row)?.translateToString(true).toLowerCase() ?? ''
        for (let col = line.indexOf(word); col >= 0; col = line.indexOf(word, col + word.length)) {
          matches.current.push({ row, col })
        }
      }
      setQuery(value)
    }
    const count = matches.current.length
    setIndex(count ? (next + count) % count : 0)
    if (!count) { term.clearSelection(); return }
    const { col, row } = matches.current[(next + count) % count]
    term.scrollToLine(Math.max(0, row - Math.floor(term.rows / 2)))
    term.select(col, row, value.length)
  }
  const count = matches.current.length
  return (
    <div className="term-find">
      <input autoFocus className="field" type="text" aria-label="Find in terminal" placeholder="Find in terminal" value={query} onChange={e => find(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Escape') { e.preventDefault(); close() }
          if (e.key === 'Enter') { e.preventDefault(); find(query, index + (e.shiftKey ? -1 : 1)) }
        }} />
      {query && <span role="status">{count ? `${index + 1} of ${count}` : 'No matches'}</span>}
      <button type="button" className="btn quiet" onClick={() => find(query, index + 1)} disabled={!count}>Next</button>
      <button type="button" className="btn quiet" onClick={close}>Done</button>
    </div>
  )
}

export function Term({ label, attach, focus }: { label: string; attach: (term: Terminal) => () => void; focus?: boolean }) {
  const host = useRef<HTMLDivElement>(null)
  const current = useRef<Terminal | null>(null)
  const fit = useRef<FitAddon | null>(null)
  const [find, setFind] = useState(false)
  const [selection, setSelection] = useState('')
  const look = useUi(s => s.preset + isDark(s))

  useEffect(() => {
    const css = getComputedStyle(document.documentElement)
    const size = parseFloat(css.getPropertyValue('--text-code'))
    const term = new Terminal({
      fontFamily: css.getPropertyValue('--mono'), fontSize: size, lineHeight: 1.36, letterSpacing: 0, theme: theme(),
      cursorStyle: 'bar', cursorWidth: 2, scrollback: 5000, macOptionIsMeta: true, screenReaderMode: false, allowProposedApi: true, drawBoldTextInBrightColors: false,
      minimumContrastRatio: 4.5,
    })
    fit.current = new FitAddon()
    term.loadAddon(fit.current)
    term.open(host.current!)
    term.textarea?.setAttribute('aria-label', label)
    term.onSelectionChange(() => setSelection(term.getSelection()))
    term.attachCustomKeyEventHandler(e => {
      if (e.key === 'F6') return false
      if (!e.metaKey) return true
      if (e.type === 'keydown' && (e.code === 'KeyF' || e.code === 'KeyA')) {
        e.preventDefault()
        if (e.code === 'KeyF') setFind(true)
        else term.selectAll()
      }
      return false
    })
    current.current = term
    let detach: (() => void) | null = null
    let frame = 0
    // Rows drawn while the terminal is hidden measure every letter as 0 wide, and xterm then spreads them out.
    // It does not notice when the terminal is back, so draw everything again.
    let hidden = true
    const resize = () => {
      if (!host.current?.clientWidth || !host.current.clientHeight) return
      fit.current?.fit()
      detach ??= attach(term)
      if (!hidden) return
      hidden = false
      term.options.theme = theme() // the only public way to make it measure again
      term.refresh(0, term.rows - 1)
    }
    const watch = new ResizeObserver(([{ contentRect }]) => {
      if (!contentRect.width || !contentRect.height) hidden = true
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(resize)
    })
    watch.observe(host.current!)
    if (focus || wasExpected(host.current!)) term.focus()
    return () => { cancelAnimationFrame(frame); watch.disconnect(); detach?.(); term.dispose(); current.current = null }
  }, [attach])

  useEffect(() => {
    // Wait until the root element carries the new tokens.
    const frame = requestAnimationFrame(() => {
      const term = current.current
      if (!term) return
      term.options.theme = theme()
      const size = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--text-code'))
      if (term.options.fontSize !== size) term.options.fontSize = size
      if (host.current?.clientWidth) fit.current?.fit()
    })
    return () => cancelAnimationFrame(frame)
  }, [look])

  return (
    <div className="term">
      {find && current.current && <Find term={current.current} close={() => { setFind(false); current.current?.focus() }} />}
      {!!selection && !find && <div className="term-copy"><Copy text={selection} what="selection" /></div>}
      <div ref={host} className="term-host" onMouseDown={() => current.current?.focus()} />
    </div>
  )
}
