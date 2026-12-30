import type { Change, Tree } from '../model'
import { trees } from './trees'

type Swap = [before: string, after: string]

/**
 * Makes changes to the committed files of one project. Nobody writes the second half of
 * a diff by hand here: it is the committed file with some snippets replaced. A snippet
 * that does not occur exactly once throws, so a diff cannot drift away from its file.
 */
export function changesIn(tree: Tree) {
  function read(path: string): string {
    const text = tree[path]
    if (text === undefined) throw new Error(`${path} is not in the tree`)
    return text
  }

  function swapped(path: string, swaps: Swap[]): string {
    return swaps.reduce((text, [before, after]) => {
      const found = text.split(before).length - 1
      if (found !== 1) throw new Error(`${path}: found ${found} times, not once: ${before}`)
      return text.replace(before, () => after)
    }, read(path))
  }

  return {
    edit(path: string, swaps: Swap[]): Change {
      return { path, before: read(path), after: swapped(path, swaps) }
    },
    /** A rename, with the edits made on the way. */
    move(from: string, path: string, swaps: Swap[] = []): Change {
      return { path, from, before: read(from), after: swapped(from, swaps) }
    },
    add(path: string, after: string): Change {
      if (path in tree) throw new Error(`${path} is already in the tree`)
      return { path, before: null, after }
    },
    /** A picture that was there before and looks different now. It has no text to compare. */
    picture(path: string, before: number, after: number): Change {
      return { path, before: '', after: '', binary: { before, after } }
    },
  }
}

export const { edit, move, add, picture } = changesIn(trees['ferrywell']!)
const shed = changesIn(trees['potting-shed']!)

// ---------------------------------------------------------------- Ferrywell

const expiredSeats: Change[] = [
  edit('src/server/holds.ts', [
    [
      `  seats: string[]
  heldAt: number
}`,
      `  seats: string[]
  /** A server time. The hold ends then, whatever the page does. */
  endsAt: number
}`,
    ],
    [`seats, heldAt: db.now() }`, `seats, endsAt: db.now() + HOLD_TIME }`],
    [`crossing, seat, hold.heldAt)`, `crossing, seat, hold.endsAt)`],
    [
      `/** Milliseconds left on a hold. The payment form says so once, when it opens. */`,
      `/**
 * Milliseconds until a hold ends. Once that moment has come, its seats are free again.
 * Everything that asks about a seat comes through here, so the rule is in one place.
 */`,
    ],
    [
      `  const age = db.now() - hold.heldAt
  return Math.max(0, HOLD_TIME - age)
}`,
      `  const left = hold.endsAt - db.now()
  if (left <= 0) {
    release(db, id)
    return 0
  }
  return left
}`,
    ],
    [`seat: string; heldAt: number }>(`, `seat: string; endsAt: number }>(`],
    [`held_at as heldAt from holds`, `ends_at as endsAt from holds`],
    [`seats, heldAt: first.heldAt }`, `seats, endsAt: first.endsAt }`],
    [
      `Record<string, 'held' | 'sold'> {
  const rows`,
      `Record<string, 'held' | 'sold'> {
  // Asking what remains gives back the seats of every hold that has ended.
  const holds = 'select distinct id from holds where crossing = ?'
  for (const { id } of db.all<{ id: string }>(holds, crossing)) remaining(db, id)

  const rows`,
    ],
  ]),
  edit('src/server/checkout.ts', [
    [
      `import { findHold, release } from './holds.ts'`,
      `import { findHold, release, remaining } from './holds.ts'`,
    ],
    [
      `  if (!hold) throw new Refused('hold_ended')`,
      `  if (!hold || remaining(db, id) === 0) throw new Refused('hold_ended')`,
    ],
  ]),
  edit('src/web/seat-map.tsx', [
    [`import { MINUTE } from '../shared/units.ts'\n`, ``],
    [`from './countdown.ts'`, `from './use-countdown.ts'`],
    [`held: 'Held', sold`, `held: 'Held, may come back', sold`],
    [
      `  const left = useCountdown(10 * MINUTE, () => releaseHold(hold.id).then(onEnd))`,
      `  // The server ends the hold. At zero the page only asks which seats are free now.
  const left = useCountdown(hold.endsAt, onEnd)`,
    ],
  ]),
  edit('src/server/holds.test.ts', [
    [
      `import { findHold, holdSeats, release, remaining, takenSeats } from './holds.ts'
import { testDb } from './testing.ts'`,
      `import { pay } from './checkout.ts'
import {
  findHold,
  HOLD_TIME,
  holdSeats,
  release,
  remaining,
  takenSeats,
} from './holds.ts'
import { testDb, testPayments } from './testing.ts'`,
    ],
    [
      `seats: ['B12', 'B13'], heldAt: db.now() })`,
      `seats: ['B12', 'B13'], endsAt: db.now() + HOLD_TIME })`,
    ],
    [
      `    expect(findHold(db, hold.id)).toBeUndefined()
    expect(takenSeats(db, 'heron-1130')).toEqual({})
  })
`,
      `    expect(findHold(db, hold.id)).toBeUndefined()
    expect(takenSeats(db, 'heron-1130')).toEqual({})
  })

  it('keeps a seat until the last millisecond', () => {
    const { db, advance } = testDb()
    holdSeats(db, 'heron-1130', ['B12'])
    advance(10 * MINUTE - 1)

    expect(takenSeats(db, 'heron-1130')).toEqual({ B12: 'held' })
  })

  it('frees a seat at exactly ten minutes', () => {
    const { db, advance } = testDb()
    holdSeats(db, 'heron-1130', ['B12'])
    advance(10 * MINUTE)

    expect('B12' in takenSeats(db, 'heron-1130')).toBe(false)
  })

  it('lets the next visitor hold a seat that came back', () => {
    const { db, advance } = testDb()
    const first = holdSeats(db, 'heron-1130', ['B12'])!
    advance(11 * MINUTE)
    const second = holdSeats(db, 'heron-1130', ['B12'])

    expect(second?.seats).toEqual(['B12'])
    expect(findHold(db, first.id)).toBeUndefined()
  })

  it('refuses payment once the hold has ended', async () => {
    const { db, advance } = testDb()
    const { payments, charged } = testPayments()
    const hold = holdSeats(db, 'heron-1130', ['B12'])!
    advance(10 * MINUTE)

    const person = { name: 'Party of B12', email: 'b12@post.test', card: 'token' }
    const order = { hold: hold.id, party: { adults: 1, children: 0 }, ...person }
    await expect(pay(db, payments, order)).rejects.toThrow('hold_ended')
    expect(charged).toEqual([])
  })
`,
    ],
  ]),
  add(
    'migrations/2026-12-17_hold_ends_at.sql',
    `-- A hold ends at a time that the server writes down when it begins. Until now only
-- the page knew about the ten minutes, and a page that was closed told nobody.
-- Holds that are older than that end as soon as this has run.

alter table holds add column ends_at integer not null default 0;
update holds set ends_at = held_at + 600000;
alter table holds drop column held_at;
`,
  ),
  move('src/web/countdown.ts', 'src/web/use-countdown.ts', [
    [
      `import { minutes, SECOND } from '../shared/units.ts'
`,
      `import { minutes, SECOND } from '../shared/units.ts'
import { serverNow } from './api.ts'
`,
    ],
    [
      `/** Counts \`time\` milliseconds down and calls \`onEnd\` at zero. */
export function useCountdown(time: number, onEnd: () => void): string {
  const [left, setLeft] = useState(time)`,
      `/** Shows the time until \`end\`, a server time, and calls \`onEnd\` when it has passed. */
export function useCountdown(end: number, onEnd: () => void): string {
  const [left, setLeft] = useState(end - serverNow())`,
    ],
    [
      `setInterval(() => setLeft((left) => left - SECOND), SECOND)
    return () => clearInterval(timer)
  }, [])`,
      `setInterval(() => setLeft(end - serverNow()), SECOND)
    return () => clearInterval(timer)
  }, [end])`,
    ],
  ]),
  picture('public/seat-legend.png', 2214, 2871),
]

