import { HighlightStyle, syntaxHighlighting, type Language } from '@codemirror/language'
import { cssLanguage } from '@codemirror/lang-css'
import { htmlLanguage } from '@codemirror/lang-html'
import { javascriptLanguage, jsxLanguage, tsxLanguage, typescriptLanguage } from '@codemirror/lang-javascript'
import { jsonLanguage } from '@codemirror/lang-json'
import { EditorView } from '@codemirror/view'
import { tags as t } from '@lezer/highlight'

// One quiet theme for diffs, files and code in notes. Keywords rely on weight,
// so that added, removed and proven stay the only colors in a review.
export const codeStyle = HighlightStyle.define([
  { tag: [t.comment, t.meta], class: 'tok-comment' },
  { tag: [t.keyword, t.controlKeyword, t.moduleKeyword, t.operatorKeyword, t.definitionKeyword, t.modifier], class: 'tok-keyword' },
  { tag: [t.string, t.special(t.string), t.regexp, t.attributeValue], class: 'tok-string' },
  { tag: [t.number, t.bool, t.null], class: 'tok-number' },
  { tag: [t.function(t.definition(t.variableName)), t.definition(t.className), t.definition(t.typeName)], class: 'tok-def' },
  { tag: [t.typeName, t.className, t.namespace], class: 'tok-type' },
  { tag: [t.propertyName, t.attributeName], class: 'tok-prop' },
  { tag: [t.punctuation, t.bracket, t.operator, t.separator, t.angleBracket], class: 'tok-punct' },
  { tag: [t.heading], class: 'tok-keyword' },
])

export const codeColors = syntaxHighlighting(codeStyle)

const byEnding: Record<string, Language> = {
  ts: typescriptLanguage, tsx: tsxLanguage, js: javascriptLanguage, jsx: jsxLanguage, mjs: javascriptLanguage,
  json: jsonLanguage, css: cssLanguage, html: htmlLanguage,
}

export function languageOf(path: string): Language | null {
  return byEnding[path.split('.').pop() ?? ''] ?? null
}

export const codeTheme = EditorView.theme({
  '&': { height: '100%', color: 'var(--ink)', backgroundColor: 'transparent', fontSize: 'var(--text-code)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': { fontFamily: 'var(--mono)', lineHeight: 'var(--lead-code)', overflow: 'auto' },
  '.cm-content': { padding: '0', caretColor: 'var(--ink)' },
  '.cm-line': { padding: '0 16px 0 0' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--ink)', borderLeftWidth: '1.5px' },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground': { background: 'var(--selected)' },
  '.cm-gutters': { background: 'transparent', border: '0', color: 'var(--ink-3)', fontFamily: 'var(--mono)' },
  '.cm-lineNumbers .cm-gutterElement': { padding: '0 14px 0 16px', minWidth: '50px', fontVariantNumeric: 'tabular-nums' },
  '.cm-activeLine, .cm-activeLineGutter': { backgroundColor: 'transparent' },
  '&.cm-focused .cm-activeLineGutter': { color: 'var(--ink)' },
  '&.cm-focused .cm-matchingBracket': { background: 'var(--selected)', color: 'inherit' },
  '.cm-searchMatch': { background: 'var(--selected)', outline: '1px solid var(--divider)' },
  '.cm-searchMatch-selected': { background: 'var(--ink)', color: 'var(--canvas)' },
  '.cm-panels': { background: 'var(--raised)', color: 'var(--ink)', fontFamily: 'var(--sans)' },
  '.cm-panels.cm-panels-top': { borderBottom: '1px solid var(--divider)' },
  '.cm-panel.cm-search': { padding: '7px 12px', fontSize: '12px' },
  '.cm-textfield': { background: 'var(--canvas)', border: '1px solid var(--divider)', borderRadius: '4px', padding: '3px 8px' },
  '.cm-button': { background: 'var(--canvas)', border: '1px solid var(--divider)', borderRadius: '4px', padding: '2px 8px' },
})
