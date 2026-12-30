import { StateField, type EditorState, type Range } from '@codemirror/state'
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view'
import { blocks, cells, type Block } from './blocks'
import { isLive, lookup, options, type Evidence } from './config'
import { editAt, element, icon, verdict } from './widgets'

function properties(raw: string, view: EditorView) {
  const list = element('dl', 'lm-properties')
  list.setAttribute('aria-label', 'Note properties')
  list.tabIndex = 0
  let offset = 0
  for (const line of raw.split('\n').slice(0, -1)) {
    const match = /^([^#:\s][^:]*):\s*(.*)/.exec(line)
    if (match) {
      const name = match[1]
      const key = element('dt', '', name[0].toUpperCase() + name.slice(1))
      const value = element('dd', '', match[2])
      if (/^(tags|aliases)$/i.test(name) && /^\[.*\]$/.test(match[2])) {
        const items = match[2].slice(1, -1).split(',').map(s => s.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean)
        value.textContent = ''
        for (const item of items) {
          if (value.childNodes.length) value.append(', ')
          if (name.toLowerCase() === 'aliases') { value.append(item); continue }
          const tag = element('button', 'lm-property-tag', item)
          tag.type = 'button'
          tag.onclick = e => {
            e.stopPropagation()
            view.state.facet(options).open({ kind: 'tag', to: item }, 'here')
          }
          value.append(tag)
        }
      }
      key.dataset.offset = String(offset)
      value.dataset.offset = String(offset + match[0].length - match[2].length)
      list.append(key, value)
    } else if (/^\s+-\s+/.test(line) && list.lastElementChild) {
      const value = list.lastElementChild
      value.textContent += (value.textContent ? ', ' : '') + line.replace(/^\s+-\s+/, '')
    }
    offset += line.length + 1
  }
  if (!list.children.length) list.append(element('dt', '', 'Properties'))
  return editable(list, view)
}

function editable(dom: HTMLElement, view: EditorView) {
  dom.onmousedown = (e) => e.preventDefault()
  dom.onclick = (e) => editAt(view, dom, Number((e.target as HTMLElement).dataset.offset ?? 0))
  dom.onkeydown = (e) => {
    if ((e.target as Element).closest('button')) return
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      editAt(view, dom, Number((e.target as HTMLElement).dataset.offset ?? 0))
    }
  }
  return dom
}

function table(raw: string, view: EditorView) {
  const wrap = element('div', 'lm-table-wrap')
  const table = element('table', 'lm-table')
  table.setAttribute('aria-label', 'Markdown table')
  const lines = raw.split('\n')
  const align = cells(lines[1]).map(({ text }) =>
    text.endsWith(':') ? (text.startsWith(':') ? 'center' : 'right') : 'left',
  )
  let offset = 0
  const head = table.createTHead(),
    body = table.createTBody()
  for (const [i, line] of lines.entries()) {
    if (i !== 1) {
      const row = (i === 0 ? head : body).insertRow()
      for (const [j, cell] of cells(line).entries()) {
        const node = element(i === 0 ? 'th' : 'td', '', cell.text)
        node.dataset.offset = String(offset + cell.offset)
        node.style.textAlign = align[j] ?? 'left'
        if (i === 0) node.scope = 'col'
        node.tabIndex = 0
        row.append(node)
      }
    }
    offset += line.length + 1
  }
  wrap.append(table)
  return editable(wrap, view)
}

function evidenceCard(view: EditorView, address: string, evidence: Evidence, editing: boolean) {
  const { excerpt, state, detail, label, action } = evidence
  const card = element('figure', 'lm-card lm-state-' + state)
  card.setAttribute('aria-label', label + ', ' + (detail || verdict[state]))
  const caption = element('figcaption', 'lm-caption')
  const navigate = (event: MouseEvent) => {
    view.state
      .facet(options)
      .open({ kind: 'evidence', to: address }, event.metaKey || event.ctrlKey ? 'beside' : 'here')
  }
  const path = element('button', 'lm-path', excerpt?.path ?? label)
  path.type = 'button'
  path.title = label
  path.onclick = navigate
  if (state === 'failed') caption.append(icon('failed'))
  else if (!excerpt?.lines.length && state !== 'none') caption.classList.add('lm-evidence', 'lm-state-' + state)
  caption.append(path)
  if (!editing) card.append(caption)
  if (excerpt?.lines.length) {
    const code = element('div', 'lm-lines')
    const rail = element('span', 'lm-rail lm-proof-' + (evidence.proof ?? state))
    rail.setAttribute('aria-hidden', 'true')
    code.append(rail)
    const source = element('div', 'lm-excerpt')
    let before = excerpt.from,
      after = excerpt.from
    for (const [i, text] of excerpt.lines.entries()) {
      const mark = excerpt.marks?.[i]
      const row = element('div', 'lm-saved' + (mark ? ' lm-' + mark : ''))
      const sign = mark === 'add' ? '+' : mark === 'del' ? '−' : ''
      const number = mark === 'del' ? before : after
      if (mark !== 'del') after++
      if (mark !== 'add') before++
      row.append(
        element('span', 'lm-number', String(number)),
        element('span', 'lm-sign', sign),
        element('span', 'lm-saved-text', text),
      )
      source.append(row)
    }
    code.append(source)
    card.append(code)
  }
  const foot = element('div', 'lm-detail')
  if (detail || state !== 'none') foot.append(element('span', '', detail ?? verdict[state]))
  if (action) {
    const button = element('button', 'lm-action', action)
    button.type = 'button'
    const review = view.state.facet(options).review
    button.onclick = review && (address.startsWith('paradox://check/') || excerpt && state === 'stale')
      ? () => review(address, view.posAtDOM(card))
      : navigate
    foot.append(button)
  }
  if (foot.childNodes.length) card.append(foot)
  card.onmousedown = (e) => {
    if (!(e.target as Element).closest('button')) e.preventDefault()
  }
  if (!editing)
    card.onclick = (e) => {
      if (!(e.target as Element).closest('button')) editAt(view, card, 1)
    }
  return card
}

export class Preview extends WidgetType {
  readonly block: Block
  readonly raw: string
  readonly revision: unknown
  readonly editing: boolean
  constructor(block: Block, raw: string, revision: unknown, editing = false) {
    super()
    this.block = block
    this.raw = raw
    this.revision = revision
    this.editing = editing
  }
  eq(other: Preview) {
    return (
      other.block.kind === this.block.kind &&
      this.raw === other.raw &&
      this.revision === other.revision &&
      this.editing === other.editing
    )
  }
  toDOM(view: EditorView) {
    if (this.block.kind === 'properties' || this.block.kind === 'table') {
      const dom = this.block.kind === 'properties' ? properties(this.raw, view) : table(this.raw, view)
      const height = this.block.kind === 'properties' ? 'var(--lead-ui)' : 'var(--lead-code)'
      dom.style.minHeight = 'calc(' + this.raw.split('\n').length + ' * ' + height + ')'
      return dom
    }
    const address = this.block.info
    const evidence = view.state.facet(options).evidence?.(address)
    return evidenceCard(
      view,
      address,
      evidence ?? {
        state: 'none',
        label: this.raw.slice(this.raw.indexOf('[') + 1, this.raw.indexOf('](')),
        detail: 'Source unavailable.',
      },
      this.editing,
    )
  }
}

// The default caret at zero should not expand properties before the first interaction.
export const interacted = StateField.define<boolean>({
  create: (state) => state.selection.main.head !== 0,
  update: (value, tr) => value || !!tr.selection || tr.docChanged,
})

function render(state: EditorState, from: number, to: number) {
  const added: Range<Decoration>[] = []
  const index = state.field(blocks)
  index.ranges.between(from, to, (a, b, block) => {
    if (block.kind === 'fence') return
    const editing = state.field(interacted) && state.selection.ranges.some((r) => r.head >= a && r.head <= b)
    if (editing && block.kind !== 'evidence') return
    const widget = new Preview(
      block,
      state.sliceDoc(a, b),
      block.kind === 'evidence' ? state.field(lookup) : null,
      editing,
    )
    if (editing) added.push(Decoration.widget({ block: true, side: 1, widget }).range(b))
    else added.push(Decoration.replace({ block: true, widget }).range(a, b))
  })
  return added
}

function rebuild(state: EditorState) {
  return isLive(state) ? Decoration.set(render(state, 0, state.doc.length), true) : Decoration.none
}

export const previews = StateField.define<DecorationSet>({
  create: rebuild,
  update(decorations, tr) {
    const { state, startState } = tr
    if (!isLive(state)) return Decoration.none
    if (!isLive(startState) || state.field(lookup) !== startState.field(lookup)) return rebuild(state)
    if (!tr.selection && !tr.docChanged) return decorations
    const index = state.field(blocks)
    let set = decorations.map(tr.changes)
    const regions = tr.docChanged ? index.dirty.slice() : []
    if (tr.selection) {
      const heads = [...startState.selection.map(tr.changes).ranges, ...state.selection.ranges]
      for (const { head } of heads) {
        index.ranges.between(head, head, (from, to, block) => {
          if (block.kind !== 'fence' && !regions.some((r) => r.from <= from && r.to >= to))
            regions.push({ from, to })
        })
      }
    }
    for (const { from, to } of regions) {
      set = set.update({
        filterFrom: from,
        filterTo: to,
        filter: (a, b) => b < from || a > to,
        add: render(state, from, to),
        sort: true,
      })
    }
    return set
  },
  provide: (field) => EditorView.decorations.from(field),
})
