import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const looks = ['Blend', 'Console', 'Instrument']
const themes = ['Light', 'Dark']
const sizes = [[1440, 900], [1024, 700], [720, 520]]
const rulers = ['Alexander the Great', 'Qin Shi Huang', 'Julius Caesar', 'Genghis Khan', 'Plain']
const results = 'check-results'
const findings = new Map()
let page, client, place, folder, variant
let screens = 0
let tasks = 0

const role = (type, name) => page.getByRole(type, { name, exact: typeof name === 'string' })
const button = name => role('button', name)
const box = name => role('textbox', name)
const key = shortcut => page.keyboard.press(shortcut)
// The interface moves the focus one frame after such a key. Pressing the next key sooner tests nothing a person can do.
const move = async shortcut => { await key(shortcut); await settle() }
const screen = n => key('Alt+Meta+Digit' + n)
const shown = (locator, timeout) => locator.waitFor({ timeout })
const hidden = locator => locator.waitFor({ state: 'hidden' })
const focused = locator => locator.evaluateAll(els => els.some(el => el === document.activeElement))
const clean = text => text.replace(/\s+/g, ' ').trim()
const filename = () => join(folder, place.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '.png')

function report(message, cause = message) {
  if (!findings.has(cause)) findings.set(cause, { message: clean(message), examples: new Set() })
  findings.get(cause).examples.add(variant + ' / ' + place)
}

function watchErrors() {
  const network = (url, message) => report(message + ' · ' + url, 'request/' + url)
  page.on('pageerror', error => report('Page error · ' + error.message))
  page.on('console', msg => {
    if (msg.type() !== 'error') return
    const url = msg.location().url
    if (url && msg.text().startsWith('Failed to load resource')) network(url, msg.text())
    else report('Console · ' + msg.text())
  })
  page.on('requestfailed', req => network(req.url(), req.failure()?.errorText))
  page.on('response', res => {
    if (res.status() >= 400) network(res.url(), 'HTTP ' + res.status())
  })
}

function check(ok, message) {
  if (!ok) throw new Error(message)
}

async function settle() {
  await page.evaluate(async () => {
    const frame = () => new Promise(requestAnimationFrame)
    await frame()
    await document.fonts.ready
    const animations = document.getAnimations().filter(a => a.playState === 'running' && a.effect?.getTiming().iterations === 1)
    await Promise.allSettled(animations.map(a => a.finished))
    await frame()
  })
}

async function screenshot() {
  const png = await page.screenshot()
  await writeFile(filename(), png)
  return png
}

async function step(name, test) {
  place = name
  try {
    await test()
  } catch (error) {
    const reason = error.message.split('\n').filter(s => s.trim() && !s.startsWith('Call log')).slice(0, 2).join(' ')
    report(reason, name + reason)
    await screenshot().catch(() => {})
    if (await role('dialog').count() || await role('menu').count()) await key('Escape')
  }
}

// The old screens show a window full of invented work, with every tool and with agents that ask.
const filled = { examples: true, more: true, free: false, strip: true, learned: true }

// With its lid closed a Mac sleeps for minutes in the middle of a wait, and the wait runs out while nothing could happen.
let slept = 0
let repeated = 0
let lastTick = Date.now()
const tick = () => { if (Date.now() - lastTick > 3000) slept++; lastTick = Date.now() }
setInterval(tick, 500).unref()

/** A visit with findings counts again from the start if the Mac slept during it. A real finding comes back. */
async function visit(...all) {
  for (let left = 40; ; left--) {
    const before = { screens, tasks, slept, findings: [...findings].map(([cause, f]) => [cause, { ...f, examples: new Set(f.examples) }]) }
    const size = () => [...findings.values()].reduce((sum, f) => sum + f.examples.size, 0)
    const known = size()
    let failure
    try { await visitOnce(...all) } catch (error) { failure = error }
    tick()
    if (!failure && size() === known) return
    if (slept === before.slept || !left) { if (failure) throw failure; return }
    repeated++
    screens = before.screens
    tasks = before.tasks
    findings.clear()
    for (const [cause, f] of before.findings) findings.set(cause, f)
  }
}

async function visitOnce(browser, url, look, theme, [width, height], test, ruler = 'Julius Caesar') {
  const own = ruler === 'Julius Caesar' ? '' : ruler.split(' ')[0]
  variant = `${look} ${theme} ${width}×${height} ${own}`.trim()
  folder = join(results, [look, theme, `${width}x${height}`, own].filter(Boolean).join('-'))
  await mkdir(folder, { recursive: true })
  const context = await browser.newContext({
    viewport: { width, height }, colorScheme: 'light', reducedMotion: 'reduce',
  })
  try {
    page = await context.newPage()
    client = await context.newCDPSession(page)
    page.setDefaultTimeout(3000)
    place = 'Load'
    watchErrors()
    const saved = test.fresh ? { theme: theme.toLowerCase(), preset: look.toLowerCase() } : filled
    await page.addInitScript(saved => {
      if (window !== top) return
      for (const [name, value] of Object.entries(saved)) if (localStorage.getItem('paradox.' + name) === null) localStorage.setItem('paradox.' + name, JSON.stringify(value))
    }, saved)
    await step('Load', async () => {
      await page.goto(url, { timeout: 15000 })
      await start(ruler, test !== tour && test !== orchestra)
      if (test.fresh) return test()
      if (!await role('radio', look).isVisible()) await screen(0)
      await shown(role('radio', look))
      for (let i = 0; i < looks.length && !await role('radio', look).isChecked(); i++) await key('Alt+Meta+Backslash')
      check(await role('radio', look).isChecked(), 'Could not switch to ' + look)
      if (!await button(theme).isVisible()) await key('Shift+Meta+KeyL')
      await shown(button(theme))
      await settle()
      // The tasks of the old screens start at a session with changes.
      if (test !== tour && test !== orchestra && !test.home) await move('Alt+Meta+Digit1')
      await test()
    })
  } finally {
    await context.close()
  }
}

/** The first screen after a download. */
async function start(ruler, quick) {
  await shown(page.locator('.launch'))
  if (!quick) {
    place = 'First start'
    await audit()
    place = 'Load'
  }
  if (ruler === 'Plain') await button('Something plainer').press('Enter')
  else {
    for (let i = 0; i < rulers.length && !await role('radio', ruler).isChecked(); i++) await key('ArrowRight')
    check(await role('radio', ruler).isChecked(), 'The arrow keys did not reach ' + ruler)
    await key('Enter')
  }
  await hidden(page.locator('.launch'))
  await shown(role('main'))
  await settle()
  await focus('after choosing a look')
}

// Chrome computes the accessible name, including labels, SVG titles and referenced text.
const controls = new Set([
  'button', 'link', 'textbox', 'searchbox', 'combobox', 'checkbox', 'radio', 'switch', 'tab',
  'slider', 'spinbutton', 'listbox', 'option', 'treeitem', 'menuitem', 'menuitemcheckbox', 'menuitemradio',
  'DisclosureTriangle', 'togglebutton', 'tree', 'scrollbar',
])
const generic = /^(x|button|icon|image|link|input|click( here)?|control|unnamed|undefined|null|more|item|toggle|action|menu|label|test|untitled|placeholder)( button| icon| link)?\s*\d*$/i

async function names() {
  const { nodes } = await client.send('Accessibility.getFullAXTree')
  const byId = new Map(nodes.map(n => [n.nodeId, n]))
  for (const node of nodes) {
    const type = node.role.value
    const divider = type === 'separator' && node.properties?.some(p => p.name === 'focusable' && p.value.value)
    if (node.ignored || !divider && !controls.has(type)) continue
    const name = clean(node.name?.value ?? '')
    if (/[\p{L}\p{N}]/u.test(name) && !generic.test(name)) continue
    let parent = byId.get(node.parentId)
    while (parent && !parent.name?.value) parent = byId.get(parent.parentId)
    const where = parent?.name?.value || 'page'
    report(`${type} in ${where} ${name ? 'has an unclear name “' + name + '”' : 'has no name'}`, ['name', type, name, where].join('/'))
  }
}

