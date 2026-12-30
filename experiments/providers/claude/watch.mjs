// Part 1. Starts Claude Code, types nothing, answers nothing, and shows what can be learned from outside.
import { execFileSync, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { homedir, tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import headless from '@xterm/headless'
import { open, versionOf } from './host.mjs'
import { decode } from './status.mjs'

const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
const run = (...args) => { try { return execFileSync(args[0], args.slice(1), { encoding: 'utf8' }).trim() } catch { return '' } }
const settings = path.join(homedir(), '.claude', 'settings.json')
const digest = () => (existsSync(settings) ? createHash('sha256').update(readFileSync(settings)).digest('hex') : 'none')

async function look(name, folder, wanted, events) {
  const screen = new headless.Terminal({ cols: 120, rows: 40, allowProposedApi: true })
  let first = null
  let bytes = 0
  const session = await open({ folder, events, onOutput: data => { first ??= Date.now() - session.begun; bytes += data.length; screen.write(data) } })
  // A terminal answers questions about itself. Nobody types here.
  screen.onData(answer => session.terminal.write(answer))
  const text = () => Array.from({ length: 40 }, (_, i) => screen.buffer.active.getLine(i)?.translateToString(true) ?? '').join('\n')
  let ready = null
  while (Date.now() - session.begun < 15_000) { if (wanted.test(text())) { ready = Date.now() - session.begun; break } await pause(50) }
  await pause(4000)
  const shown = text().split('\n').filter(line => wanted.test(line)).slice(0, 2).map(line => line.replaceAll(folder, '<folder>').trim().slice(0, 110))
  const before = bytes
  session.terminal.resize(90, 30)
  screen.resize(90, 30)
  await pause(1200)
  const redrawn = bytes - before
  const { reports, probes, discarded } = decode(session.chunks)
  const heard = session.signals.map(s => [s.ms, s.event, s.kind].filter(x => x !== undefined).join(' '))
  const family = run('pgrep', '-g', String(session.terminal.pid)).split('\n').filter(Boolean)
  session.terminal.kill('SIGHUP')
  const end = await Promise.race([session.ended, pause(6000).then(() => null)])
  await pause(1500)
  const left = run('ps', '-o', 'pid=', '-p', family.join(',') || '0').split('\n').filter(Boolean).length
  const after = session.signals.slice(heard.length).map(s => [s.event, s.kind].filter(Boolean).join(' '))
  session.close()
  return { start: name, firstOutputMs: first, readyMs: ready, screen: shown, asksForTheProtocol: probes, reports: reports.map(r => [r.ms, r.state, r.kind].filter(x => x !== undefined).join(' ')), discarded, hooksHeard: heard, redrawnAfterResize: redrawn > 0, ended: end ? { exitCode: end.exitCode, signal: end.signal } : 'did not end', hooksAfterTheEnd: after, processes: family.length, processesLeft: left }
}

/** How long the helper takes: heard, nobody there, and somebody who never answers. */
async function helperTimes() {
  const helper = fileURLToPath(new URL('signal.mjs', import.meta.url))
  const input = JSON.stringify({ hook_event_name: 'PostToolUse', session_id: 'test', cwd: '/tmp/x', tool_name: 'Write', tool_input: { file_path: '/tmp/x/a.txt', content: 'x'.repeat(200_000) } })
  const once = socket => new Promise(resolve => {
    const from = performance.now()
    const child = spawn(process.execPath, [helper, socket], { stdio: ['pipe', 'pipe', 'pipe'] })
    let printed = 0
    child.stdout.on('data', d => { printed += d.length })
    child.stderr.on('data', d => { printed += d.length })
    child.on('close', () => resolve({ ms: performance.now() - from, printed }))
    child.stdin.end(input)
  })
  const base = path.join(tmpdir(), 'px-t' + process.pid)
  const listening = createServer(line => line.resume()).listen(base + 'a')
  const silent = createServer({ allowHalfOpen: true }, line => { line.pause() }).listen(base + 'b')
  const out = {}
  for (const [name, socket, times] of [['heard', base + 'a', 15], ['nobody there', base + 'c', 15], ['never answers', base + 'b', 5]]) {
    const all = []
    for (let i = 0; i < times; i++) all.push(await once(socket))
    out[name] = { medianMs: Math.round(all.map(x => x.ms).sort((a, b) => a - b)[times >> 1]), printed: all.reduce((sum, x) => sum + x.printed, 0) }
  }
  listening.close(); silent.close()
  return out
}

const before = digest()
const fresh = realpathSync(mkdtempSync(path.join(tmpdir(), 'px-untrusted-')))
const known = process.argv[2]
const result = { version: versionOf() }
result.untrusted = await look('a folder it has never seen', fresh, /trust/i)
if (known) {
  result.trusted = await look('a folder the person trusts already', path.resolve(known), /shortcuts|❯/)
  result.unknownHook = await look('the same, with a hook no version knows', path.resolve(known), /Settings Warning|shortcuts/, { SessionStart: '', NotAnEvent: '' })
}
result.helper = await helperTimes()
result.settingsUnchanged = digest() === before
result.folderRemembered = Number(run('grep', '-c', path.basename(fresh), path.join(homedir(), '.claude.json'))) > 0
rmSync(fresh, { recursive: true, force: true })
console.log(JSON.stringify(result, null, 2))
process.exit(0)
