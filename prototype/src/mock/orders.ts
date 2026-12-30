// Orders the orchestrator can really carry out in the example. The agents are
// scripts, but their edits land in the example files like all others.

import type { AgentId, Attached, Todo, Tree } from '../model'
import type { CliBeat } from '../client/scripts'
import type { Beat } from '../client/turns'

export interface JobPlan {
  id: string
  title: string
  agent: AgentId
  after: string[]
  asks?: boolean
  brief: string
  /** `answer` is what you chose, if the order had a question. */
  codex?: (answer?: number, files?: Attached[], order?: Wish) => Beat[]
  claude?: (answer?: number, files?: Attached[], order?: Wish) => CliBeat[]
}

/** What you said, and the files as they are. */
export interface Wish { goal: string; tree: Tree }

export interface OrderPlan {
  project: string
  match: RegExp
  /** Only for a part you pointed at. The same script may run again for another part. */
  fits?: (files: Attached[], wish: Wish) => boolean
  jobs: JobPlan[]
  question?: { text: string; why: string; options: string[] }
  /** Your own files have this already, so nobody has to do it again. */
  there?: (files: Tree) => boolean | undefined
  /** The question comes up only when this job has finished. */
  asksAfter?: string
  todo?: Omit<Todo, 'project'>
  result: string
}

export const todos: Todo[] = [
  { id: 'paper', project: 'ferrywell', title: 'Print one boarding pass and measure the bottom margin', why: 'It should be 12 mm. An agent can check the numbers in the file, but not the paper.' },
]

/** The newest things on the desk, which is what people mostly want to hand over. */
export const latest: (Attached & { ago: number })[] = [
  { name: 'Screenshot 13.58.png', path: '~/Desktop/Screenshot 2026-12-17 at 13.58.12.png', kind: 'image', ago: 6 },
  { name: 'new-date-sketch.png', path: '~/Desktop/new-date-sketch.png', kind: 'image', ago: 41 },
  { name: 'harbor-office-email.pdf', path: '~/Downloads/harbor-office-email.pdf', kind: 'file', ago: 190 },
  { name: 'harvest-2026.csv', path: '~/Downloads/harvest-2026.csv', kind: 'file', ago: 1500 },
  { name: 'price-list-2027.xlsx', path: '~/Downloads/price-list-2027.xlsx', kind: 'file', ago: 2980 },
]

const MAIN = 'src/server/main.ts'
const API = 'src/web/api.ts'
const TICKETS = 'src/server/tickets.ts'
const CHANGES = 'src/server/changes.ts'

const costs = [
  { rule: 'Only the difference in price is paid or given back.', code: 'return quoted - paid' },
  { rule: 'The first change costs nothing. After that, the difference in price is paid.', code: 'return changedBefore ? quoted - paid : 0' },
  { rule: 'Every change costs 3.00 and the difference in price.', code: 'return quoted - paid + 300' },
]

const changesFile = (answer: number) => `import { Refused } from './checkout.ts'
import { findCrossing } from './crossings.ts'
import type { Db } from './db.ts'
import { takenSeats } from './holds.ts'
import { findTicket } from './tickets.ts'

/** ${costs[answer].rule} */
export function costOfChange(paid: number, quoted: number, changedBefore: boolean): number {
  ${costs[answer].code}
}

/** Moves a ticket to another crossing. All of its seats move, or none. */
export function changeDate(db: Db, code: string, crossing: string): void {
  const ticket = findTicket(db, code)
  if (!ticket || ticket.canceledAt !== null) throw new Refused('no_ticket')
  if (!findCrossing(db, crossing)) throw new Refused('no_crossing')
  db.transaction(() => {
    const taken = takenSeats(db, crossing)
    if (ticket.seats.some((seat) => seat in taken)) throw new Refused('seat_taken')
    db.run('update sold_seats set crossing = ? where ticket = ?', crossing, code)
    db.run('update tickets set crossing = ?, changed_at = ? where code = ?', crossing, db.now(), code)
  })
}
`

const changeTest = `import { describe, expect, it } from 'vitest'
import { changeDate } from './changes.ts'
import { testDb } from './testing.ts'

describe('changing the date', () => {
  it('refuses a ticket that does not exist', () => {
    const { db } = testDb()
    expect(() => changeDate(db, 'FW-0000', 'heron-1130')).toThrow('no_ticket')
  })
})
`

