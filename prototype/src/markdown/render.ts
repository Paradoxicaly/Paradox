import { RangeSet, type Line, type Range } from '@codemirror/state'
import {
  BlockWrapper,
  Decoration,
  type DecorationSet,
  EditorView,
  ViewPlugin,
  type ViewUpdate,
} from '@codemirror/view'
import { blocks, type Block } from './blocks'
import { fitRevealed, followCaret } from './layout'
import { previews } from './blockview'
import { highlight } from './code'
import { prefix } from './commands'
import { isLive, lookup, options, type Target } from './config'
import { parseInline, type Span } from './inline'
import { type Callout, CodeHeader, LabelWidget, TaskWidget, verdict } from './widgets'

const muted = Decoration.mark({ class: 'lm-mark' })
const reveal = BlockWrapper.create({ tagName: 'div', attributes: { class: 'lm-reveal' } })
const codeGroup = BlockWrapper.create({ tagName: 'div', attributes: { class: 'lm-code-block' } })
const raw = BlockWrapper.create({ tagName: 'div', attributes: { class: 'lm-source-block' } })
const hidden = Decoration.replace({})
const rule = /^ {0,3}(?:\*(?:\s*\*){2,}|-(?:\s*-){2,}|_(?:\s*_){2,})\s*$/

class Renderer {
  decorations: DecorationSet = Decoration.none
  frames: RangeSet<BlockWrapper> = RangeSet.empty
  needsLayout = false
  cache = new Map<string, Span[]>()

  constructor(view: EditorView) {
    this.draw(view)
  }
  update(u: ViewUpdate) {
    const refresh = u.state.field(lookup) !== u.startState.field(lookup)
    if (refresh) this.cache.clear()
    if (
      u.docChanged ||
      u.viewportChanged ||
      u.selectionSet ||
      refresh ||
      isLive(u.startState) !== isLive(u.state)
    ) {
      this.draw(u.view)
      if (this.needsLayout && (u.docChanged || u.selectionSet)) followCaret(u.view)
    }
  }

  docViewUpdate(view: EditorView) {
    if (this.needsLayout) fitRevealed(view)
  }