const midnight: Change[] = [
  edit('src/server/crossings.ts', [
    [`import { HOUR } from '../shared/units.ts'\n`, ``],
    [
      `/** Everything that leaves a harbor on one day, in order. A day is text: 2026-12-17. */
export function timetable(db: Db, harbor: string, day: string): Crossing[] {
  const start = moment(day, '00:00', zoneOf(db, harbor))
  const end = start + 24 * HOUR
`,
      `/**
 * A timetable day runs from four to four, because nothing sails at that hour. The boat
 * at 00:10 is the last one of the evening before, and people look for it there.
 */
const DAY_STARTS = '04:00'

/** What leaves a harbor on one timetable day, in order. A day is text: 2026-12-17. */
export function timetable(db: Db, harbor: string, day: string): Crossing[] {
  const zone = zoneOf(db, harbor)
  const tomorrow = Temporal.PlainDate.from(day).add({ days: 1 }).toString()
  const start = moment(day, DAY_STARTS, zone)
  const end = moment(tomorrow, DAY_STARTS, zone)
`,
    ],
  ]),
  edit('src/server/crossings.test.ts', [
    [
      `    expect(boats.map((boat) => boat.departs)).toEqual(['07:40', '11:30'])
  })
`,
      `    expect(boats.map((boat) => boat.departs)).toEqual(['07:40', '11:30'])
  })

  it('keeps the 00:10 boat on the day before', () => {
    const { db } = testDb()
    sail(db, 'heron-0010', 'hethersay', 'wennick', '2026-12-19T00:10Z')

    expect(timetable(db, 'hethersay', '2026-12-18')).toHaveLength(1)
    expect(timetable(db, 'hethersay', '2026-12-19')).toEqual([])
  })

  it('starts the next day at four', () => {
    const { db } = testDb()
    sail(db, 'heron-0400', 'hethersay', 'wennick', '2026-12-19T04:00Z')

    expect(timetable(db, 'hethersay', '2026-12-18')).toEqual([])
    expect(timetable(db, 'hethersay', '2026-12-19')).toHaveLength(1)
  })

  it('has the 23:20 boat on the day the clocks go back', () => {
    const { db } = testDb()
    sail(db, 'heron-2320', 'wennick', 'hethersay', '2026-10-25T23:20Z')

    expect(timetable(db, 'wennick', '2026-10-25')).toHaveLength(1)
  })
`,
    ],
  ]),
]

