import {
  autocompletion,
  pickedCompletion,
  type Completion,
  type CompletionContext,
  type CompletionResult,
} from '@codemirror/autocomplete'
import { lookup, options } from './config'
import { inCode } from './commands'

function applyLink(text: string, create = false): Completion['apply'] {
  return (view, completion, from, to) => {
    const { state } = view
    const rest = state.sliceDoc(to, state.doc.lineAt(to).to)
    const ending = /^[^\[\]#|]*(?=\]\])/.exec(rest)
    if (ending) to += ending[0].length + 2
    const insert = text + (ending || !/^[#|]/.test(rest) ? ']]' : '')
    view.dispatch({
      changes: { from, to, insert },
      selection: { anchor: from + insert.length },
      scrollIntoView: true,
      annotations: pickedCompletion.of(completion),
      userEvent: 'input.complete',
    })
    if (create) state.facet(options).create?.(text)
  }
}

export function completeMarkdown({ state, pos }: CompletionContext): CompletionResult | null {
  const line = state.doc.lineAt(pos)
  const before = line.text.slice(0, pos - line.from)
  const wiki = /\[\[([^\[\]|]*)$/.exec(before)
  const tag = /(?:^|[\s(])#([\p{L}\p{N}_/-]*)$/u.exec(before)
  if (!(wiki || tag) || inCode(state, pos)) return null
  const api = state.facet(options)
  const resolve = state.field(lookup)
  if (wiki) {
    const hash = wiki[1].indexOf('#')
    if (hash >= 0) {
      const name = wiki[1].slice(0, hash)
      const headings = api.headings?.(resolve(name) ?? name) ?? []
      return {
        from: pos - wiki[1].length + hash + 1,
        options: headings.map((label) => ({ label, apply: applyLink(label) })),
      }
    }
    const query = wiki[1].trim()
    const items: Completion[] = []
    const notes = api.notes()
    const counts = new Map<string, number>()
    for (const { title } of notes) counts.set(title.toLowerCase(), (counts.get(title.toLowerCase()) ?? 0) + 1)
    for (const { title, folder, aliases } of notes) {
      const qualified = counts.get(title.toLowerCase())! > 1
      const path = qualified ? (folder ?? '') + '/' + title : title
      items.push({ label: title, detail: folder, apply: applyLink(qualified ? path + '|' + title : title) })
      for (const alias of aliases ?? []) {
        items.push({
          label: alias,
          detail: [title, folder].filter(Boolean).join(' · '),
          apply: applyLink(path + '|' + alias),
        })
      }
    }
    if (query && !query.endsWith('/') && !resolve(query) && api.create) {
      items.push({
        label: query,
        displayLabel: 'Create “' + query + '”',
        section: { name: 'Create', header: () => document.createElement('li') },
        apply: applyLink(query, true),
        type: 'create',
      })
    }
    return { from: pos - wiki[1].length, options: items }
  }
  return {
    from: pos - tag![1].length,
    options: (api.tags?.() ?? []).map((t) => ({ label: t.replace(/^#/, '') })),
  }
}

export const completions = autocompletion({
  override: [completeMarkdown],
  icons: false,
  interactionDelay: 0,
  tooltipClass: () => 'lm-completions',
  optionClass: (completion) => (completion.type === 'create' ? 'lm-create' : ''),
})
