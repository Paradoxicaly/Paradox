// The sessions of the example and what was said in them. It is Thursday, 17 December,
// 14:04. Line numbers, counts and test output are those of the files in changes.ts.

import type { AgentId, Item, Project, Session, State, Step, TerminalLine } from '../model'

export const projects: Project[] = [
  { id: 'ferrywell', name: 'Ferrywell', path: '~/code/ferrywell', trust: 'trusted' },
  { id: 'potting-shed', name: 'Potting Shed', path: '~/code/potting-shed', trust: 'trusted' },
  {
    id: 'lighthouse',
    name: 'Lighthouse Logbook Import and Archive Tools',
    path: '~/Downloads/lighthouse-logbook-import-and-archive-tools',
    trust: 'unasked',
  },
]

const CODEX = 'GPT-5 Codex'
const OPUS = 'Opus 5.6'
const SONNET = 'Sonnet 5.5'

/** Most sessions have a worktree of their own, on a branch that is named after them. */
const sessionsOf =
  (project: string) =>
  (
    id: string,
    title: string,
    agent: AgentId,
    state: State,
    ago: number,
    summary: string,
    more: Partial<Session> = {},
  ): Session => ({
    id,
    project,
    title,
    agent,
    model: agent === 'codex' ? CODEX : OPUS,
    state,
    ago,
    branch: 'paradox/' + id,
    place: 'worktree',
    summary,
    ...more,
  })

const ferrywell = sessionsOf('ferrywell')
const shed = sessionsOf('potting-shed')
const inCheckout: Partial<Session> = { branch: 'main', place: 'checkout' }

export const sessions: Session[] = [
  ferrywell('expired-seats', 'Free expired seats', 'codex', 'finished', 2, 'The server ends a hold after ten minutes, and payment asks it first.', { unread: true, branch: 'plan/seat-holds' }),
  ferrywell('midnight', 'Midnight crossings', 'claude', 'needs', 3, 'Run the tests for crossings'),
  ferrywell('fare-table', 'Fare table', 'codex', 'working', 3, 'Builds one price list for the website and the counter.'),
  ferrywell('refund-window', 'Refund window', 'codex', 'needs', 18, 'Run a migration on your development database'),
  ferrywell('boarding-totals', 'Daily boarding totals', 'codex', 'failed', 77, 'A ticket that is scanned twice counts twice, so one test fails.'),
  ferrywell('scanner-sync', 'Offline scanner sync', 'claude', 'finished', 96, 'Scans no longer disappear while others are being sent.', { unread: true }),
  ferrywell('manifests', 'Passenger manifests', 'codex', 'finished', 163, '1,000 recorded passenger lists are in the new format.'),
  ferrywell('season-tickets', 'Season ticket lookup', 'codex', 'interrupted', 213, 'You stopped it. Two files are changed so far.'),
  shed('frost-alerts', 'Frost alerts', 'claude', 'finished', 1038, 'One alert for each cold spell instead of one every evening.', { unread: true }),
  ferrywell('duplicate-bookings', 'Duplicate bookings', 'claude', 'unknown', 1209, 'The terminal closed without a report. One file is changed.'),
  ferrywell('return-vehicle', 'Round trips with a different vehicle on the return crossing', 'codex', 'finished', 1283, 'A round trip can come back with another vehicle, or on foot.'),
  ferrywell('port-cache', 'Port schedule cache', 'claude', 'finished', 1598, 'The schedule cache is up to date: 54 rows are new or changed, 9 are gone.', { model: SONNET }),
  ferrywell('boarding-pass', 'Boarding pass typography', 'claude', 'finished', 1709, 'The code on the pass is larger and has room between its letters.', { model: SONNET }),
  ferrywell('printer-margins', 'Ticket printer margins', 'codex', 'finished', 2776, 'The printed pass keeps 12 mm free at the bottom.', inCheckout),
  ferrywell('capacity', 'Capacity warnings', 'claude', 'finished', 3111, 'The timetable says when twelve seats or fewer are left.', { model: SONNET }),
  ferrywell('lost-ticket', 'Lost ticket lookup', 'codex', 'finished', 4184, 'The counter can find a ticket by email address.'),
  shed('seed-photos', 'Seed packet photos', 'codex', 'finished', 5554, 'A line in the journal can have a photo.'),
  shed('planting-calendar', 'Planting calendar', 'claude', 'finished', 5939, 'The calendar also says when to plant out.'),
  ferrywell('harbor-labels', 'Harbor map labels', 'claude', 'finished', 8579, 'The names on the harbor map no longer overlap.', { model: SONNET }),
  ferrywell('group-discounts', 'Group discounts', 'codex', 'finished', 10252, 'Ten people or more on foot pay fifteen percent less.'),
  shed('bed-spacing', 'Garden bed spacing', 'codex', 'finished', 17154, 'Shifted rows count too. 28 more leeks fit into the north bed.'),
  shed('watering-export', 'Export watering history', 'codex', 'finished', 25664, 'The watering history can become a CSV file.', inCheckout),
  shed('mulch', 'Mulch reminder', 'claude', 'finished', 27564, 'A reminder to mulch on every 20 November.', { model: SONNET }),
  shed('first-bloom', 'First bloom', 'codex', 'unreachable', 31249, 'The computer attic has not answered since 25 November.', inCheckout),
]

// Conversations with Codex

const read = (path: string, lines?: string): Step => ({ do: 'read', path, lines })
const search = (query: string, hits: number): Step => ({ do: 'search', query, hits })
const edited = (path: string, add: number, del = 0): Step => ({ do: 'edit', path, add, del })
const ran = (command: string, seconds: number, output: string): Step => ({ do: 'run', command, ok: true, seconds, output })
const failed = (command: string, seconds: number, output: string): Step => ({ do: 'run', command, ok: false, seconds, output })

const you = (at: string, text: string): Item => ({ kind: 'you', at, text })
const work = (seconds: number, ...steps: Step[]): Item => ({ kind: 'work', seconds, steps })
const notice = (text: string): Item => ({ kind: 'notice', tone: 'plain', text })

/** Every argument is a paragraph, and an array is a list. */
const agent = (at: string, ...parts: (string | string[])[]): Item => ({
  kind: 'agent',
  at,
  text: parts.map(part => (typeof part === 'string' ? part : part.map(row => '- ' + row).join('\n'))).join('\n\n'),
})
const code = (language: string, text: string) => '```' + language + '\n' + text.trim() + '\n```'

