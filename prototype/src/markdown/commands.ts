import { EditorSelection, type ChangeSpec, type EditorState, type StateCommand } from '@codemirror/state'
import { EditorView, type KeyBinding } from '@codemirror/view'
import { blockAt } from './blocks'
import { lookup, options } from './config'
import { parseInline } from './inline'

export function prefix(text: string) {
  const quote = /^(?:[ \t]*>[ \t]?)+/.exec(text)?.[0] ?? ''
  const rest = text.slice(quote.length)
  const list = /^([ \t]*)([-+*]|\d{1,9}[.)])(?:([ \t]+)(?:(\[[ xX]\])(?:[ \t]+|$))?|$)/.exec(rest)
  const indent = list?.[1] ?? ''
  const marker = list?.[2] ?? ''
  const task = list?.[4]
  const length = quote.length + (list?.[0].length ?? 0)
  return {
    quote,
    indent,
    marker,
    task,
    length,
    taskOffset: task ? quote.length + indent.length + marker.length + list![3].length : -1,
  }
}

type CommandTarget = Parameters<StateCommand>[0]

export function toggleTaskAt({ state, dispatch }: CommandTarget, pos: number) {
  if (state.readOnly || blockAt(state, pos)) return false
  const line = state.doc.lineAt(pos)
  const { task, taskOffset } = prefix(line.text)
  if (!task) return false
  const from = line.from + taskOffset + 1
  dispatch(
    state.update({
      changes: { from, to: from + 1, insert: task[1] === ' ' ? 'x' : ' ' },
      userEvent: 'input.task',
    }),
  )
  return true
}

export const toggleTask: StateCommand = (target) => toggleTaskAt(target, target.state.selection.main.head)

export const continueList: StateCommand = ({ state, dispatch }) => {
  const { from, empty } = state.selection.main
  if (!empty || state.readOnly || state.selection.ranges.length > 1 || blockAt(state, from)) return false
  const line = state.doc.lineAt(from)
  const { quote, marker, indent, task, length } = prefix(line.text)
  if (!(quote || marker) || from < line.from + length) return false
  let change
  if (!line.text.slice(length).trim()) {
    const insert = marker ? quote : quote.replace(/>[ \t]?$/, '')
    change = { from: line.from, to: line.to, insert }
  } else {
    const next = marker.replace(/^\d+/, (n) => String(Number(n) + 1).padStart(n.length, '0'))
    const insert = '\n' + quote + indent + (marker ? next + ' ' : '') + (task ? '[ ] ' : '')
    change = { from, insert }
  }
  dispatch(
    state.update({
      changes: change,
      selection: { anchor: change.from + change.insert.length },
      scrollIntoView: true,
      userEvent: 'input.type',
    }),
  )
  return true
}

function level(out: boolean): StateCommand {
  return ({ state, dispatch }) => {
    if (state.readOnly) return false
    const { from, to } = state.selection.main
    const changes: ChangeSpec[] = []
    for (let line = state.doc.lineAt(from); ; line = state.doc.lineAt(line.to + 1)) {
      const { quote, marker, indent } = prefix(line.text)
      const inCode = blockAt(state, line.from)?.value.kind === 'fence'
      if (quote && !marker && !inCode) {
        const pos = line.from + quote.lastIndexOf('>')
        changes.push(out ? { from: pos, to: line.from + quote.length } : { from: pos, insert: '> ' })
      } else if ((marker && !inCode) || inCode || from !== to) {
        const pos = line.from + (inCode ? 0 : quote.length)
        const spaces = marker && !inCode ? indent : line.text
        const width = /^(?:\t| {1,2})/.exec(spaces)?.[0].length ?? 0
        if (!out) changes.push({ from: pos, insert: '  ' })
        else if (width) changes.push({ from: pos, to: pos + width })
      }
      if (line.to + 1 >= to) break
    }
    if (!changes.length) return false
    const set = state.changes(changes)
    dispatch(state.update({ changes: set, selection: state.selection.map(set, 1), userEvent: 'input.indent' }))
    return true
  }
}
export const indent = level(false)
export const outdent = level(true)

