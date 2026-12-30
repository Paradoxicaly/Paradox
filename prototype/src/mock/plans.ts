import type { Criterion, Opinion, Plan, Step, Task } from '../model'

export const plans: Plan[] = [
  {
    id: 'seat-holds',
    title: 'Seat holds',
    project: 'ferrywell',
    state: 'progress',
    goal: 'A held seat frees itself after ten minutes, and nobody can pay for a seat that is gone. It has to work when the page is closed, asleep or open twice.',
    tasks: [
      { id: 't1', title: 'End a hold on the server', agent: 'codex', session: 'expired-seats', done: true, detail: 'The server stores when a hold ends and frees the seat. The page no longer decides anything.' },
      { id: 't2', title: 'Show the time left on the seat map', agent: 'claude', session: 'countdown', done: true, detail: 'Count down to the time the server gave. When it reaches zero, ask the server and do not assume.' },
      { id: 't3', title: 'Two tabs, one seat', agent: 'codex', done: false, detail: 'Both tabs hold the same seat. Whoever pays first gets it. The other one reads why it is gone and what to do next.' },
      { id: 't4', title: 'Tell operators what changed', agent: 'claude', done: false, detail: 'Half a page for the people at the ticket window: how long a hold lasts, and what to say when it has run out.' },
    ],
    criteria: [
      { id: 'c1', text: 'A hold ends after ten minutes', check: 'Seat holds', session: 'expired-seats', proof: 'applies', at: '14:02' },
      { id: 'c2', text: 'Paying late is refused', check: 'Payment after expiry', proof: 'stale', at: '13:20', cause: 'The check passed at 13:20. Then task 2 changed checkout.ts.', covers: { session: 'expired-seats', path: 'src/server/checkout.ts' } },
      { id: 'c3', text: 'Two tabs cannot both pay', check: 'Two tabs, one payment', proof: 'none', covers: { session: 'expired-seats', path: 'src/server/checkout.ts' } },
      { id: 'c4', text: 'An operator can explain it in one sentence', proof: 'none' },
    ],
    uses: ['seat-holds', 'refund-rules'],
  },
  {
    id: 'winter-timetable',
    title: 'Winter timetable',
    project: 'ferrywell',
    state: 'draft',
    goal: 'Operators can publish a thinner winter timetable without losing a crossing by accident.',
    tasks: [
      { id: 't1', title: 'Give a timetable a first and a last day', agent: 'codex', done: false, detail: 'Today there is one timetable and it is always valid.' },
      { id: 't2', title: 'Preview a week before publishing it', agent: 'claude', done: false, detail: 'Show what disappears compared with the current week, and which bookings that touches.' },
      { id: 't3', title: 'Refuse to drop a crossing that has bookings', agent: 'codex', done: false },
    ],
    criteria: [
      { id: 'c1', text: 'Every island keeps a way back on the same day', check: 'Return on the same day', proof: 'none' },
      { id: 'c2', text: 'No booked crossing disappears without a decision', check: 'Booked crossings', proof: 'none' },
      { id: 'c3', text: 'The change of timetable at midnight is right', check: 'Crossings', proof: 'none' },
    ],
    question: {
      text: 'Do holiday crossings replace the weekday timetable, or come on top of it?',
      why: 'The importer reads both kinds of file, and the old code adds them up. That would sail twice on New Year’s Day.',
      options: ['They replace it', 'They come on top', 'The operator decides for each day'],
    },
    uses: ['winter-timetable', 'time-zones'],
  },
  {
    id: 'fare-import',
    title: 'Fare table import',
    project: 'ferrywell',
    state: 'done',
    goal: 'Operators bring their fares in from a spreadsheet and see every rejected row before anything is saved.',
    tasks: [
      { id: 't1', title: 'Read the spreadsheet', agent: 'claude', done: true },
      { id: 't2', title: 'Show rejected rows with a reason', agent: 'codex', done: true },
      { id: 't3', title: 'Save all or nothing', agent: 'codex', done: true },
    ],
    criteria: [
      { id: 'c1', text: 'A broken row never reaches the fare table', check: 'Fare import', proof: 'applies', at: 'Tuesday, 16:30' },
      { id: 'c2', text: 'Every rejected row says why', check: 'Fare import', proof: 'applies', at: 'Tuesday, 16:30' },
    ],
    uses: ['vehicle-fares'],
  },
]

/** What the planner reads and writes when you hand it a goal. It never changes a file. */
export const draftSteps: Step[] = [
  { do: 'read', path: 'docs/refunds.md' },
  { do: 'read', path: 'src/server/holds.ts' },
  { do: 'search', query: 'HOLD_', hits: 2 },
  { do: 'read', path: 'src/server/checkout.ts' },
  { do: 'read', path: 'src/web/seat-map.tsx' },
]

export const draftQuestion: NonNullable<Plan['question']> = {
  text: 'How often may staff extend the same hold?',
  why: 'One extension needs no new screen. Repeated ones could block a seat all day, so they would need a limit and a list.',
  options: ['Once, by ten minutes', 'As often as needed', 'Only a manager may'],
}

export function draftFor(answer: number): { tasks: Task[]; criteria: Criterion[] } {
  const limit = ['once', 'again and again, up to an hour in total', 'only after a manager confirms'][answer]
  return {
    tasks: [
      { id: 't1', title: `Extend a hold ${limit}`, agent: 'codex', done: false, detail: 'The server moves the end of the hold and records who did it. The rule lives beside HOLD_TIME in holds.ts.' },
      { id: 't2', title: 'A button at the ticket window', agent: 'claude', done: false, detail: 'Shows the new end time. Says why, when it is not possible.' },
      ...(answer === 1 ? [{ id: 't3', title: 'List seats that are held for long', agent: 'codex' as const, done: false, detail: 'So that nobody blocks half a boat without noticing.' }] : []),
      { id: 't4', title: 'Add the rule to the note for operators', agent: 'claude', done: false },
    ],
    criteria: [
      { id: 'c1', text: answer === 0 ? 'A second extension is refused' : answer === 1 ? 'An hour is the longest a seat can be held' : 'Staff without the role cannot extend a hold', check: 'Hold extension', proof: 'none' },
      { id: 'c2', text: 'The seat map shows the new time without a reload', check: 'Seat map', proof: 'none' },
      { id: 'c3', text: 'An extended hold still ends by itself', check: 'Seat holds', proof: 'none' },
    ],
  }
}

const opinions: Record<string, Opinion> = {
  'seat-holds c2': { model: 'Codex', verdict: 'Met', reason: 'pay() asks remaining() before it charges, and refuses when the hold is over. The page cannot get around that.', looked: 'checkout.ts, holds.ts and holds.test.ts' },
  'seat-holds c3': { model: 'Codex', verdict: 'Not met', reason: 'Both tabs share one hold. The second payment is refused only after the first one has finished. If both arrive at the same moment, nothing decides who was first.', looked: 'checkout.ts and holds.ts' },
  'seat-holds c4': { model: 'Codex', verdict: 'Cannot tell', reason: 'There is no text for operators yet. Task 4 would write it.', looked: 'docs/ and the shared notes' },
}

export const opinionOn = (plan: string, criterion: string): Opinion =>
  opinions[plan + ' ' + criterion] ?? { model: 'Codex', verdict: 'Cannot tell', reason: 'No task has started, so there is nothing to look at yet.', looked: 'the plan' }
