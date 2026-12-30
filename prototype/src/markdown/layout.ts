import type { EditorView } from '@codemirror/view'
import { blockAt } from './blocks'
import { Preview } from './blockview'
import { LabelWidget } from './widgets'

// Measure only the touched lines. Short markers flow normally. A destination that
// would add a row may extend into the margin, then scroll within its own line.
export function fitRevealed(view: EditorView) {
  const frames = view.contentDOM.querySelectorAll<HTMLElement>('.lm-reveal, .lm-source-block')
  if (!frames.length) return
  const measure = document.createElement('div')
  measure.className = 'lm-measure'
  measure.setAttribute('aria-hidden', 'true')
  measure.inert = true
  const width =
    view.contentDOM.getBoundingClientRect().width -
    2 * parseFloat(getComputedStyle(view.contentDOM).paddingInlineStart)
  if (width <= 0) return
  measure.style.width = width + 'px'
  view.scrollDOM.append(measure)
  for (const frame of frames) {
    const line = frame.firstElementChild as HTMLElement
    if (!line) continue
    if (frame.classList.contains('lm-source-block')) {
      const block = blockAt(view.state, view.posAtDOM(line))
      if (!block) continue
      const widget = new Preview(block.value, view.state.sliceDoc(block.from, block.to), null)
      const preview = widget.toDOM(view)
      measure.replaceChildren(preview)
      const content = preview.querySelector('.lm-caption') ?? preview
      frame.style.minHeight = content.getBoundingClientRect().height + 'px'
      continue
    }
    const copy = line.cloneNode(true) as HTMLElement
    const compact = line.cloneNode(true) as HTMLElement
    for (const mark of compact.querySelectorAll<HTMLElement>('.lm-mark')) {
      if (mark.dataset.lmImage) mark.replaceWith(new LabelWidget('image', mark.dataset.lmImage).toDOM(view))
      else if (mark.dataset.lmKind) {
        mark.textContent = mark.dataset.lmKind
        mark.className = 'lm-symbol'
      } else mark.remove()
    }
    if (!compact.childNodes.length) compact.append(document.createElement('br'))
    measure.replaceChildren(compact, copy)
    const height = compact.getBoundingClientRect().height
    if (!height) continue
    frame.style.minHeight = height + 'px'
    frame.removeAttribute('data-lm-limit')
    if (copy.querySelector('.lm-address') && copy.getBoundingClientRect().height > height + 1) {
      copy.dataset.lmLimit = frame.dataset.lmLimit = ''
      for (const fraction of [0.7, 0.5, 0.35, 0.25, 0.15, 0.1]) {
        const limit = Math.ceil(width * fraction) + 'px'
        copy.style.setProperty('--lm-address-width', limit)
        frame.style.setProperty('--lm-address-width', limit)
        if (copy.getBoundingClientRect().height <= height + 1) break
      }
    }
    let size = width
    while (copy.getBoundingClientRect().height > height + 1 && size < width * 16) {
      size = Math.ceil(size * 1.12)
      copy.style.width = size + 'px'
    }
    const available = Math.max(0, view.scrollDOM.clientWidth - width)
    const margin = Math.min(size - width, available * 0.8)
    const shift = Math.min(margin, available * 0.4)
    frame.style.marginInlineEnd = -shift + 'px'
    frame.style.marginInlineStart = shift - margin + 'px'
    frame.style.setProperty('--lm-line-width', size + 'px')
  }
  measure.remove()
}

// CM scrolls the editor, but it doesn't know about a long link's inner scroller.
export function followCaret(view: EditorView) {
  view.requestMeasure({
    key: followCaret,
    read(view) {
      const pos = view.state.selection.main.head
      const { node } = view.domAtPos(pos)
      const parent = node.nodeType === Node.ELEMENT_NODE ? (node as HTMLElement) : node.parentElement
      const scroller = parent?.closest<HTMLElement>('[data-lm-limit] .lm-address, .lm-reveal, .lm-source-block')
      if (!scroller || scroller.scrollWidth <= scroller.clientWidth) return
      const caret = view.coordsAtPos(pos)
      if (!caret) return
      const box = scroller.getBoundingClientRect()
      const margin = Math.min(box.width / 4, view.defaultCharacterWidth * 3)
      if (caret.left < box.left + margin) return { scroller, delta: caret.left - box.left - margin }
      if (caret.right > box.right - margin) return { scroller, delta: caret.right - box.right + margin }
    },
    write(change) {
      if (change) change.scroller.scrollLeft += change.delta
    },
  })
}
