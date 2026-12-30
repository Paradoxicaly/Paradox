import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { EditorState, type StateCommand, type Text, type Transaction, type TransactionSpec } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import { CompletionContext } from '@codemirror/autocomplete'
import type { LiveMarkdownOptions, Target } from './live'

// Node strips TS types but doesn't resolve Vite's extensionless imports or CSS.
const folder = new URL('.', import.meta.url).href
const hooks = registerHooks({
  resolve(id, ctx, next) {
    if (ctx.parentURL?.startsWith(folder) && /^\.\/[a-z]+$/.test(id)) return next(id + '.ts', ctx)
    return next(id, ctx)
  },
  load(url, ctx, next) {
    if (url.startsWith(folder) && url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true }
    return next(url, ctx)
  },
})
const {
  liveMarkdown,
  toggleTask,
  continueList,
  indent,
  outdent,
  insertLink,
  toggleBold,
  markdownKeymap,
  toggleCode,
  openLink,
  openLinkBeside,
} = await import('./live')
const { aliasesOf, destination, headingsOf, literal, mentionLink, references, renamedLink, resolveNotes, sentence, tagsOf } = await import('./notes')
const { parseInline } = await import('./inline')
const { blocks, buildBlocks } = await import('./blocks')
const { completeMarkdown } = await import('./completion')
const { lookup, refresh } = await import('./config')
hooks.deregister()

const options: LiveMarkdownOptions = {
  notes: () => [{ title: 'Ferry', aliases: ['Boat'], folder: 'Travel' }],
  tags: () => ['trip', 'trip/home'],
  headings: (name) => (name === 'Ferry' ? ['Tickets'] : []),
  open() {},
}

function make(doc: string, anchor = doc.length, api = options) {
  let state = EditorState.create({ doc, selection: { anchor }, extensions: liveMarkdown(api) })
  const dispatch = (tr: Transaction) => {
    state = tr.state
  }
  return {
    get state() {
      return state
    },
    get source() {
      return state.doc.toString()
    },
    run(command: StateCommand) {
      return command({ state, dispatch })
    },
    dispatch,
  }
}

test('source view owns Mod-e and inline code has its own reversible command', () => {
  assert.ok(!markdownKeymap.some(binding => binding.key === 'Mod-e'))
  assert.equal(markdownKeymap.find(binding => binding.key === 'Mod-Shift-c')?.run, toggleCode)
  const editor = make('time')
  editor.dispatch(editor.state.update({ selection: { anchor: 0, head: 4 } }))
  assert.ok(editor.run(toggleCode))
  assert.equal(editor.source, '`time`')
  assert.ok(editor.run(toggleCode))
  assert.equal(editor.source, 'time')
})

const ferry = { title: 'The boat', folder: 'Travel', id: 'boat', ago: 0, body: '---\naliases: [Ferry]\n---\n' }

test('an edit leaves mixed line endings, spacing and trailing newlines intact', () => {
  const raw = '## Time\r\n\r\n- [ ] Leave  \n\n\tSource\r\n'
  const editor = make(raw, raw.indexOf('Leave'))
  assert.equal(editor.source, raw)
  assert.ok(editor.run(toggleTask))
  assert.equal(editor.source, raw.replace('[ ]', '[x]'))
  assert.ok(editor.run(toggleTask))
  assert.equal(editor.source, raw)
})

test('headings, tags and aliases respect properties, code and CRLF', () => {
  const body = [
    '---', 'aliases:', '  - Boat', '  - "Ship"', 'tags: [Sea, Go_home]', '---',
    '## Sail ###', '~~~js', '# Hidden', '#skip', '~~~', '`#skip` #out/day', '###### End',
  ].join('\r\n')
  const note = { ...ferry, body }
  assert.deepEqual(aliasesOf(note), ['Boat', 'Ship'])
  assert.deepEqual(tagsOf(note), ['sea', 'go_home', 'out/day'])
  assert.deepEqual(headingsOf(note), [
    { from: body.indexOf('## Sail'), level: 2, text: 'Sail' },
    { from: body.indexOf('###### End'), level: 6, text: 'End' },
  ])
})

test('a folder, a local heading and a duplicate title resolve from the source note', () => {
  const second = { ...ferry, folder: 'Ships', id: 'ship' }
  const source = { ...ferry, title: 'Other', folder: 'Travel', id: 'other', body: '' }
  const notes = [second, ferry, source]
  assert.deepEqual(resolveNotes(notes, 'The boat'), [second, ferry])
  assert.deepEqual(resolveNotes(notes, 'Ferry', source), [ferry])
  assert.deepEqual(resolveNotes(notes, '', source), [source])
  assert.deepEqual(resolveNotes(notes, '../Ships/The boat', source), [second])
  assert.deepEqual(destination('Logs/Harbour/Friday', 'Travel'), { title: 'Friday', folder: 'Logs/Harbour' })
  assert.deepEqual(destination('Friday', 'Travel'), { title: 'Friday', folder: 'Travel' })
})

