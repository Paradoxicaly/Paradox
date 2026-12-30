// What the agents of the example say and do. Written by hand. Anything that has
// no script gets an honest answer instead of an invented one.

import type { Approval, TerminalLine } from '../model'
import { data, filesOf, treeOf, worktreeOf } from '.'
import type { Ask } from './cli'
import { judge } from './checks'
import { read, type Beat, type Edit } from './turns'

export interface CliBeat { after: number; line: TerminalLine; edits?: Edit[] }

const CHECKOUT = 'src/server/checkout.ts'
const HOLDS = 'src/server/holds.ts'
const TEST = 'src/server/holds.test.ts'

const oneTestMore = `
  it('charges once when two tabs pay at the same moment', async () => {
    const { db } = testDb()
    const { payments, charged } = testPayments()
    const hold = holdSeats(db, 'heron-1130', ['B12'])!

    const person = { name: 'Party of B12', email: 'b12@post.test', card: 'token' }
    const order = { hold: hold.id, party: { adults: 1, children: 0 }, ...person }
    const tabs = [pay(db, payments, order), pay(db, payments, order)]
    const results = await Promise.allSettled(tabs)

    expect(results.map((result) => result.status)).toEqual(['fulfilled', 'rejected'])
    expect(charged).toEqual([840])
  })
`

/** Codex closes the gap for two tabs that pay at once. The edits land in the real example files. */
const twoTabs = (id: string): Beat[] => [
  { wait: 900 },
  { step: { do: 'read', path: CHECKOUT, lines: '45 to 78' } },
  { step: { do: 'search', query: 'payments.charge', hits: 2 } },
  { say: 'You are right, there is a gap. Both tabs share one hold, and `pay` waits for the card company before it saves the ticket. If the second tab pays in that moment, the card is charged twice.\n\nI will let a payment claim the hold first.' },
  {
    edits: [
      [HOLDS, `/** Gives the seats back.`, `/** Reserves a hold for one payment. False when another tab was faster. */
export function claim(db: Db, id: string): boolean {
  return db.run('update holds set paying = 1 where id = ? and paying = 0', id) > 0
}

/** For a card that was declined, so the visitor can try another one. */
export function unclaim(db: Db, id: string): void {
  db.run('update holds set paying = 0 where id = ?', id)
}

/** Gives the seats back.`],
      [HOLDS, `'insert into holds values (?, ?, ?, ?)'`, `'insert into holds (id, crossing, seat, ends_at) values (?, ?, ?, ?)'`],
      ['migrations/2026-12-17_hold_ends_at.sql', `alter table holds drop column held_at;`, `alter table holds drop column held_at;\nalter table holds add column paying integer not null default 0;`],
    ],
  },
  {
    edits: [
      [CHECKOUT, `import { findHold, release, remaining } from './holds.ts'`, `import { claim, findHold, release, remaining, unclaim } from './holds.ts'`],
      [CHECKOUT, `type Reason = 'hold_ended' | 'seat_taken'`, `type Reason =\n  | 'hold_ended' | 'already_paying' | 'seat_taken'`],
      [CHECKOUT, `  const cents = fare(ratesFor(db, crossing.route), order.party)
  const payment = await payments.charge(cents, order.card)
`, `  if (!claim(db, hold.id)) throw new Refused('already_paying')
  const cents = fare(ratesFor(db, crossing.route), order.party)
  const payment = await payments.charge(cents, order.card).catch((error) => {
    unclaim(db, hold.id)
    throw error
  })
`],
    ],
  },
  { edits: [[TEST, `    await expect(pay(db, payments, order)).rejects.toThrow('hold_ended')
    expect(charged).toEqual([])
  })
`, `    await expect(pay(db, payments, order)).rejects.toThrow('hold_ended')
    expect(charged).toEqual([])
  })
${oneTestMore}`]] },
  { test: 'pnpm vitest run holds checkout' },
  () => {
    const holds = read(id, HOLDS)
    const right = /if\s*\(\s*left\s*<=\s*0\s*\)/.test(holds)
    if (!right) {
      return [
        { say: 'The new test for two tabs passes. One older test fails now: *frees a seat at exactly ten minutes*. In `holds.ts` the condition reads differently than before. That looks like your edit, so I did not touch it.' },
        { end: 'finished', summary: 'Two tabs can no longer both pay. An older test fails after your edit in holds.ts.' },
      ]
    }
    return [
      { say: 'Done. The first tab claims the hold in `holds.ts`, and the second is refused with `already_paying` before anything is charged. If the card is declined, the hold is free for another try.\n\nThe new test pays from two tabs at once and expects one charge of 8.40.\n\nOne thing I left alone: the page has no sentence for `already_paying` yet. It shows the general message.' },
      { end: 'finished', summary: 'Two tabs can no longer both pay for one hold.' },
    ]
  },
]

