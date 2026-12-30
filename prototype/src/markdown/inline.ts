import { Autolink, Strikethrough, parser } from '@lezer/markdown'
import type { Target } from './config'

const inline = parser.configure([
  Autolink,
  Strikethrough,
  {
    remove: [
      'LinkReference',
      'IndentedCode',
      'FencedCode',
      'Blockquote',
      'HorizontalRule',
      'BulletList',
      'OrderedList',
      'ATXHeading',
      'HTMLBlock',
      'SetextHeading',
    ],
    defineNodes: ['Wiki', 'Embed', 'Tag'],
    parseInline: [
      {
        name: 'Knowledge',
        before: 'Link',
        parse(cx, ch, pos) {
          if (ch === 35 && (!pos || /[\s([>]/.test(cx.slice(pos - 1, pos)))) {
            const tag = /^#[\p{L}\p{N}_-]+(?:\/[\p{L}\p{N}_-]+)*/u.exec(cx.slice(pos, cx.end))
            if (tag && !/^#\d+$/.test(tag[0])) return cx.addElement(cx.elt('Tag', pos, pos + tag[0].length))
          }
          if (ch !== 91 && ch !== 33) return -1
          const start = ch === 33 ? pos + 1 : pos
          if (cx.char(start) !== 91 || cx.char(start + 1) !== 91) return -1
          const end = cx.text.indexOf(']]', start + 2 - cx.offset)
          return end < 0 ? -1 : cx.addElement(cx.elt(ch === 33 ? 'Embed' : 'Wiki', pos, cx.offset + end + 2))
        },
      },
    ],
  },
])

export type Span = {
  kind: 'em' | 'strong' | 'del' | 'code' | 'link' | 'image'
  from: number
  to: number
  start: number
  end: number
  target?: Target
  label?: string
  destination?: number
}

export function noteTarget(text: string, resolve: (title: string) => string | undefined): Target {
  const hash = text.indexOf('#')
  const name = (hash < 0 ? text : text.slice(0, hash)).trim().replace(/\.md$/i, '')
  const match = resolve(name)
  const target: Target = { kind: match || !name ? 'note' : 'missing', to: match ?? name }
  if (hash >= 0) target.heading = text.slice(hash + 1).trim()
  return target
}

function address(url: string, resolve: (name: string) => string | undefined): Target | undefined {
  if (url.startsWith('paradox://')) return { kind: 'evidence', to: url }
  if (/^(https?:\/\/|mailto:)/i.test(url)) return { kind: 'url', to: url }
  if (/^www\./i.test(url)) return { kind: 'url', to: 'https://' + url }
  if (/^[a-z][\w+.-]*:|^\/\//i.test(url)) return
  try {
    return noteTarget(decodeURIComponent(url.replace(/^\.\//, '')), resolve)
  } catch {
    return
  }
}

export function parseInline(text: string, resolve: (name: string) => string | undefined): Span[] {
  const spans: Span[] = []
  if (!/[\x60*_~[<#:@]|www\./i.test(text)) return spans
  inline.parse(text).iterate({
    enter(node) {
      const { name, from, to } = node
      const value = text.slice(from, to)
      if (name === 'Wiki' || name === 'Embed') {
        const offset = from + (name === 'Wiki' ? 2 : 3)
        const [title, alias] = text.slice(offset, to - 2).split('|')
        if (name === 'Embed') spans.push({ kind: 'image', from, to, start: offset, end: to - 2, label: title })
        else
          spans.push({
            kind: 'link',
            from,
            to,
            start: alias ? offset + title.length + 1 : offset,
            end: to - 2,
            target: noteTarget(title, resolve),
            destination: offset,
          })
        return false
      }
      if (name === 'Tag') {
        spans.push({ kind: 'link', from, to, start: from, end: to, target: { kind: 'tag', to: value.slice(1) } })
        return false
      }
      if (name === 'URL' || name === 'Link' || name === 'Autolink' || name === 'Image') {
        const url = name === 'URL' ? node : node.node.getChild('URL')
        if (!url) return
        const dest = text.slice(url.from, url.to).replace(/^<|>$/g, '')
        if (name === 'Image') {
          spans.push({ kind: 'image', from, to, start: from, end: to, label: dest })
        } else {
          const target = address(dest, resolve)
          const end = name === 'Link' ? node.node.getChildren('LinkMark')[1]?.from : url.to
          if (target && end != null)
            spans.push({ kind: 'link', from, to, start: name === 'Link' ? from + 1 : url.from, end, target, destination: url.from + (text[url.from] === '<' ? 1 : 0) })
        }
        return false
      }
      const kind =
        name === 'Emphasis'
          ? 'em'
          : name === 'StrongEmphasis'
            ? 'strong'
            : name === 'Strikethrough'
              ? 'del'
              : name === 'InlineCode'
                ? 'code'
                : null
      if (kind) {
        const first = node.node.firstChild,
          last = node.node.lastChild
        if (first && last) spans.push({ kind, from, to, start: first.to, end: last.from })
        if (kind === 'code') return false
      }
    },
  })
  return spans
}