function focusIssue(inDialog) {
  const el = document.activeElement
  if (!el || el === document.body || el === document.documentElement) return 'Keyboard focus was lost'
  if (inDialog && !el.closest('dialog, [role="dialog"], [role="alertdialog"]')) return 'Keyboard focus stayed outside the dialog'
  const label = el.ariaLabel || el.role || el.innerText?.slice(0, 45) || el.localName
  let { left, top, right, bottom } = el.getBoundingClientRect()
  for (let a = el.parentElement; a; a = a.parentElement) {
    const s = getComputedStyle(a)
    const r = a.getBoundingClientRect()
    if (s.overflowX !== 'visible') { left = Math.max(left, r.left); right = Math.min(right, r.right) }
    if (s.overflowY !== 'visible') { top = Math.max(top, r.top); bottom = Math.min(bottom, r.bottom) }
  }
  // A terminal, a review and a page have no ring of their own. Their tab carries a line instead.
  const tab = el.matches('[data-review], .xterm-helper-textarea, .browser-page iframe') && el.closest('.pane')?.querySelector('[role="tab"][aria-selected="true"]')
  if (tab && (getComputedStyle(tab, '::before').height === '2px' || getComputedStyle(tab).boxShadow !== 'none')) return
  const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2)
  if (right <= left || bottom <= top || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return 'Focus is hidden on ' + label
  if (!el.contains(hit)) return 'Focused control is covered · ' + label
  // A dialog or region that only receives the focus so that reading starts there is not a control.
  if (el.tabIndex < 0 && !el.matches('a, button, input, select, textarea, [contenteditable="true"]')) return
  // CodeMirror draws its own cursor.
  if (el.closest('.cm-editor')?.querySelector('.cm-cursor')) return
  const style = getComputedStyle(el)
  const visible = color => color !== 'transparent' && !/^rgba.*, 0\)$/.test(color)
  if (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) && visible(style.outlineColor)) return
  if (el.matches('textarea, input, [contenteditable="true"]') && !el.readOnly && visible(style.caretColor)) return
  if (el.matches('[role="menuitem"]:focus-visible') && visible(style.backgroundColor)) return
  if (el.matches(':focus-visible') && style.boxShadow !== 'none' && !el.matches('[role="dialog"]')) return
  return 'No visible focus indicator on ' + label
}

async function focus(when, dialog = false) {
  const issue = await page.evaluate(focusIssue, dialog)
  if (!issue) return
  report(issue + ' ' + when)
  if (when.startsWith('after')) await screenshot()
}

// Remove only glyphs for a second exposure. This leaves the actual selections,
// translucent layers, code highlights and generated backgrounds under the text.
const hideText = `*, *::before, *::after, *::placeholder {
  -webkit-text-fill-color: transparent !important;
  text-shadow: none !important;
  caret-color: transparent !important;
}`

async function pixels(base64) {
  const bitmap = await createImageBitmap(new Blob([Uint8Array.fromBase64(base64)], { type: 'image/png' }))
  const { width, height } = bitmap
  const ctx = new OffscreenCanvas(width, height).getContext('2d')
  ctx.drawImage(bitmap, 0, 0)
  bitmap.close()
  const { data } = ctx.getImageData(0, 0, width, height)
  return (x, y) => {
    const i = 4 * (Math.floor(y) * width + Math.floor(x))
    return [data[i], data[i + 1], data[i + 2]]
  }
}

function inspect(pixel) {
  const issues = new Map()
  const root = document.documentElement
  const width = Math.max(root.scrollWidth, document.body.scrollWidth)
  if (width > innerWidth) issues.set('width', `Page is ${width - innerWidth}px wider than the window`)
  const styles = new Map()
  function style(el) {
    if (!styles.has(el)) styles.set(el, getComputedStyle(el))
    return styles.get(el)
  }
  const hex = rgb => '#' + rgb.map(n => Math.round(n).toString(16).padStart(2, '0')).join('')
  const linear = n => n <= 10.31475 ? n / 3294.6 : ((n / 255 + 0.055) / 1.055) ** 2.4
  const light = ([r, g, b]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b) + 0.05
  const colors = new Map()
  const ctx = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })

  function contrast(css, alpha, x, y, words, off) {
    const color = css.webkitTextFillColor || css.color
    if (!colors.has(color)) {
      ctx.clearRect(0, 0, 1, 1)
      ctx.fillStyle = color
      ctx.fillRect(0, 0, 1, 1)
      colors.set(color, ctx.getImageData(0, 0, 1, 1).data)
    }
    const ink = colors.get(color)
    alpha *= ink[3] / 255
    if (!alpha) return
    const bg = pixel(x, y)
    const fg = bg.map((n, i) => n + (ink[i] - n) * alpha)
    const ratio = Math.max(light(fg), light(bg)) / Math.min(light(fg), light(bg))
    const limit = parseFloat(css.fontSize) >= (Number(css.fontWeight) >= 700 ? 56 / 3 : 24) ? 3 : 4.5
    if (ratio >= limit || off) return
    const pair = hex(fg) + ' on ' + hex(bg)
    const cause = pair + '/' + limit
    if (!issues.has(cause)) issues.set(cause, `Contrast ${ratio.toFixed(2)}:1 below ${limit}:1 · ${pair} · “${words}”`)
  }

  const rows = []
  function overlaps(el, words, left, right, y) {
    const layer = el.closest('dialog, [role="dialog"], [role="menu"], [role="tooltip"], [popover], .guide, .work > .tray')
    for (const other of rows) {
      if (other.layer !== layer || el === other.el || Math.abs(y - other.y) > 4) continue
      if (Math.min(right, other.right) - Math.max(left, other.left) <= 3) continue
      const pair = [words, other.words].sort().join(' / ')
      issues.set('overlap/' + pair, 'Text overlaps · ' + pair)
    }
    rows.push({ left, right, y, words, el, layer })
  }

  function examine(el, rect, css, text) {
    const words = text.trim().replace(/\s+/g, ' ').slice(0, 64)
    if (!words || rect.width < 1 || rect.height < 1) return
    let { left, top, right, bottom } = rect
    let alpha = css === style(el) ? 1 : Number(css.opacity)
    const field = el.matches('input, textarea, select')
    let cut = field && (el.scrollWidth > el.clientWidth + 1 && style(el).textOverflow !== 'ellipsis'
      || el.scrollHeight > el.clientHeight + 2 && ['clip', 'hidden'].includes(style(el).overflowY))
    let hint = false
    for (let a = el; a; a = a.parentElement) {
      const s = style(a)
      alpha *= Number(s.opacity)
      if (!alpha || s.clip !== 'auto' || s.clipPath === 'inset(50%)') return
      if (a.title || a.getAttribute('aria-describedby')?.split(' ').some(id => document.getElementById(id)?.role === 'tooltip')) hint = true
      if (field && a === el) continue
      if (s.display === 'inline' || s.overflowX === 'visible' && s.overflowY === 'visible') continue
      const r = a.getBoundingClientRect()
      const x = r.left + a.clientLeft
      const y = r.top + a.clientTop
      const end = x + a.clientWidth
      const floor = y + a.clientHeight
      if (s.overflowX !== 'visible') {
        if (['clip', 'hidden'].includes(s.overflowX) && (left < x - 1 || right > end + 1) && s.textOverflow !== 'ellipsis') cut = true
        left = Math.max(left, x)
        right = Math.min(right, end)
      }
      if (s.overflowY !== 'visible') {
        if (['clip', 'hidden'].includes(s.overflowY) && (top < y - 2 || bottom > floor + 2) && s.webkitLineClamp === 'none') cut = true
        top = Math.max(top, y)
        bottom = Math.min(bottom, floor)
      }
      if ((s.overflowY === 'auto' || s.overflowY === 'scroll') && bottom <= top) return
      if ((s.overflowX === 'auto' || s.overflowX === 'scroll') && right <= left) return
    }
    // The four posters share one word, and each shows only its part.
    if (cut && !hint && !el.matches('.poster-word')) issues.set('clip/' + words.replace(/\d+/g, '#'), 'Text cut off · “' + words + '”')
    left = Math.max(left, 0)
    top = Math.max(top, 0)
    right = Math.min(right, innerWidth)
    bottom = Math.min(bottom, innerHeight)
    if (right - left < 1 || bottom - top < 1) return
    const y = (top + bottom) / 2
    if (!field) overlaps(el, words, left, right, y)
    const samples = field ? 1 : Math.ceil((right - left) / 32)
    for (let i = 0; i < samples; i++) {
      const x = left + (i + 0.5) * (right - left) / samples
      const hit = document.elementFromPoint(x, y)
      if (hit && (el.contains(hit) || hit.contains(el))) contrast(css, alpha, x, y, words, !!el.closest(':disabled, [aria-disabled="true"]'))
    }
  }

  const range = document.createRange()
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const node = walker.currentNode
    const el = node.parentElement
    if (!node.data.trim() || el.closest('script, style, svg, textarea, select') || !el.checkVisibility({ visibilityProperty: true })) continue
    range.selectNodeContents(node)
    for (const r of range.getClientRects()) examine(el, r, style(el), node.data)
  }
  for (const el of document.querySelectorAll('input,textarea,select')) {
    if (!el.checkVisibility({ visibilityProperty: true })) continue
    const value = el.selectedOptions?.[0]?.text ?? el.value
    const css = value ? style(el) : getComputedStyle(el, '::placeholder')
    examine(el, el.getBoundingClientRect(), css, value || el.placeholder || '')
  }
  // Diff line numbers and signs are printed by CSS, outside the text nodes.
  for (const [el, s] of styles) {
    if (s.position === 'static') continue
    for (const pseudo of ['::before', '::after']) {
      const css = getComputedStyle(el, pseudo)
      const text = /^"(.+)"$/.exec(css.content)?.[1]
      if (!text || css.position !== 'absolute' || css.visibility !== 'visible') continue
      const r = el.getBoundingClientRect()
      const left = r.left + parseFloat(css.left)
      const top = r.top + parseFloat(css.top)
      const width = parseFloat(css.width)
      const height = parseFloat(css.height)
      if ([left, top, width, height].every(Number.isFinite)) examine(el, new DOMRect(left, top, width, height), css, text)
    }
  }
  return [...issues]
}

