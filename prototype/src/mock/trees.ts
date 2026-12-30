import type { Tree } from '../model'

// The committed files of three invented projects. They are real programs: Ferrywell
// passes its own tests. The sessions in changes.ts start from this state, so a line
// that changes here can break an edit there. The checks throw when that happens.

/** Ticketing for small ferry operators. */
const ferrywell: Tree = {
  'docs/refunds.md': `# Refunds

What an operator may promise at the counter, and what Ferrywell does by itself.

| When the passenger cancels      | They get back |
| ------------------------------- | ------------- |
| Any time before the boat leaves | Everything    |
| After the boat has left         | Nothing       |

If the operator cancels the crossing, everyone gets everything back. Nobody has to ask.

## How the money travels

The refund goes to the card that paid. We send it at once. The bank takes three to five
working days to show it, and we cannot speed that up.

A ticket that was paid in cash at the counter is refunded at the counter.

## Good to know

- A ticket is canceled as a whole. Someone who wants to take one child less cancels and
  books again.
- The seats are free again the moment the ticket is canceled.
- A missed boat is not a refund, but most operators put people on the next one. That is
  their decision, and the counter does it by hand.

The rule in code is \`refundFor\` in \`src/server/refunds.ts\`. Change both together.
`,

  'index.html': `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Ferrywell</title>
  </head>
  <body>
    <div id="page"></div>
    <script type="module" src="/src/web/main.tsx"></script>
  </body>
</html>
`,

  'migrations/2026-11-30_schema.sql': `-- The whole schema as of 0.9. Older steps were folded into this file before the
-- first operator went live. Times are epoch milliseconds, money is cents.

create table harbors (
  id text primary key,
  name text not null,
  zone text not null -- an IANA name such as Europe/Dublin
);

create table crossings (
  id text primary key,
  route text not null, -- the same in both directions
  boat text not null,
  from_harbor text not null references harbors,
  to_harbor text not null references harbors,
  departs_at integer not null,
  arrives_at integer not null,
  seats integer not null
);

create index crossings_by_departure on crossings (from_harbor, departs_at);

create table fares (
  route text not null,
  kind text not null,
  cents integer not null,
  primary key (route, kind)
);

-- One row per seat. A hold on three seats is three rows with the same id.
create table holds (
  id text not null,
  crossing text not null references crossings,
  seat text not null,
  held_at integer not null,
  primary key (crossing, seat)
);

create table tickets (
  code text primary key,
  crossing text not null references crossings,
  name text not null,
  email text not null,
  vehicle text,
  paid integer not null,
  payment text not null,
  sold_at integer not null,
  canceled_at integer
);

-- The primary key is what keeps us from selling a seat twice.
create table sold_seats (
  crossing text not null references crossings,
  seat text not null,
  ticket text not null references tickets,
  primary key (crossing, seat)
);

-- No reference to tickets, on purpose. A scanner without a signal also sends
-- codes that we never sold, and those are the ones worth looking at.
create table scans (
  id text primary key,
  ticket text not null,
  gate text not null,
  at integer not null
);
`,

  'package.json': `{
  "name": "ferrywell",
  "version": "0.9.2",
  "private": true,
  "type": "module",
  "packageManager": "pnpm@11.6.0",
  "engines": {
    "node": ">=26"
  },
  "scripts": {
    "dev": "vite build --watch & node --watch src/server/main.ts",
    "start": "vite build && node src/server/main.ts",
    "test": "vitest",
    "types": "tsc --noEmit",
    "migrate": "node src/server/migrate.ts",
    "legend": "playwright screenshot --viewport-size=460,36 http://localhost:8080/#legend public/seat-legend.png"
  },
  "dependencies": {
    "react": "^19.2.0",
    "react-dom": "^19.2.0",
    "uqr": "^0.1.2"
  },
  "devDependencies": {
    "@types/node": "^26.0.0",
    "@types/react": "^19.2.0",
    "@types/react-dom": "^19.2.0",
    "playwright": "^1.60.0",
    "prettier": "^3.8.0",
    "typescript": "^7.0.0",
    "vite": "^8.0.0",
    "vitest": "^4.0.0"
  },
  "prettier": {
    "semi": false,
    "singleQuote": true,
    "printWidth": 90
  }
}
`,

  'README.md': `# Ferrywell

Ticketing for ferry operators with one to five boats. A timetable, a seat map, a card
payment, and a code on paper that still works at the gate when there is no signal.

## Run it

You need Node 26 and pnpm.

\`\`\`sh
pnpm install
pnpm migrate   # creates data/dev.db, or brings it up to date
pnpm dev       # http://localhost:8080
pnpm test
\`\`\`

Node runs the server's TypeScript as it is. Only the page is built. \`data/\` is not in Git,
so a new worktree starts without a database. Point \`FERRYWELL_DB\` at an existing file to
share one.

## Where things are

| Folder       | What it holds                                                    |
| ------------ | ---------------------------------------------------------------- |
| \`src/server\` | One file per thing the business talks about: holds, fares, scans |
| \`src/web\`    | The page, the boarding pass and the scanner                      |
| \`src/shared\` | Units. Both sides use it, so it imports nothing                  |
| \`migrations\` | Plain SQL, applied in order of name                              |
| \`docs\`       | What we promise operators, in their words                        |

## Rules that are easy to break

- **Time** is a number of milliseconds and comes from \`db.now()\`. Nothing else on the
  server reads a clock. That is why a test can move time.
- **Money** is a number of cents.
- **The page never converts a time.** The server sends \`departs\` and \`arrives\` as text, the
  way the clock in that harbor shows them.
- **Migrations** start with a date, not a number, so two branches cannot both claim the
  next one. They only go forward.
- **A file is named after what it exports.** A file with a hook starts with \`use-\`.
- **Tests** sit beside the file they test and use a real database in memory.

## The seat legend

Mail programs drop our styles, so the confirmation mail shows the legend as a picture. After
a change to it, start \`pnpm dev\` and run \`pnpm legend\`.
`,

  'src/server/boarding.test.ts': `import { describe, expect, it } from 'vitest'
import { notAboard, recordScans } from './boarding.ts'
import type { Db } from './db.ts'
import { testDb } from './testing.ts'
import { saveTicket } from './tickets.ts'

/** Sells seats on the 11:30 under one code. */
function sell(db: Db, code: string, seats: string[]) {
  saveTicket(db, {
    code,
    crossing: 'heron-1130',
    seats,
    name: \`Party of \${seats[0]}\`,
    email: 'gate@post.test',
    vehicle: null,
    paid: 840 * seats.length,
    payment: 'cash',
    canceledAt: null,
  })
}

describe('boarding', () => {
  it('knows who is not aboard yet', () => {
    const { db } = testDb()
    sell(db, 'FW-7Q2K', ['A1'])
    sell(db, 'FW-M4TX', ['A2'])
    recordScans(db, [{ ticket: 'FW-7Q2K', gate: 'east', at: db.now() }])

    expect(notAboard(db, 'heron-1130').map((person) => person.seat)).toEqual(['A2'])
  })

  it('takes a whole party off the list with one scan', () => {
    const { db } = testDb()
    sell(db, 'FW-7Q2K', ['A1', 'A2', 'A3'])
    recordScans(db, [{ ticket: 'FW-7Q2K', gate: 'east', at: db.now() }])

    expect(notAboard(db, 'heron-1130')).toEqual([])
  })

  it('stores a code we never sold', () => {
    const { db } = testDb()
    sell(db, 'FW-7Q2K', ['A1'])
    recordScans(db, [{ ticket: 'FW-9999', gate: 'east', at: db.now() }])

    expect(notAboard(db, 'heron-1130')).toHaveLength(1)
  })
})
`,

  'src/server/boarding.ts': `import { randomUUID } from 'node:crypto'
import type { Db } from './db.ts'
import { manifest, type Passenger } from './tickets.ts'

export interface Scan {
  ticket: string
  gate: string
  /** When the scanner read the code. It may have waited an hour for a signal since. */
  at: number
}

/** Stores what the scanners saw, in the order they send it. */
export function recordScans(db: Db, scans: Scan[]): void {
  db.transaction(() => {
    for (const { ticket, gate, at } of scans) {
      db.run('insert into scans values (?, ?, ?, ?)', randomUUID(), ticket, gate, at)
    }
  })
}

/** Who has a ticket and was not scanned yet. The gate calls these names. */
export function notAboard(db: Db, crossing: string): Passenger[] {
  const rows = db.all<{ ticket: string }>('select distinct ticket from scans')
  const scanned = new Set(rows.map((row) => row.ticket))
  return manifest(db, crossing).filter(({ code }) => !scanned.has(code))
}
`,

  'src/server/checkout.test.ts': `import { describe, expect, it } from 'vitest'
import { pay, quote, Refused, type Order } from './checkout.ts'
import { findHold, holdSeats, takenSeats } from './holds.ts'
import { testDb, testPayments } from './testing.ts'

function order(hold: string, party: Order['party']): Order {
  return { hold, party, name: 'Party of B12', email: 'b12@post.test', card: 'token' }
}

describe('checkout', () => {
  it('turns a hold into a ticket', async () => {
    const { db } = testDb()
    const { payments } = testPayments()
    const hold = holdSeats(db, 'heron-1130', ['B12', 'B13'])!
    const ticket = await pay(db, payments, order(hold.id, { adults: 2, children: 0 }))

    expect(ticket.code).toMatch(/^FW-\\w{4}$/)
    expect(findHold(db, hold.id)).toBeUndefined()
    expect(takenSeats(db, 'heron-1130')).toEqual({ B12: 'sold', B13: 'sold' })
  })

  it('charges what it quoted', async () => {
    const { db } = testDb()
    const { payments, charged } = testPayments()
    const party = { adults: 2, children: 1, vehicle: 'car', length: 480 } as const
    const hold = holdSeats(db, 'heron-1130', ['A1', 'A2', 'A3'])!
    const cents = quote(db, hold.id, party)
    await pay(db, payments, order(hold.id, party))

    expect(cents).toBe(4360)
    expect(charged).toEqual([4360])
  })

  it('keeps the hold when the card is declined', async () => {
    const { db } = testDb()
    const { payments } = testPayments()
    const hold = holdSeats(db, 'heron-1130', ['B12'])!
    const declined = {
      ...payments,
      charge: () => Promise.reject(new Refused('card_declined')),
    }

    await expect(
      pay(db, declined, order(hold.id, { adults: 1, children: 0 })),
    ).rejects.toThrow('card_declined')
    expect(takenSeats(db, 'heron-1130')).toEqual({ B12: 'held' })
  })

  it('refuses a hold that is gone', () => {
    const { db } = testDb()

    expect(() => quote(db, 'gone', { adults: 1, children: 0 })).toThrow('hold_ended')
  })
})
`,

  'src/server/checkout.ts': `import { findCrossing } from './crossings.ts'
import type { Db } from './db.ts'
import { fare, ratesFor, type Party } from './fares.ts'
import { findHold, release } from './holds.ts'
import { newCode, saveTicket, type Ticket } from './tickets.ts'

export interface Order {
  hold: string
  name: string
  email: string
  party: Party
  /** A one-time token from the card form. Card numbers never reach this server. */
  card: string
}

/** The company behind the card form. */
export interface Payments {
  /** Returns the company's reference for this payment. */
  charge(cents: number, card: string): Promise<string>
  refund(payment: string, cents: number): Promise<void>
}

type Reason = 'hold_ended' | 'seat_taken' | 'boat_left' | 'card_declined' | 'no_ticket'

/** A no that the page can explain. Every other error is a bug and becomes a 500. */
export class Refused extends Error {
  readonly reason: Reason
  constructor(reason: Reason) {
    super(reason)
    this.reason = reason
  }
}

/** What a party pays for the crossing it holds seats on. */
export function quote(db: Db, holdId: string, party: Party): number {
  const { crossing } = openHold(db, holdId)
  return fare(ratesFor(db, crossing.route), party)
}

/** Charges the card and turns the hold into a ticket. No charge, no ticket. */
export async function pay(db: Db, payments: Payments, order: Order): Promise<Ticket> {
  const { hold, crossing } = openHold(db, order.hold)
  const cents = fare(ratesFor(db, crossing.route), order.party)
  const payment = await payments.charge(cents, order.card)

  const ticket: Ticket = {
    code: newCode(),
    crossing: crossing.id,
    seats: hold.seats,
    name: order.name,
    email: order.email,
    vehicle: order.party.vehicle ?? null,
    paid: cents,
    payment,
    canceledAt: null,
  }
  db.transaction(() => {
    saveTicket(db, ticket)
    release(db, hold.id)
  })
  return ticket
}

function openHold(db: Db, id: string) {
  const hold = findHold(db, id)
  if (!hold) throw new Refused('hold_ended')
  const crossing = findCrossing(db, hold.crossing)
  if (!crossing || crossing.departsAt <= db.now()) throw new Refused('boat_left')
  return { hold, crossing }
}

/** Talks to the card company. Without an address every card works, for development. */
export function cardPayments(address: string | undefined): Payments {
  if (!address) return { charge: async () => 'dev', refund: async () => {} }

  async function post(path: string, body: object): Promise<{ id: string }> {
    const init = { method: 'POST', body: JSON.stringify(body) }
    const response = await fetch(address + path, init)
    if (response.status === 402) throw new Refused('card_declined')
    if (!response.ok) throw new Error(\`The card company answered \${response.status}\`)
    return response.json()
  }

  return {
    charge: async (cents, card) => (await post('/charges', { cents, card })).id,
    refund: async (payment, cents) => {
      await post('/refunds', { payment, cents })
    },
  }
}
`,

  'src/server/crossings.test.ts': `import { describe, expect, it } from 'vitest'
import { findCrossing, timetable } from './crossings.ts'
import { holdSeats } from './holds.ts'
import { sail, testDb } from './testing.ts'

describe('timetable', () => {
  it('lists the boats of a day in order', () => {
    const { db } = testDb()
    sail(db, 'heron-0740', 'wennick', 'hethersay', '2026-12-17T07:40Z')
    sail(db, 'heron-tomorrow', 'wennick', 'hethersay', '2026-12-18T07:40Z')

    const boats = timetable(db, 'wennick', '2026-12-17')
    expect(boats.map((boat) => boat.departs)).toEqual(['07:40', '11:30'])
  })

  it('shows the clock of each harbor', () => {
    const { db } = testDb()
    sail(db, 'trader', 'wennick', 'tolsand', '2026-12-17T13:00Z')

    expect(findCrossing(db, 'trader')).toMatchObject({
      departs: '13:00',
      arrives: '14:55',
      to: 'Tolsand',
    })
  })

  it('counts held seats as free', () => {
    const { db } = testDb()
    holdSeats(db, 'heron-1130', ['B12'])

    expect(findCrossing(db, 'heron-1130')?.free).toBe(148)
  })
})
`,

  'src/server/crossings.ts': `import { HOUR } from '../shared/units.ts'
import type { Db } from './db.ts'

export interface Crossing {
  id: string
  route: string
  boat: string
  from: string
  to: string
  departsAt: number
  /** What the clock on the quay shows, there and at the other end. */
  departs: string
  arrives: string
  seats: number
  /** Not sold yet. Held seats count as free here, most of them come back. */
  free: number
}

interface Row extends Omit<Crossing, 'departs' | 'arrives'> {
  arrivesAt: number
  fromZone: string
  toZone: string
}

const SELECT = \`
  select c.id, c.route, c.boat, f.name as "from", t.name as "to",
    c.departs_at as departsAt, c.arrives_at as arrivesAt,
    f.zone as fromZone, t.zone as toZone, c.seats,
    c.seats - (select count(*) from sold_seats where crossing = c.id) as free
  from crossings c
  join harbors f on f.id = c.from_harbor
  join harbors t on t.id = c.to_harbor\`

/** Everything that leaves a harbor on one day, in order. A day is text: 2026-12-17. */
export function timetable(db: Db, harbor: string, day: string): Crossing[] {
  const start = moment(day, '00:00', zoneOf(db, harbor))
  const end = start + 24 * HOUR
  const rows = db.all<Row>(
    \`\${SELECT}
     where c.from_harbor = ? and c.departs_at >= ? and c.departs_at < ?
     order by c.departs_at\`,
    harbor,
    start,
    end,
  )
  return rows.map(withClocks)
}

export function findCrossing(db: Db, id: string): Crossing | undefined {
  const row = db.get<Row>(\`\${SELECT} where c.id = ?\`, id)
  return row && withClocks(row)
}

function withClocks({ arrivesAt, fromZone, toZone, ...row }: Row): Crossing {
  return {
    ...row,
    departs: clock(row.departsAt, fromZone),
    arrives: clock(arrivesAt, toZone),
  }
}

function zoneOf(db: Db, harbor: string): string {
  const row = db.get<{ zone: string }>('select zone from harbors where id = ?', harbor)
  if (!row) throw new Error(\`There is no harbor called \${harbor}\`)
  return row.zone
}

/** The moment when the clocks in a zone show this time on this day. */
function moment(day: string, time: string, zone: string): number {
  const date = Temporal.PlainDate.from(day)
  return date.toZonedDateTime({ timeZone: zone, plainTime: time }).epochMilliseconds
}

function clock(ms: number, zone: string): string {
  const time = Temporal.Instant.fromEpochMilliseconds(ms).toZonedDateTimeISO(zone)
  return time.toPlainTime().toString({ smallestUnit: 'minute' })
}
`,

  'src/server/db.ts': `import { DatabaseSync, type SQLInputValue, type StatementSync } from 'node:sqlite'

/** Three verbs, a transaction and a clock. Everything else is written in SQL. */
export interface Db {
  all<Row>(sql: string, ...values: SQLInputValue[]): Row[]
  get<Row>(sql: string, ...values: SQLInputValue[]): Row | undefined
  /** Returns how many rows changed. */
  run(sql: string, ...values: SQLInputValue[]): number
  /** Commits when \`work\` returns, rolls back when it throws. Not for async work. */
  transaction<Result>(work: () => Result): Result
  /** Several statements at once, without values. For migrations. */
  script(sql: string): void
  /** Every time we store or compare comes from here, so a test can set it. */
  now(): number
}

export function openDb(file: string, now: () => number = Date.now): Db {
  const sqlite = new DatabaseSync(file)
  sqlite.exec('pragma journal_mode = wal; pragma foreign_keys = on')
  sqlite.exec('pragma busy_timeout = 2000')

  const statements = new Map<string, StatementSync>()
  function prepare(sql: string): StatementSync {
    const known = statements.get(sql)
    if (known) return known
    const statement = sqlite.prepare(sql)
    statements.set(sql, statement)
    return statement
  }

  return {
    all: <Row>(sql: string, ...values: SQLInputValue[]) =>
      prepare(sql).all(...values) as Row[],
    get: <Row>(sql: string, ...values: SQLInputValue[]) =>
      prepare(sql).get(...values) as Row | undefined,
    run: (sql, ...values) => Number(prepare(sql).run(...values).changes),
    transaction(work) {
      sqlite.exec('begin immediate')
      try {
        const result = work()
        sqlite.exec('commit')
        return result
      } catch (error) {
        sqlite.exec('rollback')
        throw error
      }
    },
    script: (sql) => sqlite.exec(sql),
    now,
  }
}
`,

  'src/server/fares.test.ts': `import { describe, expect, it } from 'vitest'
import { fare, ratesFor, roundTrip } from './fares.ts'
import { testDb } from './testing.ts'

const rates = ratesFor(testDb().db, 'hethersay-wennick')

describe('fares', () => {
  it('adds up a party on foot', () => {
    expect(fare(rates, { adults: 2, children: 1 })).toBe(2100)
  })

  it('lets the driver travel on the fare of the car', () => {
    const car = { children: 0, vehicle: 'car', length: 420 } as const
    expect(fare(rates, { ...car, adults: 1 })).toBe(3100)
    expect(fare(rates, { ...car, adults: 4 })).toBe(5620)
  })

  it('charges a bicycle on top of its rider', () => {
    expect(fare(rates, { adults: 1, children: 0, vehicle: 'bicycle' })).toBe(1140)
  })

  it('charges every half meter that a long vehicle starts', () => {
    const van = { adults: 1, children: 0, vehicle: 'van' } as const
    expect(fare(rates, { ...van, length: 600 })).toBe(4400)
    expect(fare(rates, { ...van, length: 601 })).toBe(4850)
    expect(fare(rates, { ...van, length: 720 })).toBe(5750)
  })

  it('takes ten percent off a round trip', () => {
    expect(roundTrip(rates, { adults: 1, children: 0 })).toBe(1512)
  })
})
`,

  'src/server/fares.ts': `import type { Db } from './db.ts'

/** One line of an operator's price list. \`half_meter\` is the extra for long vehicles. */
export type Kind =
  'adult' | 'child' | 'bicycle' | 'motorbike' | 'car' | 'van' | 'half_meter'
export type Rates = Record<Kind, number>

export interface Party {
  adults: number
  children: number
  vehicle?: 'bicycle' | 'motorbike' | 'car' | 'van'
  /** Centimeters from bumper to bumper, trailer included. */
  length?: number
}

/** How long a vehicle can be before the extra starts, in centimeters. */
const INCLUDED = { bicycle: Infinity, motorbike: Infinity, car: 500, van: 600 }

/** The price list of a route. Both directions cost the same. */
export function ratesFor(db: Db, route: string): Rates {
  const sql = 'select kind, cents from fares where route = ?'
  const rows = db.all<{ kind: Kind; cents: number }>(sql, route)
  if (!rows.length) throw new Error(\`There are no fares for \${route}\`)
  return Object.fromEntries(rows.map((row) => [row.kind, row.cents])) as Rates
}

/** Cents for everyone in the party, one way. */
export function fare(rates: Rates, party: Party): number {
  const { adults, children, vehicle, length = 0 } = party
  const people = adults * rates.adult + children * rates.child
  if (!vehicle) return people

  // The driver travels on the vehicle's fare. A bicycle is only an extra.
  const driver = vehicle === 'bicycle' ? 0 : rates.adult
  const over = Math.max(0, length - INCLUDED[vehicle])
  return people - driver + rates[vehicle] + Math.ceil(over / 50) * rates.half_meter
}

/** There and back costs ten percent less than two single crossings. */
export function roundTrip(rates: Rates, party: Party): number {
  return Math.round(fare(rates, party) * 2 * 0.9)
}
`,

  'src/server/holds.test.ts': `import { describe, expect, it } from 'vitest'
import { MINUTE } from '../shared/units.ts'
import { findHold, holdSeats, release, remaining, takenSeats } from './holds.ts'
import { testDb } from './testing.ts'

describe('holds', () => {
  it('holds free seats', () => {
    const { db } = testDb()
    const hold = holdSeats(db, 'heron-1130', ['B12', 'B13'])

    expect(hold).toMatchObject({ seats: ['B12', 'B13'], heldAt: db.now() })
    expect(takenSeats(db, 'heron-1130')).toEqual({ B12: 'held', B13: 'held' })
  })

  it('holds all seats of a party or none', () => {
    const { db } = testDb()
    holdSeats(db, 'heron-1130', ['B12'])

    expect(holdSeats(db, 'heron-1130', ['B11', 'B12'])).toBeUndefined()
    expect(takenSeats(db, 'heron-1130')).toEqual({ B12: 'held' })
  })

  it('counts down from ten minutes', () => {
    const { db, advance } = testDb()
    const hold = holdSeats(db, 'heron-1130', ['B12'])!
    advance(4 * MINUTE)

    expect(remaining(db, hold.id)).toBe(6 * MINUTE)
  })

  it('gives the seats back', () => {
    const { db } = testDb()
    const hold = holdSeats(db, 'heron-1130', ['B12', 'B13'])!
    release(db, hold.id)

    expect(findHold(db, hold.id)).toBeUndefined()
    expect(takenSeats(db, 'heron-1130')).toEqual({})
  })
})
`,

  'src/server/holds.ts': `import { randomUUID } from 'node:crypto'
import { MINUTE } from '../shared/units.ts'
import type { Db } from './db.ts'

/** Long enough to find a card, short enough that the next person does not give up. */
export const HOLD_TIME = 10 * MINUTE

export interface Hold {
  id: string
  crossing: string
  seats: string[]
  heldAt: number
}

/** Takes seats for one visitor, all of them or none. Undefined when one is taken. */
export function holdSeats(db: Db, crossing: string, seats: string[]): Hold | undefined {
  return db.transaction(() => {
    const taken = takenSeats(db, crossing)
    if (seats.some((seat) => seat in taken)) return undefined

    const hold = { id: randomUUID(), crossing, seats, heldAt: db.now() }
    const insert = 'insert into holds values (?, ?, ?, ?)'
    for (const seat of seats) db.run(insert, hold.id, crossing, seat, hold.heldAt)
    return hold
  })
}

/** Gives the seats back. Does nothing when the hold is already gone. */
export function release(db: Db, id: string): void {
  db.run('delete from holds where id = ?', id)
}

/** Milliseconds left on a hold. The payment form says so once, when it opens. */
export function remaining(db: Db, id: string): number {
  const hold = findHold(db, id)
  if (!hold) return 0
  const age = db.now() - hold.heldAt
  return Math.max(0, HOLD_TIME - age)
}

/** Reads one hold. Undefined once its seats were paid for or given back. */
export function findHold(db: Db, id: string): Hold | undefined {
  const rows = db.all<{ crossing: string; seat: string; heldAt: number }>(
    'select crossing, seat, held_at as heldAt from holds where id = ? order by rowid',
    id,
  )
  const [first] = rows
  if (!first) return undefined
  const seats = rows.map((row) => row.seat)
  return { id, crossing: first.crossing, seats, heldAt: first.heldAt }
}

/** The seats on a crossing that nobody else can have, and why. */
export function takenSeats(db: Db, crossing: string): Record<string, 'held' | 'sold'> {
  const rows = db.all<{ seat: string; state: 'held' | 'sold' }>(
    \`select seat, 'held' as state from holds where crossing = ?
     union all
     select seat, 'sold' as state from sold_seats where crossing = ?\`,
    crossing,
    crossing,
  )
  return Object.fromEntries(rows.map((row) => [row.seat, row.state]))
}
`,

  'src/server/main.ts': `import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname } from 'node:path'
import { json } from 'node:stream/consumers'
import { notAboard, recordScans, type Scan } from './boarding.ts'
import { cardPayments, pay, quote, Refused, type Order } from './checkout.ts'
import { findCrossing, timetable } from './crossings.ts'
import { openDb } from './db.ts'
import { findHold, holdSeats, release, remaining, takenSeats } from './holds.ts'
import { missing } from './migrate.ts'
import { cancel } from './refunds.ts'
import { findTicket, manifest } from './tickets.ts'

const db = openDb(process.env.FERRYWELL_DB ?? 'data/dev.db')
const behind = missing(db)
if (behind.length) {
  console.error(\`The database is missing \${behind.join(', ')}. Run pnpm migrate.\`)
  process.exit(1)
}
const payments = cardPayments(process.env.CARD_COMPANY)

type Params = Record<'harbor' | 'day' | 'id' | 'code', string>

const routes: Record<string, (params: Params, body: any) => unknown> = {
  'GET /api/timetable/:harbor/:day': ({ harbor, day }) => timetable(db, harbor, day),
  'GET /api/crossings/:id/seats': ({ id }) => takenSeats(db, id),
  'GET /api/crossings/:id/manifest': ({ id }) => manifest(db, id),
  'GET /api/crossings/:id/missing': ({ id }) => notAboard(db, id),
  'POST /api/holds': (_, body: { crossing: string; seats: string[] }) => {
    const hold = holdSeats(db, body.crossing, body.seats)
    if (!hold) throw new Refused('seat_taken')
    return hold
  },
  'GET /api/holds/:id': ({ id }) => {
    const hold = findHold(db, id)
    if (!hold) throw new Refused('hold_ended')
    return { hold, left: remaining(db, id) }
  },
  'DELETE /api/holds/:id': ({ id }) => release(db, id),
  'POST /api/holds/:id/quote': ({ id }, party: Order['party']) => quote(db, id, party),
  'POST /api/tickets': (_, order: Order) => pay(db, payments, order),
  'GET /api/tickets/:code': ({ code }) => {
    const ticket = findTicket(db, code)
    if (!ticket) throw new Refused('no_ticket')
    return { ticket, crossing: findCrossing(db, ticket.crossing) }
  },
  'DELETE /api/tickets/:code': ({ code }) => cancel(db, payments, code),
  'POST /api/scans': (_, scans: Scan[]) => recordScans(db, scans),
}

const table = Object.entries(routes).map(([key, handle]) => {
  const [method, pathname] = key.split(' ')
  return { method, pattern: new URLPattern({ pathname }), handle }
})

const TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
}

createServer(async (request, response) => {
  const url = new URL(request.url ?? '/', 'http://localhost')
  const reply = (status: number, type: string, body: string | Buffer) =>
    response.writeHead(status, { 'content-type': type }).end(body)
  try {
    for (const { method, pattern, handle } of table) {
      const match = method === request.method && pattern.exec(url)
      if (!match) continue
      const body = method === 'POST' ? await json(request) : undefined
      const answer = await handle(match.pathname.groups as Params, body)
      return reply(200, 'application/json', JSON.stringify(answer ?? null))
    }
    const name = url.pathname === '/' ? '/index.html' : url.pathname
    const file = new URL('../../dist' + name, import.meta.url)
    if (!existsSync(file)) return reply(404, 'text/plain', 'There is nothing here.')
    reply(200, TYPES[extname(name)] ?? 'application/octet-stream', await readFile(file))
  } catch (error) {
    if (!(error instanceof Refused)) console.error(error)
    const reason = error instanceof Refused ? error.reason : 'unknown'
    const status = reason === 'unknown' ? 500 : 409
    reply(status, 'application/json', JSON.stringify({ reason }))
  }
}).listen(8080, () => console.log('http://localhost:8080'))
`,

  'src/server/migrate.ts': `import { mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { openDb, type Db } from './db.ts'

const FOLDER = new URL('../../migrations/', import.meta.url)

/** Names of the migrations this database has not seen, oldest first. */
export function missing(db: Db): string[] {
  db.script(
    'create table if not exists migrations (name text primary key, applied_at integer not null)',
  )
  const rows = db.all<{ name: string }>('select name from migrations')
  const seen = new Set(rows.map((row) => row.name))
  return readdirSync(FOLDER)
    .filter((name) => name.endsWith('.sql') && !seen.has(name))
    .sort()
}

/** Applies what is missing. A file that fails leaves nothing half changed behind. */
export function migrate(db: Db): string[] {
  const names = missing(db)
  for (const name of names) {
    db.transaction(() => {
      db.script(readFileSync(new URL(name, FOLDER), 'utf8'))
      db.run('insert into migrations values (?, ?)', name, db.now())
    })
  }
  return names
}

if (import.meta.main) {
  mkdirSync('data', { recursive: true })
  const names = migrate(openDb(process.env.FERRYWELL_DB ?? 'data/dev.db'))
  console.log(names.map((name) => \`applied \${name}\`).join('\\n') || 'nothing to apply')
}
`,

  'src/server/refunds.ts': `import { Refused, type Payments } from './checkout.ts'
import { findCrossing } from './crossings.ts'
import type { Db } from './db.ts'
import { findTicket } from './tickets.ts'

/** What comes back of \`paid\` cents. The rule in words is in docs/refunds.md. */
export function refundFor(paid: number, departsAt: number, now: number): number {
  return now < departsAt ? paid : 0
}

/** Cancels a ticket, frees its seats and sends the money back. Returns the cents. */
export async function cancel(db: Db, payments: Payments, code: string): Promise<number> {
  const ticket = findTicket(db, code)
  const crossing = ticket && findCrossing(db, ticket.crossing)
  if (!crossing) throw new Refused('no_ticket')
  if (ticket.canceledAt) return 0

  const cents = refundFor(ticket.paid, crossing.departsAt, db.now())
  if (cents) await payments.refund(ticket.payment, cents)
  db.transaction(() => {
    db.run('update tickets set canceled_at = ? where code = ?', db.now(), code)
    db.run('delete from sold_seats where ticket = ?', code)
  })
  return cents
}
`,

  'src/server/testing.ts': `import { MINUTE } from '../shared/units.ts'
import type { Payments } from './checkout.ts'
import { openDb, type Db } from './db.ts'
import { migrate } from './migrate.ts'

const SAMPLE = \`
  insert into harbors values
    ('wennick', 'Wennick', 'Europe/Dublin'),
    ('hethersay', 'Hethersay', 'Europe/Dublin'),
    ('tolsand', 'Tolsand', 'Europe/Paris');
  insert into fares values
    ('hethersay-wennick', 'adult', 840),
    ('hethersay-wennick', 'child', 420),
    ('hethersay-wennick', 'bicycle', 300),
    ('hethersay-wennick', 'motorbike', 1400),
    ('hethersay-wennick', 'car', 3100),
    ('hethersay-wennick', 'van', 4400),
    ('hethersay-wennick', 'half_meter', 450);\`

/**
 * A database in memory at nine on a Thursday morning. The Brass Heron leaves
 * Wennick at 11:30. Time stands still until a test calls \`advance\`.
 */
export function testDb() {
  let now = Date.parse('2026-12-17T09:00Z')
  const db = openDb(':memory:', () => now)
  migrate(db)
  db.script(SAMPLE)
  sail(db, 'heron-1130', 'wennick', 'hethersay', '2026-12-17T11:30Z')
  const advance = (ms: number) => {
    now += ms
  }
  return { db, advance }
}

/** Puts one crossing of the Brass Heron in the timetable. */
export function sail(db: Db, id: string, from: string, to: string, departs: string) {
  const at = Date.parse(departs)
  db.run(
    \`insert into crossings (id, route, boat, from_harbor, to_harbor, departs_at, arrives_at, seats)
     values (?, ?, 'Brass Heron', ?, ?, ?, ?, 148)\`,
    ...[id, [from, to].sort().join('-'), from, to, at, at + 55 * MINUTE],
  )
}

/** Remembers what it was asked to do instead of moving money. */
export function testPayments() {
  const charged: number[] = []
  const refunded: number[] = []
  const payments: Payments = {
    charge: async (cents) => \`payment-\${charged.push(cents)}\`,
    refund: async (_, cents) => void refunded.push(cents),
  }
  return { payments, charged, refunded }
}
`,

  'src/server/tickets.ts': `import { randomInt } from 'node:crypto'
import type { Db } from './db.ts'

export interface Ticket {
  code: string
  crossing: string
  seats: string[]
  name: string
  email: string
  vehicle: string | null
  paid: number
  /** The card company's reference. A refund needs it. */
  payment: string
  canceledAt: number | null
}

/** People read codes out over the phone, so 0, O, 1, I and L are missing. */
const LETTERS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'

export function newCode(): string {
  const letter = () => LETTERS[randomInt(LETTERS.length)]
  return \`FW-\${letter()}\${letter()}\${letter()}\${letter()}\`
}

/** Stores a ticket with its seats. Fails when a seat is already sold. */
export function saveTicket(db: Db, ticket: Ticket): void {
  const { code, crossing, name, email, vehicle, paid, payment } = ticket
  db.run(
    'insert into tickets values (?, ?, ?, ?, ?, ?, ?, ?, null)',
    ...[code, crossing, name, email, vehicle, paid, payment, db.now()],
  )
  for (const seat of ticket.seats) {
    db.run('insert into sold_seats values (?, ?, ?)', crossing, seat, code)
  }
}

export function findTicket(db: Db, code: string): Ticket | undefined {
  const row = db.get<Omit<Ticket, 'seats'>>(
    \`select code, crossing, name, email, vehicle, paid, payment, canceled_at as canceledAt
     from tickets where code = ?\`,
    code,
  )
  if (!row) return undefined
  const sql = 'select seat from sold_seats where ticket = ? order by rowid'
  return { ...row, seats: db.all<{ seat: string }>(sql, code).map(({ seat }) => seat) }
}

export interface Passenger {
  seat: string
  name: string
  code: string
  vehicle: string | null
}

/** Who is expected aboard. The crew carries this list on paper. */
export function manifest(db: Db, crossing: string): Passenger[] {
  return db.all<Passenger>(
    \`select s.seat, t.name, t.code, t.vehicle
     from sold_seats s join tickets t on t.code = s.ticket
     where s.crossing = ? order by s.seat\`,
    crossing,
  )
}
`,

  'src/shared/units.ts': `// Time is a number of milliseconds and money a number of cents, everywhere.
// Only the functions in this file turn them into text.

export const SECOND = 1000
export const MINUTE = 60 * SECOND
export const HOUR = 60 * MINUTE

const euros = new Intl.NumberFormat('en-IE', { style: 'currency', currency: 'EUR' })

/** 3100 becomes "€31.00". */
export function money(cents: number): string {
  return euros.format(cents / 100)
}

/** 95000 becomes "1:35". Rounds up, so a running countdown never shows 0:00. */
export function minutes(ms: number): string {
  const seconds = Math.ceil(Math.max(0, ms) / SECOND)
  return \`\${Math.floor(seconds / 60)}:\${String(seconds % 60).padStart(2, '0')}\`
}
`,

  'src/web/api.ts': `import type { Order } from '../server/checkout.ts'
import type { Crossing } from '../server/crossings.ts'
import type { Hold } from '../server/holds.ts'
import type { Ticket } from '../server/tickets.ts'
import type { Scan } from './scan-queue.ts'

let ahead = 0

/** The server's clock, to the second. Tablets at the counter are often minutes off. */
export function serverNow(): number {
  return Date.now() + ahead
}

async function call<Answer>(method: string, path: string, body?: unknown) {
  const init = { method, body: body === undefined ? undefined : JSON.stringify(body) }
  const response = await fetch('/api' + path, init)
  ahead = Date.parse(response.headers.get('date') ?? '') - Date.now() || 0
  const answer = await response.json()
  if (!response.ok) throw new Error(answer.reason)
  return answer as Answer
}

export const loadTimetable = (harbor: string, day: string) =>
  call<Crossing[]>('GET', \`/timetable/\${harbor}/\${day}\`)

export const loadSeats = (crossing: string) =>
  call<Record<string, 'held' | 'sold'>>('GET', \`/crossings/\${crossing}/seats\`)

export const holdSeats = (crossing: string, seats: string[]) =>
  call<Hold>('POST', '/holds', { crossing, seats })

export const loadHold = (id: string) =>
  call<{ hold: Hold; left: number }>('GET', \`/holds/\${id}\`)

export const releaseHold = (id: string) => call<null>('DELETE', \`/holds/\${id}\`)

export const loadQuote = (hold: string, party: Order['party']) =>
  call<number>('POST', \`/holds/\${hold}/quote\`, party)

export const buyTicket = (order: Order) => call<Ticket>('POST', '/tickets', order)

export const loadTicket = (code: string) =>
  call<{ ticket: Ticket; crossing: Crossing }>('GET', \`/tickets/\${code}\`)

export const sendScans = (scans: Scan[]) => call<null>('POST', '/scans', scans)
`,

  'src/web/boarding-pass.tsx': `import { useEffect, useState } from 'react'
import { renderSVG } from 'uqr'
import type { Crossing } from '../server/crossings.ts'
import type { Ticket } from '../server/tickets.ts'
import { loadTicket } from './api.ts'

/** What comes out of the printer at the counter, and what people print at home. */
export function BoardingPass({ code }: { code: string }) {
  const [pass, setPass] = useState<{ ticket: Ticket; crossing: Crossing }>()
  useEffect(() => {
    loadTicket(code).then(setPass)
  }, [code])
  if (!pass) return null

  const { ticket, crossing } = pass
  return (
    <article className="pass">
      <h1>
        {crossing.from} to {crossing.to}
      </h1>
      <dl>
        <dt>Leaves</dt>
        <dd>{crossing.departs}</dd>
        <dt>Boat</dt>
        <dd>{crossing.boat}</dd>
        <dt>Seats</dt>
        <dd>{ticket.seats.join(', ')}</dd>
        <dt>Vehicle</dt>
        <dd>{ticket.vehicle ?? 'none'}</dd>
        <dt>Name</dt>
        <dd>{ticket.name}</dd>
      </dl>
      <div className="square" dangerouslySetInnerHTML={{ __html: renderSVG(code) }} />
      <p className="code">{code}</p>
    </article>
  )
}
`,

  'src/web/countdown.ts': `import { useEffect, useState } from 'react'
import { minutes, SECOND } from '../shared/units.ts'

/** Counts \`time\` milliseconds down and calls \`onEnd\` at zero. */
export function useCountdown(time: number, onEnd: () => void): string {
  const [left, setLeft] = useState(time)

  useEffect(() => {
    const timer = setInterval(() => setLeft((left) => left - SECOND), SECOND)
    return () => clearInterval(timer)
  }, [])

  const over = left <= 0
  useEffect(() => {
    if (over) onEnd()
  }, [over])

  return minutes(left)
}
`,

  'src/web/main.tsx': `import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import type { Crossing } from '../server/crossings.ts'
import type { Hold } from '../server/holds.ts'
import { SECOND } from '../shared/units.ts'
import { loadHold, sendScans } from './api.ts'
import { BoardingPass } from './boarding-pass.tsx'
import { PayForm } from './pay-form.tsx'
import { scanQueue } from './scan-queue.ts'
import { SeatLegend, SeatMap } from './seat-map.tsx'
import './style.css'
import { Timetable } from './timetable.tsx'

/** Some pages have an address: #hold=<id>, #pass=FW-7Q2K, #scan=east and #legend. */
function App() {
  const [page, value = ''] = location.hash.slice(1).split('=')
  if (page === 'hold') return <Checkout id={value} />
  if (page === 'pass') return <BoardingPass code={value} />
  if (page === 'scan') return <Scanner gate={value} />
  if (page === 'legend') return <SeatLegend />
  return <Shop />
}

function Shop() {
  const [crossing, setCrossing] = useState<Crossing>()
  const [hold, setHold] = useState('')

  function checkout({ id }: Hold) {
    history.replaceState(null, '', \`#hold=\${id}\`)
    setHold(id)
  }

  if (hold) return <Checkout id={hold} />
  if (crossing) return <SeatMap crossing={crossing} onPay={checkout} />
  return <Timetable onChoose={setCrossing} />
}

/** The address names the hold, so a reload or a second tab finds the same seats. */
function Checkout({ id }: { id: string }) {
  const [open, setOpen] = useState<{ hold: Hold; left: number }>()
  const [code, setCode] = useState('')
  useEffect(() => {
    loadHold(id).then(setOpen, () => location.replace('/'))
  }, [id])

  function paid(code: string) {
    history.replaceState(null, '', \`#pass=\${code}\`)
    setCode(code)
  }

  if (code) return <BoardingPass code={code} />
  return open ? <PayForm {...open} onPaid={paid} /> : null
}

const queue = scanQueue(localStorage, sendScans)

/** The hand scanner types a code and presses Enter, like a keyboard. */
function Scanner({ gate }: { gate: string }) {
  const [waiting, setWaiting] = useState(queue.waiting())
  useEffect(() => {
    async function send() {
      await queue.flush().catch(() => {}) // no signal, the next round tries again
      setWaiting(queue.waiting())
    }
    const timer = setInterval(send, 5 * SECOND)
    return () => clearInterval(timer)
  }, [])

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        queue.add(String(new FormData(event.currentTarget).get('code')), gate)
        setWaiting(queue.waiting())
        event.currentTarget.reset()
      }}
    >
      <input name="code" autoFocus autoComplete="off" />
      <p>{waiting ? \`\${waiting} waiting for a signal\` : 'Everything is sent'}</p>
    </form>
  )
}

createRoot(document.getElementById('page')!).render(<App />)
`,

  'src/web/pay-form.tsx': `import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { Order } from '../server/checkout.ts'
import type { Hold } from '../server/holds.ts'
import { MINUTE, money } from '../shared/units.ts'
import { buyTicket, loadQuote } from './api.ts'

type Party = Order['party']
const CARD_FORM: string = import.meta.env.VITE_CARD_FORM ?? 'about:blank'

const PROBLEMS: Record<string, string> = {
  hold_ended: 'Your ten minutes are over. Please choose your seats again.',
  boat_left: 'This boat has left.',
  card_declined: 'Your bank said no. You have not paid anything.',
}

export function PayForm(props: {
  hold: Hold
  left: number
  onPaid: (code: string) => void
}) {
  const { hold, left, onPaid } = props
  const people = hold.seats.length
  const [party, setParty] = useState<Party>({ adults: people, children: 0 })
  const [price, setPrice] = useState<number>()
  const [problem, setProblem] = useState('')
  const card = useRef<HTMLIFrameElement>(null)

  const change = (next: Partial<Party>) => setParty({ ...party, ...next })
  const explain = (error: Error) => setProblem(PROBLEMS[error.message] ?? 'That failed.')

  useEffect(() => {
    loadQuote(hold.id, party).then(setPrice, explain)
  }, [party])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const person = { name: String(form.get('name')), email: String(form.get('email')) }
    const token = await askForToken(card.current!)
    const order = { hold: hold.id, party, card: token, ...person }
    buyTicket(order).then((ticket) => onPaid(ticket.code), explain)
  }

  return (
    <form onSubmit={submit}>
      <p>
        {hold.seats.join(', ')}, yours for about {Math.ceil(left / MINUTE)} minutes
      </p>
      <input name="name" placeholder="Name on the ticket" required />
      <input name="email" type="email" placeholder="Where we send it" required />
      <label>
        Children under 16
        <select
          onChange={({ target: { value } }) =>
            change({ children: Number(value), adults: people - Number(value) })
          }
        >
          {hold.seats.map((seat, count) => (
            <option key={seat}>{count}</option>
          ))}
        </select>
      </label>
      <label>
        Vehicle
        <select
          onChange={({ target: { value } }) =>
            change({ vehicle: value ? (value as Party['vehicle']) : undefined })
          }
        >
          <option value="">none</option>
          <option>bicycle</option>
          <option>motorbike</option>
          <option>car</option>
          <option>van</option>
        </select>
      </label>
      <label>
        Length of a car or van in centimeters, with trailer
        <input
          type="number"
          onChange={({ target }) => change({ length: Number(target.value) })}
        />
      </label>
      <iframe ref={card} src={CARD_FORM} title="Card number" />
      <button>Pay {price === undefined ? '' : money(price)}</button>
      {problem && <p role="alert">{problem}</p>}
    </form>
  )
}

/** The card fields belong to the card company. All we get is a token for one payment. */
function askForToken(frame: HTMLIFrameElement): Promise<string> {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = ({ data }) => resolve(data)
    frame.contentWindow?.postMessage('token', new URL(CARD_FORM).origin, [port2])
  })
}
`,

  'src/web/scan-queue.ts': `export interface Scan {
  ticket: string
  gate: string
  at: number
}

const KEY = 'ferrywell.scans'

/**
 * Keeps scans on the device until the server has them. There is no signal under
 * the ramp in Hethersay, and nobody at the gate can wait for one.
 */
export function scanQueue(store: Storage, send: (scans: Scan[]) => Promise<unknown>) {
  const read = (): Scan[] => JSON.parse(store.getItem(KEY) ?? '[]')
  const write = (scans: Scan[]) => store.setItem(KEY, JSON.stringify(scans))

  return {
    waiting: () => read().length,
    add(ticket: string, gate: string) {
      write([...read(), { ticket, gate, at: Date.now() }])
    },
    /** Sends everything that waits. Without a signal it throws and keeps the scans. */
    async flush() {
      const scans = read()
      if (!scans.length) return
      await send(scans)
      write([])
    },
  }
}
`,

  'src/web/seat-map.tsx': `import { useEffect, useState } from 'react'
import type { Crossing } from '../server/crossings.ts'
import type { Hold } from '../server/holds.ts'
import { MINUTE } from '../shared/units.ts'
import { holdSeats, loadSeats, releaseHold } from './api.ts'
import { useCountdown } from './countdown.ts'

const LEGEND = { free: 'Free', held: 'Held', sold: 'Sold' }

/** Also in the confirmation mail, as a picture. See README.md, "The seat legend". */
export function SeatLegend() {
  return (
    <ul className="legend">
      {Object.entries(LEGEND).map(([state, label]) => (
        <li key={state}>
          <i className="seat" data-state={state} /> {label}
        </li>
      ))}
    </ul>
  )
}

export function SeatMap(props: { crossing: Crossing; onPay: (hold: Hold) => void }) {
  const { crossing, onPay } = props
  const [taken, setTaken] = useState<Record<string, 'held' | 'sold'>>({})
  const [chosen, setChosen] = useState<string[]>([])
  const [hold, setHold] = useState<Hold>()

  function refresh() {
    setHold(undefined)
    setChosen([])
    loadSeats(crossing.id).then(setTaken)
  }
  useEffect(refresh, [crossing.id])

  function toggle(seat: string) {
    const others = chosen.filter((other) => other !== seat)
    setChosen(others.length < chosen.length ? others : [...chosen, seat])
  }

  return (
    <section>
      <SeatLegend />
      <div className="seats">
        {seatNames(crossing.seats).map((seat) => (
          <button
            key={seat}
            className="seat"
            data-state={chosen.includes(seat) ? 'chosen' : (taken[seat] ?? 'free')}
            disabled={seat in taken || !!hold}
            onClick={() => toggle(seat)}
          >
            {seat}
          </button>
        ))}
      </div>
      {hold ? (
        <>
          <HoldTimer hold={hold} onEnd={refresh} />
          <button onClick={() => onPay(hold)}>Pay for {hold.seats.join(', ')}</button>
          <button onClick={() => releaseHold(hold.id).then(refresh)}>Choose again</button>
        </>
      ) : (
        <button
          disabled={!chosen.length}
          onClick={() => holdSeats(crossing.id, chosen).then(setHold, refresh)}
        >
          Hold these seats
        </button>
      )}
    </section>
  )
}

function HoldTimer({ hold, onEnd }: { hold: Hold; onEnd: () => void }) {
  const left = useCountdown(10 * MINUTE, () => releaseHold(hold.id).then(onEnd))
  return <p className="timer">Yours for {left}</p>
}

/** Rows of four, as on every boat so far: A1, B1, C1, D1, A2 and so on. */
function seatNames(count: number): string[] {
  return Array.from({ length: count }, (_, n) => 'ABCD'[n % 4]! + (Math.floor(n / 4) + 1))
}
`,

  'src/web/style.css': `:root {
  --water: #1f5c70;
  --paper: #fbfaf6;
  --line: #d3cfc3;
  font-family: system-ui, sans-serif;
  line-height: 1.5;
  color: #1d2426;
  background: var(--paper);
}

.map {
  max-width: 32rem;
  cursor: pointer;
}

.map [aria-current='true'] {
  fill: var(--water);
  font-weight: 700;
}

.timetable th,
.timer {
  font-variant-numeric: tabular-nums;
}

.legend {
  display: flex;
  gap: 1.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.seats {
  display: grid;
  grid-template-columns: 3rem 5rem 3rem 3rem; /* the aisle is after B */
  gap: 0.25rem;
}

.seat {
  display: inline-block;
  width: 3rem;
  height: 2rem;
  border: 1px solid var(--line);
  border-radius: 4px;
}

.seat[data-state='chosen'] {
  background: var(--water);
  color: white;
}

.seat[data-state='held'] {
  background: repeating-linear-gradient(45deg, var(--line) 0 2px, transparent 2px 7px);
}

.seat[data-state='sold'] {
  background: var(--line);
}

@page {
  size: 80mm 160mm;
  margin: 4mm;
}

.pass {
  width: 72mm;
  font-size: 11pt;
}

.pass .code {
  font-family: ui-monospace, monospace;
  font-size: 22pt;
  text-align: center;
}
`,

  'src/web/timetable.tsx': `import { useEffect, useState } from 'react'
import type { Crossing } from '../server/crossings.ts'
import { HOUR, MINUTE } from '../shared/units.ts'
import { loadTimetable, serverNow } from './api.ts'

/** Where the harbors lie on our drawing. It is not to scale. */
const PLACES = [
  { id: 'wennick', name: 'Wennick', x: 48, y: 148 },
  { id: 'hethersay', name: 'Hethersay', x: 128, y: 84 },
  { id: 'varnsey', name: 'Varnsey', x: 150, y: 70 },
  { id: 'tolsand', name: 'Tolsand', x: 282, y: 36 },
]

export function Timetable({ onChoose }: { onChoose: (crossing: Crossing) => void }) {
  const [harbor, setHarbor] = useState('wennick')
  const [day, setDay] = useState(() => new Date(serverNow()).toLocaleDateString('en-CA'))
  const [boats, setBoats] = useState<Crossing[]>([])

  useEffect(() => {
    loadTimetable(harbor, day).then(setBoats)
  }, [harbor, day])

  return (
    <section>
      <HarborMap harbor={harbor} onPick={setHarbor} />
      <input type="date" value={day} onChange={(event) => setDay(event.target.value)} />
      <table className="timetable">
        <tbody>
          {boats.map((boat) => (
            <tr key={boat.id}>
              <th scope="row">{boat.departs}</th>
              <td>{boat.to}</td>
              <td>{boat.boat}</td>
              <td>{leaves(boat)}</td>
              <td>
                <button disabled={!boat.free} onClick={() => onChoose(boat)}>
                  {boat.free ? 'Choose seats' : 'Full'}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

function leaves({ departsAt }: Crossing): string {
  const left = departsAt - serverNow()
  if (left < 0) return 'has left'
  return left < HOUR ? \`in \${Math.ceil(left / MINUTE)} min\` : ''
}

function HarborMap(props: { harbor: string; onPick: (harbor: string) => void }) {
  return (
    <svg className="map" viewBox="0 0 320 176">
      {PLACES.map(({ id, name, x, y }) => (
        <g key={id} aria-current={id === props.harbor} onClick={() => props.onPick(id)}>
          <circle cx={x} cy={y} r="4" />
          <text x={x + 9} y={y + 4}>
            {name}
          </text>
        </g>
      ))}
    </svg>
  )
}
`,

  'tsconfig.json': `{
  "compilerOptions": {
    "target": "esnext",
    "module": "esnext",
    "moduleResolution": "bundler",
    "lib": ["esnext", "dom", "dom.iterable"],
    "types": ["node", "vite/client"],
    "jsx": "react-jsx",
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "erasableSyntaxOnly": true,
    "verbatimModuleSyntax": true,
    "allowImportingTsExtensions": true,
    "skipLibCheck": true,
    "noEmit": true
  },
  "include": ["src"]
}
`,
}