const canned = (id: string): Beat[] => {
  const session = data.get().sessions[id]
  const path = filesOf(id).find(f => !f.binary)?.path ?? Object.keys(treeOf(session)).find(p => p.endsWith('README.md')) ?? 'README.md'
  return [
    { wait: 800 },
    { step: { do: 'read', path } },
    { say: 'Your message arrived. A script answers in this prototype, so I cannot really work on it. In the app, Codex would start now, on the branch `' + session.branch + '`.\n\nIn *Free expired seats* there is a turn that really changes the code. Ask there what happens when two tabs pay.' },
    { end: 'finished', summary: 'Nothing was changed.' },
  ]
}

const boarding = 'src/server/boarding-totals.ts'
const boardingQuery = 'select count(*) as people'
const countedOnce = 'select count(distinct sold_seats.seat) as people'

function fixBoarding(id: string): Beat[] {
  if (!read(id, boarding).includes(boardingQuery)) {
    const changed = read(id, boarding).includes(countedOnce)
    return [
      { say: changed ? 'The report already counts distinct seats. Run the check to verify this version.' : 'The query changed since the failure. I left it alone. Run the check on this version first.' },
      { end: 'finished', summary: 'Left the current boarding query alone.' },
    ]
  }
  return [
    { step: { do: 'read', path: 'src/server/boarding-totals.test.ts', lines: '47 to 56' } },
    { step: { do: 'read', path: boarding, lines: '23 to 31' } },
    { say: 'I will change the report. The gate will still record both scans.' },
    { edits: [[boarding, boardingQuery, countedOnce]] },
    { test: 'pnpm vitest run boarding-totals' },
    () => {
      const failed = judge(id, filesOf(id))
      if (failed) return [{ say: failed.summary }, { end: 'failed', summary: failed.summary }]
      return [
        { say: 'I counted each seat once per crossing in `boarding-totals.ts:25`. A family of seven still counts as seven. The extra scan for the coat leaves the total at 17.\n\nAll four tests passed for me. Run the check below to verify these files.' },
        { end: 'finished', summary: 'The report counts each seat once. The gate keeps every scan.' },
      ]
    },
  ]
}

export function reply(id: string, message: string): Beat[] {
  if (worktreeOf(id) === 'expired-seats' && /\b(tabs?|twice|same (time|moment)|duplicate (payment|charge)|double (payment|charge))\b/i.test(message)) {
    if (/claim\(db, hold\.id\)/.test(read(id, CHECKOUT))) return [{ wait: 700 }, { say: 'The first tab claims the hold. The second gets `already_paying`. See `holds.test.ts`.' }, { end: 'finished', summary: 'The checkout already claims a hold before charging.' }]
    return twoTabs(id)
  }
  if (id === 'boarding-totals') {
    const fix = /\b(fix|repair|correct|resolve|dedup\w*|count (each|every|distinct)|first (one|option)|option 1|do it|go ahead)\b|^(yes|1|first|the first|in the report|the report)\b/i
    if (fix.test(message) && !/\b(don.t|do not|second option|option 2|change recordScans)\b/i.test(message)) return fixBoarding(id)
  }
  return canned(id)
}

export function answered(id: string, request: Approval, allowed: boolean): Beat[] {
  if (id !== 'refund-window' || request.id !== 'refund-migration') return canned(id)
  if (!allowed) return [
    { say: 'I left the development database alone. Its server still needs the new column, so I cannot try `FW-K7RM` there. I can run the same refund rule in the test database.' },
    { test: 'pnpm vitest run refunds' },
    { say: 'The tests use an 8.40 ticket and expect 4.20 back inside the two hours. The 15:30 ticket in your database is unchanged.' },
    { end: 'finished', summary: 'Skipped the migration. Ran the tests on a separate database.' },
  ]
  return [
    { step: { do: 'run', command: request.command, seconds: 2, ok: true, output: 'applied 2026-12-17_refund_minutes.sql' } },
    { step: { do: 'read', path: 'src/server/refunds.ts' } },
    { step: { do: 'run', command: `sqlite3 -readonly ~/code/ferrywell/data/dev.db "select t.code, t.paid, c.refund_minutes from tickets t join crossings c on c.id = t.crossing where t.code = 'FW-K7RM'"`, seconds: 1, ok: true, output: 'FW-K7RM|2520|120' } },
    { say: 'The migration added `refund_minutes`. I checked `FW-K7RM` without cancelling it.\n\n| Departure | Full refund until | Paid | Refund now |\n| --- | --- | ---: | ---: |\n| 15:30 | 13:30 | 25.20 | 12.60 |\n\nThe crossing uses 120 minutes. Between 13:30 and departure, `refunds.ts` returns half. The ticket is still valid.' },
    { end: 'finished', summary: 'Added refund_minutes. FW-K7RM qualifies for 12.60 back and is still valid.' },
  ]
}