async function withPixels(image, inspect) {
  const read = await page.evaluateHandle(pixels, image.toString('base64'))
  try {
    return await page.evaluate(inspect, read)
  } finally {
    await read.dispose()
  }
}

async function audit(dialog = false) {
  await settle()
  await focus('opening ' + place, dialog)
  await screenshot()
  await names()
  const image = await page.screenshot({ style: hideText })
  for (const [cause, message] of await withPixels(image, inspect)) report(message, cause)
  screens++
}

async function seek(target, direction = 'Tab', limit = 40) {
  await shown(target.first())
  for (let i = 0; i <= limit; i++) {
    if (await focused(target)) return
    await key(direction)
  }
  throw new Error(`${direction} could not reach ${target}`)
}

const composer = () => box(/Message Codex/i)
const review = () => role('region', 'Changes')
const editor = () => box(/Changes in .*holds\.ts$/)
const passed = () => button(/passed on this version/i)
const sidebar = () => role('navigation', /Sidebar/i)

const onePane = () => button('Panes').isVisible()

async function companion(name) {
  const tab = role('tab', new RegExp('^' + name))
  if (await tab.isVisible()) await tab.press('Enter')
  else {
    // A narrow window shows one pane at a time, and Instrument shows one title for each pane.
    if (await onePane()) {
      for (const side of ['Right', 'Down', 'Up']) {
        if (!await tab.isVisible() && !await button('Show all tabs').isVisible()) await move('Alt+Meta+Arrow' + side)
      }
    }
    if (await tab.isVisible()) await tab.press('Enter')
    else {
      await button('Show all tabs').last().press('Enter')
      await role('menuitem', new RegExp('^' + name)).press('Enter')
    }
  }
  await shown(role('tabpanel', new RegExp('^' + name)))
}

async function dialog(name, open, content) {
  await step(name, async () => {
    await seek(composer(), 'F6', 8)
    await open()
    await shown(role('dialog'))
    await shown(content)
    await audit(true)
    await key('Escape')
    await hidden(role('dialog'))
    await settle()
    place = 'Close ' + name
    await focus('after closing ' + name)
  })
}

const message = () => box('Message the orchestrator')
const files = () => role('combobox', 'Find a file')
const both = 'In Ferrywell let people change the date of a ticket they paid for, and in Potting Shed show the harvest on the page.'

async function tell(text) {
  await screen(6)
  await seek(message(), 'F6', 8)
  await page.keyboard.type(text)
  await key('Enter')
}

/** The orchestrator, one project, its question in the inbox, and the files in the corner. */
async function orchestra() {
  await step('Orchestrator', async () => {
    await screen(6)
    await shown(message())
    await audit()
  })
  await step('All projects', async () => {
    await companion('Projects')
    await shown(role('region', 'All projects'))
    await audit()
  })
  await step('Files', async () => {
    await screen(6)
    await key('Meta+KeyU')
    await shown(files())
    await audit()
    await page.keyboard.type('holds')
    await shown(role('option', /^holds\.ts/))
    place = 'Files found'
    await audit()
    await key('Escape')
    await key('Escape')
    await hidden(files())
    await settle()
    check(await focused(message()), 'Closing the files did not return to the message')
  })
  await step('Order', async () => {
    await tell(both)
    await shown(page.locator('.run-card').nth(1))
    await settle()
    await audit()
  })
  await step('Project', async () => {
    await companion('.*Ferrywell')
    await shown(role('region', 'Work in Ferrywell'))
    await audit()
  })
  await step('Order in the inbox', async () => {
    await key('Meta+KeyI')
    await shown(role('heading', 'What does changing the date cost?'))
    await role('button', /first change costs nothing/).focus()
    await audit()
  })
}

async function tour() {
  await orchestra()
  await step('Codex', async () => {
    await screen(2)
    await shown(box(/^Claude Code/))
    await seek(box(/^Claude Code/), 'F6', 8)
    await screen(1)
    await shown(composer())
    if (!await onePane()) await shown(editor())
    await audit()
  })
  await dialog('Palette', () => key('Meta+KeyK'), role('combobox', /Search/i))
  await dialog('File search', () => key('Meta+KeyP'), role('combobox', /file/i))
  await dialog('New session', () => key('Meta+KeyN'), role('dialog', /New session/i))
  await dialog('Keyboard shortcuts', () => key('Meta+Slash'), role('dialog', /Keyboard shortcuts/i))
  await dialog('What to try', () => button('What to try').press('Enter'), role('dialog', /What to try/i))
  await dialog('Session details', () => button(/^Codex\b/).press('Enter'), page.getByText('Branch', { exact: true }))
  await dialog('Proof details', () => passed().press('Enter'), role('heading', /does not cover/i))

  await step('Claude Code', async () => {
    await seek(composer(), 'F6', 8)
    await screen(2)
    await shown(box(/^Claude Code/))
    if (!await onePane()) await shown(review())
    await audit()
  })
  await step('Four agents', async () => {
    await screen(3)
    if (await onePane()) return audit()
    await shown(page.locator('.approval'))
    await audit()
    check(await role('tabpanel').count() >= 4, 'Fewer than four agents are visible')
  })
  await step('Plan', async () => {
    await screen(4)
    await shown(box('Goal'))
    await audit()
  })
  await step('Note', async () => {
    await screen(5)
    await shown(box('Markdown note'))
    await audit()
  })
  await step('Note history', async () => {
    await button('History').press('Enter')
    await shown(role('list', /Versions/i))
    await audit()
  })
  await step('Inbox', async () => {
    if (await focused(box('Markdown note'))) await key('F6')
    await key('Meta+KeyI')
    await shown(role('heading', /^Needs you/))
    await audit()
  })
  await step('Untrusted project', async () => {
    await move('Meta+Digit1')
    await sidebar().getByRole('button', { name: /^Lighthouse/ }).press('Enter')
    await shown(button('Trust this folder'))
    await audit()
  })
  await step('Terminal', async () => {
    await screen(1)
    await shown(composer())
    await companion('Terminal')
    await shown(box('Terminal'))
    await audit()
  })
  await step('File', async () => {
    await key('Meta+KeyP')
    await shown(role('combobox', /file/i))
    await page.keyboard.type('holds.ts')
    await shown(role('option', /^holds\.ts\b/))
    await key('Enter')
    await shown(box(/(^|\/)holds\.ts$/).and(role('tabpanel', /^Files/).getByRole('textbox')))
    await audit()
  })
  await step('Preview', async () => {
    await companion('Preview')
    await shown(button('Stop the server'))
    await audit()
  })
}