test('renaming changes destinations only, skips code and preserves aliases, labels and anchors', () => {
  const body = [
    '---', 'unknown: The boat', '---',
    '[[Travel/The boat#Port|ticket]] [[the BOAT]] [[Ferry]]',
    '[tickets](../Travel/The%20boat.md#Port) [other](https://example.org/The%20boat)',
    '`[[The boat]]` ![The boat](map.png) Ferryboat. The boat.',
    '~~~', '[[The boat]]', '~~~', '',
  ].join('\r\n')
  const source = { ...ferry, id: 'log', title: 'Friday', folder: 'Daily', body }
  const notes = [ferry, source]
  const refs = references(notes, ferry)
  const links = refs.filter(r => r.linked)
  assert.deepEqual(links.map(r => renamedLink(notes, ferry, r, 'Night boat')), [
    '[[Travel/Night boat#Port|ticket]]', '[[Night boat]]', '[[Ferry]]', '[tickets](../Travel/Night%20boat.md#Port)',
  ])
  const mentions = refs.filter(r => !r.linked)
  assert.equal(mentions.length, 1)
  assert.equal(mentionLink(notes, ferry, mentions[0]), '[[The boat]]')
  assert.equal(body.slice(mentions[0].from, mentions[0].to), 'The boat')
  assert.equal(source.body, body)
})

test('link completion qualifies duplicate titles including the top level', () => {
  const names = [{ title: 'Ideas' }, { title: 'ideas', folder: 'Travel' }]
  const editor = make('[[', 2, { ...options, notes: () => names })
  const result = completeMarkdown(new CompletionContext(editor.state, 2, false))!
  const completion = result.options[0]
  assert.equal(typeof completion.apply, 'function')
  if (typeof completion.apply === 'function') {
    completion.apply({ state: editor.state, dispatch: (spec: TransactionSpec) => editor.dispatch(editor.state.update(spec)) } as EditorView, completion, 2, 2)
  }
  assert.equal(editor.source, '[[/Ideas|Ideas]]')
})

test('backlinks quote the sentence with the link, even at the end of a long paragraph', () => {
  const body = 'Earlier. '.repeat(50) + 'Read [[The boat#Port|the map]]. Last sentence.'
  const source = { ...ferry, body, title: 'Trip', id: 'trip' }
  const [ref] = references([source, ferry], ferry)
  assert.equal(sentence(ref), 'Read [[The boat#Port|the map]].')
  assert.equal(source.body, body)
})

test('search offsets use the original text even when a lowercase character would take more space', () => {
  const text = 'İzmir, [a.b] and [axb]'
  const matches = [...text.matchAll(literal('[A.B]'))]
  assert.deepEqual(matches.map(m => m.index), [text.indexOf('[')])
})

test('Mod-Enter follows a link inside a task before considering the checkbox', () => {
  const raw = '- [ ] Read [[Ferry]]'
  const opened: Target[] = []
  const editor = make(raw, raw.indexOf('Ferry'), { ...options, open: target => opened.push(target) })
  const [first, second] = markdownKeymap.filter(k => k.key === 'Mod-Enter')
  assert.equal(first.run, openLink)
  assert.equal(second.run, toggleTask)
  assert.ok(editor.run(openLink))
  assert.equal(opened[0]?.to, 'Ferry')
  assert.equal(editor.source, raw)
})

test('task edits change exactly one character and keep the caret', () => {
  const raw = '## Tomorrow\n  - [ ] Read [[Ferry]]\n- [X] Reserve'
  const editor = make(raw, raw.indexOf('Read'))
  const before = editor.state.selection
  assert.ok(editor.run(toggleTask))
  assert.equal(editor.source, raw.replace('[ ]', '[x]'))
  assert.ok(editor.state.selection.eq(before))
  assert.ok(editor.run(toggleTask))
  assert.equal(editor.source, raw)
  assert.equal(make('ordinary text').run(toggleTask), false)
})

