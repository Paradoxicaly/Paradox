import { EditorView, WidgetType } from '@codemirror/view'
import { blockAt } from './blocks'
import { toggleTaskAt } from './commands'
import type { LinkState } from './config'

export function element<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string) {
  const dom = document.createElement(tag)
  dom.className = cls
  if (text != null) dom.textContent = text
  return dom
}

const paths = {
  copy: 'M8 8h12v13H8z M4 16V3h12',
  failed: 'M5 5l14 14 M19 5 5 19',
}
export type Callout = 'note' | 'warning' | 'question' | 'decision'

export function icon(name: keyof typeof paths) {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('fill', 'none')
  svg.setAttribute('stroke', 'currentColor')
  svg.setAttribute('stroke-width', '1.8')
  svg.setAttribute('stroke-linejoin', 'round')
  svg.setAttribute('stroke-linecap', 'round')
  svg.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS(ns, 'path')
  path.setAttribute('d', paths[name])
  svg.append(path)
  return svg
}

export const verdict: Record<LinkState, string> = {
  applies: 'Applies to this version',
  stale: 'Out of date',
  failed: 'Failed',
  none: 'No proof',
}

export function editAt(view: EditorView, dom: HTMLElement, offset = 0) {
  const anchor = view.posAtDOM(dom) + offset
  view.dispatch({ selection: { anchor }, scrollIntoView: true })
  view.focus()
}

export class TaskWidget extends WidgetType {
  readonly checked: boolean
  constructor(checked: boolean) {
    super()
    this.checked = checked
  }
  eq(other: TaskWidget) {
    return this.checked === other.checked
  }
  toDOM(view: EditorView) {
    const input = element('input', 'lm-task')
    input.type = 'checkbox'
    input.checked = this.checked
    input.disabled = view.state.readOnly
    input.title = this.checked ? 'Mark incomplete' : 'Mark done'
    input.setAttribute('aria-label', input.title)
    input.onmousedown = (e) => e.preventDefault()
    input.onchange = () => {
      const keepFocus = document.activeElement === input
      const pos = view.posAtDOM(input)
      if (toggleTaskAt(view, pos) && keepFocus) view.focus()
    }
    return input
  }
}

export class LabelWidget extends WidgetType {
  readonly type: 'bullet' | 'image' | Callout
  readonly text: string
  constructor(type: LabelWidget['type'], text: string) {
    super()
    this.type = type
    this.text = text
  }
  eq(other: LabelWidget) {
    return this.type === other.type && this.text === other.text
  }
  toDOM(view: EditorView) {
    const dom = element('span', 'lm-symbol lm-' + this.type)
    if (this.type === 'bullet') {
      dom.textContent = this.text
      dom.setAttribute('aria-hidden', 'true')
    } else {
      if (this.type === 'image') dom.textContent = 'Image unavailable · ' + this.text
      else dom.textContent = this.text
      if (this.type === 'image') dom.setAttribute('role', 'img')
      const title = this.type === 'image' ? 'Image unavailable, ' + this.text : this.type + ' callout'
      dom.setAttribute('aria-label', title)
      dom.title = title
    }
    dom.onmousedown = (e) => e.preventDefault()
    dom.onclick = () => editAt(view, dom, 1)
    return dom
  }
}

export class CodeHeader extends WidgetType {
  readonly lang: string
  constructor(lang: string) {
    super()
    this.lang = lang
  }
  eq(other: CodeHeader) {
    return this.lang === other.lang
  }
  toDOM(view: EditorView) {
    const dom = element('span', 'lm-code-header')
    const label = element('span', 'lm-language', this.lang)
    label.onmousedown = (event) => event.preventDefault()
    label.onclick = () => editAt(view, dom)
    const button = element('button', 'lm-copy')
    button.type = 'button'
    button.title = 'Copy code'
    button.setAttribute('aria-label', button.title)
    button.append(icon('copy'))
    const status = element('span', 'lm-copy-status')
    status.setAttribute('role', 'status')
    button.onmousedown = (event) => event.preventDefault()
    button.onclick = async () => {
      const block = blockAt(view.state, view.posAtDOM(dom))
      if (!block) return
      const { doc } = view.state
      const start = doc.lineAt(block.from).to + 1
      const end = block.value.closed ? doc.lineAt(block.to).from - 1 : block.to
      try {
        await navigator.clipboard.writeText(start < end ? view.state.sliceDoc(start, end) : '')
        status.textContent = 'Copied'
      } catch {
        status.textContent = 'Copy unavailable'
      }
      setTimeout(() => {
        status.textContent = ''
      }, 1800)
    }
    dom.append(label, status, button)
    return dom
  }
}
