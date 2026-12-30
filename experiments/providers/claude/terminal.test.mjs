import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { eventsFor, open } from './host.mjs'
import { decode } from './status.mjs'
import { changedBetween, snapshot, summary } from './try.mjs'

const bell = '\x07'
const st = '\x1b\\'
const frame = (body, end = bell) => '\x1b]7501;' + body + end
const chunk = (data, ms = 0) => ({ bytes: Buffer.from(data), ms })
const read = data => decode([chunk(data)])
const base64 = text => Buffer.from(text).toString('base64')

test('a capability query, a title and ordinary text give no status', () => {
  const sample = 'state=done\x1b]2;state=working\x07' + frame('?', st)
  assert.deepEqual(read(sample), { reports: [], probes: 1, discarded: 0 })
})

test('every split point and one byte at a time give the same reports', t => {
  const data = Buffer.from(frame('state=working') + frame('state=blocked:kind=permission', st))
  const expected = [
    { ms: 0, state: 'working' },
    { ms: 0, state: 'blocked', kind: 'permission' }
  ]
  for (const i of data.keys()) {
    const result = decode([chunk(data.subarray(0, i)), chunk(data.subarray(i))])
    assert.deepEqual(result.reports, expected)
  }
  const bytes = Array.from(data, byte => chunk([byte]))
  assert.deepEqual(decode(bytes).reports, expected)
  t.diagnostic(data.length - 1 + ' internal byte boundaries and one byte per chunk')
})

test('a truncated or broken report cannot consume the next valid report', () => {
  const sample = frame('state=done', '') + frame('state=idle') +
    frame('state=working', '\x1bX') + frame('state=blocked', '\x1b')
  assert.deepEqual(read(sample), {
    reports: [{ ms: 0, state: 'idle' }], discarded: 3, probes: 0
  })
})

test('reject missing and invented states and keep child reports separate', () => {
  const invalid = [
    'kind=permission', 'state=finished', 'state=__proto__', 'state=idle:state=busy',
    'state=done:id=child', 'id=../:state=working', 'state=idle:id='
  ]
  const result = read(invalid.map(value => frame(value)).join(''))
  assert.deepEqual(result.reports, [])
  assert.equal(result.discarded, invalid.length)
})

test('unknown keys, malformed pairs and inapplicable kinds do not change a state', () => {
  const sample = frame('broken:state=done:state = working:kind=permission:future=value') +
    frame('state=blocked:kind=other') + frame('state=clear')
  assert.deepEqual(read(sample).reports, [
    { ms: 0, state: 'working' }, { ms: 0, state: 'blocked' }, { ms: 0, state: 'clear' }
  ])
  for (const kind of ['permission', 'auth', 'question']) {
    const report = read(frame('kind=' + kind + ':state=blocked'))
    assert.deepEqual(report.reports, [{ ms: 0, state: 'blocked', kind }])
  }
})

test('4096 bytes includes both delimiters and an oversized frame cannot hide the next one', () => {
  for (const end of [bell, st]) {
    const header = 'state=idle:extra='
    const padding = 'a'.repeat(4096 - frame(header, end).length)
    const sample = frame(header + padding, end) + frame(header + padding + 'x', end) +
      frame(header + 'a'.repeat(1_000_000), end) + frame('state=error')
    const { reports, discarded } = read(sample)
    assert.deepEqual(reports, [{ ms: 0, state: 'idle' }, { ms: 0, state: 'error' }])
    assert.equal(discarded, 2)
  }
})

test('field limits apply before any part of a report is accepted', () => {
  for (const [key, limit] of [['app', 32], ['msg', 2048], ['title', 192]]) {
    const value = 'x'.repeat(limit)
    const encode = text => key === 'app' ? text : base64(text)
    const prefix = 'state=done:' + key + '='
    assert.equal(read(frame(prefix + encode(value))).reports.length, 1)
    assert.equal(read(frame(prefix + encode(value + 'x'))).discarded, 1)
  }
  assert.equal(read(frame('state=done:' + 'a'.repeat(17) + '=1')).discarded, 1)
})

test('drop raw and encoded controls, malformed base64 and invalid UTF-8', t => {
  const controls = Array.from({ length: 65 }, (_, i) => String.fromCharCode(i < 32 ? i : i + 95))
  for (const control of controls) {
    for (const key of ['msg', 'title']) {
      assert.equal(read(frame('state=done:' + key + '=' + base64('a' + control))).discarded, 1)
    }
  }
  for (const bad of ['\r', '\n', '\t', '\x00', '\x1bX', '\x7f', 'YWJj!', '/w==', 'a===', 'a']) {
    assert.equal(read(frame('state=working:msg=' + bad)).reports.length, 0)
  }
  t.diagnostic(controls.length + ' control characters in each of two text fields')
})

test('the only retained report fields are time, state and an optional known kind', () => {
  const text = base64('private example')
  const body = 'app=sample:msg=' + text + ':title=' + text.replace(/=+$/, '') +
    ':state=blocked:kind=question:progress=45'
  assert.deepEqual(read(frame(body)).reports, [{ ms: 0, state: 'blocked', kind: 'question' }])
})

const pretend = fileURLToPath(new URL('pretend.mjs', import.meta.url))

test('a program in our terminal gets its answer, and only names and states come out', async () => {
  const folder = realpathSync(mkdtempSync(path.join(tmpdir(), 'px-test-')))
  const git = (...args) => execFileSync('git', ['-C', folder, '-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args])
  git('init', '-q')
  writeFileSync(path.join(folder, 'named.txt'), 'x\n')
  git('add', '.'); git('commit', '-qm', 'start')
  const before = snapshot(folder)
  let shown = ''
  const session = await open({ folder, program: pretend, onOutput: data => { shown += data } })
  while (!shown.includes('ready') || !shown.includes('answered')) await new Promise(resolve => setTimeout(resolve, 20))
  session.terminal.write('esq')
  const { exitCode } = await session.ended
  await new Promise(resolve => setTimeout(resolve, 200))
  session.close()
  const { reports, probes } = decode(session.chunks)
  const files = changedBetween(folder, before, snapshot(folder))
  rmSync(folder, { recursive: true })

  assert.equal(exitCode, 0)
  assert.equal(probes, 1)
  assert.doesNotMatch(shown, /7501/)
  assert.deepEqual(reports.map(r => r.state), ['idle', 'working', 'done', 'working', 'done'])
  assert.deepEqual(session.signals.map(s => s.event), ['SessionStart', 'UserPromptSubmit', 'PostToolUse', 'Stop', 'UserPromptSubmit', 'Stop', 'SessionEnd'])
  assert.doesNotMatch(JSON.stringify(session.signals), /secret/)
  assert.deepEqual(files, ['by-command.txt', 'named.txt'])
  const text = summary({ signals: session.signals, reports, files, left: [] })
  assert.match(text, /2 files changed\. Hooks named 1 of them\./)
  assert.match(text, /only Git saw by-command\.txt/)
  assert.doesNotMatch(text, /no report/)
})

test('the interrupt hook is only offered to versions that know it', () => {
  assert.equal('Interrupt' in eventsFor('2.1.334 (Claude Code)'), false)
  assert.equal('Interrupt' in eventsFor('2.1.335 (Claude Code)'), true)
  assert.equal('Interrupt' in eventsFor('3.0.0'), true)
  assert.equal('Interrupt' in eventsFor('something else'), false)
})