const fareTable: Change[] = [
  edit('src/server/fares.ts', [
    [
      `  return Math.round(fare(rates, party) * 2 * 0.9)
}
`,
      `  return Math.round(fare(rates, party) * 2 * 0.9)
}

/** One line of the price list, in cents. */
export interface Line {
  label: string
  single: number
  round: number
}

/**
 * The price list of a route, the way it hangs at the counter. Every price comes from
 * \`fare\`, so the list and the checkout cannot disagree.
 */
export function fareTable(rates: Rates): Line[] {
  const price = (label: string, party: Party): Line => ({
    label,
    single: fare(rates, party),
    round: roundTrip(rates, party),
  })
  const alone = { adults: 1, children: 0 }
  const car = { ...alone, vehicle: 'car', length: 500 } as const
  const van = { ...alone, vehicle: 'van', length: 600 } as const
  const longer = { ...van, length: 650 }

  return [
    price('Adult', alone),
    price('Child under 16', { adults: 0, children: 1 }),
    price('Adult with a bicycle', { ...alone, vehicle: 'bicycle' }),
    price('Motorbike, with driver', { ...alone, vehicle: 'motorbike' }),
    price('Car up to 5 m, with driver', car),
    price('Van up to 6 m, with driver', van),
    {
      label: 'Every half meter more',
      single: fare(rates, longer) - fare(rates, van),
      round: roundTrip(rates, longer) - roundTrip(rates, van),
    },
  ]
}
`,
    ],
  ]),
  edit('src/server/fares.test.ts', [
    [
      `import { fare, ratesFor, roundTrip } from './fares.ts'`,
      `import { fare, fareTable, ratesFor, roundTrip } from './fares.ts'`,
    ],
    [
      `    expect(roundTrip(rates, { adults: 1, children: 0 })).toBe(1512)
  })
`,
      `    expect(roundTrip(rates, { adults: 1, children: 0 })).toBe(1512)
  })

  it('lists the prices that checkout charges', () => {
    const car = fareTable(rates).find((line) => line.label.startsWith('Car'))
    expect(car?.single).toBe(3100)
    expect(car?.round).toBe(5580)
  })

  it('has a line of its own for long vehicles', () => {
    const last = fareTable(rates).at(-1)
    expect(last).toEqual({ label: 'Every half meter more', single: 450, round: 810 })
  })
`,
    ],
  ]),
  add(
    'src/web/fare-table.tsx',
    `import type { Line } from '../server/fares.ts'
import { money } from '../shared/units.ts'

/** Every fare on one route, for the website and for the wall at the counter. */
export function FareTable(props: { from: string; to: string; lines: Line[] }) {
  const { from, to, lines } = props
  return (
    <table className="fares">
      <caption>
        {from} and {to}, the same in both directions
      </caption>
      <thead>
        <tr>
          <td />
          <th scope="col">One way</th>
          <th scope="col">Round trip</th>
        </tr>
      </thead>
      <tbody>
        {lines.map(({ label, single, round }) => (
          <tr key={label}>
            <th scope="row">{label}</th>
            <td>{money(single)}</td>
            <td>{money(round)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
`,
  ),
]