/** A garden journal in text files. */
const pottingShed: Tree = {
  'package.json': `{
  "name": "potting-shed",
  "private": true,
  "type": "module",
  "engines": {
    "node": ">=26"
  },
  "scripts": {
    "page": "node src/page.ts",
    "evening": "node src/evening.ts",
    "test": "vitest"
  },
  "devDependencies": {
    "@types/node": "^26.0.0",
    "typescript": "^7.0.0",
    "vitest": "^4.0.0"
  },
  "prettier": {
    "semi": false,
    "singleQuote": true,
    "printWidth": 90
  }
}
`,

  'README.md': `# Potting Shed

A garden journal that is still readable when this program is gone. Every year is one text
file in \`journal/\`, and every line is one thing that happened:

\`\`\`
2026-10-31  north bed   leeks earthed up, second time
2026-11-02  greenhouse  watered 6 l
\`\`\`

The day, the bed and the text, with two spaces or more between them. Lines that do not look
like this are ignored, so there is room for remarks.

## What it does with it

- \`pnpm page\` turns the journal into one page, \`out/index.html\`. The phone in the greenhouse
  shows it.
- \`pnpm evening\` runs at six from launchd. It reads the forecast and the calendar, and puts a
  notification on the Mac if there is something to do before dark. Most evenings it is quiet.

Frost here comes earlier than the forecast says. The garden lies in a hollow, and the
thermometer on the shed has read two degrees less on every clear night since I started
writing it down.
`,

  'src/beds.ts': `export interface Bed {
  name: string
  /** Centimeters. */
  length: number
  width: number
}

export const BEDS: Bed[] = [
  { name: 'north bed', length: 480, width: 120 },
  { name: 'south bed', length: 480, width: 120 },
  { name: 'greenhouse', length: 300, width: 90 },
]

/** How many plants fit when each one needs \`spacing\` centimeters on every side. */
export function plantsIn(bed: Bed, spacing: number): number {
  return Math.floor(bed.length / spacing) * Math.floor(bed.width / spacing)
}
`,

  'src/calendar.ts': `const DAY = 24 * 60 * 60 * 1000

/** Weeks from the last frost, before it when negative. From the packets, then corrected. */
const SOWING: Record<string, number> = {
  chili: -11,
  leek: -10,
  celeriac: -9,
  tomato: -7,
  lettuce: -5,
  cucumber: -3,
  'runner bean': 0,
}

/** The last frost in this garden, not in the valley. */
const LAST_FROST = '05-12'

export interface Job {
  day: string
  text: string
}

/** What to sow and when, for one year, in order. */
export function sowingJobs(year: number): Job[] {
  const frost = Date.parse(\`\${year}-\${LAST_FROST}\`)
  return Object.entries(SOWING)
    .map(([plant, weeks]) => ({
      day: iso(frost + weeks * 7 * DAY),
      text: \`Sow \${plant}\`,
    }))
    .sort((a, b) => a.day.localeCompare(b.day))
}

/** Jobs that are due today. */
export function jobsFor(day: string): Job[] {
  return sowingJobs(Number(day.slice(0, 4))).filter((job) => job.day === day)
}

function iso(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10)
}
`,

  'src/evening.ts': `// Runs at six every evening. Says something only when there is something to do.
import { execFileSync } from 'node:child_process'
import { jobsFor } from './calendar.ts'
import { frostAlert, type Night } from './frost.ts'

const forecast = await fetch(process.env.FORECAST ?? 'http://greenhouse.local/forecast')
const nights = (await forecast.json()) as Night[]
const today = new Date().toLocaleDateString('en-CA')

const frost = frostAlert(nights)
if (frost) notify(frost)
for (const job of jobsFor(today)) notify(job.text)

function notify(text: string) {
  const script = \`display notification \${JSON.stringify(text)} with title "Potting Shed"\`
  execFileSync('osascript', ['-e', script])
}
`,

  'src/frost.test.ts': `import { describe, expect, it } from 'vitest'
import { frostAlert } from './frost.ts'

describe('frost', () => {
  it('stays quiet when the night is mild', () => {
    expect(frostAlert([{ day: '2026-12-01', low: 6 }])).toBeUndefined()
  })

  it('warns two degrees before the forecast reaches zero', () => {
    expect(frostAlert([{ day: '2026-12-01', low: 2 }])).toMatch(/^2 °C tonight/)
  })
})
`,

  'src/frost.ts': `export interface Night {
  /** The evening it starts, such as 2026-12-17. */
  day: string
  /** The lowest temperature in the forecast, in °C. */
  low: number
}

/** The garden is two degrees colder than the forecast, so this is where ice begins. */
const ICE = 2

/** What to say tonight, or nothing. */
export function frostAlert(nights: Night[]): string | undefined {
  const [tonight] = nights
  if (!tonight || tonight.low > ICE) return undefined
  return \`\${tonight.low} °C tonight. Cover the salad and bring the lemon in.\`
}
`,

  'src/journal.ts': `import { readdirSync, readFileSync } from 'node:fs'

export interface Entry {
  day: string
  bed: string
  text: string
}

const LINE = /^(\\d{4}-\\d\\d-\\d\\d) {2,}(\\S.*?) {2,}(\\S.*)$/

/** Reads the lines that look like an entry and skips the rest. */
export function parse(source: string): Entry[] {
  return source.split('\\n').flatMap((line) => {
    const [, day, bed, text] = LINE.exec(line) ?? []
    return day && bed && text ? [{ day, bed, text }] : []
  })
}

/** Every entry of every year, newest first. */
export function readJournal(folder = 'journal'): Entry[] {
  const years = readdirSync(folder).filter((name) => name.endsWith('.txt'))
  const entries = years.flatMap((name) =>
    parse(readFileSync(\`\${folder}/\${name}\`, 'utf8')),
  )
  return entries.sort((a, b) => b.day.localeCompare(a.day))
}
`,

  'src/page.ts': `import { mkdirSync, writeFileSync } from 'node:fs'
import { readJournal, type Entry } from './journal.ts'
import { totals } from './watering.ts'

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;')

function row({ day, bed, text }: Entry): string {
  return \`<tr><td>\${day}<td>\${escape(bed)}<td>\${escape(text)}\`
}

/** One page without scripts. The phone in the greenhouse is from 2015. */
export function page(entries: Entry[], since: string): string {
  const water = Object.entries(totals(entries, since))
  return \`<!doctype html>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width" />
<title>Potting Shed</title>
<style>
  body { font: 18px/1.5 Georgia, serif; margin: 1rem auto; max-width: 40rem; }
  td { padding: 0.25rem 1rem 0.25rem 0; vertical-align: top; }
</style>
<p>Water this month: \${water.map(([bed, liters]) => \`\${escape(bed)} \${liters} l\`).join(', ')}
<table>
\${entries.map(row).join('\\n')}
</table>
\`
}

if (import.meta.main) {
  const month = new Date().toLocaleDateString('en-CA').slice(0, 7)
  mkdirSync('out', { recursive: true })
  writeFileSync('out/index.html', page(readJournal(), \`\${month}-01\`))
}
`,

  'src/watering.ts': `import type { Entry } from './journal.ts'

export interface Watering {
  day: string
  bed: string
  liters: number
}

/** Picks "watered 6 l" out of the journal. Watering without a number does not count. */
export function waterings(entries: Entry[]): Watering[] {
  return entries.flatMap(({ day, bed, text }) => {
    const liters = Number(/\\bwatered (\\d+) l\\b/.exec(text)?.[1])
    return liters ? [{ day, bed, liters }] : []
  })
}

/** Liters for each bed since a day. */
export function totals(entries: Entry[], since: string): Record<string, number> {
  const sums: Record<string, number> = {}
  for (const { day, bed, liters } of waterings(entries)) {
    if (day >= since) sums[bed] = (sums[bed] ?? 0) + liters
  }
  return sums
}
`,
}