async function reviewKeys() {
  if (await focused(review())) return
  if (!await focused(editor())) await move('Alt+Meta+ArrowRight')
  if (await focused(editor())) await move('Escape')
  check(await focused(review()), 'Could not put the keyboard in Changes')
}

// Locate the gutter from the selection, even if the edit wraps onto a second row.
function readProof(pixel) {
  const selection = getSelection()
  let row = selection.anchorNode
  if (row.nodeType === Node.TEXT_NODE) row = row.parentElement
  while (getComputedStyle(row).display === 'inline') row = row.parentElement
  const number = getComputedStyle(row, '::before').content.match(/\d+/)?.[0]
  const { top, bottom } = row.getBoundingClientRect()
  const start = Math.round(row.closest('[role="region"]').getBoundingClientRect().left)
  const range = document.createRange()
  range.selectNodeContents(row)
  const end = Math.floor(range.getBoundingClientRect().left)
  const columns = []
  for (let x = start; x < end; x++) {
    const column = []
    for (let y = Math.ceil(top) + 2; y < Math.floor(bottom) - 2; y++) column.push(pixel(x, y).join(','))
    columns.push(column)
  }
  const solid = columns.findIndex((col, x) => {
    const rgb = col[0]?.split(',').map(Number) ?? []
    return Math.max(...rgb) - Math.min(...rgb) > 30 &&
      [col, columns[x + 1], columns[x + 2]].every(c => c?.every(p => p === col[0]))
  })
  // A gap in the whole gutter is different from a break at this edit.
  const beside = columns.map((col, x) => {
    const below = []
    for (let y = Math.ceil(bottom) + 2; y < Math.ceil(bottom) + 16; y++) below.push(pixel(start + x, y).join(','))
    return { here: new Set(col).size, below: new Set(below).size, next: below[0] }
  })
  return { text: row.textContent, number, solid, color: columns[solid]?.[0], beside }
}

async function proofAtCaret() {
  await settle()
  return withPixels(await screenshot(), readProof)
}

async function editProof() {
  await shown(editor())
  await shown(passed())
  await reviewKeys()
  await key('j')
  await key('e')
  check(await focused(editor()), 'E did not start editing the selected change')
  const before = await proofAtCaret()
  check(before.solid >= 0, 'The checked line has no solid proof')
  await key('Space')
  await shown(button(/before you edited|changed since|out of date/i))
  place = 'Edited proof'
  const edit = await proofAtCaret()
  check(edit.text !== before.text && edit.number === before.number, 'The selected line did not change')
  check(edit.solid < 0, 'The proof is still solid beside the edit')
  const gutter = edit.beside.slice(before.solid, before.solid + 3)
  check(gutter.some(c => c.here > 1 || c.below > 1 || c.next === before.color), 'The entire proof disappeared after the edit')
  if (before.number) await shown(button(new RegExp('holds\\.ts.*line ' + before.number + '\\b', 'i')))
  await key('Meta+KeyZ')
  await shown(passed())
  place = 'Undo proof'
  const undo = await proofAtCaret()
  check(undo.text === before.text && undo.solid === before.solid && undo.color === before.color, 'Undo did not restore the text and proof together')
  await key('Escape')
  await key('r')
  await shown(role('status').filter({ hasText: /Running/ }))
  await shown(passed(), 8000)
}

const replies = () => role('article').filter({ hasText: /Codex reports/ })

async function sendComment() {
  await shown(editor())
  const question = 'What if two tabs pay at once?'
  const count = await replies().count()
  await reviewKeys()
  await key('j')
  await key('c')
  await shown(box(/^Line \d+/))
  await focus('opening a comment')
  await page.keyboard.type(question)
  await key('Meta+Enter')
  await shown(button(/Send to Codex/))
  await settle()
  await focus('after saving a comment')
  await reviewKeys()
  await key('s')
  await shown(role('article').filter({ hasText: question }))
  await hidden(button(/Send to Codex/))
  await shown(button('Stop'))
  await button('Stop').waitFor({ state: 'hidden', timeout: 30000 })
  check(await replies().count() > count, 'Codex did not answer the sent comment')
  await shown(replies().filter({ hasText: /already_paying|first tab claims/i }))
}

async function linkNote() {
  const title = 'Ferry maintenance checklist'
  await screen(5)
  await seek(box('Markdown note'), 'F6', 8)
  await key('Meta+End')
  await key('Enter')
  await key('Enter')
  await page.keyboard.type('[[' + title)
  await shown(role('option', new RegExp('Create.*' + title)))
  await key('Enter')
  await hidden(role('option', new RegExp(title)))
  check((await box('Markdown note').textContent()).includes('[[' + title + ']]'), 'The completion did not insert a link')
  await shown(sidebar().getByRole('button', { name: new RegExp(title) }))
  await key('ArrowLeft')
  await key('Meta+Enter')
  await shown(role('tab', title))
  check(await box('Title').inputValue() === title, 'The link opened the wrong note')
  await shown(role('tabpanel', /Linked work/).getByRole('button', { name: /Seat holds/i }))
  await settle()
  await focus('after following the link')
}

async function layout() {
  return role('tablist').evaluateAll(lists => lists.map(list => {
    const selected = list.querySelector('[aria-selected="true"]')
    const panel = document.getElementById(selected?.getAttribute('aria-controls'))
    const { x, y, width, height } = (panel ?? list).getBoundingClientRect()
    return {
      tabs: [...list.querySelectorAll('[role="tab"]')].map(t => [t.innerText, t.ariaSelected]),
      bounds: [x, y, width, height].map(Math.round),
    }
  }))
}

async function splitPane() {
  await seek(composer(), 'F6', 8)
  const start = await layout()
  await key('Shift+Meta+Backslash')
  await settle()
  const split = await layout()
  check(split.length === start.length + 1, 'Splitting down did not add a pane')
  await key('Alt+Meta+ArrowDown')
  await key('Meta+KeyW')
  await settle()
  await focus('after closing a pane')
  check(JSON.stringify(await layout()) === JSON.stringify(start), 'Closing the split changed the remaining panes')
  const undo = button(/^(Undo|Reopen pane|Restore pane)$/i)
  if (await undo.isVisible()) {
    await seek(undo, 'Shift+Tab')
    await key('Enter')
  } else {
    await seek(composer(), 'F6', 8)
    await key('Shift+Meta+Backslash')
  }
  await settle()
  check(JSON.stringify(await layout()) === JSON.stringify(split), 'The same split and tabs did not come back')
  await page.reload()
  await shown(role('tabpanel', /Free expired seats/i).getByRole('textbox', { name: /Message Codex/ }))
  await settle()
  check(JSON.stringify(await layout()) === JSON.stringify(split), 'The restored split changed on reload')
}