const refundWindow: Change[] = [
  edit('src/server/refunds.ts', [
    [`import { findCrossing } from './crossings.ts'\n`, ``],
    [
      `/** What comes back of \`paid\` cents. The rule in words is in docs/refunds.md. */
export function refundFor(paid: number, departsAt: number, now: number): number {
  return now < departsAt ? paid : 0
}
`,
      `export interface Deadlines {
  /** Until then everything comes back. */
  refundUntil: number
  /** Until then half of it does. */
  departsAt: number
}

/** What comes back of \`paid\` cents. The rule in words is in docs/refunds.md. */
export function refundFor(paid: number, deadlines: Deadlines, now: number): number {
  if (now >= deadlines.departsAt) return 0
  return now < deadlines.refundUntil ? paid : Math.ceil(paid / 2)
}

function deadlinesOf(db: Db, crossing: string): Deadlines | undefined {
  return db.get<Deadlines>(
    \`select departs_at - refund_minutes * 60000 as refundUntil, departs_at as departsAt
     from crossings where id = ?\`,
    crossing,
  )
}
`,
    ],
    [
      `  const crossing = ticket && findCrossing(db, ticket.crossing)
  if (!crossing) throw`,
      `  const deadlines = ticket && deadlinesOf(db, ticket.crossing)
  if (!deadlines) throw`,
    ],
    [
      `refundFor(ticket.paid, crossing.departsAt, db.now())`,
      `refundFor(ticket.paid, deadlines, db.now())`,
    ],
  ]),
  add(
    'src/server/refunds.test.ts',
    `import { describe, expect, it } from 'vitest'
import { HOUR, MINUTE } from '../shared/units.ts'
import { pay } from './checkout.ts'
import type { Db } from './db.ts'
import { holdSeats, takenSeats } from './holds.ts'
import { cancel, refundFor } from './refunds.ts'
import { testDb, testPayments } from './testing.ts'

const departsAt = Date.parse('2026-12-17T11:30Z')
const deadlines = { departsAt, refundUntil: departsAt - 2 * HOUR }

/** One adult on the 11:30, for 840 cents. */
async function buy(db: Db, payments: ReturnType<typeof testPayments>['payments']) {
  const hold = holdSeats(db, 'heron-1130', ['B12'])!
  const person = { name: 'Party of B12', email: 'b12@post.test', card: 'token' }
  const party = { adults: 1, children: 0 }
  return pay(db, payments, { hold: hold.id, party, ...person })
}

describe('refunds', () => {
  it('gives everything back until the window closes', () => {
    expect(refundFor(4360, deadlines, departsAt - 2 * HOUR - 1)).toBe(4360)
  })

  it('gives half back from then until the boat leaves', () => {
    expect(refundFor(4360, deadlines, departsAt - 2 * HOUR)).toBe(2180)
    expect(refundFor(4360, deadlines, departsAt - 1)).toBe(2180)
  })

  it('gives nothing back once the boat has left', () => {
    expect(refundFor(4360, deadlines, departsAt)).toBe(0)
  })

  it('sends half the money and frees the seat', async () => {
    const { db, advance } = testDb()
    const { payments, refunded } = testPayments()
    const ticket = await buy(db, payments)
    advance(45 * MINUTE) // it is 9:45, the window closed at 9:30

    expect(await cancel(db, payments, ticket.code)).toBe(420)
    expect(refunded).toEqual([420])
    expect(takenSeats(db, 'heron-1130')).toEqual({})
  })

  it('lets a crossing have its own window', async () => {
    const { db } = testDb()
    const { payments } = testPayments()
    db.run('update crossings set refund_minutes = 720')
    const ticket = await buy(db, payments)

    expect(await cancel(db, payments, ticket.code)).toBe(420)
  })
})
`,
  ),
  add(
    'migrations/2026-12-17_refund_minutes.sql',
    `-- How long before departure a full refund ends. Two hours is what operators have on the
-- wall today. A crossing can have its own number, the night boat to Tolsand needs one.

alter table crossings add column refund_minutes integer not null default 120;
`,
  ),
]

const boardingTotals: Change[] = [
  add(
    'src/server/boarding-totals.ts',
    `import { timetable } from './crossings.ts'
import type { Db } from './db.ts'

/** One boat in the report that goes to the operator every night. */
export interface Total {
  departs: string
  boat: string
  sold: number
  boarded: number
}

/** How many people had a seat on each boat of a day, and how many of them came. */
export function boardingTotals(db: Db, harbor: string, day: string): Total[] {
  return timetable(db, harbor, day).map(({ id, departs, boat, seats, free }) => ({
    departs,
    boat,
    sold: seats - free,
    boarded: boarded(db, id),
  }))
}

/** People are not scanned. A ticket is, and it stands for everybody who travels on it. */
function boarded(db: Db, crossing: string): number {
  const row = db.get<{ people: number }>(
    \`select count(*) as people
     from scans join sold_seats on sold_seats.ticket = scans.ticket
     where sold_seats.crossing = ?\`,
    crossing,
  )
  return row?.people ?? 0
}
`,
  ),
  add(
    'src/server/boarding-totals.test.ts',
    `import { describe, expect, it } from 'vitest'
import { MINUTE } from '../shared/units.ts'
import { boardingTotals } from './boarding-totals.ts'
import { recordScans } from './boarding.ts'
import type { Db } from './db.ts'
import { sail, testDb } from './testing.ts'
import { saveTicket } from './tickets.ts'

/** Sells seats on the 11:30 and returns what the scanner sends when the party boards. */
function sell(db: Db, code: string, { row, people }: { row: number; people: number }) {
  const seat = (n: number) => 'ABCD'[n % 4]! + (row + Math.floor(n / 4))
  const seats = Array.from({ length: people }, (_, n) => seat(n))
  const person = { name: \`Party of \${people}\`, email: 'gate@post.test' }
  const cash = { vehicle: null, paid: 840 * people, payment: 'cash', canceledAt: null }
  saveTicket(db, { code, crossing: 'heron-1130', seats, ...person, ...cash })
  return { ticket: code, gate: 'east', at: db.now() }
}

const today = (db: Db) => boardingTotals(db, 'wennick', '2026-12-17')

describe('boarding totals', () => {
  it('lists every boat of the day, also one that nobody booked', () => {
    const { db } = testDb()
    sail(db, 'heron-1530', 'wennick', 'hethersay', '2026-12-17T15:30Z')

    expect(today(db)).toEqual([
      { departs: '11:30', boat: 'Brass Heron', sold: 0, boarded: 0 },
      { departs: '15:30', boat: 'Brass Heron', sold: 0, boarded: 0 },
    ])
  })

  it('counts everybody on a ticket', () => {
    const { db } = testDb()
    sell(db, 'FW-M4TX', { row: 1, people: 2 })
    recordScans(db, [sell(db, 'FW-7Q2K', { row: 2, people: 5 })])

    expect(today(db)).toMatchObject([{ sold: 7, boarded: 5 }])
  })

  it('leaves out a code that we never sold', () => {
    const { db } = testDb()
    recordScans(db, [{ ticket: 'FW-9999', gate: 'east', at: db.now() }])

    expect(today(db)).toMatchObject([{ boarded: 0 }])
  })

  it('counts a rescanned ticket once', () => {
    const { db, advance } = testDb()
    const single = sell(db, 'FW-3HPD', { row: 1, people: 1 })
    const family = sell(db, 'FW-M4TX', { row: 2, people: 7 })
    recordScans(db, [sell(db, 'FW-7Q2K', { row: 4, people: 9 }), family, single])
    advance(3 * MINUTE) // somebody goes back to the car for a coat
    recordScans(db, [{ ...single, at: db.now() }])

    expect(today(db)[0]?.boarded).toBe(17)
  })
})
`,
  ),
]

