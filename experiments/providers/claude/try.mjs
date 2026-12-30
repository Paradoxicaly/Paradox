// Part 2. You use Claude Code as always. This program only listens.
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { open, versionOf } from './host.mjs'
import { decode } from './status.mjs'

/** The state that should follow each hook. */
const MEANS = { SessionStart: ['idle'], UserPromptSubmit: ['working'], PermissionRequest: ['blocked'], Stop: ['done', 'idle'], StopFailure: ['error', 'idle'], Interrupt: ['idle'] }

/** Files that differ from the last commit, each with the hash of its content. Null without Git. */
export function snapshot(folder) {
  const git = (...args) => execFileSync('git', ['-C', folder, '--no-optional-locks', '-c', 'core.fsmonitor=false', ...args], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['pipe', 'pipe', 'ignore'] })
  try {
    const prefix = git('rev-parse', '--show-prefix').trim()
    const names = git('status', '--porcelain=v1', '-z', '-uall', '--no-renames').split('\0').filter(Boolean).map(line => line.slice(3))
    const hash = name => { try { return git('hash-object', '--no-filters', '--', path.join(folder, path.relative(prefix || '.', name))).trim() } catch { return 'gone' } }
    return { head: git('rev-parse', 'HEAD').trim(), files: new Map(names.map(name => [path.relative(prefix || '.', name), hash(name)])) }
  } catch { return null }
}

export function changedBetween(folder, before, after) {
  if (!before || !after) return null
  const names = new Set([...before.files.keys(), ...after.files.keys()].filter(name => before.files.get(name) !== after.files.get(name)))
  if (before.head !== after.head) execFileSync('git', ['-C', folder, 'diff', '--name-only', '--relative', '-z', before.head, after.head], { encoding: 'utf8' }).split('\0').filter(Boolean).forEach(name => names.add(name))
  return [...names].sort()
}

const clock = ms => `${Math.floor(ms / 60_000)}:${(ms % 60_000 / 1000).toFixed(1).padStart(4, '0')}`

export function summary({ signals, reports, files, left }) {
  const free = [...reports]
  const rows = signals.map(signal => {
    const wanted = MEANS[signal.event]
    const near = wanted ? free.filter(r => wanted.includes(r.state) && Math.abs(r.ms - signal.ms) < 10_000).sort((a, b) => Math.abs(a.ms - signal.ms) - Math.abs(b.ms - signal.ms))[0] : undefined
    if (near) free.splice(free.indexOf(near), 1)
    const gap = near && near.ms - signal.ms
    return [signal.ms, [signal.event, signal.kind ?? signal.tool, signal.file].filter(Boolean).join(' '), !wanted ? '' : near ? `${near.state} ${Math.abs(gap)} ms ${gap < 0 ? 'before' : 'after'}` : 'no report']
  }).concat(free.map(r => [r.ms, '', [r.state, r.kind].filter(Boolean).join(' ')])).sort((a, b) => a[0] - b[0])
  const width = Math.min(60, Math.max(4, ...rows.map(row => row[1].length)))
  const named = [...new Set(signals.filter(s => s.event === 'PostToolUse' && s.file).map(s => s.file))]
  const session = signals.findLast(s => s.session)?.session
  return [
    `  Time    ${'Hook'.padEnd(width)}  Report from the terminal`,
    ...rows.map(([ms, hook, report]) => `  ${clock(ms).padEnd(7)} ${hook.padEnd(width)}  ${report}`), '',
    files ? `  ${files.length} files changed. Hooks named ${files.filter(f => named.includes(f)).length} of them.` : '  This folder has no Git history, so nothing can be compared.',
    ...(files ?? []).filter(f => !named.includes(f)).map(f => `    only Git saw ${f}`),
    ...named.filter(f => files && !files.includes(f)).map(f => `    only a hook named ${f}`),
    `  ${left.length ? 'Still running: ' + left.join(', ') : 'Nothing still runs.'}`,
    ...(session ? [`  Go on with: claude --resume ${session}`] : []),
  ].join('\n')
}

async function main() {
  const folder = path.resolve(process.argv[2] ?? '.')
  const program = process.argv[3] ?? 'claude'
  if (!process.stdin.isTTY || !process.stdout.isTTY) { console.error('Run this in a terminal window: npm run try -- <folder of a project>'); process.exit(1) }
  const before = snapshot(folder)
  const session = await open({ folder, program, cols: process.stdout.columns, rows: process.stdout.rows, onOutput: data => process.stdout.write(data) })

  // Remembers every process below Claude Code, also those that get a group of their own.
  const family = new Map()
  const processes = () => execFileSync('ps', ['-axo', 'pid=,ppid=,lstart=,comm='], { encoding: 'utf8' }).split('\n').flatMap(line => {
    const [, pid, parent, start, command] = /^\s*(\d+)\s+(\d+)\s+(\S+\s+\S+\s+\S+\s+\S+\s+\S+)\s+(.*)$/.exec(line) ?? []
    return pid ? [{ pid, parent, key: pid + start, name: path.basename(command) }] : []
  })
  const look = () => {
    const below = new Set([String(session.terminal.pid)])
    const all = processes()
    for (let size = 0; size !== below.size;) { size = below.size; for (const p of all) if (below.has(p.parent)) below.add(p.pid) }
    for (const p of all) if (below.has(p.pid)) family.set(p.key, p.name)
  }
  const watching = setInterval(look, 1000)

  process.stdin.setRawMode(true)
  process.stdin.on('data', data => session.terminal.write(data))
  process.stdout.on('resize', () => session.terminal.resize(process.stdout.columns, process.stdout.rows))
  await session.ended
  clearInterval(watching)
  process.stdin.setRawMode(false)
  process.stdin.pause()
  await new Promise(resolve => setTimeout(resolve, 1500))
  session.close()

  const alive = new Set(processes().map(p => p.key))
  const left = [...family].filter(([key]) => alive.has(key)).map(([, name]) => name)
  const { reports } = decode(session.chunks)
  const files = changedBetween(folder, before, snapshot(folder))
  console.log('\n\n' + summary({ signals: session.signals, reports, files, left }))
  const file = `trial-${new Date().toISOString().slice(0, 16).replaceAll(':', '')}.jsonl`
  writeFileSync(new URL(file, import.meta.url), [{ version: versionOf(program), files, left }, ...session.signals, ...reports].map(x => JSON.stringify(x)).join('\n') + '\n')
  console.log(`  Saved as ${file}: times, states and file names, nothing you wrote.\n`)
  process.exit(0)
}

if (import.meta.main) await main()