async function closeTab() {
  await screen(2)
  await shown(box(/^Claude Code/))
  await screen(1)
  await seek(composer(), 'F6', 8)
  const count = await replies().count()
  const prompt = 'Review the expiry limit.'
  await page.keyboard.type(prompt)
  await key('Enter')
  const working = sidebar().getByRole('button', { name: /Working.*Free expired seats/i })
  await shown(working)
  await key('Meta+KeyW')
  await hidden(role('tab', /Free expired seats/i))
  await shown(box(/^Claude Code/))
  await settle()
  await focus('after closing a tab')
  check(await working.isVisible(), 'Closing the tab stopped or hid the working session')
  await working.waitFor({ state: 'hidden', timeout: 30000 })
  await screen(1)
  await shown(role('article').filter({ hasText: prompt }))
  check(await replies().count() > count, 'The turn did not finish with the tab closed')
}

async function refuse() {
  await screen(3)
  const request = page.locator('.approval')
  await shown(request)
  await seek(request, 'F6', 8)
  await key('n')
  await shown(page.getByText('You refused', { exact: true }))
  await hidden(request)
  await settle()
  await focus('after refusing a request')
  const answer = page.locator('.answered').filter({ hasText: 'You refused' })
  check(await focused(answer), 'The keyboard did not move on to your answer')
  const field = page.getByRole('tabpanel', { name: /Refund window/ }).getByRole('textbox', { name: /Message Codex/ })
  await page.keyboard.type('Use a copy')
  check(await field.inputValue() === 'Use a copy', 'Typing after an answer did not start a message')
}

async function switchAppearance() {
  const surface = () => sidebar().evaluate(el => getComputedStyle(el).backgroundColor)
  const light = await surface()
  await key('Shift+Meta+KeyL')
  await shown(button('Dark'))
  await settle()
  check(await surface() !== light, 'The theme changed its name but the sidebar kept the same color')
  await key('Shift+Meta+KeyL')
  await shown(button('Light'))
  check(await surface() === light, 'Light did not come back')
  for (const next of ['Console', 'Instrument', 'Blend']) {
    await key('Alt+Meta+Backslash')
    await shown(page.getByRole('radio', { name: next, checked: true }))
    await settle()
    check(await role('tablist').count() === (next === 'Console' ? 3 : 2), 'Unexpected pane count in ' + next)
    check(await role('tab', 'Files').isVisible() === (next !== 'Instrument'), 'Unexpected tabs in ' + next)
  }
}

async function openRefunds() {
  await key('Meta+KeyK')
  await shown(role('combobox', /Search/i))
  await page.keyboard.type('Refund window')
  await shown(page.getByRole('option', { name: /Refund window/, selected: true }))
  await key('Enter')
  await shown(page.getByRole('tab', { name: /Refund window/, selected: true }))
  await shown(box(/Changes in .*refunds\.ts$/))
}

async function reload() {
  await openRefunds()
  await key('Meta+KeyJ')
  await key('Control+Meta+KeyS')
  await hidden(sidebar())
  await settle()
  await move('Alt+Meta+ArrowRight')
  if (!await focused(review())) await move('Escape')
  check(await focused(review()), 'Could not navigate the changes before reload')
  const scroll = () => review().evaluate(el => Math.max(el.scrollTop, ...[...el.querySelectorAll('*')].map(e => e.scrollTop)))
  for (let i = 0; i < 15 && !await scroll(); i++) await key('j')
  await move('Alt+Meta+ArrowLeft')
  await seek(page.locator('.approval'), 'F6', 8)
  await seek(composer())
  const draft = 'Keep this unsent draft'
  await page.keyboard.type(draft)
  await settle()
  const before = await layout()
  const offset = await scroll()
  check(offset > 0 && await composer().inputValue() === draft, 'Could not set up scroll and draft before reload')
  await screenshot()
  await page.reload()
  await shown(role('main'))
  await shown(composer())
  await settle()
  place = 'After reload'
  await screenshot()
  const lost = []
  if (!await role('radio', 'Console').isChecked() || !await button('Dark').isVisible()) lost.push('appearance')
  if (await sidebar().isVisible()) {
    lost.push('hidden sidebar')
    await key('Control+Meta+KeyS')
    await hidden(sidebar())
  }
  // Check the original session's scroll and draft even when startup chose a different one.
  if (!await page.getByRole('tab', { name: /Refund window/, selected: true }).isVisible()) {
    lost.push('selected session')
    await openRefunds()
  }
  await settle()
  if (JSON.stringify(before) !== JSON.stringify(await layout())) lost.push('pane layout')
  if (!await review().isVisible() || Math.abs(await scroll() - offset) > 1) lost.push('scroll position')
  if (await composer().inputValue() !== draft) lost.push('draft')
  if (lost.length) report('Reload did not restore ' + lost.join(', '))
}

// The simple window, as somebody sees it who has just downloaded Paradox -----------

const card = () => role('complementary', 'Guide')
const next = name => card().getByRole('button', { name, exact: true }).press('Enter')
const welcome = () => button('Show me how it works')
const project = name => role('region', 'Work in ' + name)
const setting = name => role('switch', name)

/** A small window shows one pane at a time. The card then offers to bring the right one. */
async function follow(target, timeout) {
  await shown(target.or(card().getByRole('button', { name: 'Show me' })).first(), timeout)
  await settle()
  if (await card().getByRole('button', { name: 'Show me' }).isVisible()) await next('Show me')
  await shown(target)
  // The card looks for its place five times in a second.
  await page.waitForTimeout(260)
  const over = await page.evaluate(() => {
    const card = document.querySelector('.guide').getBoundingClientRect()
    const main = [...document.querySelectorAll('.result-end .main, .question-options button, .home .composer-box')].filter(el => el.checkVisibility())
      .map(el => [el.className, el.getBoundingClientRect(), el]).find(([, r, el]) => {
        const left = Math.max(r.left, card.left), right = Math.min(r.right, card.right), top = Math.max(r.top, card.top), bottom = Math.min(r.bottom, card.bottom)
        // Another pane can hold the element at the same place without showing it.
        return left < right && top < bottom && document.elementsFromPoint((left + right) / 2, (top + bottom) / 2).includes(el)
      })
    return card.left < 0 || card.top < 0 || card.right > innerWidth || card.bottom > innerHeight ? 'The guide leaves the window' : main && 'The guide covers ' + main[0]
  })
  if (over) report(over)
}

/** Everything that stands still: the empty start, the first step, settings, help and a new project. */
async function beginning() {
  await step('Empty start', async () => {
    await shown(welcome())
    check(await focused(welcome()), 'The first button does not have the keyboard')
    check(!/Ferrywell|Potting|Search or run|Knowledge|Design study/.test(await page.locator('body').innerText()), 'Something invented or not needed is already there')
    check(!await message().count(), 'There is a message box without a project')
    await audit()
  })
  for (const [name, keys, title] of [['Settings', 'Meta+Comma'], ['Help', 'Shift+Meta+Slash']]) await step(name, async () => {
    await key(keys)
    await shown(role('dialog', title ?? name))
    if (name === 'Help') for (const more of await page.locator('.settings summary').all()) await more.press('Enter')
    await audit(true)
    await key('Escape')
    await hidden(role('dialog'))
    await settle()
    await focus('after closing ' + name)
  })
  await step('Add a project', async () => {
    await button('Add a project').last().press('Enter')
    await shown(role('dialog', 'Add a project'))
    await audit(true)
    await button('Choose a folder').press('Enter')
    await box('Where is it?').fill('~/Documents/my-website')
    await audit(true)
    await button('Back').press('Enter')
    check(await focused(button('Choose a folder')), 'Back does not return to the choices')
    await button('Start something new').press('Enter')
    await box('What is it called?').fill('A page about my grandmother and her garden')
    await audit(true)
    await key('Escape')
    await hidden(role('dialog'))
    await settle()
  })
  await step('Lesson, write', async () => {
    await welcome().press('Enter')
    await follow(card().getByText('Say what you want'))
    await audit()
  })
}
beginning.fresh = true