const scannerSync: Change[] = [
  edit('src/web/scan-queue.ts', [
    [
      `const KEY = 'ferrywell.scans'
`,
      `const KEY = 'ferrywell.scans'
const BATCH = 50
`,
    ],
    [
      `  const write = (scans: Scan[]) => store.setItem(KEY, JSON.stringify(scans))
`,
      `  const write = (scans: Scan[]) => store.setItem(KEY, JSON.stringify(scans))
  let sending = false
`,
    ],
    [
      `    /** Sends everything that waits. Without a signal it throws and keeps the scans. */
    async flush() {
      const scans = read()
      if (!scans.length) return
      await send(scans)
      write([])
    },`,
      `    /**
     * Sends everything that waits, oldest first. Without a signal it throws and keeps the
     * scans. New ones are added at the end, so only what was sent is taken off the front.
     */
    async flush() {
      if (sending) return
      sending = true
      try {
        while (read().length) {
          const batch = read().slice(0, BATCH)
          await send(batch)
          write(read().slice(batch.length))
        }
      } finally {
        sending = false
      }
    },`,
    ],
  ]),
  add(
    'src/web/scan-queue.test.ts',
    `import { describe, expect, it } from 'vitest'
import { scanQueue } from './scan-queue.ts'

/** The part of localStorage that the queue uses. */
function memory() {
  const values = new Map<string, string>()
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  } as Storage
}

describe('scan queue', () => {
  it('keeps the scans while there is no signal', async () => {
    const queue = scanQueue(memory(), () => Promise.reject(new Error('no signal')))
    queue.add('FW-7Q2K', 'east')

    await expect(queue.flush()).rejects.toThrow('no signal')
    expect(queue.waiting()).toBe(1)
  })

  it('sends fifty at a time', async () => {
    const sizes: number[] = []
    const queue = scanQueue(memory(), async (scans) => sizes.push(scans.length))
    for (let n = 0; n < 120; n++) queue.add('FW-7Q2K', 'east')
    await queue.flush()

    expect(sizes).toEqual([50, 50, 20])
  })

  it('keeps a scan that comes in while others are on their way', async () => {
    const sent: string[] = []
    const queue = scanQueue(memory(), async (scans) => {
      if (!sent.length) queue.add('FW-M4TX', 'east')
      sent.push(...scans.map((scan) => scan.ticket))
    })
    queue.add('FW-7Q2K', 'east')
    await queue.flush()

    expect(sent).toEqual(['FW-7Q2K', 'FW-M4TX'])
  })

  it('does not start again while it is sending', async () => {
    let calls = 0
    const queue = scanQueue(memory(), async () => void calls++)
    queue.add('FW-7Q2K', 'east')
    await Promise.all([queue.flush(), queue.flush()])

    expect(calls).toBe(1)
  })
})
`,
  ),
  edit('src/server/boarding.ts', [
    [`import { randomUUID } from 'node:crypto'\n`, ``],
    [
      `/** Stores what the scanners saw, in the order they send it. */
export function recordScans(db: Db, scans: Scan[]): void {
  db.transaction(() => {
    for (const { ticket, gate, at } of scans) {
      db.run('insert into scans values (?, ?, ?, ?)', randomUUID(), ticket, gate, at)
    }
  })
}`,
      `/**
 * Stores what the scanners saw. A scanner that never got our answer sends the same scans
 * again, so a scan is known by its gate, its time and its ticket, and is stored once.
 */
export function recordScans(db: Db, scans: Scan[]): void {
  const insert = 'insert or ignore into scans values (?, ?, ?, ?)'
  db.transaction(() => {
    for (const { ticket, gate, at } of scans) {
      db.run(insert, \`\${gate} \${at} \${ticket}\`, ticket, gate, at)
    }
  })
}`,
    ],
  ]),
]