/** What vitest prints when everything passes. A file is its path, its tests and its milliseconds. */
function passed(place: string, start: string, ...files: [path: string, tests: number, ms: number][]): string {
  const sum = (of: 1 | 2) => files.reduce((total, file) => total + file[of], 0)
  const load = 84 + files.length * 17
  return [
    ` RUN  v4.0.4 ~/code/${place}`,
    '',
    ...files.map(([path, tests, ms]) => ` ✓ ${path} (${tests} tests) ${ms}ms`),
    '',
    ` Test Files  ${files.length} passed (${files.length})`,
    `      Tests  ${sum(1)} passed (${sum(1)})`,
    `   Start at  ${start}`,
    `   Duration  ${load * 2 + sum(2)}ms (transform ${load}ms, setup 0ms, import ${load + 46}ms, tests ${sum(2)}ms, environment 0ms)`,
  ].join('\n')
}

const DB = '~/code/ferrywell/data/dev.db'
const types = (seconds: number) => ran('pnpm types', seconds, '$ tsc --noEmit')

const BOARDING = 'src/server/boarding.test.ts'
const CHECKOUT = 'src/server/checkout.test.ts'
const CROSSINGS = 'src/server/crossings.test.ts'
const FARES = 'src/server/fares.test.ts'
const HOLDS = 'src/server/holds.test.ts'
const REFUNDS = 'src/server/refunds.test.ts'