test('Return continues list levels, resets tasks, and ends empty items', () => {
  for (const [before, after] of [
    ['- ticket', '- ticket\n- '],
    ['  * [x] paid', '  * [x] paid\n  * [ ] '],
    ['9. Book', '9. Book\n10. '],
    ['> > Quoted', '> > Quoted\n> > '],
    ['- [ ] ', ''],
    ['1. ', ''],
    ['> ', ''],
    ['> - ', '> '],
  ]) {
    const editor = make(before)
    assert.ok(editor.run(continueList))
    assert.equal(editor.source, after)
    assert.equal(editor.state.selection.main.head, after.length)
  }
  const editor = make('- task')
  assert.ok(editor.run(indent))
  assert.equal(editor.source, '  - task')
  assert.ok(editor.run(outdent))
  assert.equal(editor.source, '- task')
})

test('formatting toggles in the source, and link insertion lets empty selections through', () => {
  const editor = make('Ticket')
  assert.equal(editor.run(insertLink), false)
  editor.dispatch(editor.state.update({ selection: { anchor: 0, head: 6 } }))
  assert.ok(editor.run(toggleBold))
  assert.equal(editor.source, '**Ticket**')
  assert.ok(editor.run(toggleBold))
  assert.equal(editor.source, 'Ticket')
  assert.ok(editor.run(insertLink))
  assert.equal(editor.source, '[Ticket]()')
  assert.equal(editor.state.selection.main.head, 9)
})

test('resolve aliases, headings, missing notes, tags, URLs, local images and opaque evidence', () => {
  const text =
    '[[Boat#Tickets|buy]] [[Missing]] #trip/home [code](paradox://code/a.ts?lines=1-2) ' +
    'https://example.org/a. [Ferry](Ferry.md) `[[ignored]]` ![[map.png]] ![alt](a.png) [bad](javascript:alert(0))'
  const editor = make(text)
  const spans = parseInline(text, editor.state.field(lookup))
  assert.deepEqual(
    spans.flatMap((span) => span.target ?? []),
    [
      { kind: 'note', to: 'Ferry', heading: 'Tickets' },
      { kind: 'missing', to: 'Missing' },
      { kind: 'tag', to: 'trip/home' },
      { kind: 'evidence', to: 'paradox://code/a.ts?lines=1-2' },
      { kind: 'url', to: 'https://example.org/a' },
      { kind: 'note', to: 'Ferry' },
    ],
  )
  assert.equal(text.slice(spans[0].start, spans[0].end), 'buy')
  assert.deepEqual(
    spans.filter((span) => span.kind === 'image').map((span) => span.label),
    ['map.png', 'a.png'],
  )
  const calls: [Target, string][] = []
  const link = make('[saved](paradox://run/r7)', 3, {
    ...options,
    open: (target, how) => calls.push([target, how]),
  })
  assert.ok(link.run(openLink))
  assert.ok(link.run(openLinkBeside))
  assert.deepEqual(
    calls,
    ['here', 'beside'].map((how) => [{ kind: 'evidence', to: 'paradox://run/r7' }, how]),
  )
})

test('an external update resolves missing notes without editing the Markdown', () => {
  const notes: ReturnType<LiveMarkdownOptions['notes']> = []
  const calls: Target[] = []
  const editor = make('[[Travel/Ferry]]', 3, { notes: () => notes, open: (target) => calls.push(target) })
  const source = editor.state.doc
  assert.ok(editor.run(openLink))
  notes.push({ title: 'Ferry', folder: 'Travel' })
  editor.dispatch(editor.state.update({ effects: refresh.of(null) }))
  assert.ok(editor.run(openLink))
  assert.deepEqual(calls, [
    { kind: 'missing', to: 'Travel/Ferry' },
    { kind: 'note', to: 'Travel/Ferry' },
  ])
  assert.equal(editor.state.doc, source)
})

test('fenced and inline code suppress navigation, tasks, continuation and completions', () => {
  const raw = '~~~ts\n- [ ] [[Boat]] #trip\n[saved](paradox://run/r7)\n~~~\n`[[Boat]] #trip`'
  for (const pos of [
    raw.indexOf('Boat') + 2,
    raw.indexOf('trip') + 2,
    raw.indexOf('saved'),
    raw.lastIndexOf('Boat') + 1,
  ]) {
    const editor = make(raw, pos)
    assert.equal(editor.state.field(blocks).ranges.size, 1)
    assert.equal(editor.run(openLink), false)
    assert.equal(editor.run(toggleTask), false)
    assert.equal(editor.run(continueList), false)
    assert.equal(completeMarkdown(new CompletionContext(editor.state, pos, false)), null)
    assert.equal(editor.source, raw)
  }
})

