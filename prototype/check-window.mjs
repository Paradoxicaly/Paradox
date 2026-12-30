// Drives the real Mac window: the first lesson, closing, coming back, quitting while agents work, and what the page may not do.
// It uses a profile of its own. The window appears for a few seconds and never takes the keyboard.
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import electron from 'electron'
import { _electron } from 'playwright-core'

const profile = await realpath(await mkdtemp(join(tmpdir(), 'paradox-window-')))
const { ELECTRON_RUN_AS_NODE, ...env } = process.env
const problems = []
let app, page, passed = 0

async function check(name, test) {
  try {
    if (await test() === false) throw new Error('not so')
    passed++
  } catch (error) {
    problems.push(name + ' · ' + error.message.split('\n')[0])
  }
}

async function start(first = false) {
  app = await _electron.launch({ executablePath: electron, args: ['.', '--user-data-dir=' + profile], env: { ...env, PARADOX_QUIET: '1' } })
  page = await app.firstWindow()
  page.setDefaultTimeout(5000)
  page.on('pageerror', error => problems.push('Page error · ' + error.message))
  page.on('console', msg => { if (msg.type() === 'error') problems.push('Console · ' + msg.text()) })
  await (first ? page.locator('.launch') : page.getByRole('main')).waitFor()
}

const visible = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map(w => w.isVisible()).join())
const until = async (value, read) => {
  for (let i = 0; i < 50; i++) {
    if (await read() === value) return
    await new Promise(r => setTimeout(r, 100))
  }
  throw new Error('expected ' + value + ', got ' + await read())
}
// Quitting ends the connection that asked for it.
const quit = () => app.evaluate(({ app }) => { setTimeout(() => app.quit(), 0) })
const dialog = () => page.getByRole('dialog', { name: 'Quit Paradox?' })
// macOS moves the window where a header is, and a button there never hears the click. Clicks from this script skip
// that layer, so apply Electron's own rule instead: of all marked areas at a point, the last one in the page wins.
const lost = () => page.evaluate(() => {
  const areas = [...document.querySelectorAll('*')].map(el => [getComputedStyle(el).getPropertyValue('-webkit-app-region'), el.getBoundingClientRect()]).filter(([kind]) => kind === 'drag' || kind === 'no-drag')
  return [...document.querySelectorAll('button, a, input, [role="tab"], [role^="menuitem"], [role="option"]')].filter(el => {
    const box = el.getBoundingClientRect(), x = box.x + box.width / 2, y = box.y + box.height / 2
    if (!box.width || !el.contains(document.elementFromPoint(x, y))) return false
    return areas.findLast(([, a]) => x >= a.left && x < a.right && y >= a.top && y < a.bottom)?.[0] === 'drag'
  }).map(el => el.getAttribute('aria-label') ?? el.textContent.trim().slice(0, 30))
})
const reachable = async where => {
  const names = await lost()
  if (names.length) problems.push('Covered by a header · ' + where + ': ' + names.join(', '))
}
const press = async keys => { await page.keyboard.press(keys); await page.waitForTimeout(400) }
const choose = name => dialog().getByRole('button', { name, exact: true }).click()