/** The whole lesson with the buttons that do each step for you. */
async function lesson() {
  await beginning()
  await step('Lesson, picture', async () => {
    await next('Write it for me')
    await follow(card().getByText('Add a picture'))
    await audit()
  })
  await step('Lesson, send', async () => {
    await next('Add it for me')
    await follow(card().getByText('Now send it'))
    await audit()
    await next('Send it for me')
  })
  await step('Lesson, agents', async () => {
    await shown(card().getByText('Agents do the work'))
    await follow(project('Corner Bakery').locator('.jobs'))
    await audit()
  })
  await step('Lesson, question', async () => {
    await next('Next')
    await follow(role('heading', 'When is the bakery open?'), 15000)
    await audit()
    await next('Choose for me')
  })
  await step('Lesson, result', async () => {
    await shown(card().getByText('Almost done'))
    await follow(page.locator('.result'), 20000)
    await audit()
  })
  await step('Lesson, end', async () => {
    await next('Keep it for me')
    await shown(card().getByText('That is all'))
    await audit()
  })
  await step('Page, large', async () => {
    await button('Open large').last().press('Enter')
    await shown(page.frameLocator('.site-large iframe').getByText('7:00 to 15:00'))
    await audit(true)
    await key('Escape')
    await hidden(role('dialog'))
    await settle()
    await next('Practice more')
    await hidden(card())
    await shown(message())
    await settle()
    check(await focused(message()), 'After the lesson you cannot write at once')
    place = 'After the lesson'
    await audit()
  })
  await step('Project overview', async () => {
    await companion('Projects')
    await audit()
  })
  await step('Browser, start', async () => {
    await key('Meta+KeyL')
    await shown(role('heading', 'Open a page'))
    await settle()
    check(await focused(box('Address')), '⌘L does not put the keyboard into the address')
    await audit()
  })
  await step('Browser, page', async () => {
    await page.locator('.browser-start .choice').first().press('Enter')
    await shown(inBrowser().getByText('7:00 to 15:00'))
    await settle()
    await audit()
  })
  await step('Browser, pointing', async () => {
    await button('Point').press('Enter')
    await shown(page.getByText('Click the part you mean.'))
    await inBrowser().locator('h2').first().hover()
    await audit()
    await inBrowser().locator('h2').first().click()
  })
  await step('Browser, pointed', async () => {
    await shown(page.locator('.composer .chip').filter({ hasText: 'Heading “Every morning”' }))
    await settle()
    check(await focused(message()), 'After pointing the keyboard is not in the message')
    check(!await inBrowser().locator('[aria-hidden]').count(), 'The outline stayed on the page')
    await audit()
    await page.locator('.composer .chip button').press('Enter')
  })
  await step('Browser, web page', async () => {
    await key('Meta+KeyL')
    await settle()
    await box('Address').fill('example.com')
    await key('Enter')
    await shown(page.getByText('Web pages open in the Mac window'))
    await audit()
    await key('Meta+BracketLeft')
    await shown(role('heading', 'Open a page'))
  })
}
lesson.fresh = true

const inBrowser = () => page.frameLocator('.browser-page iframe').locator('body')
const bakery = () => page.frameLocator('.site iframe').first().locator('body')
const kept = name => role('region', name)

/** The same lesson without a single click on its buttons, and only with the keyboard. */
async function byHand() {
  await welcome().press('Enter')
  await shown(card().getByText('Say what you want'))
  await settle()
  check(await focused(message()), 'The first step does not put the keyboard into the message')
  await page.keyboard.type('Hi! Could you add our opening hours please?')
  await shown(card().getByText('Add a picture'))
  await move('Meta+KeyU')
  await key('Enter')
  await shown(page.locator('.composer .chip').filter({ hasText: 'our-bread.jpg' }))
  await key('Escape')
  await settle()
  await key('Enter')
  await shown(card().getByText('Agents do the work'))
  await shown(project('Corner Bakery').getByText('Reading index.html'))
  await key('Meta+KeyI')
  await shown(role('heading', 'When is the bakery open?'), 15000)
  await seek(page.locator('.inbox-item'), 'ArrowDown', 3)
  await key('3')
  await shown(card().getByText('You decide what stays'), 20000)
  await shown(bakery().getByText('8:00 to 18:00'))
  check(await bakery().getByRole('img', { name: 'A loaf of our bread' }).evaluate(img => img.naturalWidth > 0), 'The picture is not on the page')
  await role('radio', 'After').press('ArrowLeft')
  await shown(bakery().getByText('Every morning'))
  check(!await bakery().getByText('Opening hours').count(), 'Before shows the new page')
  await page.locator('.result').getByRole('button', { name: 'Keep it', exact: true }).press('Enter')
  await shown(card().getByText('That is all'))
  await settle()
  await focus('after keeping a result')
  await next('Add my own project')
  await shown(role('dialog', 'Add a project'))
  await key('Escape')
  await page.reload()
  await shown(bakery().getByText('8:00 to 18:00'))
  check(!await card().count() && !await welcome().count(), 'The lesson came back after a reload')
}
byHand.fresh = true

/** Your own project from its name to an honest answer, and it is still there tomorrow. */
async function ownProject() {
  await button('Add a project').last().press('Enter')
  await button('Start something new').press('Enter')
  await box('What is it called?').fill('My Portfolio')
  await key('Enter')
  await shown(project('My Portfolio'))
  await settle()
  check(await focused(message()), 'A new project does not put the keyboard into the message')
  await page.keyboard.type('Make a page about me')
  await key('Enter')
  await shown(project('My Portfolio').getByText('changed nothing', { exact: false }), 40000)
  check(!await page.locator('.result').count(), 'There is something to keep although nothing was made')
  await page.reload()
  await shown(sidebar().getByRole('button', { name: 'My Portfolio' }))
}
ownProject.fresh = true

/** Point at a part, say what should be different, and see it on the page. Three times, and only with the keyboard. */
async function pointAndSay() {
  await welcome().press('Enter')
  await card().getByRole('button', { name: 'Skip' }).press('Enter')
  await settle()
  const line = () => inBrowser().locator('header p')
  const change = async (say, keys = ['ArrowDown', 'ArrowRight']) => {
    await button('Point at something').first().press('Enter')
    await shown(page.getByText('Click the part you mean.'))
    // The first arrow takes the big heading, the next ones go on from there.
    for (const k of keys) await key(k)
    await key('Enter')
    await shown(page.locator('.composer .chip'))
    await settle()
    check(await focused(message()), 'After pointing the keyboard is not in the message')
    await page.keyboard.type(say)
    await key('Enter')
    await shown(page.locator('.result[data-open]'), 20000)
    await page.locator('.result[data-open]').getByRole('button', { name: 'Keep it', exact: true }).press('Enter')
    await settle()
  }
  await change('Make this bigger')
  await key('Meta+KeyL')
  check(await line().evaluate(el => getComputedStyle(el).zoom) === '1.4', 'The part did not get bigger')
  await change('Change this to “Bread & rolls from Mill Lane”')
  await key('Meta+KeyL')
  await shown(inBrowser().getByText('Bread & rolls from Mill Lane', { exact: true }))
  check(await line().evaluate(el => getComputedStyle(el).zoom) === '1.4', 'The second change took the first one away')
  await change('Make this red', ['ArrowDown'])
  await key('Meta+KeyL')
  check(await inBrowser().locator('h1').evaluate(el => getComputedStyle(el).color) === 'rgb(200, 50, 31)', 'The heading is not red')
  // Escape ends pointing and changes nothing.
  await button('Point').press('Enter')
  await key('ArrowDown')
  await key('Escape')
  await hidden(page.getByText('Click the part you mean.'))
  check(!await page.locator('.composer .chip').count(), 'Escape chose something')
  await page.reload()
  await key('Meta+KeyL')
  await shown(inBrowser().getByText('Bread & rolls from Mill Lane', { exact: true }))
}
pointAndSay.fresh = true