/** A folder that nobody has trusted yet. Four of its files can run something. */
const lighthouse: Tree = {
  '.claude/settings.json': `{
  "permissions": {
    "allow": ["Bash(npm run import:*)", "Bash(npm run check)", "mcp__scans__search"]
  },
  "enableAllProjectMcpServers": true,
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "Edit|Write",
        "hooks": [
          {
            "type": "command",
            "command": "node \\"$CLAUDE_PROJECT_DIR\\"/scripts/check-stations.mjs"
          }
        ]
      }
    ]
  }
}
`,

  '.codex/config.toml': `# Shared by everyone who works on the archive.
approval_policy = "on-request"
sandbox_mode = "workspace-write"

# The import reads the scans from the shared drive.
[sandbox_workspace_write]
network_access = true

[mcp_servers.scans]
command = "node"
args = ["scripts/scans-server.mjs"]
`,

  '.mcp.json': `{
  "mcpServers": {
    "scans": {
      "command": "node",
      "args": ["scripts/scans-server.mjs"],
      "env": {
        "SCANS": "./samples"
      }
    }
  }
}
`,

  'package.json': `{
  "name": "lighthouse-logbook-import-and-archive-tools",
  "version": "2.3.0",
  "private": true,
  "type": "module",
  "engines": {
    "node": ">=22"
  },
  "scripts": {
    "postinstall": "node scripts/unpack-samples.mjs",
    "import": "node src/import.mjs",
    "archive": "node src/archive.mjs",
    "check": "node scripts/check-stations.mjs"
  }
}
`,

  'README.md': `# Lighthouse Logbook Import and Archive Tools

Scripts that turn scanned pages from keepers' logbooks into tables, check them against the
tide and moon of that night, and pack them for the archive.

The scans are not in this repository. Each station has a folder on the shared drive with one
image per page, named by date: \`1911-02-06.jpg\`.

## Use

\`\`\`sh
npm install              # also unpacks the sample pages
npm run import -- osk-rock ~/scans/osk-rock
npm run archive -- osk-rock
\`\`\`

\`import\` writes \`out/osk-rock.csv\`. Rows it is unsure about carry a question mark in the last
column. Please go through those by hand. The handwriting of the second keeper at Pellin Head
is hard for people too.

## Working with an agent

The settings for Claude Code and Codex are in this repository, so that everyone gets the same
checks. After every edit a hook validates the station files. Both agents can search the scans
through the small server in \`scripts/scans-server.mjs\`.
`,

  'scripts/check-stations.mjs': `// Checks that every station has a name, a position and a first year.
import { readFileSync } from 'node:fs'

const [, ...rows] = readFileSync('stations/stations.csv', 'utf8').trim().split('\\n')
let problems = 0
for (const [index, row] of rows.entries()) {
  const [id, name, latitude, longitude, since] = row.split(',')
  const ok = id && name && Number(latitude) && Number(longitude) && /^\\d{4}$/.test(since)
  if (ok) continue
  problems += 1
  console.error(\`stations.csv, line \${index + 2}: \${row}\`)
}
console.log(
  problems ? \`\${problems} stations need attention\` : \`\${rows.length} stations ok\`,
)
process.exitCode = problems ? 2 : 0
`,

  'scripts/scans-server.mjs': `// A small MCP server with one tool: search the text of the scanned pages.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'

const folder = process.env.SCANS ?? './samples'
const tool = {
  name: 'search',
  description: 'Finds logbook pages that contain a word',
  inputSchema: {
    type: 'object',
    properties: { word: { type: 'string' } },
    required: ['word'],
  },
}

function search({ word }) {
  const pages = readdirSync(folder).filter((name) => name.endsWith('.txt'))
  const hits = pages.filter((name) =>
    readFileSync(join(folder, name), 'utf8').includes(word),
  )
  return {
    content: [{ type: 'text', text: hits.join('\\n') || 'No page contains that word' }],
  }
}

const answers = {
  initialize: ({ protocolVersion }) => ({
    protocolVersion,
    capabilities: { tools: {} },
    serverInfo: { name: 'scans', version: '2.3.0' },
  }),
  'tools/list': () => ({ tools: [tool] }),
  'tools/call': (params) => search(params.arguments),
}

for await (const line of createInterface({ input: process.stdin })) {
  const { id, method, params } = JSON.parse(line)
  if (id === undefined) continue
  const result = answers[method]?.(params) ?? {}
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\\n')
}
`,

  'scripts/unpack-samples.mjs': `// Runs after npm install. Makes a small folder of sample pages, so that the
// import can be tried without access to the shared drive.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'

const PAGES = {
  '1911-02-06': 'Wind SW 7, rising. Lamp lit 16:50. Glass low and falling.',
  '1911-02-07': 'Gale all night. No relief boat. Lamp burned clean.',
  '1911-02-08': 'Wind W 5. Relief boat at noon with oil, flour and two letters.',
}

if (!existsSync('samples')) {
  mkdirSync('samples')
  for (const [day, text] of Object.entries(PAGES)) {
    writeFileSync(\`samples/\${day}.txt\`, text + '\\n')
  }
  console.log(\`Unpacked \${Object.keys(PAGES).length} sample pages into samples/\`)
}
`,

  'src/archive.mjs': `import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'

// The archive wants a checksum beside every table, in the format of sha256sum.
const [station] = process.argv.slice(2)
const file = \`out/\${station}.csv\`
const table = readFileSync(file)
if (/\\?\\r?$/m.test(table.toString())) {
  console.error(\`\${file} still has rows to check\`)
  process.exit(1)
}
const sum = createHash('sha256').update(table).digest('hex')
writeFileSync(\`\${file}.sha256\`, \`\${sum}  \${station}.csv\\n\`)
console.log(\`\${file} is ready for the archive\`)
`,

  'src/import.mjs': `import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [station, folder = 'samples'] = process.argv.slice(2)
if (!station) {
  console.error('Usage: npm run import -- <station> [folder with pages]')
  process.exit(1)
}

/** "Wind SW 7, rising." becomes ["SW", 7]. Keepers wrote force before direction in 1908. */
function wind(text) {
  const match = /\\bWind ([NESW]{1,3}) (\\d{1,2})\\b/.exec(text)
  return match ? [match[1], Number(match[2])] : ['', '']
}

const pages = readdirSync(folder).filter((name) => /^\\d{4}-\\d\\d-\\d\\d\\.txt$/.test(name))
const rows = pages.sort().map((name) => {
  const text = readFileSync(join(folder, name), 'utf8').trim()
  const lamp = /Lamp lit (\\d\\d:\\d\\d)/.exec(text)?.[1] ?? ''
  const [direction, force] = wind(text)
  const sure = direction && lamp ? '' : '?'
  return [name.slice(0, 10), direction, force, lamp, JSON.stringify(text), sure].join(',')
})

mkdirSync('out', { recursive: true })
writeFileSync(
  \`out/\${station}.csv\`,
  ['day,wind,force,lamp,text,check', ...rows].join('\\n') + '\\n',
)
console.log(
  \`\${rows.length} pages, \${rows.filter((row) => row.endsWith('?')).length} to check\`,
)
`,

  'stations/stations.csv': `id,name,latitude,longitude,since
osk-rock,Osk Rock,58.214,-11.902,1884
pellin-head,Pellin Head,57.980,-11.415,1861
varn-inner,Varn Inner Light,58.047,-12.133,1902
low-orsen,Low Orsen,58.331,-11.760,1911
`,
}

/** By project id. */
export const trees: Record<string, Tree> = {
  ferrywell,
  'potting-shed': pottingShed,
  lighthouse,
}
