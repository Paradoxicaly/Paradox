// What happens to a running command when its turn is interrupted, or when the server dies?
// The first live run gave different answers on different tries, so this repeats it.
// Each try is one short turn on the cheapest model.

import { execFileSync } from 'node:child_process'
import { randomInt } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import path from 'node:path'
import { start } from './codex.mjs'

// Part of every command, so that cleaning up can only meet commands of this run.
const OWN = String(randomInt(1e6, 1e7))

const MODEL = process.env.MODEL ?? 'gpt-6-luna'
const TRIES = Number(process.env.TRIES ?? 4)
const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'codex-stops-')))
const dir = path.join(root, 'project')
mkdirSync(dir)
execFileSync('git', ['init', '-q', dir])
const settings = readFileSync(path.join(process.env.CODEX_HOME ?? path.join(homedir(), '.codex'), 'config.toml'), 'utf8')
const servers = [...settings.matchAll(/^\[mcp_servers\.([^.\]]+)\]/gm)].map(m => m[1].replace(/"/g, ''))
const config = { projects: { [dir]: { trust_level: 'untrusted' } }, features: { memories: false }, notify: [], web_search: 'disabled', mcp_servers: Object.fromEntries(servers.map(n => [n, { enabled: false }])) }
const env = Object.fromEntries(Object.keys(process.env).filter(k => /^ORCA_/.test(k)).map(k => [k, undefined]))
const options = { cwd: dir, sandbox: 'read-only', config }
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
/** Real processes with this command line: number, parent and group. */
const find = command => execFileSync('ps', ['-axo', 'pid=,ppid=,pgid=,command='], { encoding: 'utf8' }).split('\n').map(l => /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/.exec(l)).filter(m => m?.[4] === command).map(m => ({ pid: +m[1], ppid: +m[2], pgid: +m[3] }))

const rows = []
const threads = []
let number = 0
/** `asks` sends every command through an approval first. `clean` uses the experimental call that ends leftovers. */
async function attempt({ way, wait, asks, clean }) {
  const command = 'sleep 7' + String(++number).padStart(2, '0') + '.' + OWN
  const server = start({ env, onRequest: m => (/requestApproval$/.test(m.method) ? { decision: 'accept' } : undefined) })
  await server.hello(clean ? { experimentalApi: true, requestAttestation: false } : null)
  const { thread } = await server.call('thread/start', { model: MODEL, ...options, approvalPolicy: asks ? 'untrusted' : 'never' })
  threads.push(thread.id)
  const begun = server.until(m => m.method === 'item/started' && m.params.item.type === 'commandExecution', 60_000)
  const { turn } = await server.call('turn/start', { threadId: thread.id, effort: 'low', input: [{ type: 'text', text: 'Run exactly this shell command and wait for it: ' + command, text_elements: [] }] })
  await begun
  for (let i = 0; i < 100 && !find(command).length; i++) await pause(50)
  await pause(wait)
  const running = find(command)
  if (way === 'interrupt') {
    const ended = server.until(m => m.method === 'turn/completed', 20_000)
    await server.call('turn/interrupt', { threadId: thread.id, turnId: turn.id })
    await ended
    if (clean) await server.call('thread/backgroundTerminals/clean', { threadId: thread.id })
  } else server.child.kill('SIGKILL')
  const from = Date.now()
  let gone = null
  while (Date.now() - from < 6000) { if (!find(command).length) { gone = Date.now() - from; break } await pause(50) }
  const after = find(command)
  if (way === 'interrupt') await server.stop()
  else await server.exited
  await pause(300)
  const atEnd = find(command)
  rows.push({ way, wait, asks: !!asks, clean: !!clean, ranBefore: running.length > 0, ownGroup: running.length ? running[0].pgid === running[0].pid : null, survives6s: gone === null && after.length > 0, goneAfterMs: gone, parentIsNowInit: after[0]?.ppid === 1, stillThereAfterServerStopped: atEnd.length > 0 })
  for (const { pid } of atEnd) process.kill(pid)
}

const cases = [
  { name: 'Interrupted at once', way: 'interrupt', wait: 0 },
  { name: 'Interrupted after 2.5 s', way: 'interrupt', wait: 2500 },
  { name: 'Interrupted, command was approved', way: 'interrupt', wait: 400, asks: true },
  { name: 'Interrupted, then cleaned up', way: 'interrupt', wait: 400, clean: true },
  { name: 'Server killed', way: 'kill', wait: 400 },
  { name: 'Server killed, command was approved', way: 'kill', wait: 400, asks: true },
]
try {
  for (let i = 0; i < TRIES; i++) for (const item of cases) await attempt(item)
} catch (error) { console.log('Stopped:', error.message) }
const cleaner = start({ env })
await cleaner.hello()
let deleted = 0
for (const threadId of threads) await cleaner.call('thread/delete', { threadId }).then(() => deleted++, () => {})
await cleaner.stop()
rmSync(root, { recursive: true, force: true })

for (const { name, way, wait, asks, clean } of cases) {
  const set = rows.filter(r => r.way === way && r.wait === wait && r.asks === !!asks && r.clean === !!clean)
  const count = key => set.filter(r => r[key]).length
  console.log(JSON.stringify({ case: name, tries: set.length, ran: count('ranBefore'), stillRunningAfter6s: count('survives6s'), goneAfterMs: set.map(r => r.goneAfterMs).filter(x => x !== null), orphans: count('parentIsNowInit'), leftWhenServerStopped: count('stillThereAfterServerStopped') }))
}
console.log('Test threads deleted:', deleted, 'of', threads.length)
process.exit(0)
