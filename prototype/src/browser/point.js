/**
 * Lets a person point at one part of a page. It resolves with what they chose, or with null.
 *
 * The Mac window runs this function inside a web page, in a world of its own that the page
 * cannot see. So it may use nothing from outside itself, and everything it returns is text.
 */
export function point(doc) {
  const win = doc.defaultView
  win.paradoxStopPointing?.()
  const kinds = { a: 'Link', button: 'Button', img: 'Picture', svg: 'Picture', picture: 'Picture', video: 'Video', input: 'Field', textarea: 'Field', select: 'Field', table: 'Table', td: 'Cell', th: 'Cell', tr: 'Row', ul: 'List', ol: 'List', li: 'List entry', form: 'Form', nav: 'Menu', header: 'Top of the page', footer: 'End of the page', p: 'Text', span: 'Text', blockquote: 'Quote', iframe: 'Frame' }
  const kindOf = el => (/^h[1-6]$/.test(el.localName) ? 'Heading' : kinds[el.localName] ?? 'Part')
  const wordsOf = el => (el.getAttribute('aria-label') || el.getAttribute('alt') || el.getAttribute('placeholder') || el.innerText || '').replace(/\s+/g, ' ').trim()
  const short = (text, most) => (text.length > most ? text.slice(0, most - 1).trimEnd() + '…' : text)
  const nameOf = el => {
    const words = wordsOf(el)
    return words ? `${kindOf(el)} “${short(words, 40)}”` : kindOf(el)
  }
  /** Short enough to read and exact enough to find the place again. */
  const pathTo = el => {
    const parts = []
    for (let at = el; at && at !== doc.documentElement && parts.length < 5; at = at.parentElement) {
      if (at.id) { parts.unshift('#' + win.CSS.escape(at.id)); break }
      const same = [...(at.parentElement?.children ?? [])].filter(x => x.localName === at.localName)
      parts.unshift(at.localName + (same.length > 1 ? `:nth-of-type(${same.indexOf(at) + 1})` : ''))
    }
    return parts.join(' > ')
  }

  return new Promise(resolve => {
    // Styles go through the object model, because many sites forbid style attributes.
    const add = styles => {
      const el = doc.createElement('div')
      el.setAttribute('aria-hidden', 'true')
      Object.assign(el.style, { all: 'initial', position: 'fixed', pointerEvents: 'none', zIndex: '2147483647', display: 'none', ...styles })
      doc.documentElement.append(el)
      return el
    }
    const frame = add({ border: '2px solid #2f6bff', borderRadius: '5px', background: 'rgba(47, 107, 255, 0.13)', boxSizing: 'border-box', boxShadow: '0 0 0 2px #fff, 0 0 0 3px rgba(0, 0, 0, 0.25)' })
    const label = add({ background: '#2f6bff', color: '#fff', font: '500 12px/22px system-ui, sans-serif', padding: '0 8px', borderRadius: '5px', whiteSpace: 'nowrap', maxWidth: '90vw', overflow: 'hidden', textOverflow: 'ellipsis', boxShadow: '0 0 0 2px #fff, 0 0 0 3px rgba(0, 0, 0, 0.25)' })
    let chosen = null

    const show = el => {
      if (!el || el === doc.documentElement || el === frame || el === label) return
      chosen = el
      const box = el.getBoundingClientRect()
      Object.assign(frame.style, { display: 'block', left: box.left - 4 + 'px', top: box.top - 4 + 'px', width: box.width + 8 + 'px', height: box.height + 8 + 'px' })
      label.textContent = nameOf(el)
      label.style.display = 'block'
      const { width } = label.getBoundingClientRect()
      Object.assign(label.style, { left: Math.max(4, Math.min(box.left - 4, win.innerWidth - width - 4)) + 'px', top: (box.top > 38 ? box.top - 34 : Math.min(box.bottom + 12, win.innerHeight - 26)) + 'px' })
    }
    const end = result => {
      for (const [type, listener] of listeners) win.removeEventListener(type, listener, true)
      frame.remove()
      label.remove()
      delete win.paradoxStopPointing
      resolve(result)
    }
    const choose = () => {
      if (!chosen?.isConnected) return
      const box = chosen.getBoundingClientRect()
      const html = chosen.cloneNode(true)
      // What somebody typed into a page is not part of the page.
      for (const field of [html, ...html.querySelectorAll('input, textarea')]) field.removeAttribute?.('value')
      end({ name: nameOf(chosen), kind: chosen.localName, words: short(wordsOf(chosen), 200), path: pathTo(chosen), html: short(html.outerHTML, 2000), box: { x: box.x, y: box.y, width: box.width, height: box.height } })
    }
    const quiet = event => { event.preventDefault(); event.stopImmediatePropagation() }
    const steps = {
      ArrowUp: el => (el.parentElement === doc.documentElement ? null : el.parentElement), ArrowDown: el => el.firstElementChild,
      ArrowLeft: el => el.previousElementSibling, ArrowRight: el => el.nextElementSibling,
    }
    const listeners = [
      ['pointermove', event => show(doc.elementFromPoint(event.clientX, event.clientY))],
      ...['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'dblclick', 'contextmenu', 'touchstart', 'touchend'].map(type => [type, quiet]),
      ['click', event => { quiet(event); if (event.detail) show(doc.elementFromPoint(event.clientX, event.clientY)); choose() }],
      ['keydown', event => {
        if (event.metaKey || event.ctrlKey || event.altKey || event.key === 'Tab') return
        quiet(event)
        if (event.key === 'Escape') end(null)
        else if (event.key === 'Enter' || event.key === ' ') choose()
        else if (steps[event.key]) {
          const next = chosen ? steps[event.key](chosen) : doc.querySelector('h1') ?? doc.querySelector('h2, main, body > *')
          next?.scrollIntoView({ block: 'nearest' })
          show(next)
        }
      }],
      ['scroll', () => { if (chosen) show(chosen) }],
    ]
    for (const [type, listener] of listeners) win.addEventListener(type, listener, { capture: true, passive: false })
    win.paradoxStopPointing = () => end(null)
  })
}
