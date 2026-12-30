import { EditorState, Prec, type Extension } from '@codemirror/state'
import { closeHoverTooltips, EditorView, hoverTooltip, keymap, placeholder } from '@codemirror/view'
import { standardKeymap } from '@codemirror/commands'
import { isLive, liveMode, lookup, options, type LiveMarkdownOptions, type Target } from './config'
import { interacted, previews } from './blockview'
import { blocks } from './blocks'
import { markdownKeymap, pasteLinks } from './commands'
import { completions } from './completion'
import { rendering } from './render'
import { element } from './widgets'
import './live.css'

export {
  isLive,
  setLive,
  refreshLinks,
  type LiveMarkdownOptions,
  type Evidence,
  type Target,
  type LinkState,
} from './config'

export {
  toggleBold,
  toggleItalic,
  toggleCode,
  toggleStrikethrough,
  insertLink,
  openLink,
  openLinkBeside,
  toggleTask,
  continueList,
  indent,
  outdent,
  markdownKeymap,
} from './commands'

const preview = hoverTooltip((view, pos) => {
  if (!isLive(view.state)) return null
  const { node } = view.domAtPos(pos)
  const link = node.parentElement?.closest<HTMLElement>('.lm-note, .lm-missing')
  if (!link?.dataset.lmLink) return null
  const target = JSON.parse(link.dataset.lmLink) as Target
  const info = view.state.facet(options).preview?.(target)
  if (!info) return null
  const from = view.posAtDOM(link)
  return {
    pos: from, end: from + (link.textContent?.length ?? 0),
    create() {
      const dom = element('div', 'lm-preview')
      dom.append(element('b', '', info.title), element('p', '', info.detail))
      const close = () => view.dispatch({ effects: closeHoverTooltips })
      const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
      window.addEventListener('keydown', escape)
      window.addEventListener('scroll', close, true)
      return { dom, destroy() {
        window.removeEventListener('keydown', escape)
        window.removeEventListener('scroll', close, true)
      } }
    },
  }
}, { hoverTime: 480, hideOnChange: true })

export function liveMarkdown(config: LiveMarkdownOptions): Extension {
  return [
    // Split on LF alone so opening or formatting mixed line endings never drops a CR.
    EditorState.lineSeparator.of('\n'),
    options.of(config),
    liveMode,
    lookup,
    blocks,
    interacted,
    previews,
    EditorView.editorAttributes.compute([liveMode], (state) => ({
      class: isLive(state) ? 'lm-editor' : 'lm-editor lm-source',
    })),
    EditorView.contentAttributes.of({ 'aria-label': 'Markdown note' }),
    EditorView.lineWrapping,
    rendering,
    config.preview ? preview : [],
    pasteLinks,
    completions,
    Prec.high(keymap.of(markdownKeymap)),
    keymap.of(standardKeymap),
    config.placeholder ? placeholder(config.placeholder) : [],
  ]
}
