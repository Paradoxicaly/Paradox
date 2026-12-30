// Awkward sizes: 1,000 changed files, a 10,000-line file and 200 sessions.

import type { Change, Session } from '../model'

const harbors = ['wennick', 'hethersay', 'varnsey', 'tolsand']
const pick = <T,>(list: T[], n: number) => list[n % list.length]
const two = (n: number) => String(n).padStart(2, '0')

let made: Record<string, Change[]> | null = null

export function bigChanges(): Record<string, Change[]> {
  return (made ??= { manifests: manifests(), 'port-cache': [cache()] })
}

/** One recorded passenger list for each crossing, rewritten to the new format. */
function manifests(): Change[] {
  return Array.from({ length: 1000 }, (_, n) => {
    const day = `2026-${two(9 + Math.floor(n / 334))}-${two(1 + (n % 28))}`
    const time = `${two(6 + (n % 16))}${n % 2 ? '40' : '10'}`
    const from = pick(harbors, n)
    const to = pick(harbors, n + 1 + (n % 3))
    const route = [from, to].sort().join('-')
    const people = 12 + ((n * 37) % 130)
    const cars = (n * 13) % 24
    const shared = `  "crossing": "heron-${time}",\n  "day": "${day}",\n  "from": "${from}",\n  "to": "${to}",\n`
    return {
      path: `fixtures/manifests/${route}/${day}-${time}.json`,
      before: `{\n${shared}  "passengers": ${people},\n  "vehicles": ${cars},\n  "closed": true\n}\n`,
      after: `{\n${shared}  "count": { "foot": ${Math.max(0, people - cars)}, "drivers": ${cars}, "vehicles": ${cars} },\n  "closedAt": "${day}T${time.slice(0, 2)}:${time.slice(2)}:00Z"\n}\n`,
    }
  })
}

function cache(): Change {
  const row = (n: number, minutes: number) =>
    `  { id: '${pick(harbors, n)}-${n}', departs: ${300 + ((n * 7) % 1140)}, minutes: ${minutes}, to: '${pick(harbors, n + 1 + (n % 3))}' },`
  const head = ['// Generated from the printed timetables. Do not edit by hand.', '', "import type { CachedCrossing } from './types'", '', 'export const crossings: CachedCrossing[] = [']
  const size = 9993
  const before = Array.from({ length: size }, (_, n) => row(n, 25 + (n % 5) * 5))
  const after = before.map((text, n) => (n % 241 === 17 ? row(n, 35 + (n % 5) * 5) : text))
  after.splice(6200, 0, ...Array.from({ length: 12 }, (_, n) => row(20_000 + n, 40)))
  after.splice(3100, 9)
  return {
    path: 'src/server/schedule-cache.generated.ts',
    before: [...head, ...before, ']', ''].join('\n'),
    after: [...head, ...after, ']', ''].join('\n'),
  }
}

const jobs = ['Check', 'Rename', 'Split', 'Document', 'Speed up', 'Test', 'Tidy', 'Move']
const things = ['berth labels', 'the printer queue', 'refund emails', 'the crew roster', 'weather notices', 'gate opening times', 'pier maps', 'the boarding sound', 'old migrations', 'scanner settings', 'freight lines']

export function moreSessions(): Session[] {
  return Array.from({ length: 175 }, (_, n) => ({
    id: 'more-' + n,
    project: n % 4 === 3 ? 'potting-shed' : 'ferrywell',
    title: pick(jobs, n * 3) + ' ' + pick(things, n * 7),
    agent: n % 2 ? 'claude' : 'codex',
    model: '',
    state: n % 41 === 9 ? 'interrupted' : 'finished',
    ago: 60 * 24 * (6 + n / 3),
    branch: 'old/' + n,
    place: 'worktree',
    summary: '',
  }))
}

/** The second task of the plan "Seat holds". It shares a worktree with the first. */
export const extraSession: Session = {
  id: 'countdown',
  project: 'ferrywell',
  title: 'Show the time left on a seat',
  agent: 'claude',
  model: '',
  state: 'finished',
  ago: 40,
  branch: 'plan/seat-holds',
  place: 'worktree',
  summary: 'The seat map counts down to the time the server gave it.',
  shares: 'expired-seats',
}
