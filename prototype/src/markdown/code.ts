import { javascriptLanguage, jsxLanguage, tsxLanguage, typescriptLanguage } from '@codemirror/lang-javascript'
import { cssLanguage } from '@codemirror/lang-css'
import { htmlLanguage } from '@codemirror/lang-html'
import { jsonLanguage } from '@codemirror/lang-json'
import { highlightTree, tagHighlighter, tags } from '@lezer/highlight'

const highlighter = tagHighlighter([
  { tag: [tags.keyword, tags.bool, tags.null], class: 'lm-keyword' },
  { tag: [tags.string, tags.regexp, tags.number], class: 'lm-string' },
  { tag: [tags.comment, tags.meta], class: 'lm-comment' },
  { tag: [tags.typeName, tags.className, tags.tagName], class: 'lm-name' },
])

function language(name: string) {
  switch (name.toLowerCase()) {
    case 'js':
    case 'javascript':
      return javascriptLanguage
    case 'ts':
    case 'typescript':
      return typescriptLanguage
    case 'jsx':
      return jsxLanguage
    case 'tsx':
      return tsxLanguage
    case 'json':
      return jsonLanguage
    case 'css':
      return cssLanguage
    case 'html':
      return htmlLanguage
  }
}

export function highlight(name: string, text: string, mark: (a: number, b: number, cls: string) => void) {
  const lang = language(name)
  if (lang) highlightTree(lang.parser.parse(text), highlighter, mark)
  else if (name) {
    const tokens =
      /(#[^\n]*|\/\/[^\n]*)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\b\d+\b)|\b(?:if|else|elif|for|while|return|do|done|def|class|const|let|var|fn|import|from|in|as|export|function|true|false|null)\b/g
    for (const m of text.matchAll(tokens))
      mark(m.index, m.index + m[0].length, m[1] ? 'lm-comment' : m[2] ? 'lm-string' : 'lm-keyword')
  }
}
