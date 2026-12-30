import { highlightTree } from '@lezer/highlight'
import { memo, useEffect, useRef, useState, type ReactNode } from 'react'
import { codeStyle, languageOf } from '../text/theme'

export function Code({ text, name }: { text: string; name: string }) {
  const language = languageOf('x.' + name)
  if (!language || text.length > 100_000) return <>{text}</>
  const out: ReactNode[] = []
  let at = 0
  highlightTree(language.parser.parse(text), codeStyle, (from, to, className) => {
    if (from > at) out.push(text.slice(at, from))
    out.push(<span key={from} className={className}>{text.slice(from, to)}</span>)
    at = to
  })
  out.push(text.slice(at))
  return <>{out}</>
}

export function Copy({ text, what }: { text: string; what: string }) {
  const [word, set] = useState('Copy')
  const timer = useRef(0)
  useEffect(() => () => clearTimeout(timer.current), [])
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      set('Copied')
    } catch {
      set('Select to copy')
    }
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => set('Copy'), 1800)
  }
  return <button type="button" className="copy-text" aria-label={'Copy ' + what} onClick={copy}><span role="status">{word}</span></button>
}

export type FileLink = (name: string) => (() => void) | null

const mention = /(\[\[[^\]\n]+\]\]|@[\p{L}\p{N}_./-]+(?::\d+)?)/gu
const inline = /(`[^`\n]+`|\*\*[^*]+\*\*|\*[^*\s][^*]*\*|\[\[[^\]\n]+\]\]|\[[^\]]+\]\([^)]+\)|@[\p{L}\p{N}_./-]+(?::\d+)?)/gu

export function words(text: string, file?: FileLink, literal = false): ReactNode[] {
  return text.split(literal ? mention : inline).map((part, i) => {
    if (i % 2 === 0) return part
    if (part.startsWith('**')) return <b key={i}>{words(part.slice(2, -2), file)}</b>
    if (part.startsWith('*')) return <em key={i}>{words(part.slice(1, -1), file)}</em>
    const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(part)
    const code = part.startsWith('`')
    const name = code ? part.slice(1, -1) : part
    const go = file?.(link?.[2] ?? name)
    if (go) return <button type="button" key={i} className="code-link" onClick={go}>{link?.[1] ?? name}</button>
    return code ? <code key={i}>{name}</code> : part
  })
}

const cells = (line: string) => line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(s => s.trim().replaceAll('\\|', '|'))
const table = (lines: string[], i: number) => lines[i].includes('|') && lines[i + 1]?.includes('|') && cells(lines[i + 1]).every(c => /^:?-+:?$/.test(c))
const item = /^(\s*)([-*]|\d+[.)])\s+/
const heading = /^#{1,6}\s+(.*)/

export const Prose = memo(function Prose({ text, file }: { text: string; file?: FileLink }) {
  const out: ReactNode[] = []
  const lines = text.split('\n')
  for (let i = 0; i < lines.length;) {
    const line = lines[i]
    if (!line.trim()) { i++; continue }
    const start = i
    const fence = /^```(\w*)/.exec(line)
    if (fence) {
      i++
      while (i < lines.length && !lines[i].startsWith('```')) i++
      const code = lines.slice(start + 1, i).join('\n')
      out.push(
        <div key={start} className="code-block">
          <div className="code-caption meta">{fence[1]}<Copy text={code} what="code" /></div>
          <pre><Code text={code} name={fence[1]} /></pre>
        </div>,
      )
      i++
      continue
    }
    const title = heading.exec(line)
    if (title) { out.push(<h4 key={i}>{words(title[1], file)}</h4>); i++; continue }
    if (table(lines, i)) {
      const heads = cells(line)
      const align = cells(lines[i + 1]).map(c => c.endsWith(':') ? c.startsWith(':') ? 'center' : 'right' : 'left')
      i += 2
      const rows = []
      while (i < lines.length && lines[i].includes('|')) rows.push(cells(lines[i++]))
      out.push(
        <div key={start} className="answer-table">
          <table>
            <thead><tr>{heads.map((h, j) => <th key={j} scope="col" style={{ textAlign: align[j] }}>{words(h, file)}</th>)}</tr></thead>
            <tbody>{rows.map((r, n) => <tr key={n}>{r.map((c, j) => <td key={j} style={{ textAlign: align[j] }}>{words(c, file)}</td>)}</tr>)}</tbody>
          </table>
        </div>,
      )
      continue
    }
    if (item.test(line)) {
      const items: string[] = []
      while (i < lines.length && lines[i].trim() && (item.test(lines[i]) || /^\s{2,}/.test(lines[i]))) {
        if (item.test(lines[i])) items.push(lines[i].replace(item, ''))
        else items[items.length - 1] += ' ' + lines[i].trim()
        i++
      }
      const List = /^\s*\d/.test(line) ? 'ol' : 'ul'
      out.push(<List key={start}>{items.map((t, k) => <li key={k}>{words(t, file)}</li>)}</List>)
      continue
    }
    i++
    while (i < lines.length && lines[i].trim() && !lines[i].startsWith('```') && !item.test(lines[i]) && !heading.test(lines[i]) && !table(lines, i)) i++
    out.push(<p key={start}>{words(lines.slice(start, i).join(' '), file)}</p>)
  }
  return <div className="prose">{out}</div>
})