const seasonTickets: Change[] = [
  add(
    'migrations/2026-12-17_season_tickets.sql',
    `-- A card for one person on one route, good for every boat in its months. The number is
-- the one on the paper cards that people already carry.

create table season_tickets (
  card text not null,
  route text not null,
  name text not null,
  valid_from text not null, -- days, such as 2027-01-01
  valid_until text not null,
  primary key (card, route, valid_from)
);
`,
  ),
  edit('src/server/tickets.ts', [
    [
      `export interface Passenger {`,
      `export interface SeasonTicket {
  card: string
  name: string
  validUntil: string
}

/** The season ticket behind a card, if it is good on this route and day. */
export function findSeasonTicket(db: Db, card: string, route: string, day: string) {
  return db.get<SeasonTicket>(
    \`select card, name, valid_until as validUntil from season_tickets
     where card = ? and route = ? and ? between valid_from and valid_until\`,
    ...[card, route, day],
  )
}

export interface Passenger {`,
    ],
  ]),
]

const duplicateBookings: Change[] = [
  edit('src/web/pay-form.tsx', [
    [
      `  const [problem, setProblem] = useState('')
`,
      `  const [problem, setProblem] = useState('')
  const [paying, setPaying] = useState(false)
`,
    ],
    [
      `    event.preventDefault()
`,
      `    event.preventDefault()
    if (paying) return
    setPaying(true)
`,
    ],
    [
      `    buyTicket(order).then((ticket) => onPaid(ticket.code), explain)`,
      `    await buyTicket(order).then((ticket) => onPaid(ticket.code), explain)
    setPaying(false)`,
    ],
    [
      `      <button>Pay {price === undefined ? '' : money(price)}</button>`,
      `      <button disabled={paying}>
        {paying ? 'Asking your bank' : 'Pay'} {price === undefined ? '' : money(price)}
      </button>`,
    ],
  ]),
]

const returnVehicle: Change[] = [
  edit('src/server/fares.ts', [
    [
      `/** There and back costs ten percent less than two single crossings. */
export function roundTrip(rates: Rates, party: Party): number {
  return Math.round(fare(rates, party) * 2 * 0.9)
}`,
      `/**
 * There and back costs ten percent less than two single crossings. The way back can have
 * another vehicle, or none.
 */
export function roundTrip(rates: Rates, out: Party, back: Party = out): number {
  return Math.round((fare(rates, out) + fare(rates, back)) * 0.9)
}`,
    ],
  ]),
  edit('src/server/fares.test.ts', [
    [
      `    expect(roundTrip(rates, { adults: 1, children: 0 })).toBe(1512)
  })
`,
      `    expect(roundTrip(rates, { adults: 1, children: 0 })).toBe(1512)
  })

  it('prices a van there and a walk back', () => {
    const alone = { adults: 1, children: 0 }
    expect(roundTrip(rates, { ...alone, vehicle: 'van', length: 540 }, alone)).toBe(4716)
  })
`,
    ],
  ]),
]

const boardingPass: Change[] = [
  edit('src/web/style.css', [
    [
      `  font-family: ui-monospace, monospace;
  font-size: 22pt;
`,
      `  font-family: ui-monospace, monospace;
  font-size: 26pt; /* below this, 8 and B look the same on thermal paper */
  font-weight: 500;
  letter-spacing: 0.12em;
`,
    ],
  ]),
]

const printerMargins: Change[] = [
  edit('src/web/style.css', [[`  margin: 4mm;`, `  margin: 4mm 4mm 12mm;`]]),
]

const capacity: Change[] = [
  edit('src/web/timetable.tsx', [
    [
      `              <td>{leaves(boat)}</td>
`,
      `              <td>{leaves(boat)}</td>
              <td>{room(boat)}</td>
`,
    ],
    [
      `function HarborMap(`,
      `/** Says something only when a party might not fit. */
function room({ free }: Crossing): string {
  if (free === 0 || free > 12) return ''
  return free === 1 ? 'one seat left' : \`\${free} seats left\`
}

function HarborMap(`,
    ],
  ]),
]

const lostTicket: Change[] = [
  edit('src/server/tickets.ts', [
    [
      `export interface Passenger {`,
      `/** Every ticket for a boat that has not left yet, for people who lost our mail. */
export function ticketsOf(db: Db, email: string): Ticket[] {
  const rows = db.all<{ code: string }>(
    \`select t.code from tickets t join crossings c on c.id = t.crossing
     where t.email = ? collate nocase and t.canceled_at is null and c.departs_at > ?
     order by c.departs_at\`,
    email.trim(),
    db.now(),
  )
  return rows.map(({ code }) => findTicket(db, code)!)
}

export interface Passenger {`,
    ],
  ]),
  edit('src/server/main.ts', [
    [
      `import { findTicket, manifest } from './tickets.ts'`,
      `import { findTicket, manifest, ticketsOf } from './tickets.ts'`,
    ],
    [
      `  'POST /api/scans'`,
      `  // A POST, so that nobody's address ends up in a log of web addresses.
  'POST /api/lost-tickets': (_, body: { email: string }) => ticketsOf(db, body.email),
  'POST /api/scans'`,
    ],
  ]),
]