/** Two results for one page. Both can stay, and one can go again without the other. */
async function keepBoth() {
  await welcome().press('Enter')
  await card().getByRole('button', { name: 'Skip' }).press('Enter')
  await settle()
  for (const [name, seen] of [['Add a price list', 'Seeded roll'], ['Use warmer colors', 'Seeded roll']]) {
    await button(name).press('Enter')
    await settle()
    await key('Enter')
    await shown(page.locator('.result[data-open]'), 20000)
    await shown(bakery().getByText(seen, { exact: true }))
    check(await bakery().getByText(seen, { exact: true }).evaluate(el => el.getBoundingClientRect().bottom <= innerHeight) === (name === 'Add a price list'), 'The preview does not open at the changed place: ' + name)
    await page.locator('.result[data-open]').getByRole('button', { name: 'Keep it', exact: true }).press('Enter')
    await settle()
    await focus('after keeping a result')
  }
  const color = () => bakery().locator('header').evaluate(el => getComputedStyle(el).backgroundColor)
  check(await color() === 'rgb(246, 178, 43)', 'The warm colors are not on the page')
  await kept('Add our price list to the page').getByRole('button', { name: 'Undo' }).press('Enter')
  await page.reload()
  await shown(bakery().getByText('Every morning'))
  check(await color() === 'rgb(246, 178, 43)', 'Undoing one result took the other one away')
  check(!await bakery().getByText('Seeded roll', { exact: true }).count(), 'Undo left the price list on the page')
}
keepBoth.fresh = true

/** Everything is allowed at first. With the switch off a request waits, and switching it on lets the work go on. */
async function permissions() {
  const flip = async on => {
    await key('Meta+Comma')
    await setting('Agents work without asking').press('Enter')
    check(await setting('Agents work without asking').isChecked() === on, 'The switch did not change')
    await key('Escape')
    await hidden(role('dialog'))
    await settle()
  }
  const ask = async name => {
    await button(name).press('Enter')
    await settle()
    await key('Enter')
  }
  await welcome().press('Enter')
  await card().getByRole('button', { name: 'Skip' }).press('Enter')
  await settle()
  await ask('Use warmer colors')
  await shown(page.locator('.result[data-open]'), 20000)
  await page.locator('.result[data-open]').getByRole('button', { name: 'Keep it', exact: true }).press('Enter')
  await flip(false)
  await ask('Add a price list')
  await shown(project('Corner Bakery').getByText('Finding', { exact: false }).or(project('Corner Bakery').locator('.job-now')).first())
  await key('Meta+KeyI')
  await shown(page.locator('.approval').getByText('npx html-validate'), 20000)
  await page.waitForTimeout(5000)
  check(await page.locator('.approval').count() === 1, 'The agent went on without an answer')
  await flip(true)
  await hidden(page.locator('.approval'))
  await shown(button('Look at it'), 15000)
  await page.reload()
  await key('Meta+Comma')
  check(await setting('Agents work without asking').isChecked(), 'The setting did not survive a reload')
}
permissions.fresh = true

/** Two switches that change a lot: the tools, and the invented work for the study. */
async function moreTools() {
  const flip = async name => { await key('Meta+Comma'); await setting(name).press('Enter'); await key('Escape'); await hidden(role('dialog')); await settle() }
  await flip('Show more tools')
  await shown(sidebar().getByRole('button', { name: 'Knowledge' }))
  await shown(sidebar().getByRole('button', { name: /^Search or run/ }))
  await key('Meta+Comma')
  await setting('Fill with invented work').press('Enter')
  await shown(sidebar().getByRole('button', { name: 'Ferrywell', exact: true }))
  await page.waitForTimeout(1500)
  await key('Meta+KeyI')
  await shown(role('heading', /^(Needs you|Nobody)/))
  check(!await page.locator('.approval').count(), 'An agent asks although everything is allowed')
  await key('Meta+Comma')
  await setting('Fill with invented work').press('Enter')
  await shown(welcome())
  check(!await sidebar().getByRole('button', { name: 'Ferrywell', exact: true }).count(), 'Invented work stayed')
}
moreTools.fresh = true

/** One message for two projects, one question, one approval, and both results. */
async function twoProjects() {
  await tell(both)
  await shown(role('tab', /Ferrywell/))
  await shown(role('tab', /Potting Shed/))
  await settle()
  check(await focused(message()), 'A project that opened took the keyboard away from the message')
  check(await role('tab', /Ferrywell/).getAttribute('aria-selected') === 'true', 'The first project is not in view')
  await key('Meta+KeyI')
  await role('button', /first change costs nothing/).press('Enter')
  await settle()
  await focus('after answering a question')
  await shown(sidebar().getByRole('button', { name: /Rules for a new date/ }))
  await shown(page.locator('.approval').filter({ hasText: 'pnpm migrate' }).filter({ hasText: 'changed_at' }), 40000)
  check(!await role('listitem').filter({ hasText: 'Page for picking a day' }).count(), 'The inbox reports a part of an order that is done')
  const ask = page.locator('.approval').filter({ hasText: 'changed_at' })
  await ask.getByRole('button', { name: /Allow once/ }).press('Enter')
  await hidden(ask)
  await shown(page.getByText('Ferrywell is done.'), 30000)
  await shown(page.getByText('Potting Shed is done.'), 30000)
  const talk = role('log', 'Conversation with the orchestrator')
  check(await talk.getByRole('article').count() === 4, 'The orchestrator said more than the plan and the two results')
  await shown(role('heading', 'Try the new date page on your phone').or(role('button', 'Try the new date page on your phone')))
  await talk.getByRole('button', { name: 'Look at the result' }).last().press('Enter')
  await companion('.*Ferrywell')
  await project('Ferrywell').getByRole('button', { name: /^See every change/ }).press('Enter')
  await shown(role('tabpanel', /^Changes/).getByText('changes.ts').first())
  await settle()
  await focus('after opening the result')
  check((await page.locator('.pane').last().innerText()).includes('changedBefore ? quoted - paid : 0'), 'The change does not follow the answer')
}
twoProjects.home = true

/** Five ways to hand over a file, and none of them is typing a path. */
async function handOver() {
  const chip = name => page.locator('.composer .chip').filter({ hasText: name })
  await screen(6)
  await seek(message(), 'F6', 8)
  await move('Meta+KeyU')
  await page.keyboard.type('refunds.md')
  await key('Enter')
  await shown(chip('refunds.md'))
  await key('Escape')
  await key('ArrowDown')
  await key('Enter')
  await shown(chip('new-date-sketch.png'))
  await role('option', /Ferrywell/).click()
  await role('option', 'package.json').dragTo(message())
  await shown(chip('package.json'))
  await settle()
  check(await focused(message()), 'The message did not get the keyboard after a drop')
  await page.keyboard.type('Compare @tickets')
  await shown(role('listbox', 'Files').first())
  await key('Enter')
  await shown(chip('tickets.ts'))
  check(await message().inputValue() === 'Compare ', 'The name of the file stayed in the text')
  await message().evaluate(el => {
    const data = new DataTransfer()
    data.setData('text/plain', '/Users/you/My Pictures/plan b.png')
    el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  })
  await shown(chip('plan b.png'))
  await message().evaluate(el => {
    const data = new DataTransfer()
    data.items.add(new File(['x'], 'from-the-finder.txt', { type: 'text/plain' }))
    for (const type of ['dragover', 'drop']) el.dispatchEvent(new DragEvent(type, { dataTransfer: data, bubbles: true, cancelable: true }))
  })
  await shown(chip('from-the-finder.txt'))
  await key('Meta+KeyA')
  await key('Backspace')
  await key('Backspace')
  await hidden(chip('from-the-finder.txt'))
  await button('Remove plan b.png').press('Enter')
  await hidden(chip('plan b.png'))
  // The same window serves the terminal and a Codex session.
  await screen(1)
  await shown(composer())
  await role('option', 'package.json').click()
  check((await composer().inputValue()).includes('@package.json '), 'Codex did not get the short path')
  await screen(2)
  await shown(box(/^Claude Code/))
}
handOver.home = true