function wrap(mark: string): StateCommand {
  return ({ state, dispatch }) => {
    if (state.readOnly) return false
    const change = state.changeByRange((range) => {
      const { from, to } = range
      const n = mark.length
      const text = state.sliceDoc(from, to)
      const inside = from >= n && state.sliceDoc(from - n, from) === mark && state.sliceDoc(to, to + n) === mark
      const outside = text.length >= 2 * n && text.startsWith(mark) && text.endsWith(mark)
      const shift = inside ? -n : outside ? 0 : n
      const value = inside ? text : outside ? text.slice(n, -n) : mark + text + mark
      const start = from + shift,
        end = to + shift - (outside && !inside ? 2 * n : 0)
      return {
        changes: { from: inside ? from - n : from, to: inside ? to + n : to, insert: value },
        range: range.anchor > range.head ? EditorSelection.range(end, start) : EditorSelection.range(start, end),
      }
    })
    dispatch(state.update(change, { scrollIntoView: true, userEvent: 'input.format' }))
    return true
  }
}

export const toggleBold = wrap('**')
export const toggleItalic = wrap('*')
export const toggleCode = wrap('`')
export const toggleStrikethrough = wrap('~~')

function makeLink({ state, dispatch }: CommandTarget, url: string) {
  const { from, to, empty } = state.selection.main
  if (state.readOnly || empty) return false
  const label = state.sliceDoc(from, to)
  const insert = '[' + label + '](' + url + ')'
  dispatch(
    state.update({
      changes: { from, to, insert },
      selection: { anchor: from + insert.length - (url ? 0 : 1) },
      scrollIntoView: true,
      userEvent: url ? 'input.paste' : 'input.format',
    }),
  )
  return true
}

export const insertLink: StateCommand = (target) => makeLink(target, '')
export const pasteLinks = EditorView.domEventHandlers({
  paste(event, view) {
    if (view.state.selection.main.empty) return false
    const url = event.clipboardData?.getData('text/plain').trim()
    if (
      !url ||
      !/^(?:https?|paradox):\/\/[^\s<>]+$/i.test(url) ||
      inCode(view.state, view.state.selection.main.from)
    )
      return false
    return makeLink(view, url)
  },
})

export function inCode(state: EditorState, pos: number) {
  const kind = blockAt(state, pos)?.value.kind
  if (kind === 'fence' || kind === 'properties') return true
  const line = state.doc.lineAt(pos)
  if (!line.text.includes('`')) return false
  const offset = pos - line.from
  return parseInline(line.text, state.field(lookup)).some(
    (s) => s.kind === 'code' && s.from < offset && offset < s.to,
  )
}

export function targetAt(state: EditorState) {
  const { head } = state.selection.main
  const line = state.doc.lineAt(head)
  if (inCode(state, head)) return
  const span = parseInline(line.text, state.field(lookup)).find(
    (s) => s.target && line.from + s.from <= head && line.from + s.to >= head,
  )
  return span?.target
}

function follow(how: 'here' | 'beside'): StateCommand {
  return ({ state }) => {
    const target = targetAt(state)
    if (!target) return false
    state.facet(options).open(target, how)
    return true
  }
}

export const openLink = follow('here')
export const openLinkBeside = follow('beside')

export const markdownKeymap: readonly KeyBinding[] = [
  { key: 'Mod-b', run: toggleBold },
  { key: 'Mod-i', run: toggleItalic },
  { key: 'Mod-Shift-c', run: toggleCode },
  { key: 'Mod-Shift-x', run: toggleStrikethrough },
  { key: 'Mod-k', run: insertLink },
  { key: 'Mod-Enter', run: openLink },
  { key: 'Mod-Enter', run: toggleTask },
  { key: 'Mod-Shift-Enter', run: openLinkBeside },
  { key: 'Alt-Enter', run: openLink },
  { key: 'Enter', run: continueList },
  { key: 'Tab', run: indent, shift: outdent },
]