test('completion includes folders and aliases, then switches to headings and tags', () => {
  function labels(text: string) {
    const { state } = make(text)
    return completeMarkdown(new CompletionContext(state, text.length, false))?.options.map((c) => [
      c.label,
      c.detail,
    ])
  }
  assert.deepEqual(labels('[['), [
    ['Ferry', 'Travel'],
    ['Boat', 'Ferry · Travel'],
  ])
  assert.deepEqual(labels('[[Boat#'), [['Tickets', undefined]])
  assert.deepEqual(labels('#tr'), [
    ['trip', undefined],
    ['trip/home', undefined],
  ])
})

function snapshot(index: ReturnType<typeof buildBlocks>) {
  const result = []
  for (const it = index.ranges.iter(); it.value; it.next()) result.push([it.from, it.to, it.value])
  return result
}

test('incremental index matches a full rebuild through 10,000 deterministic random edits', () => {
  let seed = 42
  const random = (n: number) => {
    seed = Math.imul(seed, 1664525) + 1013904223
    return (seed >>> 0) % n
  }
  const pieces = [
    '---',
    '...',
    'ok',
    'x',
    '\n',
    '\n\n',
    '\n---\n',
    '\n~~~\n',
    '\n```ts\n',
    '\n```\n',
    '`',
    '|b|',
    '\n|a|b|\n|-|-|\n|foo|bar|\n',
    '\n[x](paradox://a)\n',
    '\n```ts\nxx\n```\n',
    '|',
    ' ',
    ']',
    '',
  ]
  const piece = () => pieces[random(pieces.length)]
  for (let pass = 0; pass < 20; pass++) {
    let state = EditorState.create({
      doc: '---\nx: true\n---\n\n' + Array.from({ length: 100 }, piece).join(''),
      extensions: blocks,
    })
    for (let i = 0; i < 500; i++) {
      const from = random(state.doc.length + 1)
      const to = Math.min(state.doc.length, from + (random(4) === 0 ? random(80) : random(3)))
      const changes = [{ from, to, insert: piece() }]
      if (random(4) === 0 && to < state.doc.length) {
        const at = to + 1 + random(state.doc.length - to)
        changes.push({ from: at, to: at, insert: piece() })
      }
      state = state.update({ changes }).state
      assert.deepEqual(
        snapshot(state.field(blocks)),
        snapshot(buildBlocks(state.doc)),
        'pass ' + pass + ', edit ' + i,
      )
    }
  }
})

test('typing halfway into a large note only rescans nearby lines', () => {
  const doc = 'A paragraph about [[Ferry]].\n\n[trip](paradox://run/trip)\n\n'.repeat(19000)
  const state = EditorState.create({ doc, extensions: blocks })
  const next = state.update({ changes: { from: doc.length / 2, insert: 'A' } }).state.field(blocks)
  assert.equal(next.ranges.size, 19000)
  assert.ok(next.dirty[0].to - next.dirty[0].from < 300)
})

