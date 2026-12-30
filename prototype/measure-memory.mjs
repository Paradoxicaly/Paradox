// Physical footprint of the Mac window in megabytes, median of three starts. Nobody types while it measures.
// Uses a profile of its own. The window never takes the keyboard. Needs a build: npm run memory
import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import electron from 'electron'
import { _electron } from 'playwright-core'

const { ELECTRON_RUN_AS_NODE, ...env } = process.env
const wait = ms => new Promise(r => setTimeout(r, ms))
const rows = new Map()
const MB = 2 ** 20

for (let run = 0; run < 3; run++) {
  const profile = await realpath(await mkdtemp(join(tmpdir(), 'paradox-window-')))
  const app = await _electron.launch({ executablePath: electron, args: ['.', '--user-data-dir=' + profile], env: { ...env, PARADOX_QUIET: '1' } })
  try {
    const page = await app.firstWindow()
    page.setDefaultTimeout(5000)
    const measure = async label => {
      await wait(9000) // the GPU process gives memory back a few seconds after the last change
      const parts = await app.evaluate(({ app }) => app.getAppMetrics().map(m => ({ pid: m.pid, type: m.type, rss: m.memory.workingSetSize * 1024 })))
      const file = join(profile, 'footprint.json')
      execFileSync('footprint', ['-j', file, ...parts.flatMap(p => ['-p', String(p.pid)])], { stdio: 'ignore' })
      const report = JSON.parse(await readFile(file, 'utf8'))
      const gpu = parts.find(p => p.type === 'GPU')?.pid
      // How often the page changed in three seconds explains a high GPU number.
      const changes = await page.evaluate(() => new Promise(done => {
        let n = 0
        const seen = new MutationObserver(list => { n += list.length })
        for (const doc of [document, ...[...document.querySelectorAll('iframe')].map(f => f.contentDocument).filter(Boolean)])
          seen.observe(doc, { subtree: true, childList: true, characterData: true, attributes: true })
        setTimeout(() => { seen.disconnect(); done(n + ' changes, ' + document.getAnimations().filter(a => a.playState === 'running').length + ' animations') }, 3000)
      }))
      if (!rows.has(label)) rows.set(label, [])
      rows.get(label).push({ total: report['total footprint'] / MB, gpu: report.processes.find(p => p.pid === gpu)?.footprint / MB, rss: parts.reduce((s, p) => s + p.rss, 0) / MB, changes })
    }

    await page.locator('.launch').waitFor()
    await page.getByRole('button', { name: 'Continue' }).click()
    await page.getByRole('button', { name: 'Show me how it works' }).waitFor()
    await measure('Empty start')
    // The other rows need a full window, as in the measurements before the simple start.
    await page.evaluate(() => {
      for (const [name, on] of Object.entries({ examples: true, more: true, strip: true, learned: true, free: false })) localStorage.setItem('paradox.' + name, String(on))
    })
    await page.reload()
    await page.getByRole('main').waitFor()
    const key = async k => { await page.keyboard.press(k); await wait(500) }
    const tab = async name => { await page.getByRole('tab', { name }).click(); await wait(500) }

    for (let i = 0; i < 3 && !await page.getByRole('radio', { name: 'Console', checked: true }).count(); i++) await key('Alt+Meta+Backslash')
    await measure('Orchestrator with its picture, all projects')
    await key('Alt+Meta+Digit1')
    await measure('Conversation, changes, terminal')
    await tab(/^Files/)
    await measure('Conversation, file editor, terminal')
    await key('Alt+Meta+Digit3')
    await measure('Four agents')
    await key('Alt+Meta+Digit5')
    await measure('Note')
    await key('Alt+Meta+Digit1')
    await page.getByRole('navigation', { name: 'Sidebar' }).getByRole('button', { name: /Passenger manifests/ }).first().click()
    await measure('Changes with 1,000 files')
    // Last, because the page counts down every second and would raise the rows after it.
    await tab(/^Preview/)
    await measure('The same with a preview that counts seconds')
  } finally {
    app.process().kill('SIGKILL')
    await wait(800)
    await rm(profile, { recursive: true, force: true, maxRetries: 5 })
  }
}
const median = list => Math.round(list.sort((a, b) => a - b)[Math.floor(list.length / 2)])
console.table([...rows].map(([view, r]) => ({ view, footprint: median(r.map(x => x.total)), GPU: median(r.map(x => x.gpu)), 'RSS sum': median(r.map(x => x.rss)), 'in 3 s': r.at(-1).changes })))
process.exit()
