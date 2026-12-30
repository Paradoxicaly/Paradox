// Runs the unmodified Claude Code in a terminal of our own and listens to what it reports.
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { unlinkSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import pty from 'node-pty'

const EDITS = 'Edit|MultiEdit|Write|NotebookEdit'
const EVENTS = { SessionStart: '', UserPromptSubmit: '', Stop: '', StopFailure: '', PostToolUse: EDITS, PermissionRequest: '', Notification: '', SessionEnd: '' }
const START = Buffer.from('\x1b]7501;')
const ANSWER = '\x1b]7501;?:states=idle,working,done,blocked,error:kinds=permission,question,auth\x1b\\'

export const versionOf = (program = 'claude') => execFileSync(program, ['--version'], { encoding: 'utf8' }).trim()

/** Marks of the app or session that started us, and keys that would bill an API account instead of the plan. */
const FOREIGN = /^(ORCA_|CLAUDECODE$|CLAUDE_PID$|CLAUDE_EFFORT$|CLAUDE_CODE_(?!OAUTH_TOKEN$)|ANTHROPIC_(API_KEY|AUTH_TOKEN)$)/

/** A hook that the installed version does not know opens a warning that blocks the start. */
export function eventsFor(text) {
  const [, major, minor, patch] = /(\d+)\.(\d+)\.(\d+)/.exec(text)?.map(Number) ?? [0, 0, 0, 0]
  const knowsInterrupt = major > 2 || (major === 2 && (minor > 1 || (minor === 1 && patch >= 335)))
  return knowsInterrupt ? { ...EVENTS, Interrupt: '' } : EVENTS
}

/** Hooks for this one start. They add to the person's own hooks and change no file. */
export function settingsFor(socket, events) {
  const quote = text => `'${text.replaceAll("'", `'\\''`)}'`
  const command = [process.execPath, fileURLToPath(new URL('signal.mjs', import.meta.url)), socket].map(quote).join(' ')
  return JSON.stringify({ hooks: Object.fromEntries(Object.entries(events).map(([event, matcher]) => [event, [{ ...(matcher && { matcher }), hooks: [{ type: 'command', command, async: true }] }]])) })
}

/** Takes status reports out of the stream and leaves every other byte as it is. */
export function splitReports(onReport) {
  let held = Buffer.alloc(0)
  return chunk => {
    let data = Buffer.concat([held, chunk])
    held = Buffer.alloc(0)
    const out = []
    while (data.length) {
      const at = data.indexOf(0x1b)
      if (at < 0) { out.push(data); break }
      out.push(data.subarray(0, at))
      data = data.subarray(at)
      const head = data.subarray(0, START.length)
      if (!START.subarray(0, head.length).equals(head)) { out.push(data.subarray(0, 1)); data = data.subarray(1); continue }
      const ends = [[data.indexOf(0x07), 1], [data.indexOf('\x1b\\', 1), 2]].filter(([index]) => index >= 0).sort((a, b) => a[0] - b[0])
      if (!ends.length && data.length <= 4096) { held = data; break }
      if (!ends.length) { out.push(data.subarray(0, 1)); data = data.subarray(1); continue }
      const [end, size] = ends[0]
      onReport(data.subarray(0, end + size))
      data = data.subarray(end + size)
    }
    return Buffer.concat(out)
  }
}

export async function open({ folder, cols = 120, rows = 40, onOutput, program = 'claude', events = eventsFor(versionOf(program)), args = [] }) {
  const socket = path.join(tmpdir(), 'px-' + randomUUID().slice(0, 8) + '.sock')
  const begun = Date.now()
  const signals = []
  const chunks = []
  const server = createServer(line => {
    let text = ''
    line.on('data', d => { if (text.length < 4096) text += d })
    line.on('end', () => { try { signals.push({ ms: Date.now() - begun, ...JSON.parse(text) }) } catch {} })
    line.on('error', () => {})
  })
  await new Promise(resolve => server.listen(socket, resolve))
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !FOREIGN.test(name)))
  const terminal = pty.spawn(program, ['--settings', settingsFor(socket, events), ...args], { cwd: folder, cols, rows, env: { ...env, TERM: 'xterm-256color', COLORTERM: 'truecolor' }, encoding: null })
  const split = splitReports(report => {
    chunks.push({ ms: Date.now() - begun, bytes: report })
    if (report.subarray(START.length, START.length + 1).toString() === '?') terminal.write(ANSWER)
  })
  terminal.onData(data => { const rest = split(Buffer.from(data)); if (rest.length) onOutput(rest) })
  const ended = new Promise(resolve => terminal.onExit(({ exitCode, signal }) => resolve({ exitCode, signal, ms: Date.now() - begun })))
  return { terminal, signals, chunks, begun, ended, close() { server.close(); try { unlinkSync(socket) } catch {} } }
}