export const conversations: Record<string, Item[]> = {
  'expired-seats': [
    you('12:31', 'The 19:30 to Hethersay left yesterday with eleven empty seats that the map showed as held. People close the tab, and the seats stay blocked until somebody frees them by hand. Free them after ten minutes, whatever the page does.'),
    work(
      148,
      read('src/server/holds.ts'),
      search('releaseHold', 4),
      read('src/web/countdown.ts'),
      read('src/web/seat-map.tsx', '57 to 78'),
      ran(`sqlite3 ${DB} "select count(*), date(min(held_at) / 1000, 'unixepoch') from holds"`, 0.1, '37|2026-12-08'),
    ),
    agent(
      '12:34',
      'Only the page gives a seat back. The countdown on the seat map calls `releaseHold` at zero. The server knows how old a hold is, but it never acts on it. So a seat stays blocked when:',
      [
        'the tab is closed before zero,',
        'the laptop sleeps, because the timer sleeps with it,',
        'the visitor goes on to the payment form. The countdown belongs to the seat map and ends there.',
      ],
      'I expect that most of your eleven seats come from the third case: people who open the payment form and go away. Your development database shows the same picture. 37 seats are held, the oldest since 8 December.',
      'I would store when a hold ends and let the server compare that with its own clock. The payment has to ask the same question, because today it accepts a hold of any age. Shall I?',
    ),
    you('12:36', 'Yes, do that. Leave the page alone, Claude Code does the countdown next in the same worktree.'),
    work(
      742,
      read('src/server/checkout.ts', '34 to 70'),
      read(HOLDS),
      edited('migrations/2026-12-17_hold_ends_at.sql', 7),
      edited('src/server/holds.ts', 21, 9),
      edited('src/server/checkout.ts', 2, 1),
      edited(HOLDS, 41, 3),
      ran('pnpm vitest run holds checkout', 1.4, passed('ferrywell-seat-holds', '12:47:52', [CHECKOUT, 4, 31], [HOLDS, 7, 38])),
      types(2.2),
    ),
    agent(
      '12:49',
      'A hold now ends on the server. `holdSeats` stores `endsAt`, and `remaining` is the one place that compares it with the clock. When the time is over, it gives the seats back. The seat map and the payment both go through it, so there is no job that cleans up, and none that can fail at night.',
      [
        '**Migration:** `held_at` becomes `ends_at`. The 37 old holds end as soon as it has run, because their ten minutes are long over.',
        '**Payment:** a hold that has ended is refused with `hold_ended` before the card is charged.',
        '**Page:** unchanged. It still counts for itself and can show a wrong time, but it cannot block a seat any more.',
      ],
      'The 11 tests for holds and checkout pass. Three of them are new.',
    ),
    notice('Another session changed 4 files in this worktree: Show the time left on a seat.'),
    you('13:55', 'The page asks for the free seats once, when it reaches 0:00. Is the seat free at that moment, or one tick later?'),
    work(
      371,
      read('src/server/holds.ts', '38 to 47'),
      edited(HOLDS, 8),
      failed(
        'pnpm vitest run holds',
        1.2,
        ` RUN  v4.0.4 ~/code/ferrywell-seat-holds

 ❯ src/server/holds.test.ts (8 tests | 1 failed) 43ms
   ❯ holds (8)
     ✓ holds free seats 9ms
     ✓ holds all seats of a party or none 4ms
     ✓ counts down from ten minutes 3ms
     ✓ gives the seats back 3ms
     ✓ keeps a seat until the last millisecond 3ms
     × frees a seat at exactly ten minutes 8ms
     ✓ lets the next visitor hold a seat that came back 4ms
     ✓ refuses payment once the hold has ended 5ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/server/holds.test.ts > holds > frees a seat at exactly ten minutes
AssertionError: expected true to be false // Object.is equality

- Expected
+ Received

- false
+ true

 ❯ src/server/holds.test.ts:61:51
     59|     advance(10 * MINUTE)
     60|
     61|     expect('B12' in takenSeats(db, 'heron-1130')).toBe(false)
       |                                                   ^
     62|   })
     63|

 Test Files  1 failed (1)
      Tests  1 failed | 7 passed (8)
   Start at  13:58:20
   Duration  246ms (transform 98ms, setup 0ms, import 121ms, tests 43ms, environment 0ms)`,
      ),
      edited('src/server/holds.ts', 1, 1),
      ran(
        'pnpm vitest run',
        3.1,
        passed('ferrywell-seat-holds', '14:01:37', [FARES, 5, 12], [CROSSINGS, 3, 26], [HOLDS, 8, 41], [BOARDING, 3, 22], [CHECKOUT, 4, 33]),
      ),
    ),
    agent(
      '14:02',
      'One tick later. `remaining` said `left < 0`, so at exactly ten minutes a hold still counted, with 0 ms left. The page would have been told that the seat is held, and it does not ask a second time.',
      'It says `left <= 0` now (`holds.ts:42`), and a new test stands exactly on the limit. You would have seen this rarely, because the page’s clock runs up to a second behind the server’s.',
      'Not done: two tabs of one visitor share a hold. I have not tested what happens when both pay at the same moment.',
      'All 23 tests pass.',
    ),
  ],

  'fare-table': [
    you('13:31', 'The website and the list at the counter show different prices again. I want one table for both: every vehicle, one way and round trip.'),
    work(64, read('src/server/fares.ts'), search('ratesFor', 6)),
    agent(
      '13:33',
      'There is no table to fix. The prices exist only inside `fare` and `roundTrip`, and the list at the counter was typed by hand.',
      'I will build the lines on the server, next to these two functions. The page gets finished lines and knows no price of its own.',
    ),
    work(
      322,
      edited('src/server/fares.ts', 25),
      edited(FARES, 7, 1),
      failed(
        'pnpm vitest run fares',
        1.1,
        ` RUN  v4.0.4 ~/code/ferrywell-fare-table

 ❯ src/server/fares.test.ts (6 tests | 1 failed) 19ms
   ❯ fares (6)
     ✓ adds up a party on foot 5ms
     ✓ lets the driver travel on the fare of the car 1ms
     ✓ charges a bicycle on top of its rider 1ms
     ✓ charges every half meter that a long vehicle starts 1ms
     ✓ takes ten percent off a round trip 1ms
     × lists the prices that checkout charges 7ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/server/fares.test.ts > fares > lists the prices that checkout charges
AssertionError: expected 3940 to be 3100 // Object.is equality

- Expected
+ Received

- 3100
+ 3940

 ❯ src/server/fares.test.ts:35:25
     33|   it('lists the prices that checkout charges', () => {
     34|     const car = fareTable(rates).find((line) => line.label.startsWith('Car'))
     35|     expect(car?.single).toBe(3100)
       |                         ^
     36|     expect(car?.round).toBe(5580)
     37|   })

 Test Files  1 failed (1)
      Tests  1 failed | 5 passed (6)
   Start at  13:36:04
   Duration  208ms (transform 91ms, setup 0ms, import 112ms, tests 19ms, environment 0ms)`,
      ),
      edited('src/server/fares.ts', 16, 10),
      ran('pnpm vitest run fares', 1.1, passed('ferrywell-fare-table', '13:38:47', [FARES, 6, 11])),
    ),
    agent(
      '13:39',
      'My first version charged the driver twice: a car with its driver came out at 39.40 instead of 31.00. The driver already travels on the vehicle’s fare, and I had added the prices up again instead of asking `fare`.',
      'Every line asks `fare` now, so the table and the checkout cannot disagree. The test that caught it stays.',
    ),
    you('13:44', 'What about trailers? At the counter they charge every half meter.'),
    work(
      243,
      edited('src/server/fares.ts', 6),
      edited(FARES, 5),
      ran('pnpm vitest run fares', 1.1, passed('ferrywell-fare-table', '13:48:30', [FARES, 7, 13])),
    ),
    agent(
      '13:49',
      'That is the last line now: every half meter more costs 4.50 one way and 8.10 there and back. It is the difference between a van of 6.50 m and one of 6 m, so it follows `fare` like the rest.',
      'Cars pay it too, from 5 m on, and a started half meter counts in full. A car of 5.10 m pays 35.50.',
    ),
    work(436, edited('src/web/fare-table.tsx', 30), types(2.3)),
    agent(
      '13:57',
      'The table itself is in `fare-table.tsx`. Its caption names both harbors, because the price is the same in both directions.',
      'Next I connect it: a route in `main.ts`, a call in `api.ts`, and a page at `#fares` that the counter can print.',
    ),
    work(187, read('src/server/main.ts', '23 to 50'), read('src/web/api.ts'), read('src/web/main.tsx', '14 to 53')),
  ],

  'refund-window': [
    you('13:02', 'Refunds: everything back until two hours before departure, and nothing after that. Today people cancel the 17:30 at 17:25, get all of it back, and nobody buys those seats any more.'),
    work(41, read('docs/refunds.md'), read('src/server/refunds.ts'), search('refundFor', 3)),
    agent(
      '13:03',
      'One question first. Your note *Refund rules* has a step in between: from two hours before departure until the boat leaves, the passenger gets half back. Your message goes straight to nothing. Which one should I build?',
    ),
    you('13:05', 'The note. I forgot the half. And the night boat to Tolsand needs twelve hours, so keep the window with the crossing and not in the code.'),
    work(
      668,
      read('migrations/2026-11-30_schema.sql', '14 to 23'),
      edited('migrations/2026-12-17_refund_minutes.sql', 4),
      edited('src/server/refunds.ts', 21, 6),
      edited(REFUNDS, 53),
      ran('pnpm vitest run refunds', 1.3, passed('ferrywell-refund-window', '13:15:09', [REFUNDS, 5, 34])),
      types(2.1),
    ),
    agent(
      '13:17',
      'Every crossing has its own refund window now, in the column `refund_minutes`. It is 120 unless somebody sets another number. The night boat needs 720, and I would set that where its crossings are added.',
      [
        'Until the window closes, everything comes back.',
        'From then until the boat leaves, half of it. With an odd amount the passenger gets the extra cent.',
        'After that, nothing.',
      ],
      'The five tests stand on both limits. They also check the money that goes back, the freed seat and a crossing with twelve hours.',
      'Still open: `docs/refunds.md` promises everything until the boat leaves, and it asks to be changed together with the code. Operators read that page, so I would rather have your words for the half.',
    ),
    you('13:41', 'I will write that page myself. Show me that it works with a real ticket from my database.'),
    work(
      214,
      ran(
        `sqlite3 ${DB} "select t.code, time(c.departs_at / 1000, 'unixepoch'), t.paid from tickets t join crossings c on c.id = t.crossing where t.canceled_at is null and c.departs_at > unixepoch() * 1000 order by c.departs_at limit 3"`,
        0.1,
        'FW-K7RM|15:30:00|2520\nFW-H2XC|15:30:00|840\nFW-9WVP|19:30:00|3940',
      ),
      failed(`FERRYWELL_DB=${DB} node src/server/main.ts`, 0.3, 'The database is missing 2026-12-17_refund_minutes.sql. Run pnpm migrate.'),
    ),
    agent(
      '13:46',
      '`FW-K7RM` is a good case: 25.20 paid for the 15:30 today. The window closed at 13:30, so 12.60 has to come back when I cancel it. No money moves, because no card company is connected in development.',
      'The server does not start on your database yet. The column `refund_minutes` is missing there, and without it the server stops. The migration adds it.',
    ),
    {
      kind: 'approval',
      approval: {
        id: 'refund-migration',
        title: 'Run a migration on your development database',
        command: `FERRYWELL_DB=${DB} pnpm migrate`,
        where: '~/code/ferrywell-refund-window',
        why: 'The server refuses to start until the column refund_minutes exists, and only this database has real tickets.',
        effect: 'Changes data/dev.db in your main checkout. That file is not in Git, so Paradox cannot undo it. Other sessions in Ferrywell use it too.',
      },
    },
  ],

  'boarding-totals': [
    you('12:24', 'The operators want a line for every boat in the nightly report: how many seats we sold, and how many people really came aboard.'),
    work(
      1342,
      read('src/server/boarding.ts'),
      read('src/server/tickets.ts', '25 to 63'),
      read('src/server/crossings.ts', '34 to 47'),
      edited('src/server/boarding-totals.ts', 31),
      edited('src/server/boarding-totals.test.ts', 57),
      types(2.2),
      failed(
        'pnpm vitest run boarding-totals',
        2.4,
        ` RUN  v4.0.4 ~/code/ferrywell-boarding-totals

 ❯ src/server/boarding-totals.test.ts (4 tests | 1 failed) 36ms
   ❯ boarding totals (4)
     ✓ lists every boat of the day, also one that nobody booked 14ms
     ✓ counts everybody on a ticket 5ms
     ✓ leaves out a code that we never sold 3ms
     × counts a rescanned ticket once 9ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/server/boarding-totals.test.ts > boarding totals > counts a rescanned ticket once
AssertionError: expected 18 to be 17 // Object.is equality

- Expected
+ Received

- 17
+ 18

 ❯ src/server/boarding-totals.test.ts:55:35
     53|     recordScans(db, [{ ...single, at: db.now() }])
     54|
     55|     expect(today(db)[0]?.boarded).toBe(17)
       |                                   ^
     56|   })
     57| })

 Test Files  1 failed (1)
      Tests  1 failed | 3 passed (4)
   Start at  12:46:31
   Duration  271ms (transform 97ms, setup 0ms, import 138ms, tests 36ms, environment 0ms)`,
      ),
    ),
    agent(
      '12:47',
      'Every boat has its line now: departure, boat, seats sold, people aboard. A ticket counts for everybody who travels on it, because the gate scans tickets and not people.',
      'One of the four tests fails, and I left it red because the decision is yours. In *counts a rescanned ticket once* 17 people board. One of them goes back to the car for a coat, the gate scans the ticket again, and the report says 18.',
      'There are two places to fix it:',
      [
        '**In the report.** Count every seat once, however often its ticket was scanned. That is a small change to one query, and earlier evenings come out right too.',
        '**In `recordScans`.** Ignore a ticket that was scanned before. Then the list of scans no longer shows what happened at the gate, and that list is all you have when somebody says they were never let aboard.',
      ],
      'I would take the first.',
    ),
  ],

  manifests: [
    you('10:58', 'The recorded passenger lists in fixtures/manifests still have the old format. The new one keeps foot passengers and drivers apart, because a driver travels on the vehicle’s fare. Convert all of them.'),
    work(
      1290,
      read('fixtures/manifests/hethersay-wennick/2026-09-01-0610.json'),
      search('"passengers":', 1000),
      ran('node /tmp/convert.mjs fixtures/manifests', 0.9, '1000 files converted\n20 of them have more vehicles than passengers'),
      ran('git diff --shortstat', 0.4, ' 1000 files changed, 2000 insertions(+), 3000 deletions(-)'),
      ran(
        'pnpm vitest run',
        3.1,
        passed('ferrywell-manifests', '11:20:14', [FARES, 5, 11], [CROSSINGS, 3, 24], [HOLDS, 4, 25], [BOARDING, 3, 21], [CHECKOUT, 4, 30]),
      ),
    ),
    agent(
      '11:21',
      'All 1,000 lists are in the new format. `passengers` and `vehicles` became `count`, and `closed` became `closedAt`.',
      'The old lists do not say everything, so I had to assume two things:',
      [
        '**Every vehicle has one driver,** and everybody else came on foot. 20 lists have more vehicles than passengers. There `foot` is 0, and I would not use them as examples.',
        '**A list was closed when the boat left.** The time comes from the file name and is written as UTC. If the names show local time, the lists before 25 October are an hour off.',
      ],
      'The script was for one run and is not in the branch. The 19 tests pass, but none of them reads these files.',
    ),
  ],

  'season-tickets': [
    you('09:41', 'People with a season ticket still queue for a free ticket for every single crossing, because the gate only knows our codes. What would a real season ticket look like? Only options for now, do not change anything.'),
    work(232, read('migrations/2026-11-30_schema.sql'), read('src/server/tickets.ts'), read('src/server/boarding.ts'), search('season', 0)),
    agent(
      '09:46',
      'I see three ways. They differ in how much of the existing code has to learn about them.',
      [
        '**A free ticket for every crossing.** What the counter does today, only automatic. Nothing else changes. It takes a seat, also when the person stays at home.',
        '**A ticket without a crossing.** One row in `tickets` with an empty `crossing`. The code is found at once, but `manifest`, `cancel` and `notAboard` all read that column, and each of them needs a second case.',
        '**A card of its own.** A new table and one new question. Nothing that exists has to change.',
      ],
      'I would take the third. A season ticket is a right to travel and not a seat. It has a person, a route, and a first and a last day:',
      code(
        'sql',
        `
create table season_tickets (
  card text not null,
  route text not null,
  name text not null,
  valid_from text not null,
  valid_until text not null,
  primary key (card, route, valid_from)
);`,
      ),
      'The gate does not need a signal for it. A scanner stores whatever code it reads, so a card is a scan like any other. When the scan arrives, the server asks one more question:',
      code('ts', 'const sold =\n  findTicket(db, code) ?? findSeasonTicket(db, code, route, day)'),
      'Two limits to know about. A card holds no seat, so on a full boat somebody with a card can be left on the quay. And it is not on the passenger list, so nobody calls that name when the person is late.',
    ),
    you('09:52', 'The third. People already carry paper cards with a number, keep those numbers.'),
    work(305, edited('migrations/2026-12-17_season_tickets.sql', 11), read('src/server/crossings.ts')),
    agent(
      '09:58',
      'The table is in a migration. Its key is the number on the paper card, the route and the first day, so somebody who renews keeps the number.',
      'The two dates are days without a time. That leads to a question for you: the boat at 00:10 counts as the next day, so on the last evening of a season ticket the way home is not covered. Is that what you want?',
    ),
    you('10:24', 'No, the 00:10 belongs to the evening before. I will have that changed for the whole timetable. Go on with the lookup.'),
    work(388, edited('src/server/tickets.ts', 15), read('src/server/boarding.ts', '12 to 26'), read('src/web/main.tsx', '55 to 82')),
    notice('You stopped this turn. Changes made so far are still in the worktree.'),
  ],

  'return-vehicle': [
    you('Wed 16:33', 'Some people bring a van over and walk back without it. The round trip cannot do that, it doubles the way out. Let the way back be different.'),
    work(
      440,
      read('src/server/fares.ts', '27 to 42'),
      search('roundTrip', 3),
      edited('src/server/fares.ts', 6, 3),
      edited(FARES, 5),
      ran(
        'pnpm vitest run',
        3.1,
        passed('ferrywell-return-vehicle', '16:40:22', [FARES, 6, 12], [CROSSINGS, 3, 25], [HOLDS, 4, 27], [BOARDING, 3, 22], [CHECKOUT, 4, 31]),
      ),
    ),
    agent(
      'Wed 16:41',
      '`roundTrip` takes two parties now, one for each way. Without the second one it does what it did before. A van of 5.40 m there and a walk back costs 47.16.',
      'Nothing calls it with two parties yet. The payment form has one vehicle for the whole order, and how it should ask for a second one is a decision about the page. The 20 tests pass.',
    ),
  ],

  'printer-margins': [
    you('Tue 15:30', 'The printer at the counter in Varnsey cuts off the last line of the pass. It needs about a centimeter at the bottom that it cannot print on.'),
    work(71, read('src/web/style.css', '58 to 75'), edited('src/web/style.css', 1, 1)),
    agent(
      'Tue 15:32',
      'The pass keeps 12 mm free at the bottom now, instead of 4 mm. That leaves 144 of 160 mm for the pass.',
      'I cannot print from here, and the number comes from your description and not from a data sheet. Please try it once on that printer.',
    ),
    you('Tue 15:46', 'Printed one. The last line is there.'),
    agent('Tue 15:48', 'Then 12 mm stays. It applies to every printer, so the others get 8 mm more white at the bottom.'),
  ],

  'lost-ticket': [
    you('Mon 16:08', 'People stand at the counter without their code because our mail is gone. Let the counter find a ticket by email address.'),
    work(
      655,
      read('src/server/tickets.ts'),
      read('src/server/main.ts', '23 to 50'),
      edited('src/server/tickets.ts', 12),
      edited('src/server/main.ts', 3, 1),
      types(2.2),
    ),
    agent(
      'Mon 16:20',
      '`POST /api/lost-tickets` returns every ticket for an address, the next departure first. Boats that have left and canceled tickets are not in the list, and capital letters do not matter.',
      'One thing before this goes live: the server cannot tell the counter from a visitor yet. Anyone who knows an address could read the ticket, and the code is all it takes to go aboard. The passenger list has the same gap today, so I would close both together.',
      'It has no test yet. So far only the types are checked.',
    ),
  ],

  'seed-photos': [
    you('Sun 17:18', 'I photograph the seed packets anyway. Let me add a photo to a line in the journal. The file has to stay readable without this program.'),
    work(
      640,
      read('src/journal.ts'),
      read('src/page.ts'),
      edited('src/journal.ts', 6, 2),
      edited('src/page.ts', 4, 2),
      ran('pnpm vitest run', 0.9, passed('potting-shed-seed-photos', '17:28:41', ['src/frost.test.ts', 2, 3])),
    ),
    agent(
      'Sun 17:30',
      'A photo is a file name in square brackets at the end of a line:',
      code('', '2026-12-13  shed  celeriac, good until 2029  [celeriac.jpg]'),
      'The files go into `journal/photos`. The page shows the picture under the text. Lines without a photo are read as before.',
      'The page takes the pictures as they are. A photo from a phone has 3 to 5 MB, so a full year will be slow on the phone in the greenhouse. Smaller copies would be the next step.',
    ),
  ],

  'group-discounts': [
    you('10 Dec, 11:05', 'Schools and clubs ask for a group price. Ten people or more on foot, fifteen percent off.'),
    work(
      380,
      read('src/server/fares.ts', '16 to 42'),
      edited('src/server/fares.ts', 4, 1),
      edited(FARES, 5),
      ran('pnpm vitest run fares', 1.1, passed('ferrywell-group-discounts', '11:11:18', [FARES, 6, 12])),
    ),
    agent(
      '10 Dec, 11:12',
      'Ten people or more on foot pay fifteen percent less. Children count too, so a teacher with nine pupils is a group. A group with a vehicle pays the full price.',
      'Somebody at the counter will ask about this one: ten adults pay 71.40, and nine pay 75.60.',
    ),
  ],

  'bed-spacing': [
    you('5 Dec, 16:02', 'Leeks at 15 cm: the program says that 256 fit into the north bed. I got more into it this year, because I shift every second row. Can it count that way?'),
    work(
      430,
      read('src/beds.ts'),
      edited('src/beds.ts', 10, 2),
      ran(
        `node -e "import('./src/beds.ts').then(({ BEDS, plantsIn }) => BEDS.forEach((bed) => console.log(bed.name, plantsIn(bed, 15))))"`,
        0.1,
        'north bed 284\nsouth bed 284\ngreenhouse 120',
      ),
    ),
    agent(
      '5 Dec, 16:10',
      'It counts both patterns now and takes the better one. At 15 cm the north bed holds 284 leeks instead of 256.',
      'Shifted rows do not always win. In the greenhouse the plain grid is better, 120 plants against 117. The bed is 90 cm wide, no extra row fits, and every second row is one plant shorter.',
    ),
  ],

  'watering-export': [
    you('29 Nov, 18:15', 'Can I get the whole watering history as a CSV file? I want to compare July with last year.'),
    work(260, read('src/watering.ts'), read('src/journal.ts'), edited('src/watering.ts', 6)),
    agent(
      '29 Nov, 18:20',
      '`toCsv` writes one row for each watering, oldest first: day, bed, liters.',
      'Only lines with a number count, such as `watered 6 l`. A line that only says *watered* is missing, because there is nothing to add up. There is no command for it yet. Say so if you want this more than once.',
    ),
  ],

  'first-bloom': [
    you('25 Nov, 20:40', 'The camera on attic has taken a picture of the south bed every hour since 1 January. Find the day each plant first flowers and put it into the journal.'),
    work(
      95,
      ran('ls ~/camera | wc -l', 0.1, '    7893'),
      ran('ls ~/camera/*-12.jpg | wc -l', 0.1, '     329'),
      read('src/journal.ts'),
    ),
    agent(
      '25 Nov, 20:43',
      'There are 7,893 pictures. Most of them show a dark garden, so I use the one from noon: 329, one for each day.',
      'I will lay them out in sheets of seven and look for the week in which something changes. Only then I look at single days. That keeps it under two hours.',
    ),
    work(1860, ran('magick montage ~/camera/2026-02-*-12.jpg -tile 7x -geometry 320x+4+4 /tmp/february.jpg', 41, '')),
    notice('The computer attic has not answered since 25 November, 21:15. What happened there after that is not known.'),
  ],
}