test('real rendering preserves every source character, document identity, selection, scroll and history', async (t) => {
  const { build } = await import('vite')
  const { chromium } = await import('playwright-core')
  const result = await build({
    configFile: false,
    logLevel: 'silent',
    define: { 'process.env.NODE_ENV': '"production"' },
    build: {
      write: false,
      lib: {
        entry: fileURLToPath(new URL('../../demo/markdown.tsx', import.meta.url)),
        name: 'demo',
        formats: ['iife'],
      },
    },
  })
  const bundle = Array.isArray(result) ? result[0] : result
  assert.ok('output' in bundle)
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--disable-background-networking'],
  })
  try {
    const page = await browser.newPage({ viewport: { width: 500, height: 800 } })
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text())
    })
    await page.route('**/*', (route) => route.abort())
    await page.setContent('<!doctype html><div id="root"></div>')
    for (const file of bundle.output) {
      if (file.type === 'asset' && file.fileName.endsWith('.css'))
        await page.addStyleTag({ content: String(file.source) })
      if (file.type === 'chunk' && file.isEntry) await page.addScriptTag({ content: file.code })
    }
    await page.waitForSelector('.lm-properties', { timeout: 4000 })
    const initial = await page.evaluate(async () => {
      await document.fonts.ready
      await new Promise(requestAnimationFrame)
      const editor = demo.demoEditor()
      window.originalDoc = editor.state.doc
      editor.dispatch({ selection: { anchor: 134, head: 144 } })
      await new Promise(requestAnimationFrame)
      editor.scrollDOM.scrollTop = 360
      await new Promise(requestAnimationFrame)
      return editor.state.doc.toString()
    })
    await page.locator('select[aria-label="View"]').selectOption('source')
    await page.waitForSelector('.lm-source')
    await page.evaluate(() => new Promise(requestAnimationFrame))
    await page.locator('select[aria-label="View"]').selectOption('live')
    await page.waitForSelector('.lm-properties')
    const after = await page.evaluate(async () => {
      await new Promise(requestAnimationFrame)
      const editor = demo.demoEditor()
      const { doc, selection } = editor.state
      return [
        doc === window.originalDoc,
        doc.toString(),
        selection.main.anchor,
        selection.main.head,
        editor.scrollDOM.scrollTop,
      ]
    })
    assert.deepEqual(after, [true, initial, 134, 144, 360])
    await page.locator('.lm-task').first().click()
    await page.locator('select[aria-label="View"]').selectOption('source')
    await page.locator('.cm-content').focus()
    await page.keyboard.press('ControlOrMeta+z')
    assert.equal(await page.evaluate(() => demo.demoEditor().state.doc.toString()), initial)
    await page.locator('select[aria-label="View"]').selectOption('live')
    await t.test('cursor movement never changes the position of the following text', async () => {
      for (const width of [1080, 500, 360]) {
        await page.setViewportSize({ width, height: 4000 })
        await page.waitForSelector('.lm-table')
        const shifts = await page.evaluate(async () => {
          await new Promise(requestAnimationFrame)
          const editor = demo.demoEditor()
          const { doc } = editor.state
          const bottom = () => editor.contentDOM.lastElementChild!.getBoundingClientRect().bottom
          const results = []
          const baseline = bottom()
          for (let i = 1; i <= doc.lines; i++) {
            const line = doc.line(i)
            for (const match of line.text.matchAll(/^.|[#\[\]>*_~\x60]/g)) {
              editor.dispatch({ selection: { anchor: line.from + match.index } })
              if (bottom() !== baseline) results.push([i, bottom() - baseline])
            }
          }
          return results
        })
        assert.deepEqual(shifts, [], 'viewport width ' + width)
      }
    })
    await t.test('proof states, code and inert attachments render without HTML or image requests', async () => {
      for (const state of ['applies', 'stale', 'failed', 'none']) {
        assert.equal(await page.locator('.lm-link.lm-evidence.lm-state-' + state).count(), 1)
      }
      assert.equal(await page.locator('.lm-card').count(), 3)
      assert.equal(await page.locator('.lm-state-stale .lm-saved').count(), 3)
      assert.equal(await page.locator('.lm-code-block .lm-link, .lm-code .lm-link').count(), 0)
      assert.equal(await page.locator('.lm-image').count(), 2)
      assert.match(await page.locator('.lm-image').first().innerText(), /Image unavailable/)
      assert.equal(await page.locator('.cm-content time, .cm-content img[src]').count(), 0)
    })
    await t.test('clicks edit a table cell at its exact offset and toggle a task', async () => {
      await page.locator('.lm-table td').nth(5).click()
      assert.equal(
        await page.evaluate(() => demo.demoEditor().state.selection.main.head),
        initial.indexOf('Refund |'),
      )
      await page.locator('.lm-task').nth(1).click()
      assert.equal(
        await page.evaluate(() => demo.demoEditor().state.doc.toString()),
        initial.replace('- [ ]', '- [x]'),
      )
    })
    await t.test('a fuzzy title match ranks ahead of Create, and Return accepts it', async () => {
      await page.evaluate(() => {
        const editor = demo.demoEditor()
        editor.dispatch({ selection: { anchor: editor.state.doc.length } })
        editor.focus()
      })
      await page.keyboard.type('[[Rfu')
      await page.waitForSelector('.lm-completions .lm-create')
      const entries = await page.locator('.lm-completions [role=option]').allTextContents()
      assert.match(entries[0], /^Refund rules/)
      assert.match(entries.at(-1)!, /^Create/)
      await page.keyboard.press('Enter')
      assert.ok(await page.evaluate(() => demo.demoEditor().state.doc.toString().endsWith('[[Refund rules]]')))
    })
    await t.test('pasting a URL links the selected words without a fetch', async () => {
      const text = await page.evaluate(() => {
        const editor = demo.demoEditor()
        const start = editor.state.doc.toString().indexOf('a sleeping laptop')
        editor.dispatch({ selection: { anchor: start, head: start + 17 } })
        const clipboardData = new DataTransfer()
        clipboardData.setData('text/plain', 'https://example.org/sleep')
        editor.contentDOM.dispatchEvent(
          new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }),
        )
        return editor.state.doc.toString()
      })
      assert.ok(text.includes('[a sleeping laptop](https://example.org/sleep)'))
    })
    assert.deepEqual(errors, [])
  } finally {
    await browser.close()
  }
})

declare const demo: { demoEditor(): EditorView }
declare global {
  interface Window {
    originalDoc: Text
  }
}