const harborLabels: Change[] = [
  edit('src/web/timetable.tsx', [
    [
      `/** Where the harbors lie on our drawing. It is not to scale. */`,
      `/** Where the harbors lie on our drawing, and on which side a name has room. */`,
    ],
    [`x: 48, y: 148 }`, `x: 48, y: 148, side: 1 }`],
    [`x: 128, y: 84 }`, `x: 128, y: 84, side: -1 }`],
    [`x: 150, y: 70 }`, `x: 150, y: 70, side: 1 }`],
    [`x: 282, y: 36 }`, `x: 282, y: 36, side: -1 }`],
    [`{PLACES.map(({ id, name, x, y }) => (`, `{PLACES.map(({ id, name, x, y, side }) => (`],
    [
      `<text x={x + 9} y={y + 4}>`,
      `<text x={x + 9 * side} y={y + 4} textAnchor={side > 0 ? 'start' : 'end'}>`,
    ],
  ]),
]

const groupDiscounts: Change[] = [
  edit('src/server/fares.ts', [
    [
      `/** The price list of a route.`,
      `/** From this many people on, a party on foot pays fifteen percent less. */
const GROUP = 10

/** The price list of a route.`,
    ],
    [
      `  if (!vehicle) return people
`,
      `  if (!vehicle) return adults + children < GROUP ? people : Math.round(people * 0.85)
`,
    ],
  ]),
  edit('src/server/fares.test.ts', [
    [
      `  it('lets the driver travel`,
      `  it('takes fifteen percent off for ten people or more', () => {
    expect(fare(rates, { adults: 9, children: 0 })).toBe(7560)
    expect(fare(rates, { adults: 2, children: 8 })).toBe(4284)
  })

  it('lets the driver travel`,
    ],
  ]),
]

// ------------------------------------------------------------- Potting Shed

const frostAlerts: Change[] = [
  shed.edit('src/frost.ts', [
    [
      `const ICE = 2

/** What to say tonight, or nothing. */
export function frostAlert(nights: Night[]): string | undefined {
  const [tonight] = nights
  if (!tonight || tonight.low > ICE) return undefined
`,
      `const ICE = 2

/** How much colder it has to get before the same cold spell is news again. */
const COLDER = 4

export const isCold = (night: Night) => night.low <= ICE

/**
 * What to say tonight, or nothing. \`warned\` is how cold it was at the last alert of this
 * cold spell. It is undefined after a mild evening, so the next frost is news.
 */
export function frostAlert(nights: Night[], warned?: number): string | undefined {
  const [tonight] = nights
  if (!tonight || !isCold(tonight)) return undefined
  if (warned !== undefined && tonight.low > warned - COLDER) return undefined
`,
    ],
  ]),
  shed.edit('src/evening.ts', [
    [
      `import { execFileSync } from 'node:child_process'
`,
      `import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
`,
    ],
    [
      `import { frostAlert, type Night } from './frost.ts'
`,
      `import { frostAlert, isCold, type Night } from './frost.ts'

/** Holds the temperature of the last alert for as long as a cold spell lasts. */
const SPELL = 'out/cold-spell'
`,
    ],
    [
      `const frost = frostAlert(nights)
if (frost) notify(frost)
`,
      `const [tonight] = nights
const warned = existsSync(SPELL) ? Number(readFileSync(SPELL, 'utf8')) : undefined
const frost = frostAlert(nights, warned)
if (tonight && frost) {
  notify(frost)
  mkdirSync('out', { recursive: true })
  writeFileSync(SPELL, String(tonight.low))
}
if (tonight && !isCold(tonight)) rmSync(SPELL, { force: true })
`,
    ],
  ]),
  shed.edit('src/frost.test.ts', [
    [
      `toMatch(/^2 °C tonight/)
  })
`,
      `toMatch(/^2 °C tonight/)
  })

  it('says it once while the cold lasts', () => {
    expect(frostAlert([{ day: '2026-12-02', low: 1 }], 2)).toBeUndefined()
    expect(frostAlert([{ day: '2026-12-03', low: -1 }], 2)).toBeUndefined()
  })

  it('speaks up again when it gets four degrees colder', () => {
    expect(frostAlert([{ day: '2026-12-04', low: -2 }], 2)).toMatch(/^-2 °C tonight/)
  })
`,
    ],
  ]),
]

const seedPhotos: Change[] = [
  shed.edit('src/journal.ts', [
    [
      `  bed: string
  text: string
}
`,
      `  bed: string
  text: string
  /** A file in journal/photos, written at the end of the line as [leek.jpg]. */
  photo?: string
}
`,
    ],
    [
      `    const [, day, bed, text] = LINE.exec(line) ?? []
    return day && bed && text ? [{ day, bed, text }] : []
`,
      `    const [, day, bed, rest] = LINE.exec(line) ?? []
    if (!day || !bed || !rest) return []
    const [, text = rest, photo] = /^(.*?) *\\[([\\w-]+\\.jpg)\\]$/.exec(rest) ?? []
    return [{ day, bed, text, photo }]
`,
    ],
  ]),
  shed.edit('src/page.ts', [
    [
      `function row({ day, bed, text }: Entry): string {
  return \`<tr><td>\${day}<td>\${escape(bed)}<td>\${escape(text)}\`
}`,
      `function row({ day, bed, text, photo }: Entry): string {
  const picture = photo ? \`<br><img src="../journal/photos/\${photo}" alt="" />\` : ''
  return \`<tr><td>\${day}<td>\${escape(bed)}<td>\${escape(text)}\${picture}\`
}`,
    ],
    [
      `vertical-align: top; }
`,
      `vertical-align: top; }
  img { max-width: 100%; max-height: 16rem; }
`,
    ],
  ]),
]