const changePage = `import { useEffect, useState } from 'react'
import type { Crossing } from '../server/crossings.ts'
import { changeDate, loadTimetable } from './api.ts'

/** Lets somebody with a paid ticket pick a crossing on another day. */
export function ChangeDate({ code, harbor }: { code: string; harbor: string }) {
  const [day, setDay] = useState('')
  const [boats, setBoats] = useState<Crossing[]>([])
  const [done, setDone] = useState(false)
  useEffect(() => {
    if (day) loadTimetable(harbor, day).then(setBoats)
  }, [harbor, day])
  if (done) return <p role="status">Your ticket is valid for the new crossing.</p>
  return (
    <section>
      <label>
        New date <input type="date" value={day} onChange={(event) => setDay(event.target.value)} />
      </label>
      {boats.map((boat) => (
        <button key={boat.id} onClick={() => changeDate(code, boat.id).then(() => setDone(true))}>
          {boat.id}
        </button>
      ))}
    </section>
  )
}
`

const harvestFile = `import type { Entry } from './journal.ts'

const LINE = /^harvested (.+?) (\\d+(?:\\.\\d+)?) (g|kg)$/

/** Reads "harvested leek 1.2 kg". Every other line in the journal is not a harvest. */
export function harvestOf({ text }: Entry): { plant: string; kilos: number } | undefined {
  const [, plant, amount, unit] = LINE.exec(text) ?? []
  if (!plant) return undefined
  return { plant, kilos: unit === 'kg' ? Number(amount) : Number(amount) / 1000 }
}

/** Kilograms of each plant since a day. */
export function harvestSince(entries: Entry[], since: string): Record<string, number> {
  const sum: Record<string, number> = {}
  for (const entry of entries) {
    const found = entry.day >= since ? harvestOf(entry) : undefined
    if (found) sum[found.plant] = (sum[found.plant] ?? 0) + found.kilos
  }
  return sum
}
`

const harvestTest = `import { describe, expect, it } from 'vitest'
import { harvestSince } from './harvest.ts'

const entry = (day: string, text: string) => ({ day, bed: 'north bed', text })

describe('harvest', () => {
  it('adds grams and kilograms of one plant', () => {
    const entries = [entry('2026-11-02', 'harvested leek 1.5 kg'), entry('2026-11-09', 'harvested leek 500 g')]
    expect(harvestSince(entries, '2026-01-01')).toEqual({ leek: 2 })
  })
})
`

const connect = (ran: boolean): Beat[] => [
  ...(ran ? [{ step: { do: 'run', command: 'pnpm migrate', ok: true, seconds: 2, output: 'applied 2026-12-17_changed_at.sql' } } as const] : []),
  { step: { do: 'read', path: MAIN, lines: '30 to 58' }, ms: 1500 },
  { ms: 2400, edits: [
    [MAIN, "import { cardPayments, pay", "import { changeDate } from './changes.ts'\nimport { cardPayments, pay"],
    [MAIN, "  'DELETE /api/tickets/:code'", "  'POST /api/tickets/:code/crossing': ({ code }, body: { crossing: string }) => changeDate(db, code, body.crossing),\n  'DELETE /api/tickets/:code'"],
    [API, 'export const sendScans', "export const changeDate = (code: string, crossing: string) =>\n  call<null>('POST', `/tickets/${code}/crossing`, { crossing })\n\nexport const sendScans"],
  ] },
  { say: ran
    ? 'The page can now ask the server to move a ticket. I tried it with `FW-K7RM` on your development database and moved it back afterwards.'
    : 'The page can now ask the server to move a ticket. You refused the migration, so I have not tried it on your development database.' },
  { end: 'finished', summary: ran ? 'Connected the page and the server.' : 'Connected both sides. Not tried on the development database.' },
]

