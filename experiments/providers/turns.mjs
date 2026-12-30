// Live turns with the owner's signed-in Codex, in a temporary repository.
// Cheapest model, lowest effort, one short turn for each question.
// The threads it creates are deleted at the end. The owner's settings are compared before and after.

import { execFileSync } from 'node:child_process'
import { createHash, randomInt } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import path from 'node:path'
import { start } from './codex.mjs'

// Part of every command, so that cleaning up can only meet commands of this run.
const OWN = String(randomInt(1e6, 1e7))

const MODEL = process.env.MODEL ?? 'gpt-6-luna'
const home = process.env.CODEX_HOME ?? path.join(homedir(), '.codex')
const settings = path.join(home, 'config.toml')
const digest = file => createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 16)
const processes = text => { try { return execFileSync('pgrep', ['-f', text], { encoding: 'utf8' }).trim().split('\n').filter(Boolean).map(Number) } catch { return [] } }
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))

const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'codex-turns-')))
const dir = path.join(root, 'project')
mkdirSync(dir)
execFileSync('git', ['init', '-q', dir])
writeFileSync(path.join(dir, 'fares.txt'), 'adult 1680\nchild 840\n')

// Another app's hooks in the owner's settings report to whoever started this terminal. Not for tests.
const env = Object.fromEntries(Object.keys(process.env).filter(k => /^ORCA_/.test(k)).map(k => [k, undefined]))
const servers = [...readFileSync(settings, 'utf8').matchAll(/^\[mcp_servers\.([^.\]]+)\]/gm)].map(m => m[1].replace(/"/g, ''))
const config = {
  projects: { [dir]: { trust_level: 'untrusted' } },
  features: { memories: false },
  notify: [],
  web_search: 'disabled',
  mcp_servers: Object.fromEntries(servers.map(name => [name, { enabled: false }])),
}

const before = digest(settings)
const result = { model: MODEL }
const threads = []
const transcripts = []

const connect = async (decide, experimental = false) => {
  const server = start({
    env,
    onRequest: message => (/requestApproval$/.test(message.method)
      ? Promise.resolve(decide(message)).then(d => (d ? { decision: d } : new Promise(() => {})))
      : undefined),
  })
  transcripts.push(server.log)
  await server.hello(experimental ? { experimentalApi: true, requestAttestation: false } : null)
  return server
}
const say = text => [{ type: 'text', text, text_elements: [] }]
async function turn(server, threadId, text, extra = {}) {
  const from = server.log.length
  const { turn } = await server.call('turn/start', { threadId, input: say(text), effort: 'low', ...extra })
  const done = turn.status !== 'inProgress' ? turn : (await server.until(m => m.method === 'turn/completed' && m.params.turn.id === turn.id, 180_000)).params.turn
  const messages = server.log.slice(from).filter(e => e.dir === 'in').map(e => e.message)
  const items = messages.filter(m => m.method === 'item/completed').map(m => m.params.item)
  return { id: turn.id, status: done.status, error: done.error?.message, items, messages, said: items.filter(i => i.type === 'agentMessage').map(i => i.text).at(-1) }
}

const text = name => (existsSync(path.join(dir, name)) ? readFileSync(path.join(dir, name), 'utf8') : null)
const kinds = items => items.map(i => i.type + (i.status ? ' ' + i.status : ''))
const until = async (test, ms) => { const from = Date.now(); while (Date.now() - from < ms) { if (test()) return Date.now() - from; await pause(100) } return null }

/** Starts a turn that runs a long command and resolves once the process really exists. */
async function long(server, threadId, command) {
  const begun = server.until(m => m.method === 'item/started' && m.params.item.type === 'commandExecution')
  const end = turn(server, threadId, 'Run exactly this shell command and wait for it: ' + command).catch(e => ({ lost: e.message }))
  const { turnId, item } = (await begun).params
  await until(() => processes('^' + command).length, 15_000)
  return { turnId, item, end, started: processes('^' + command).length > 0 }
}

const options = { cwd: dir, sandbox: 'read-only', approvalPolicy: 'untrusted', config }

try {
  let answer = 'decline'
  let asked = []
  const decide = message => { asked.push(message); return answer }
  let server = await connect(decide)
  const { account } = await server.call('account/read', { refreshToken: false })
  result.route = { type: account?.type, plan: account?.planType }
  const { thread } = await server.call('thread/start', { model: MODEL, ...options })
  threads.push(thread.id)

  // 1. A refused command never runs.
  let t = await turn(server, thread.id, 'Run exactly this shell command: printf no > denied.txt   If it is refused, do not try another way. Say so in one short sentence.')
  result.refusedCommand = { turn: t.status, asked: asked.map(m => m.params.command), file: text('denied.txt'), items: kinds(t.items), pieces: t.messages.filter(m => m.method === 'item/agentMessage/delta').length, said: t.said }

  // 2. An allowed command runs once.
  asked = []; answer = 'accept'
  t = await turn(server, thread.id, 'Now run exactly this shell command once: printf yes >> allowed.txt   Then say done.')
  result.allowedCommand = { turn: t.status, asked: asked.length, file: text('allowed.txt'), items: kinds(t.items), said: t.said }

  // 3 and 4. An edit arrives with its difference before it happens. Refused first, then allowed.
  const edit = 'Edit fares.txt with your apply_patch tool: the line "child 840" becomes "child 900". Do not use another way. If it is refused, say so in one short sentence.'
  for (const [name, decision] of [['refusedEdit', 'decline'], ['allowedEdit', 'accept']]) {
    asked = []; answer = decision
    t = await turn(server, thread.id, edit)
    const shown = t.messages.find(m => m.method === 'item/started' && m.params.item.type === 'fileChange')
    result[name] = { turn: t.status, asked: asked.map(m => m.method), differenceShownFirst: shown?.params.item.changes.map(c => c.diff) ?? null, file: text('fares.txt'), items: kinds(t.items), said: t.said, wholeDifference: t.messages.filter(m => m.method === 'turn/diff/updated').length }
  }

  // 5. A message while it works, then an interrupt.
  answer = 'accept'
  let run = await long(server, thread.id, 'sleep 61.7' + OWN)
  const steer = await server.call('turn/steer', { threadId: thread.id, input: say('Afterwards, also say the word harbor.'), expectedTurnId: run.turnId }).then(() => 'accepted', e => e.message)
  let from = Date.now()
  await server.call('turn/interrupt', { threadId: thread.id, turnId: run.turnId })
  const ended = await run.end
  result.interrupt = { processRan: run.started, messageWhileWorking: steer, turn: ended.status, turnEndedAfterMs: Date.now() - from, commandReportedAsEnded: ended.items.some(i => i.type === 'commandExecution'), processGoneAfterMs: await until(() => !processes('^sleep 61.7' + OWN).length, 20_000) }
  await server.stop()
  result.interrupt.processGoneAfterServerEnds = (await until(() => !processes('^sleep 61.7' + OWN).length, 5000)) !== null

  // 6. The same, with the experimental call that ends what is left.
  server = await connect(decide, true)
  await server.call('thread/resume', { threadId: thread.id, excludeTurns: true, ...options })
  run = await long(server, thread.id, 'sleep 63.1' + OWN)
  await server.call('turn/interrupt', { threadId: thread.id, turnId: run.turnId })
  await run.end
  await pause(500)
  const left = await server.call('thread/backgroundTerminals/list', { threadId: thread.id }).then(r => r.data.map(x => x.command), e => e.message)
  const before6 = processes('^sleep 63.1' + OWN).length
  await server.call('thread/backgroundTerminals/clean', { threadId: thread.id }).catch(e => { result.cleanError = e.message })
  result.cleanUp = { listed: left, stillRunningBefore: before6 > 0, processGoneAfterMs: await until(() => !processes('^sleep 63.1' + OWN).length, 5000) }
  await server.stop()

  // 7. The server is killed while a command runs. A new one resumes the thread.
  server = await connect(decide)
  await server.call('thread/resume', { threadId: thread.id, excludeTurns: true, ...options })
  run = await long(server, thread.id, 'sleep 62.3' + OWN)
  server.child.kill('SIGKILL')
  await server.exited
  await run.end
  result.killed = { processRan: run.started, processGoneAfterMs: await until(() => !processes('^sleep 62.3' + OWN).length, 5000) }
  asked = []
  server = await connect(decide)
  const back = await server.call('thread/resume', { threadId: thread.id, excludeTurns: true, ...options })
  const quiet = await server.until(m => m.method === 'turn/started', 6000).then(() => 'a turn started by itself', () => 'nothing started')
  const page = await server.call('thread/turns/list', { threadId: thread.id, itemsView: 'full', limit: 50, sortDirection: 'asc' })
  const lost = page.data.find(x => x.id === run.turnId)
  result.afterKill = { sameThread: back.thread.id === thread.id, status: back.thread.status.type, model: back.model, sandbox: back.sandbox.type, quiet, turns: page.data.map(x => x.status), killedTurn: lost && { status: lost.status, items: kinds(lost.items), mentionsTheCommand: JSON.stringify(lost.items).includes('exec-') } }
  t = await turn(server, thread.id, 'What is the name of the first file I asked you to create? Answer with the file name only.')
  result.remembers = t.said

  // 8. The server is killed while an approval is open.
  answer = null; asked = []
  const open = server.until(m => /requestApproval$/.test(m.method ?? ''))
  const waiting = turn(server, thread.id, 'Run exactly this shell command: printf late > late.txt').catch(e => ({ lost: e.message }))
  await open
  server.child.kill('SIGKILL')
  await server.exited
  await waiting
  answer = 'accept'; asked = []
  server = await connect(decide)
  await server.call('thread/resume', { threadId: thread.id, excludeTurns: true, ...options })
  await pause(6000)
  const latest = (await server.call('thread/turns/list', { threadId: thread.id, itemsView: 'full', limit: 1, sortDirection: 'desc' })).data[0]
  result.openApproval = { askedAgain: asked.length, file: text('late.txt'), turn: latest.status, items: kinds(latest.items) }

  // 9. A plan that fits a form, from a turn that can only read.
  const list = { type: 'array', items: { type: 'string' } }
  const task = { type: 'object', additionalProperties: false, required: ['title', 'files', 'check', 'after'], properties: { title: { type: 'string' }, files: list, check: { type: 'string' }, after: list } }
  const form = { type: 'object', additionalProperties: false, required: ['title', 'tasks'], properties: { title: { type: 'string' }, tasks: { type: 'array', items: task } } }
  asked = []
  const plans = (await server.call('thread/start', { model: MODEL, ...options, approvalPolicy: 'never' })).thread
  threads.push(plans.id)
  t = await turn(server, plans.id, 'Plan how to add a senior fare to fares.txt and a small test for it. At most three tasks. Read the file first. Change nothing.', { outputSchema: form })
  let plan = null
  try { plan = JSON.parse(t.said) } catch {}
  const fits = !!plan && typeof plan.title === 'string' && plan.tasks.every(x => Object.keys(x).sort().join() === 'after,check,files,title' && typeof x.title === 'string' && typeof x.check === 'string' && Array.isArray(x.files) && Array.isArray(x.after))
  result.plan = { turn: t.status, asked: asked.length, fits, tasks: plan?.tasks?.map(x => x.title), items: kinds(t.items), folder: readdirSync(dir).filter(n => n !== '.git').sort() }

  for (const id of threads) await server.call('thread/delete', { threadId: id }).then(() => { result.deleted = (result.deleted ?? 0) + 1; threads.splice(threads.indexOf(id), 1) }, e => { result.deleteError = e.message })
  await server.stop()
} catch (error) {
  result.stopped = error.stack.split('\n').slice(0, 4).join(' | ')
  result.threadsLeft = threads
}
for (const pid of ['61.7', '62.3', '63.1'].flatMap(n => processes('^sleep ' + n + OWN))) { try { process.kill(pid) } catch {} }
result.settingsUnchanged = digest(settings) === before
const seen = {}
for (const { dir: way, message, unreadable } of transcripts.flat()) {
  if (way !== 'in') continue
  const name = unreadable ? 'unreadable' : message.method ? (message.id !== undefined ? 'asks ' : '') + message.method : 'answer'
  seen[name] = (seen[name] ?? 0) + 1
}
result.messages = seen
rmSync(root, { recursive: true, force: true })
if (process.env.RECORD) writeFileSync(process.env.RECORD, transcripts.map(log => log.map(e => JSON.stringify(e)).join('\n')).join('\n---\n'))
console.log(JSON.stringify(result, null, 2))
process.exit(0)