// What Claude Code has printed

const asked = (text: string): TerminalLine => ({ you: text })
const said = (...paragraphs: string[]): TerminalLine => ({ say: paragraphs.join('\n\n') })
const tool = (name: string, target: string, ...result: string[]): TerminalLine => ({ tool: name, target, result })

export const terminals: Record<string, TerminalLine[]> = {
  midnight: [
    asked('The last boat back from Hethersay leaves at 00:10 on Friday and Saturday nights. The timetable shows it on the next day, so on Friday evening nobody finds it. It belongs to the day before.'),
    tool('Read', 'src/server/crossings.ts', '77 lines'),
    tool('Search', 'timetable(', 'src/server/crossings.ts:35', 'src/server/crossings.test.ts:12', 'src/server/main.ts:26'),
    tool('Read', 'src/server/crossings.test.ts', '33 lines'),
    said('A day starts at 00:00 and ends 24 hours later. For the program the 00:10 is the first boat of Saturday, for everybody else it is the last boat of Friday. Before I move that border I want to know which boats are near it.'),
    tool(
      'Bash',
      `sqlite3 ${DB} "select time(departs_at / 1000, 'unixepoch'), count(*) from crossings group by 1 order by 1 limit 3"`,
      '00:10:00|36',
      '05:20:00|108',
      '06:30:00|126',
    ),
    said('Nothing leaves between 00:10 and 05:20. If a timetable day runs from four to four, the 00:10 moves to the evening before, and every other boat stays where it is.'),
    tool(
      'Update',
      'src/server/crossings.ts',
      'Added 11 lines, removed 4 lines',
      `37 + const DAY_STARTS = '04:00'`,
      `36 -   const start = moment(day, '00:00', zoneOf(db, harbor))`,
      `37 -   const end = start + 24 * HOUR`,
      `41 +   const zone = zoneOf(db, harbor)`,
      `42 +   const tomorrow = Temporal.PlainDate.from(day).add({ days: 1 }).toString()`,
      `43 +   const start = moment(day, DAY_STARTS, zone)`,
      `44 +   const end = moment(tomorrow, DAY_STARTS, zone)`,
    ),
    said('This also repairs a mistake that nobody has reported. The old end of a day was its start plus 24 hours. On 25 October the clocks went back and that Sunday had 25 hours, so its boat at 23:20 was missing from the list. Both ends are clock times now.'),
    tool(
      'Update',
      'src/server/crossings.test.ts',
      'Added 23 lines',
      `16 +   it('keeps the 00:10 boat on the day before', () => {`,
      `24 +   it('starts the next day at four', () => {`,
      `32 +   it('has the 23:20 boat on the day the clocks go back', () => {`,
    ),
    tool('Bash', 'pnpm types', '$ tsc --noEmit'),
    asked('It is five past twelve and somebody is standing on the quay. What does the page show them?'),
    tool('Read', 'src/web/timetable.tsx', '67 lines'),
    said('The wrong evening. The page opens on the date of the server’s clock, and at five past twelve that is Saturday. The 00:10 is on Friday’s list now, so they do not see the boat in front of them. Before my change they did.'),
    asked('Then the page has to open on the timetable day too. In this branch, after the tests.'),
    said('Yes. I would let the server say which timetable day it is. Then the four o’clock stays in one place, and the page does not work out a time itself.'),
    tool(
      'Bash',
      'git diff --stat',
      ' src/server/crossings.test.ts | 23 +++++++++++++++++++++++',
      ' src/server/crossings.ts      | 15 +++++++++++----',
      ' 2 files changed, 34 insertions(+), 4 deletions(-)',
    ),
    said('First the tests for the part that is finished. Three are new: the 00:10 on the evening before, a boat at four o’clock on its own day, and the 23:20 on the day the clocks went back.'),
  ],

  // A task of the plan "Seat holds". The session itself is in bulk.ts.
  countdown: [
    asked('Show the time left on the seat map. Count down to the time the server gave. When it reaches zero, ask the server and do not assume.'),
    tool('Read', 'src/web/seat-map.tsx', '83 lines'),
    tool('Read', 'src/web/countdown.ts', '19 lines'),
    said('The countdown counts its own ticks. A laptop that sleeps for five minutes shows five minutes too many. I will compare endsAt with the server’s clock on every tick instead.'),
    tool(
      'Update',
      'src/web/use-countdown.ts',
      'Renamed from countdown.ts, added 6 lines, removed 5 lines',
      `7 +   const [left, setLeft] = useState(end - serverNow())`,
      ` 9 -     const timer = setInterval(() => setLeft((left) => left - SECOND), SECOND)`,
      `10 +     const timer = setInterval(() => setLeft(end - serverNow()), SECOND)`,
    ),
    tool(
      'Update',
      'src/web/seat-map.tsx',
      'Added 4 lines, removed 4 lines',
      `76 -   const left = useCountdown(10 * MINUTE, () => releaseHold(hold.id).then(onEnd))`,
      `75 +   // The server ends the hold. At zero the page only asks which seats are free now.`,
      `76 +   const left = useCountdown(hold.endsAt, onEnd)`,
    ),
    tool(
      'Update',
      'src/server/checkout.ts',
      'Added 1 line, removed 2 lines',
      `66 +   if (!hold || remaining(db, id) === 0) throw new Refused('hold_ended')`,
    ),
    tool('Bash', 'pnpm legend', 'Navigating to http://localhost:8080/#legend', 'Capturing screenshot into public/seat-legend.png'),
    tool('Bash', 'pnpm vitest run holds checkout', ' Test Files  2 passed (2)', '      Tests  11 passed (11)'),
    said(
      'The seat map counts down to the time the server gave. A laptop that was asleep shows the right time as soon as it wakes up. At zero the page only asks which seats are free now.',
      'Three things you did not ask for. The file is called use-countdown.ts, because the README wants that for a hook. The legend says that held seats may come back, and the picture for the mail is new. And the check for an ended hold moved from pay to openHold in checkout.ts, because the payment form still showed a price for seats that were gone.',
    ),
  ],

  'scanner-sync': [
    asked('The scanner under the ramp in Hethersay has no signal. Eleven scans from the 09:30 never arrived yesterday, but the scanner said that everything was sent. Where are they?'),
    tool('Read', 'src/web/scan-queue.ts', '30 lines'),
    said('They are gone, and our code did it. flush sends the list, waits for the answer and then writes an empty list. Whatever was scanned during that wait is thrown away with the rest.'),
    tool(
      'Update',
      'src/web/scan-queue.ts',
      'Added 17 lines, removed 5 lines',
      `26 -       await send(scans)`,
      `27 -       write([])`,
      `33 +           const batch = read().slice(0, BATCH)`,
      `34 +           await send(batch)`,
      `35 +           write(read().slice(batch.length))`,
    ),
    said('Now only what was sent is taken off the front. There is a second hole on the way back: when our answer gets lost, the scanner sends the same scans again, and the server stores them twice.'),
    tool(
      'Update',
      'src/server/boarding.ts',
      'Added 6 lines, removed 3 lines',
      `16 -       db.run('insert into scans values (?, ?, ?, ?)', randomUUID(), ticket, gate, at)`,
      `16 +   const insert = 'insert or ignore into scans values (?, ?, ?, ?)'`,
      '19 +       db.run(insert, `${gate} ${at} ${ticket}`, ticket, gate, at)',
    ),
    tool('Write', 'src/web/scan-queue.test.ts', '51 lines'),
    tool('Bash', 'pnpm vitest run', ' Test Files  6 passed (6)', '      Tests  23 passed (23)'),
    said(
      'Scans no longer disappear while others are being sent. The queue sends fifty at a time, keeps new ones at the end and never runs twice at once. The server knows a scan by its gate, its time and its ticket, and stores it once.',
      'Two things remain. The eleven from yesterday cannot be brought back. And I tested with a queue in memory, not with the scanner under the ramp.',
    ),
  ],

  'frost-alerts': [
    asked('I got a frost alert on nine evenings in a row. After the second one I stopped reading them. One for each cold spell is enough.'),
    tool('Read', 'src/frost.ts', '16 lines'),
    tool('Read', 'src/evening.ts', '17 lines'),
    said('The alert looks at tonight and knows nothing about yesterday. I will remember how cold it was at the last alert, for as long as it stays cold.'),
    tool(
      'Update',
      'src/frost.ts',
      'Added 12 lines, removed 3 lines',
      `20 + export function frostAlert(nights: Night[], warned?: number): string | undefined {`,
      `14 -   if (!tonight || tonight.low > ICE) return undefined`,
      `22 +   if (!tonight || !isCold(tonight)) return undefined`,
      `23 +   if (warned !== undefined && tonight.low > warned - COLDER) return undefined`,
    ),
    tool('Update', 'src/evening.ts', 'Added 14 lines, removed 3 lines'),
    tool('Update', 'src/frost.test.ts', 'Added 9 lines'),
    tool('Bash', 'pnpm vitest run frost', ' ✓ src/frost.test.ts (4 tests) 4ms', '      Tests  4 passed (4)'),
    said(
      'You get one alert for each cold spell, and another one only when it turns four degrees colder. A mild evening ends the spell. With the temperatures of your last nine evenings there would have been two: 1 °C on 8 December and -3 °C on 13 December.',
      'The last temperature is in out/cold-spell. If you delete that file, the next cold evening speaks up again.',
    ),
  ],

  'duplicate-bookings': [
    asked('Yesterday evening a card was charged twice for one ticket. Same person, same seats, nine seconds apart. Can our page do that?'),
    tool('Read', 'src/web/pay-form.tsx', '98 lines'),
    tool('Search', 'buyTicket', 'src/web/api.ts:40', 'src/web/pay-form.tsx:5', 'src/web/pay-form.tsx:41'),
    said('Yes, with two clicks. The button stays active while the bank is asked, and a bank can take ten seconds. Every click sends the whole order again.'),
    tool(
      'Update',
      'src/web/pay-form.tsx',
      'Added 8 lines, removed 2 lines',
      `38 +     if (paying) return`,
      `39 +     setPaying(true)`,
      `85 -       <button>Pay {price === undefined ? '' : money(price)}</button>`,
      `89 +       <button disabled={paying}>`,
      `90 +         {paying ? 'Asking your bank' : 'Pay'} {price === undefined ? '' : money(price)}`,
    ),
    tool('Bash', 'pnpm types', '$ tsc --noEmit'),
    said('The types are right. Now I start the server with a card company that needs ten seconds, and click twice.'),
    tool('Bash', 'CARD_COMPANY=http://localhost:8099 node src/server/main.ts', 'http://localhost:8080'),
  ],

  'port-cache': [
    asked('The printed timetables for next year are in. Bring the schedule cache up to date.'),
    tool('Read', 'src/server/schedule-cache.generated.ts', '9,999 lines'),
    said('The first line says that this file is generated and must not be edited by hand. The generator is not in this repository. Where do I find it?'),
    asked('In ~/code/printed-timetables, next to the scanned pages. Run it from there.'),
    tool('Bash', 'node ~/code/printed-timetables/cache.mjs src/server/schedule-cache.generated.ts', '9,996 crossings written'),
    tool(
      'Bash',
      'git diff --stat',
      ' src/server/schedule-cache.generated.ts | 105 +++++++++++++------------',
      ' 1 file changed, 54 insertions(+), 51 deletions(-)',
    ),
    said(
      'The cache has 9,996 crossings now, three more than before.',
      '- 42 take ten minutes longer.\n- 12 are new, with the numbers 20000 to 20011.\n- 9 are gone, 3100 to 3108.',
      'The nine stand next to each other in the old list, as if a strip of a scanned page had not been read. Please compare them with the paper before you merge this.',
    ),
  ],

  'boarding-pass': [
    asked('Somebody at the counter in Varnsey typed FW-8K2M instead of FW-BK2M. Make the code on the pass easier to read. It is thermal paper, 80 mm wide.'),
    tool('Read', 'src/web/style.css', '75 lines'),
    tool('Read', 'src/web/boarding-pass.tsx', '37 lines'),
    tool(
      'Update',
      'src/web/style.css',
      'Added 3 lines, removed 1 line',
      `73 -   font-size: 22pt;`,
      `73 +   font-size: 26pt; /* below this, 8 and B look the same on thermal paper */`,
      `74 +   font-weight: 500;`,
      `75 +   letter-spacing: 0.12em;`,
    ),
    said(
      'The code is 26 pt now, one step heavier, with a little room between the letters. It is about 46 mm wide and has 72 mm.',
      'The surer way would be to leave 8 out of new codes, as we already do with 0, O, 1, I and L. That is one character in tickets.ts. You asked about the type, so I did not touch it.',
    ),
  ],

  capacity: [
    asked('People pick a boat, open the seat map and only then see that their group does not fit. Say it in the timetable when a boat gets full.'),
    tool('Read', 'src/web/timetable.tsx', '67 lines'),
    said('The timetable already knows how many seats are free on every boat. This needs nothing from the server.'),
    tool(
      'Update',
      'src/web/timetable.tsx',
      'Added 7 lines',
      `35 +               <td>{room(boat)}</td>`,
      `57 +   if (free === 0 || free > 12) return ''`,
      `58 +   return free === 1 ? 'one seat left' : \`\${free} seats left\``,
    ),
    tool('Bash', 'pnpm vitest run', ' Test Files  5 passed (5)', '      Tests  19 passed (19)'),
    said(
      'From twelve seats down the timetable says how many are left. A number on every boat would only be noise. Twelve is my guess for a large group, and it is one number in timetable.tsx.',
      'Held seats count as free here, so a full boat can still say that a few are left.',
    ),
  ],

  'planting-calendar': [
    asked('The calendar tells me when to sow. It should also tell me when to plant out.'),
    tool('Read', 'src/calendar.ts', '40 lines'),
    said('Sowing counts back from the last frost on 12 May. Planting out can count forward from the same day, so there is still only one date to change.'),
    tool(
      'Update',
      'src/calendar.ts',
      'Added 19 lines, removed 8 lines',
      `15 + const PLANTING_OUT: Record<string, number> = {`,
      `16 +   lettuce: 0,`,
      `17 +   leek: 1,`,
      `18 +   celeriac: 1,`,
      `19 +   tomato: 2,`,
      `20 +   cucumber: 3,`,
    ),
    tool(
      'Bash',
      `node -e "import('./src/calendar.ts').then(({ gardenJobs }) => gardenJobs(2027).forEach((job) => console.log(job.day, job.text)))" | tail -5`,
      '2027-05-12 Plant out lettuce',
      '2027-05-19 Plant out leek',
      '2027-05-19 Plant out celeriac',
      '2027-05-26 Plant out tomato',
      '2027-06-02 Plant out cucumber',
    ),
    said('Five plants have a second date now. Chili has none because it stays in the greenhouse, and runner bean has none because it is sown where it grows. The weeks are my guess for a garden in a hollow. They are in one list at the top of calendar.ts.'),
  ],

  'harbor-labels': [
    asked('On the harbor map the names of Hethersay and Varnsey run into each other.'),
    tool('Read', 'src/web/timetable.tsx', '67 lines'),
    said('The two points are 22 units apart, and both names start on the right. Every harbor gets the side where its name has room.'),
    tool(
      'Update',
      'src/web/timetable.tsx',
      'Added 7 lines, removed 7 lines',
      `9 -   { id: 'hethersay', name: 'Hethersay', x: 128, y: 84 },`,
      `9 +   { id: 'hethersay', name: 'Hethersay', x: 128, y: 84, side: -1 },`,
      `60 +           <text x={x + 9 * side} y={y + 4} textAnchor={side > 0 ? 'start' : 'end'}>`,
    ),
    said('Hethersay and Tolsand have their name on the left now, Wennick and Varnsey on the right. The map scales as a whole, so this holds on a phone too.'),
  ],

  mulch: [
    asked('I forgot to mulch again. Put it into the calendar, every year on 20 November.'),
    tool('Read', 'src/calendar.ts', '40 lines'),
    tool(
      'Update',
      'src/calendar.ts',
      'Added 6 lines, removed 1 line',
      `18 + const MULCHING = '11-20'`,
      `39 +   if (day.endsWith(MULCHING)) jobs.push({ day, text: 'Mulch the south bed' })`,
    ),
    tool(
      'Bash',
      `node -e "import('./src/calendar.ts').then(({ jobsFor }) => console.log(jobsFor('2027-11-20')))"`,
      `[ { day: '2027-11-20', text: 'Mulch the south bed' } ]`,
    ),
    said('From next year on you get a notification on 20 November. The other dates count from the last frost. This one does not, so it has a line of its own. This year’s day has passed, and there will be no reminder for it.'),
  ],
}