export const orders: OrderPlan[] = [
  {
    project: 'ferrywell',
    match: /\b(date|day|rebook\w*|reschedul\w*|move (a|their|the) ticket)\b/i,
    question: {
      text: 'What does changing the date cost?',
      why: 'Nothing in the project says it. The rule decides what people pay, so I am not guessing.',
      options: costs.map(c => c.rule),
    },
    todo: { id: 'phone', title: 'Try the new date page on your phone', why: 'The tests pass. Whether the buttons feel right under a thumb is for you to say.' },
    result: 'People can move a paid ticket to another day. Seats move together or not at all.',
    jobs: [
      {
        id: 'rules', title: 'Rules for a new date', agent: 'codex', after: [], asks: true,
        brief: 'Write the function that moves a paid ticket to another crossing, with the cost the owner chose. Seats move together or not at all.',
        codex: (answer = 0) => [
          { step: { do: 'read', path: 'docs/refunds.md' }, ms: 1300 },
          { step: { do: 'read', path: TICKETS }, ms: 1400 },
          { ms: 3200, edits: [[CHANGES, '', changesFile(answer)], ['migrations/2026-12-17_changed_at.sql', '', '-- When a ticket was moved to another day. Null for all that never were.\nalter table tickets add column changed_at integer;\n']] },
          { ms: 1900, edits: [[TICKETS, "?, ?, ?, null)'", "?, ?, ?, null, null)'"], ['src/server/changes.test.ts', '', changeTest]] },
          { test: 'pnpm vitest run changes', ms: 2400 },
          { say: `The rule is in \`changes.ts\`. ${costs[answer].rule}\n\nThe seats move inside one transaction, so a ticket can never be half on one boat and half on another.` },
          { end: 'finished', summary: 'Wrote the rule and its test.' },
        ],
      },
      {
        id: 'page', title: 'Page for picking a day', agent: 'claude', after: [],
        brief: 'Build the page where somebody with a paid ticket picks a crossing on another day. Use the timetable that exists.',
        claude: () => [
          { after: 1700, line: { tool: 'Read', target: 'src/web/timetable.tsx' } },
          { after: 2100, line: { tool: 'Read', target: 'src/web/boarding-pass.tsx' } },
          { after: 2600, line: { say: 'The timetable already loads the boats of a day. I will reuse that call instead of adding one.' } },
          { after: 5200, line: { tool: 'Write', target: 'src/web/change-date.tsx', result: ['+ export function ChangeDate({ code, harbor })'] }, edits: [['src/web/change-date.tsx', '', changePage]] },
          { after: 3000, line: { tool: 'Bash', target: 'pnpm types', result: ['No errors'] } },
          { after: 1400, line: { say: 'The page is ready. It needs a server call named changeDate, which is the next job.' } },
        ],
      },
      {
        id: 'connect', title: 'Connect page and server', agent: 'codex', after: ['rules', 'page'],
        brief: 'Add the server route and the call the page needs. Try it on the development database.',
        codex: () => [
          { step: { do: 'search', query: 'api/tickets', hits: 4 }, ms: 1200 },
          {
            ask: {
              id: 'date-migration', title: 'Run a migration on your development database', command: 'pnpm migrate', where: '~/code/ferrywell-connect-page-and-server',
              why: 'I want to try the page with a real ticket, and that needs the new column.',
              effect: 'Adds one empty column, changed_at, to the tickets in data/dev.db. The live database is not touched.',
            },
            yes: connect(true), no: connect(false),
          },
        ],
      },
      { id: 'final', title: 'Put it together and test', agent: 'codex', after: ['connect'], brief: 'Bring all parts into one copy and run every test.' },
    ],
  },
  {
    project: 'potting-shed',
    match: /\bharvest\w*\b/i,
    result: 'The page shows how much you harvested this year, plant by plant. It reads lines like “harvested leek 1.2 kg”.',
    jobs: [
      {
        id: 'read', title: 'Read harvests from the journal', agent: 'codex', after: [],
        brief: 'Find harvest lines in the journal and add them up for each plant.',
        codex: () => [
          { step: { do: 'read', path: 'src/journal.ts' }, ms: 1500 },
          { step: { do: 'read', path: 'src/watering.ts' }, ms: 1500 },
          { ms: 3600, edits: [['src/harvest.ts', '', harvestFile], ['src/harvest.test.ts', '', harvestTest]] },
          { test: 'pnpm vitest run harvest', ms: 2200 },
          { say: 'A harvest is a normal line in the journal, such as `harvested leek 1.2 kg`. Nothing else in the file changes, so old years stay readable.' },
          { end: 'finished', summary: 'Reads harvest lines and adds them up.' },
        ],
      },
      {
        id: 'page', title: 'Show it on the page', agent: 'claude', after: ['read'],
        brief: 'Show the harvest of this year above the journal, in the style of the water line.',
        claude: () => [
          { after: 1800, line: { tool: 'Read', target: 'src/page.ts' } },
          { after: 3400, line: { tool: 'Update', target: 'src/page.ts', result: ['+ <p>Harvest this year: …'] }, edits: [
            ['src/page.ts', "import { readJournal", "import { harvestSince } from './harvest.ts'\nimport { readJournal"],
            ['src/page.ts', "  const water = ", "  const harvest = Object.entries(harvestSince(entries, since.slice(0, 4) + '-01-01'))\n  const water = "],
            ['src/page.ts', "<table>\n", "<p>Harvest this year: ${harvest.map(([plant, kilos]) => `${escape(plant)} ${kilos.toFixed(1)} kg`).join(', ')}\n<table>\n"],
          ] },
          { after: 2200, line: { say: 'The harvest stands under the water line. The page still has no scripts, so the old phone can show it.' } },
        ],
      },
      { id: 'final', title: 'Put it together and test', agent: 'codex', after: ['page'], brief: 'Bring all parts into one copy and run every test.' },
    ],
  },
]