const server = 'src/server/main.ts'
const api = 'src/web/api.ts'
const page = 'src/web/main.tsx'
const fareTests = 'src/server/fares.test.ts'

const prices = `  'GET /api/fares': () => {
    const routes = db.all<{ route: string; origin: string; destination: string }>(
      \`select distinct c.route, min(f.name, t.name) as origin, max(f.name, t.name) as destination
       from crossings c join harbors f on f.id = c.from_harbor
       join harbors t on t.id = c.to_harbor
       join fares on fares.route = c.route order by origin, destination\`,
    )
    return routes.map(({ route, origin, destination }) => ({
      route, from: origin, to: destination, lines: fareTable(ratesFor(db, route)),
    }))
  },`

const loadPrices = `export const loadFares = () =>
  call<{ route: string; from: string; to: string; lines: Line[] }[]>('GET', '/fares')
`

const pricePage = `function Prices() {
  const [tables, setTables] = useState<Awaited<ReturnType<typeof loadFares>>>()
  const [error, setError] = useState(false)
  useEffect(() => {
    loadFares().then(setTables, () => setError(true))
  }, [])
  if (error) return <p>Could not load fares. Reload to try again.</p>
  if (!tables) return <p>Loading fares</p>
  if (!tables.length) return <p>No fares yet.</p>
  return <main>{tables.map(({ route, ...props }) => <FareTable key={route} {...props} />)}</main>
}
`

/** The server has a lifetime of its own. Stopping the turn skips the beat that closes it. */
export function background(): Record<string, Beat[]> {
  return {
    'fare-table': [
      { server: 'pnpm dev' },
      { step: { do: 'read', path: 'migrations/2026-11-30_schema.sql', lines: '5 to 29' }, ms: 5600 },
      { step: { do: 'read', path: 'src/server/fares.ts' }, ms: 4600 },
      { say: 'The two directions share one route. I will list it once and use the names from the timetable for the caption.' },
      { ms: 8300, edits: [
        [server, "import { openDb }", "import { fareTable, ratesFor } from './fares.ts'\nimport { openDb }"],
        [server, "  'GET /api/timetable", prices + "\n  'GET /api/timetable"],
      ] },
      { ms: 6400, edits: [
        [api, "import type { Hold }", "import type { Line } from '../server/fares.ts'\nimport type { Hold }"],
        [api, 'export const loadTimetable', loadPrices + '\nexport const loadTimetable'],
      ] },
      { ms: 8700, edits: [
        [page, 'import { loadHold, sendScans }', "import { FareTable } from './fare-table.tsx'\nimport { loadFares, loadHold, sendScans }"],
        [page, "  if (page === 'legend')", "  if (page === 'fares') return <Prices />\n  if (page === 'legend')"],
        [page, 'function Shop()', pricePage + '\nfunction Shop()'],
      ] },
      { step: { do: 'read', path: fareTests }, ms: 5300 },
      { ms: 6400,
        edits: [[fareTests, "  it('has a line of its own", `  it('includes the rider in the bicycle price', () => {
    const rider = fareTable(rates).find((line) => line.label === 'Adult with a bicycle')
    expect(rider).toMatchObject({ single: 1140, round: 2052 })
  })

  it('has a line of its own`]] },
      { test: 'pnpm vitest run fares', ms: 9500 },
      { server: null },
      () => {
        const failed = judge('fare-table', filesOf('fare-table'))
        if (failed) return [{ say: failed.summary }, { end: 'failed', summary: failed.summary }]
        return [
          { say: 'The counter can print `#fares`. The page in `main.tsx` gets both directions from one call to `api.ts`. Here are three prices for Hethersay and Wennick.\n\n| Fare | One way | Round trip |\n| --- | ---: | ---: |\n| Adult | 8.40 | 15.12 |\n| Adult with a bicycle | 11.40 | 20.52 |\n| Car with driver | 31.00 | 55.80 |\n\nMy eight fare tests passed. I have not checked a paper copy.' },
          { end: 'finished', summary: 'The website and counter share one price list at #fares.' },
        ]
      },
    ],
  }
}