const plantingCalendar: Change[] = [
  shed.edit('src/calendar.ts', [
    [
      `/** The last frost in this garden`,
      `/** Weeks after the last frost. Before that they stay in the greenhouse. */
const PLANTING_OUT: Record<string, number> = {
  lettuce: 0,
  leek: 1,
  celeriac: 1,
  tomato: 2,
  cucumber: 3,
}

/** The last frost in this garden`,
    ],
    [
      `/** What to sow and when, for one year, in order. */
export function sowingJobs(year: number): Job[] {
  const frost = Date.parse(\`\${year}-\${LAST_FROST}\`)
  return Object.entries(SOWING)
    .map(([plant, weeks]) => ({
      day: iso(frost + weeks * 7 * DAY),
      text: \`Sow \${plant}\`,
    }))
    .sort((a, b) => a.day.localeCompare(b.day))
}`,
      `/** What to sow and plant out, for one year, in order. */
export function gardenJobs(year: number): Job[] {
  const frost = Date.parse(\`\${year}-\${LAST_FROST}\`)
  const jobs = (verb: string, weeks: Record<string, number>) =>
    Object.entries(weeks).map(([plant, week]) => ({
      day: iso(frost + week * 7 * DAY),
      text: \`\${verb} \${plant}\`,
    }))
  return [...jobs('Sow', SOWING), ...jobs('Plant out', PLANTING_OUT)].sort((a, b) =>
    a.day.localeCompare(b.day),
  )
}`,
    ],
    [
      `  return sowingJobs(Number(day.slice(0, 4)))`,
      `  return gardenJobs(Number(day.slice(0, 4)))`,
    ],
  ]),
]

const bedSpacing: Change[] = [
  shed.edit('src/beds.ts', [
    [
      `/** How many plants fit when each one needs \`spacing\` centimeters on every side. */
export function plantsIn(bed: Bed, spacing: number): number {
  return Math.floor(bed.length / spacing) * Math.floor(bed.width / spacing)
}`,
      `/** How many plants fit at a distance of \`spacing\` centimeters, in the better pattern. */
export function plantsIn(bed: Bed, spacing: number): number {
  const inRow = Math.floor(bed.length / spacing)
  const square = inRow * Math.floor(bed.width / spacing)

  // Rows that are shifted by half a space can move closer together.
  const rows = 1 + Math.floor((bed.width - spacing) / (spacing * Math.sqrt(0.75)))
  const inShiftedRow = Math.floor(bed.length / spacing - 0.5)
  const shifted = Math.ceil(rows / 2) * inRow + Math.floor(rows / 2) * inShiftedRow

  return Math.max(square, shifted)
}`,
    ],
  ]),
]

const wateringExport: Change[] = [
  shed.edit('src/watering.ts', [
    [
      `/** Liters for each bed since a day. */`,
      `/** The whole history for a spreadsheet, oldest first. */
export function toCsv(entries: Entry[]): string {
  const rows = waterings(entries).sort((a, b) => a.day.localeCompare(b.day))
  return ['day,bed,liters', ...rows.map((row) => Object.values(row).join(','))].join('\\n')
}

/** Liters for each bed since a day. */`,
    ],
  ]),
]

const mulch: Change[] = [
  shed.edit('src/calendar.ts', [
    [
      `export interface Job {`,
      `/** The same day every year. The leaves are down by then and the soil is still warm. */
const MULCHING = '11-20'

export interface Job {`,
    ],
    [
      `export function jobsFor(day: string): Job[] {
  return sowingJobs(Number(day.slice(0, 4))).filter((job) => job.day === day)
}`,
      `export function jobsFor(day: string): Job[] {
  const jobs = sowingJobs(Number(day.slice(0, 4))).filter((job) => job.day === day)
  if (day.endsWith(MULCHING)) jobs.push({ day, text: 'Mulch the south bed' })
  return jobs
}`,
    ],
  ]),
]

/** By session id. The committed tree is the state before each of them. */
export const changes: Record<string, Change[]> = {
  'expired-seats': expiredSeats,
  midnight,
  'fare-table': fareTable,
  'refund-window': refundWindow,
  'frost-alerts': frostAlerts,
  'boarding-totals': boardingTotals,
  'scanner-sync': scannerSync,
  manifests: [], // 1,000 rewritten lists, see bulk.ts
  'season-tickets': seasonTickets,
  'duplicate-bookings': duplicateBookings,
  'return-vehicle': returnVehicle,
  'port-cache': [], // one generated file of 10,000 lines, see bulk.ts
  'boarding-pass': boardingPass,
  'seed-photos': seedPhotos,
  'planting-calendar': plantingCalendar,
  'printer-margins': printerMargins,
  capacity,
  'lost-ticket': lostTicket,
  'bed-spacing': bedSpacing,
  'harbor-labels': harborLabels,
  'group-discounts': groupDiscounts,
  'watering-export': wateringExport,
  mulch,
  'first-bloom': [], // the computer went away before anything changed
}