/** A message without a project, a stop, and a folder nobody has decided about. */
async function unclear() {
  await tell('Tidy up the names')
  await shown(page.getByText('Which project is this for?'))
  check(!await page.locator('.run-card').count(), 'Work started without a project')
  await role('log', 'Conversation with the orchestrator').getByRole('button', { name: 'Potting Shed', exact: true }).press('Enter')
  await shown(page.locator('.run-card').filter({ hasText: 'Tidy up the names' }))
  await settle()
  await focus('after choosing a project')
  await companion('.*Potting Shed')
  await button('Stop').press('Enter')
  await shown(role('region', 'Tidy up the names').getByText('Stopped', { exact: true }))
  await page.waitForTimeout(3500)
  check(!await page.locator('.job[data-state="working"], .job-now[data-state="working"]').count(), 'An agent works after Stop')
  await tell('In the Lighthouse project read the logbooks')
  await shown(button('Trust this folder'))
  check(await page.locator('.run-card').count() === 1, 'Work started in a folder without trust')
}
unclear.home = true

/** Two projects next to each other, and a word to one of them. */
async function sideBySide() {
  await tell(both)
  await shown(role('tab', /Potting Shed/))
  await companion('.*Potting Shed')
  await move('Shift+Meta+Backslash')
  check(await role('tablist').count() === 3, 'The second project did not get its own pane')
  await shown(role('region', 'Work in Ferrywell'))
  await shown(role('region', 'Work in Potting Shed'))
  await box('Message for Potting Shed').press('a')
  await page.keyboard.type('dd the harvest to the evening message too')
  await key('Enter')
  await shown(role('region', 'Work in Potting Shed').getByText('Add the harvest to the evening message too'))
  await screen(1)
  await shown(composer())
  await key('Meta+Digit0')
  await shown(role('region', 'Work in Potting Shed'))
  check(await role('tablist').count() === 3, 'The two projects did not stay side by side')
}
sideBySide.home = true

async function manySessions() {
  const toggle = button(/^(Many sessions|\d+ sessions)$/i)
  await seek(toggle, 'Shift+Tab')
  await key('Enter')
  await shown(page.getByRole('button', { name: /^(200|Many) sessions$/i, pressed: true }))
  const older = sidebar().getByRole('button', { name: /\d+ older/i })
  await seek(sidebar().locator('[data-row][tabindex="0"]'), 'F6', 8)
  await key('Home')
  while (await older.count()) {
    const count = await older.count()
    await seek(older.first(), 'ArrowDown', 300)
    await key('Enter')
    await settle()
    check(await older.count() < count, 'Older sessions did not expand')
  }
  await key('Home')
  await settle()
  const measure = await sidebar().evaluateHandle(nav => {
    if (!PerformanceObserver.supportedEntryTypes.includes('longtask')) throw new Error('Chrome cannot measure long tasks')
    const list = [nav, ...nav.querySelectorAll('*')].find(el =>
      el.scrollHeight > el.clientHeight && /auto|scroll/.test(getComputedStyle(el).overflowY))
    if (!list) throw new Error('The sidebar has no scrollable list')
    const durations = []
    const record = entries => durations.push(...entries.map(e => e.duration))
    const observer = new PerformanceObserver(entries => record(entries.getEntries()))
    observer.observe({ type: 'longtask' })
    const start = list.scrollTop
    let distance = 0
    const moved = () => { distance = Math.max(distance, Math.abs(list.scrollTop - start)) }
    list.addEventListener('scroll', moved)
    return () => {
      record(observer.takeRecords())
      observer.disconnect()
      list.removeEventListener('scroll', moved)
      return { distance, height: list.clientHeight, longest: Math.max(0, ...durations) }
    }
  })
  for (let i = 0; i < 80; i++) await key('ArrowDown')
  await key('End')
  await settle()
  await key('Home')
  await settle()
  const { distance, height, longest } = await page.evaluate(finish => finish(), measure)
  await measure.dispose()
  check(distance > height, 'Keyboard scrolling did not move through the long list')
  check(longest <= 100, `Sidebar scrolling blocked for ${longest} ms`)
}

const tests = [
  ['The lesson by hand', byHand],
  ['Your own project', ownProject],
  ['Keep two results and undo one', keepBoth],
  ['Point at a part and say what you want', pointAndSay],
  ['Agents that ask and agents that do not', permissions],
  ['More tools and invented work', moreTools],
  ['Two projects from one message', twoProjects],
  ['Hand over files', handOver],
  ['A message without a project', unclear],
  ['Two projects side by side', sideBySide],
  ['Edit, undo and run the check', editProof],
  ['Write, send and receive a comment', sendComment],
  ['Create and follow a note link', linkNote],
  ['Split, close and restore a pane', splitPane],
  ['Close a tab while its session continues', closeTab, 'Console'],
  ['Refuse a request', refuse],
  ['Change look and theme', switchAppearance],
  ['Restore work on reload', reload, 'Console', 'Dark'],
  ['Many sessions', manySessions],
]

/** ONLY="two projects" repeats one task, ONLY=screens one look, ONLY="screens light 1024×700" every look of that kind. */
const only = process.env.ONLY?.toLowerCase()
const wanted = (...words) => !only || only.startsWith('screens ') && only.split(' ').slice(1).every(w => words.join(' ').toLowerCase().includes(w))

async function run(browser, url) {
  if (only === 'screens') return visit(browser, url, 'Blend', 'Light', sizes[0], tour)
  for (const size of sizes) {
    for (const look of looks) {
      for (const theme of themes) if (wanted(look, theme, size.join('×'), 'Caesar')) await visit(browser, url, look, theme, size, tour)
    }
  }
  for (const ruler of rulers) {
    if (ruler === 'Julius Caesar') continue
    for (const theme of themes) if (wanted('Blend', theme, sizes[0].join('×'), ruler)) await visit(browser, url, 'Blend', theme, sizes[0], tour, ruler)
  }
  // The simple window in every size, in both other looks, and what stands still in every ruler.
  for (const size of sizes) for (const theme of themes) if (wanted('Lesson', 'Blend', theme, size.join('×'), 'Caesar')) await visit(browser, url, 'Blend', theme, size, lesson)
  for (const [look, theme] of [['Console', 'Dark'], ['Instrument', 'Light']]) if (wanted('Lesson', look, theme, sizes[1].join('×'), 'Caesar')) await visit(browser, url, look, theme, sizes[1], lesson)
  for (const ruler of rulers) for (const theme of themes) {
    if (ruler !== 'Julius Caesar' && wanted('Lesson', 'Blend', theme, sizes[0].join('×'), ruler)) await visit(browser, url, 'Blend', theme, sizes[0], beginning, ruler)
  }
  for (const [name, test, look = 'Blend', theme = 'Light'] of tests) {
    if (only && !name.toLowerCase().includes(only)) continue
    await visit(browser, url, look, theme, sizes[0], Object.assign(async () => {
      await step(name, test)
      tasks++
    }, { fresh: test.fresh, home: test.home }))
  }
}

async function main() {
  let server, chrome
  const start = Date.now()
  const profile = await mkdtemp(join(tmpdir(), 'paradox-check-'))
  try {
    let url = process.env.URL
    if (!url) {
      execFileSync('npm', ['run', 'build', '--', '--logLevel', 'error'], { stdio: 'inherit' })
      server = await preview({ configFile: false, preview: { host: '127.0.0.1', port: 5217, strictPort: true, open: false } })
      url = 'http://127.0.0.1:5217'
    }
    chrome = await chromium.launchPersistentContext(profile, { channel: 'chrome', headless: true, args: ['--mute-audio'] })
    await run(chrome.browser(), url)
  } finally {
    await chrome?.close()
    await server?.close()
    await rm(profile, { force: true, recursive: true })
  }
  for (const { message, examples } of findings.values()) {
    const extra = examples.size > 1 ? ` (+${examples.size - 1} more)` : ''
    console.log(`${[...examples][0]} · ${message}${extra}`)
  }
  console.log(`${screens} views, ${tasks} tasks, ${findings.size} findings in ${Math.round((Date.now() - start) / 1000)}s${repeated ? `, ${repeated} visits repeated because the Mac slept` : ''} · ${results}/`)
  if (findings.size) process.exitCode = 1
}

await main()