const crossings = 'src/server/crossings.ts'
const timetable = 'src/web/timetable.tsx'
const midnightTest = 'pnpm vitest run crossings'

const today = `export function timetableDay(db: Db, harbor: string): string {
  const time = Temporal.Instant.fromEpochMilliseconds(db.now()).toZonedDateTimeISO(zoneOf(db, harbor))
  const date = time.toPlainDate()
  return (Temporal.PlainTime.compare(time.toPlainTime(), DAY_STARTS) < 0
    ? date.subtract({ days: 1 })
    : date).toString()
}
`

function midnight(): CliBeat[] {
  const failed = judge('midnight', filesOf('midnight'))
  if (failed) return [
    { after: 1200, line: { tool: 'Bash', target: midnightTest, result: [failed.summary] } },
    { after: 700, line: { say: 'I left the page alone because the tests did not finish.' } },
  ]
  return [
    { after: 1600, line: { tool: 'Bash', target: midnightTest, result: ['src/server/crossings.test.ts (6 tests)', '6 passed'] } },
    { after: 1200, line: { say: 'All six tests passed for me. Now I will have the page ask for the timetable day at the departure harbor.' } },
    { after: 1800, line: { tool: 'Update', target: crossings, result: ['+ export function timetableDay(db: Db, harbor: string): string {'] },
      edits: [[crossings, 'function zoneOf(', today + '\nfunction zoneOf(']] },
    { after: 1300, line: { tool: 'Update', target: server, result: ['+ GET /api/today/:harbor'] }, edits: [
      [server, 'import { findCrossing, timetable }', 'import { findCrossing, timetable, timetableDay }'],
      [server, "  'GET /api/timetable", "  'GET /api/today/:harbor': ({ harbor }) => timetableDay(db, harbor),\n  'GET /api/timetable"],
    ] },
    { after: 1200, line: { tool: 'Update', target: api, result: ['+ export const loadDay = (harbor: string) =>'] },
      edits: [[api, 'export const loadTimetable', "export const loadDay = (harbor: string) => call<string>('GET', '/today/' + harbor)\n\nexport const loadTimetable"]] },
    { after: 1700, line: { tool: 'Update', target: timetable, result: ['+ if (!day) loadDay(harbor).then(value => { if (current) setDay(value) })'] }, edits: [
      [timetable, 'import { loadTimetable, serverNow }', 'import { loadDay, loadTimetable, serverNow }'],
      [timetable, "useState(() => new Date(serverNow()).toLocaleDateString('en-CA'))", "useState('')"],
      [timetable, '    loadTimetable(harbor, day).then(setBoats)', `    let current = true
    if (!day) loadDay(harbor).then(value => { if (current) setDay(value) })
    else loadTimetable(harbor, day).then(value => { if (current) setBoats(value) })
    return () => { current = false }`],
      [timetable, 'onPick={setHarbor}', "onPick={next => { setDay(''); setHarbor(next) }}"],
    ] },
    { after: 900, line: { say: 'The page now opens on the timetable day. At 00:05 it asks for the previous evening, so the 00:10 is on that list. I ran the crossing tests before the page changed. I have not tested the page.' } },
  ]
}

export const cliAsks: Record<string, Ask> = {
  midnight: {
    title: 'Run the timetable tests',
    command: midnightTest,
    options: ['Allow once', 'No'],
    yes: midnight,
    no: [{ after: 500, line: { say: 'I skipped the tests and left the page alone. The server changes are still there. At 00:05 the page still opens on the wrong day.' } }],
  },
}

export function cliReply(id: string, text: string): CliBeat[] {
  if (text === '/help' || text === '?') return [{ after: 100, line: { say: 'Return sends a message. Option and Return add a line. Escape interrupts work. F6 leaves the terminal.' } }]
  const session = data.get().sessions[id]
  return [{ after: 1100, line: { say: `Your message arrived. This prototype uses a script. I made no changes on ${session.branch}. In the app, Claude Code runs here with its own keys and permissions.` } }]
}