try {
  await start(true)
  await check('The profile is the temporary one', async () => await app.evaluate(({ app }) => app.getPath('userData')) === profile)
  await check('The window opens', () => until('true', visible))
  await check('The page knows it is in the Mac window', () => page.evaluate(() => document.documentElement.dataset.window === 'mac'))
  await check('The page has no Node and no second window', () => page.evaluate(() =>
    typeof require === 'undefined' && typeof process === 'undefined' && window.open('app://study/index.html') === null))

  await check('The first start asks for a look', async () => {
    await reachable('first start')
    await page.getByRole('radio', { name: /Genghis Khan/ }).click()
    await page.getByRole('button', { name: 'Continue' }).click()
    await page.getByRole('main').waitFor()
    return await page.evaluate(() => document.documentElement.dataset.ruler) === 'genghis'
  })
  const guide = () => page.getByRole('complementary', { name: 'Guide' })
  const next = async name => { await guide().getByRole('button', { name, exact: true }).click({ timeout: 25000 }); await page.waitForTimeout(500) }
  await check('The window starts empty', async () => {
    await page.getByRole('button', { name: 'Show me how it works' }).waitFor()
    await reachable('empty start')
    return !/Ferrywell|Potting/.test(await page.locator('body').innerText())
  })
  await check('The lesson runs to its end and shows the finished page', async () => {
    await page.getByRole('button', { name: 'Show me how it works' }).click()
    for (const name of ['Write it for me', 'Add it for me', 'Send it for me', 'Next', 'Choose for me']) {
      await guide().getByRole('button', { name, exact: true }).waitFor({ timeout: 25000 })
      await page.waitForTimeout(500)
      await reachable('lesson, ' + name)
      await next(name)
    }
    const site = page.frameLocator('.site iframe').first()
    await site.getByRole('heading', { name: 'Opening hours' }).waitFor({ timeout: 25000 })
    const picture = await site.getByRole('img', { name: 'A loaf of our bread' }).evaluate(img => img.naturalWidth > 0)
    const styled = await site.locator('body').evaluate(body => getComputedStyle(body).fontFamily !== getComputedStyle(document.documentElement).fontFamily || getComputedStyle(body).backgroundColor !== 'rgba(0, 0, 0, 0)')
    await reachable('lesson, result')
    await next('Keep it for me')
    await next('Practice more')
    return picture && styled
  })
  await check('A folder chosen in the Mac dialog becomes a project', async () => {
    await app.evaluate(({ dialog }) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: ['/Users/Shared/Tide Tables'] }) })
    await page.getByRole('navigation', { name: 'Sidebar' }).getByRole('button', { name: 'Add a project' }).click()
    await reachable('add a project')
    await page.getByRole('button', { name: 'Choose a folder' }).click()
    await page.getByRole('dialog').waitFor({ state: 'hidden' })
    await page.getByRole('region', { name: 'Work in Tide Tables' }).waitFor()
  })
  for (const [name, keys] of [['settings', 'Meta+Comma'], ['help', 'Shift+Meta+Slash']]) {
    await press(keys)
    await reachable(name)
    await press('Escape')
  }
  await check('A file dropped from the Mac arrives with its full path', async () => {
    const file = join(profile, 'sketch of a page.png')
    await writeFile(file, '')
    const box = await page.locator('.composer').first().boundingBox()
    const mouse = await page.context().newCDPSession(page)
    const data = { items: [], files: [file], dragOperationsMask: 1 }
    for (const type of ['dragEnter', 'dragOver', 'drop']) await mouse.send('Input.dispatchDragEvent', { type, x: box.x + 60, y: box.y + 20, data })
    const chip = page.locator('.composer .chip').filter({ hasText: 'sketch of a page.png' })
    await chip.waitFor()
    return await chip.getAttribute('title') === file
  })

  // The rest needs a full window: invented work, every tool, and agents that ask.
  await page.evaluate(() => {
    for (const [name, on] of Object.entries({ examples: true, more: true, strip: true, learned: true, free: false })) localStorage.setItem('paradox.' + name, String(on))
  })
  await page.reload()
  await page.getByRole('main').waitFor()

  const working = () => page.getByRole('navigation', { name: 'Sidebar' }).getByText('Working', { exact: true }).count()
  await check('Agents are working', async () => { for (let i = 0; i < 50 && !await working(); i++) await page.waitForTimeout(100); return await working() > 0 })
  await check('Closing hides the window and keeps the work', async () => {
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close())
    await until('false', visible)
    return await working() > 0
  })
  await check('The Dock brings the window back', async () => {
    await app.evaluate(({ app }) => { app.emit('activate') })
    await until('true', visible)
  })
  await check('Quitting asks while agents work', async () => { await quit(); await dialog().waitFor() })
  await check('Go back changes nothing', async () => { await choose('Go back'); await dialog().waitFor({ state: 'hidden' }); await until('true', visible) })
  await check('Keep working hides the window', async () => { await quit(); await choose('Keep working'); await until('false', visible) })
  await check('Quitting brings the hidden window back to ask', async () => { await quit(); await dialog().waitFor(); await until('true', visible) })
  await check('Go back leaves the window open', async () => { await choose('Go back'); await dialog().waitFor({ state: 'hidden' }) })
  await page.keyboard.press('Shift+Meta+KeyL')
  const theme = await page.evaluate(() => document.documentElement.dataset.theme)
  await check('Stop and quit ends the app', async () => {
    const closed = app.waitForEvent('close', { timeout: 8000 })
    await quit()
    await choose('Stop and quit').catch(() => {}) // the page can be gone before the click reports back
    await closed
    app = null
  })

  await start()
  await check('The next start keeps the theme', async () => await page.evaluate(() => document.documentElement.dataset.theme) === theme)
  await check('The next start keeps the look and does not ask again', async () =>
    await page.evaluate(() => document.documentElement.dataset.ruler) === 'genghis' && await page.locator('.launch').count() === 0)
  await check('Every button can be clicked', async () => {
    for (let look = 0; look < 3; look++) {
      const name = await page.evaluate(() => document.documentElement.dataset.preset)
      for (const screen of ['Digit6', 'Digit1', 'Digit3', 'Digit4', 'Digit5']) {
        await press('Alt+Meta+' + screen)
        await reachable(name + ', ' + screen)
        for (const keys of ['Meta+KeyK', 'Meta+Slash', 'Meta+KeyU']) {
          await press(keys)
          await reachable(name + ', ' + screen + ', ' + keys)
          await press('Escape')
        }
        for (const menu of await page.locator('.pane-head [aria-haspopup]:visible').all()) {
          await menu.click()
          await page.waitForTimeout(150)
          await reachable(name + ', ' + screen + ', menu')
          await press('Escape')
        }
        await press('Control+Meta+KeyS')
        await reachable(name + ', ' + screen + ', no sidebar')
        await press('Control+Meta+KeyS')
      }
      await press('Alt+Meta+Backslash')
    }
    await press('Alt+Meta+Digit1')
  })

  page.removeAllListeners('console')
  await check('The page cannot reach the network', () => page.evaluate(() => fetch('https://paradox.invalid/').then(() => false, () => true)))
} catch (error) {
  problems.push('Stopped early · ' + error.message.split('\n')[0])
} finally {
  if (app) {
    const child = app.process()
    if (child.exitCode === null) child.kill('SIGKILL')
  }
  await rm(profile, { recursive: true, force: true, maxRetries: 5 })
}
for (const problem of problems) console.log(problem)
console.log(`${passed} passed, ${problems.length} problems`)
process.exit(problems.length ? 1 : 0)