  draw(view: EditorView) {
    this.frames = RangeSet.empty
    this.needsLayout = false
    const { state } = view
    if (!isLive(state)) {
      this.decorations = Decoration.none
      return
    }
    const { doc } = state
    const frames: Range<BlockWrapper>[] = []
    const output: Range<Decoration>[] = []
    const nextCache = new Map<string, Span[]>()
    const active = (a: number, b: number) => state.selection.ranges.some((r) => r.from <= b && r.to >= a)
    function syntax(a: number, b: number, shown: boolean, address = false) {
      if (a >= b) return
      if (shown && address && b - a > 3) mark(a, b, 'lm-mark lm-address', { title: state.sliceDoc(a, b) })
      else output.push((shown ? muted : hidden).range(a, b))
    }
    function mark(a: number, b: number, cls: string, attributes?: Record<string, string>) {
      if (a < b) output.push(Decoration.mark({ class: cls, attributes }).range(a, b))
    }
    function row(from: number, cls: string, style?: string) {
      output.push(Decoration.line({ class: cls, attributes: style ? { style } : undefined }).range(from))
    }
    function link(target: Target, a: number, b: number) {
      let title = target.kind === 'missing' ? 'Missing note: ' + target.to : target.to
      if (target.heading) title += '#' + target.heading
      let cls = 'lm-link lm-' + target.kind
      if (target.kind === 'evidence') {
        const evidence = state.facet(options).evidence?.(target.to)
        const proof = evidence?.proof ?? evidence?.state ?? 'none'
        cls += ' lm-state-' + proof
        title = [evidence?.label ?? title, verdict[proof], evidence?.detail].filter(Boolean).join(' · ')
      }
      const preview = state.facet(options).preview && (target.kind === 'note' || target.kind === 'missing')
      mark(a, b, cls, { 'data-lm-link': JSON.stringify(target), role: 'link', 'aria-label': title, ...(!preview && { title }) })
    }

    const prose = ({ from, to, text }: Pick<Line, 'from' | 'to' | 'text'>, fragment = false) => {
      if (!text && fragment) return
      if (!text || text === '\r') {
        const afterHeading = from && /^ {0,3}#{1,6}\s/.test(doc.lineAt(from - 1).text)
        row(from, afterHeading ? 'lm-space lm-after-heading' : 'lm-space')
        return
      }
      const touched = active(from, to)
      if (!fragment && rule.test(text)) {
        row(from, 'lm-rule' + (touched ? ' lm-edit' : ''))
        syntax(from, to, touched)
        return
      }
      const first = output.length
      const heading = fragment ? null : /^ {0,3}(#{1,6})(?:\s+|$)/.exec(text)
      let skip = 0
      if (heading) {
        row(from, 'lm-h' + heading[1].length)
        skip = heading[0].length
        syntax(from, from + skip, touched)
        const tail = /\s+#+\s*$/.exec(text)
        if (tail && tail.index > skip) syntax(from + tail.index, to, touched)
      } else if (!fragment) {
        const { quote, marker, task, indent, length } = prefix(text)
        skip = length
        if (quote) {
          const callout = /^\[!(note|warning|question|decision)\]\s*/i.exec(text.slice(quote.length))
          const first = !from || !prefix(doc.lineAt(from - 1).text).quote
          const last = to === doc.length || !prefix(doc.lineAt(to + 1).text).quote
          row(from, 'lm-quote' + (callout ? ' lm-callout' : '') + (first ? ' lm-first' : '') + (last ? ' lm-last' : ''))
          syntax(from, from + quote.length, touched)
          if (callout) {
            skip += callout[0].length
            const type = callout[1].toLowerCase() as Callout
            const widget = new LabelWidget(type, type[0].toUpperCase() + type.slice(1))
            if (touched) {
              mark(from + quote.length, from + skip, 'lm-mark lm-kind', { 'data-lm-kind': widget.text })
            } else output.push(Decoration.replace({ widget }).range(from + quote.length, from + skip))
          }
        }
        if (marker) {
          const level = Math.floor(indent.replace(/\t/g, '  ').length / 2)
          const width = Math.max(1, marker.length / 3)
          row(
            from,
            'lm-list' + (task?.toLowerCase() === '[x]' ? ' lm-checked' : ''),
            'padding-inline-start:calc(' +
              (width + level + (quote ? 1 : 0)) +
              ' * var(--lead-note));' +
              'text-indent:calc(-' +
              width +
              ' * var(--lead-note))',
          )
          const at = from + quote.length
          if (task || !active(at, from + length - 1)) {
            const widget = task
              ? new TaskWidget(task[1] !== ' ')
              : new LabelWidget('bullet', marker.length === 1 ? '•' : marker)
            output.push(Decoration.replace({ widget }).range(at, from + length))
          } else syntax(at, from + length, true)
        }
      }

      const body = text.slice(skip)
      const spans = this.cache.get(body) ?? nextCache.get(body) ?? parseInline(body, state.field(lookup))
      nextCache.set(body, spans)
      const base = from + skip
      for (const span of spans) {
        const a = base + span.from,
          b = base + span.to
        const show = active(a, b)
        if (span.kind === 'image') {
          if (show)
            mark(a, b, 'lm-mark lm-address', {
              'data-lm-image': span.label ?? 'Image',
              title: state.sliceDoc(a, b),
            })
          else
            output.push(
              Decoration.replace({ widget: new LabelWidget('image', span.label ?? 'Image') }).range(a, b),
            )
          continue
        }
        const start = base + span.start,
          end = base + span.end
        if (span.target) link(span.target, start, end)
        else mark(start, end, 'lm-' + span.kind)
        syntax(a, start, show, !!span.target)
        syntax(end, b, show, !!span.target)
      }
      if (
        !fragment &&
        touched &&
        output.slice(first).some((r) => r.value === muted || r.value.spec.class === 'lm-mark lm-address')
      )
        frames.push(reveal.range(from, to))
    }

    function fence(line: Line, block: Range<Block>, limit: number) {
      const { from, to } = line
      if (from === block.from) {
        row(from, 'lm-fence lm-open')
        const shown = active(from, to)
        const widget = new CodeHeader(shown ? '' : block.value.info || 'code')
        if (shown) {
          output.push(Decoration.widget({ widget, side: -1 }).range(from))
          syntax(from, to, true)
        } else output.push(Decoration.replace({ widget }).range(from, to))
      } else if (block.value.closed && to === block.to) {
        row(from, 'lm-fence lm-close')
        syntax(from, to, active(from, to))
      } else {
        const end = block.value.closed ? doc.lineAt(block.to).from - 1 : block.to
        const until = Math.min(end, limit)
        highlight(block.value.info, state.sliceDoc(from, until), (a, b, cls) => mark(a + from, b + from, cls))
        let current = line
        while (true) {
          row(current.from, 'lm-fence')
          if (current.to >= until) return current.to
          current = doc.lineAt(current.to + 1)
        }
      }
      return to
    }

    for (const range of view.visibleRanges) {
      const cursor = state.field(blocks).ranges.iter(range.from)
      const preview = state.field(previews).iter(range.from)
      let pos = range.from
      while (pos <= range.to) {
        const line = doc.lineAt(pos)
        while (cursor.value && cursor.to < line.from) cursor.next()
        while (preview.value && preview.to < line.from) preview.next()
        if (preview.value && preview.from <= line.from) {
          pos = preview.to + 1
          continue
        }
        let end = Math.min(line.to, range.to)
        if (cursor.value && cursor.from <= line.from) {
          if (cursor.value.kind === 'fence') {
            if (frames.at(-1)?.from !== cursor.from) frames.push(codeGroup.range(cursor.from, cursor.to))
            if (pos > line.from) {
              highlight(cursor.value.info, state.sliceDoc(pos, end), (a, b, cls) => mark(a + pos, b + pos, cls))
            } else end = fence(line, cursor.value.range(cursor.from, cursor.to), range.to)
          } else {
            if (frames.at(-1)?.from !== cursor.from) frames.push(raw.range(cursor.from, cursor.to))
            row(line.from, 'lm-raw lm-' + cursor.value.kind + '-source')
          }
        } else if (pos !== line.from || end !== line.to) {
          // A very long physical line can contain several offscreen gaps.
          prose({ from: pos, to: end, text: state.sliceDoc(pos, end) }, true)
        } else prose(line)
        pos = end + 1
      }
    }
    this.frames = BlockWrapper.set(frames, true)
    this.needsLayout = frames.some((frame) => frame.value !== codeGroup)
    this.cache = nextCache
    this.decorations = Decoration.set(output, true)
  }
}

export const rendering = ViewPlugin.fromClass(Renderer, {
  decorations: (plugin) => plugin.decorations,
  provide: (plugin) => EditorView.blockWrappers.of((view) => view.plugin(plugin)?.frames ?? RangeSet.empty),
  eventHandlers: {
    mousedown(event) {
      return !event.button && !event.shiftKey && !!(event.target as Element).closest('[data-lm-link]')
    },
    click(event, view) {
      const link = (event.target as Element).closest<HTMLElement>('[data-lm-link]')
      if (!link || event.shiftKey) return false
      view.state
        .facet(options)
        .open(JSON.parse(link.dataset.lmLink!), event.metaKey || event.ctrlKey ? 'beside' : 'here')
      return true
    },
  },
})
