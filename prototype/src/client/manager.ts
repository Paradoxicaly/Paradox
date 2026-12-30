import { draftFor, draftQuestion, opinionOn } from '../mock/plans'
import type { Criterion, Opinion, Plan, Task } from '../model'
import { data, onReset, patchPlan, patchSession, standing, treeOf, type Data } from '.'

export interface Work extends Task {
  paths?: string
  needs?: string[]
  sources?: number[]
  brief?: string
  revision?: { original: string; text: string }
}

export interface Requirement extends Criterion {
  task?: string
  find?: { path: string; text: string }
}

interface Source {
  kind: 'File' | 'Note' | 'Session'
  title: string
  excerpt: string
}

export interface WorkPlan extends Plan {
  tasks: Work[]
  criteria: Requirement[]
  sources?: Source[]
  advice?: string
  delegated?: boolean
  assumption?: string
  original?: string
}

// The existing plan has a payment rule that spans the whole branch.
export function preparePlan(plan: Plan): WorkPlan {
  if (plan.id === 'seat-holds') {
    const owners: Record<string, string> = { c1: 't1', c3: 't3', c4: 't4' }
    return { ...plan, criteria: plan.criteria.map(c => ({ ...c, task: owners[c.id] })) }
  }
  if (plan.id === 'winter-timetable') {
    const owners: Record<string, string> = { c1: 't2', c2: 't3', c3: 't1' }
    return { ...plan, criteria: plan.criteria.map(c => ({ ...c, task: owners[c.id], check: undefined })) }
  }
  return plan
}

const crossings = 'src/server/crossings.ts'
const tests = 'src/server/crossings.test.ts'
const holds = 'src/server/holds.ts'
const map = 'src/web/seat-map.tsx'
const routes = 'src/server/main.ts'
const seats = 'c.seats - (select count(*) from sold_seats where crossing = c.id) as free'
const waiting = (goal: string) => /wait[\s-]*(ing[\s-]*)?list|standby|full (boats?|crossings?|sailings?)|sold[ -]out/i.test(goal)
const extension = (goal: string) => /extend|extension|longer hold/i.test(goal)

const allocation = {
  text: 'When a seat opens, who gets the offer?',
  why: 'A private offer needs a timer. If you alert everyone at once, they have to race for a hold.',
  options: ['First in line', 'Everyone at once'],
}

export const choice = (plan: WorkPlan) => plan.question?.options[plan.question.answer ?? 0]
export const shortTitle = (goal: string) => goal.trim().split(/[.!?\n]/)[0].slice(0, 60) || 'New goal'
export const pathsOf = (task: Work) => task.paths?.split(',').map(s => s.trim()).filter(Boolean) ?? []

function sources(plan: WorkPlan) {
  const state = data.get()
  const tree = treeOf(plan)
  const found: Source[] = []
  function file(path: string, match: string) {
    const lines = tree[path]?.split('\n')
    if (!lines) return
    const i = Math.max(0, lines.findIndex(line => line.includes(match)))
    found.push({ kind: 'File', title: path, excerpt: 'Line ' + (i + 1) + '   ' + lines[i].trim() })
  }
  if (waiting(plan.goal)) {
    file(crossings, ') as free')
    file(tests, 'counts held seats')
    file(map, 'disabled={seat in taken')
    file(routes, 'GET /api/crossings/:id/seats')
  } else if (!extension(plan.goal)) {
    file('README.md', '# ')
    file('package.json', '"test"')
    return found
  }
  file(holds, 'const HOLD_TIME')
  const note = state.notes['seat-holds']
  if (note?.folder === 'Ferrywell' && plan.project === 'ferrywell') {
    const excerpt = note.body.replace(/^---\n[\s\S]*?\n---\n/, '').split('\n').find(line => line && !line.startsWith('#')) ?? ''
    found.push({ kind: 'Note', title: note.title, excerpt: excerpt.slice(0, 240) })
  }
  const session = state.sessions['expired-seats']
  const reports = state.items[session?.id]?.filter(i => i.kind === 'agent') ?? []
  const report = reports.find(i => /ten minutes|server.*clock/i.test(i.text)) ?? reports.at(-1)
  if (session?.project === plan.project && report) {
    found.push({ kind: 'Session', title: session.title, excerpt: 'Codex reported “' + report.text.split('\n')[0].slice(0, 200) + '”' })
  }
  return found
}

const timers = new Map<string, number>()

export function cancelDraft(id: string) {
  clearTimeout(timers.get(id))
  timers.delete(id)
  patchPlan(id, { drafting: false, sources: undefined, question: undefined, original: undefined, uses: [], advice: undefined })
}

export function draftPlan(id: string) {
  const plan = data.get().plans[id]
  const goal = plan.goal.trim()
  if (!goal || plan.drafting || plan.tasks.length) return
  const project = data.get().projects.find(p => p.id === plan.project)
  if (!project || project.trust !== 'trusted' || project.offline) return
  const read = sources(plan)
  const first = waiting(goal)
  const title = first && /^waiting list for full crossings[.]?$/i.test(goal) ? 'Waiting list' : shortTitle(goal)
  patchPlan(id, { drafting: true, title, sources: [], original: goal })
  function next() {
    const entry = read.shift()
    if (entry) {
      patchPlan(id, p => ({ sources: [...(p.sources ?? []), entry] }))
      timers.set(id, window.setTimeout(next, 360))
      return
    }
    timers.delete(id)
    const question = first ? allocation : extension(goal) ? draftQuestion : undefined
    const advice = first ? 'the first person in line for ten minutes, the hold time in holds.ts.'
      : question ? 'one extension so a seat cannot stay blocked all day.' : undefined
    const uses = data.get().plans[id].sources?.some(s => s.kind === 'Note') ? ['seat-holds'] : []
    patchPlan(id, { question, advice, uses, drafting: false })
    if (first && /everyone at once|notify everyone|alert everyone/i.test(goal)) answerPlan(id, 1)
    else if (first && /first in line|one (person )?at a time/i.test(goal)) answerPlan(id, 0)
    else if (!question) {
      patchPlan(id, {
        assumption: 'The script has no example for this goal. I left one task for you to break down.',
        tasks: [{ id: 't1', title, agent: 'codex', done: false }],
        criteria: [{ id: 'c1', text: 'What would you need to see to accept this change?', task: 't1', proof: 'none' }],
      })
    }
  }
  next()
}

function waitingList(everyone: boolean, count: number): Partial<WorkPlan> {
  const offer = everyone ? 'Tell everyone when a seat opens' : 'Give the first person ten minutes'
  const action = everyone ? 'Notify the whole list once. Let normal checkout decide who gets the seat.'
    : 'Hold the seat for the oldest entry. On refusal or expiry, offer it to the next person.'
  const task = (id: string, title: string, detail: string, paths: string[], needs: string[], sources: number[], agent: Task['agent'] = 'codex'): Work =>
    ({ id, title, detail, paths: paths.join(', '), needs, sources, done: false, agent })
  return {
    assumption: 'I’d open the list when the last seat sells. The timetable still counts temporary holds as free. I found no rule for parties, so I assumed one seat per person.',
    tasks: [
      task('t1', 'Define when the list opens', 'Keep the timetable’s count of unsold seats. Cover the last sale and a temporary hold in the crossing tests.', [crossings, tests], [], [0, 1]),
      task('t2', 'Let passengers join and leave', 'Use the seat count to show the list on a full crossing. Show a receipt and a way to leave.', [map, 'src/web/api.ts'], ['t1'], [2, 3], 'claude'),
      task('t3', offer, 'Use the same count on the server. Ignore repeat requests from the same passenger. ' + action, [routes, 'src/server/waiting-list.ts', ...(everyone ? [] : [holds])], ['t1'], Array.from({ length: Math.max(count - 3, 0) }, (_, i) => i + 3)),
      task('t4', 'Try one cancellation with two passengers', 'Connect the seat map to the offer. Use two browsers, cancel one ticket and try to claim it twice.', [map, tests], ['t2', 't3'], [1, 2]),
    ],
    criteria: [
      { id: 'c1', task: 't1', text: 'The seat count subtracts only sold seats', check: 'Find the seat count in crossings.ts', find: { path: crossings, text: seats }, proof: 'none' },
      { id: 'c2', task: 't2', text: 'Can a passenger tell they joined, then leave without help?', proof: 'none' },
      { id: 'c3', task: 't3', text: 'The server has a route to join the list', check: 'Find the join route in main.ts', find: { path: routes, text: 'POST /api/crossings/:id/waiting-list' }, proof: 'none' },
      { id: 'c4', task: 't4', text: everyone ? 'Do both people see the alert while only one can buy the seat?' : 'Does the second person get the seat only after the first offer ends?', proof: 'none' },
    ],
  }
}

export function answerPlan(id: string, index?: number) {
  const plan = data.get().plans[id]
  const q = plan?.question
  const answer = index ?? 0
  if (!q || q.answer !== undefined || !q.options[answer] || plan.drafting) return
  let result: Partial<WorkPlan> = {}
  if (plan.tasks.length) {
    const first = plan.tasks[0]
    const detail = [first.detail, q.text, q.options[answer] + '.'].filter(Boolean).join(' ')
    result.tasks = [{ ...first, detail }, ...plan.tasks.slice(1)]
  } else if (waiting(plan.original ?? plan.goal)) {
    result = waitingList(answer === 1, plan.sources?.length ?? 0)
  } else {
    const draft = draftFor(answer)
    result.tasks = draft.tasks.map((t, i) => ({
      ...t, paths: i === 0 ? holds : i === 1 ? map : t.id === 't4' ? 'docs/holds.md' : routes,
      needs: i ? ['t1'] : [], sources: [0, 1],
    }))
    result.criteria = draft.criteria.map((c, i) => ({ ...c, task: i === 1 ? 't2' : 't1', check: undefined }))
    for (const task of result.tasks.slice(2)) {
      const text = task.id === 't4' ? 'Can a new operator explain the extension limit?' : 'Can staff spot a seat held for longer than ten minutes?'
      result.criteria.push(manualCheck(task.id, text))
    }
    result.assumption = 'I assumed the ticket window can identify the member of staff. I could not verify that in the hold code.'
  }
  patchPlan(id, { ...result, question: { ...q, answer }, delegated: index === undefined })
}

export function dependencies(plan: WorkPlan, task: Work) {
  return plan.tasks.filter(t => task.needs?.includes(t.id))
}

function collisions(a: Work, b: Work) {
  const paths = pathsOf(b)
  return pathsOf(a).filter(path => paths.includes(path))
}

export function orderNote(plan: WorkPlan) {
  const tasks = plan.tasks
  const parallel: string[] = []
  const overlap: string[] = []
  const ancestors = new Map<string, Set<string>>()
  for (const [i, t] of tasks.entries()) {
    const before = new Set<string>()
    for (const id of t.needs ?? []) {
      before.add(id)
      ancestors.get(id)?.forEach(dep => before.add(dep))
    }
    ancestors.set(t.id, before)
    for (let j = 0; j < i; j++) {
      const other = tasks[j]
      if (!t.paths || !other.paths) continue
      const same = collisions(t, other)
      if (same.length && overlap.length < 2) overlap.push(`${j + 1} and ${i + 1} both touch ${same.map(path => path.split('/').pop()).join(', ')}`)
      else if (!same.length && !before.has(other.id) && parallel.length < 2) parallel.push(`${j + 1} and ${i + 1}`)
    }
  }
  return [
    parallel.length && 'Tasks ' + parallel.join(' or ') + ' can run side by side.',
    ...overlap.map(s => 'Tasks ' + s + '.'),
  ].filter(Boolean).join(' ')
}

export function reply(plan: WorkPlan, question: string) {
  const example = waiting(plan.original ?? plan.goal)
  if (/chang|suggest|simpl|improve|risk|add|propos/i.test(question)) {
    const task = plan.tasks.findLast(t => !t.session && !t.done)
    if (!task) return { text: 'There is no unstarted task to change.' }
    const extra = example ? 'Cancel a ticket just after departure. Nobody should receive an offer.' : 'Try the same action twice. Check that it takes effect only once.'
    const test = example ? 'Do offers stop when the boat leaves?' : 'Did the second attempt leave the result unchanged?'
    if (plan.criteria.some(c => c.text === test)) return { text: 'The plan already includes that case.' }
    return {
      text: example ? 'An offer after the boat leaves is useless. I found no cutoff in the files I read. I’d add this case.' : 'I’d also test a second attempt after a lost response.',
      change: { task, detail: [task.detail, extra].filter(Boolean).join(' '), test },
    }
  }
  if (/why|order|side by side|parallel|colli|depend/i.test(question)) {
    const reason = example ? 'crossings.ts counts unsold seats. The seat map also disables held seats. If we used the map alone, a ten minute hold could open a list for a boat with seats left.'
      : 'I put the work that other tasks use first. Keep changes to the same file apart so that one edit cannot overwrite the other.'
    return { text: [reason, orderNote(plan)].filter(Boolean).join(' ') }
  }
  return { text: 'This prototype can explain the order or suggest a change to the plan.' }
}

export function currentFile(state: Data, { session, path }: NonNullable<Criterion['covers']>) {
  const file = state.files[session]?.find(f => f.path === path)
  return file ? file.after : treeOf(state.sessions[session])[path] ?? null
}

export function inspect(find: NonNullable<Requirement['find']>, seen: string | null) {
  if (seen === null) return find.path + ' is missing.'
  if (!find.text.trim() || !seen.includes(find.text)) return 'Could not find “' + find.text + '” in ' + find.path + '.'
}

export function review(plan: WorkPlan, c: Requirement): Opinion {
  const task = plan.tasks.find(t => t.id === c.task)
  const session = c.session ?? c.covers?.session ?? task?.session
  if (plan.id === 'seat-holds' && (c.id === 'c4' || c.covers && !c.find)) {
    const answer = opinionOn(plan.id, c.id)
    if (c.covers && currentFile(data.get(), c.covers)?.includes('claim(db, hold.id)')) {
      return { model: 'Codex', verdict: 'Cannot tell', looked: c.covers.path, reason: 'The payment code has changed. Run the check on this version.' }
    }
    return answer
  }
  if (c.find && c.covers) {
    const missing = inspect(c.find, currentFile(data.get(), c.covers))
    return {
      model: 'Codex', looked: c.find.path, verdict: missing ? 'Not met' : 'Cannot tell',
      reason: missing ?? 'The text is there. That alone cannot tell me what a passenger will see.',
    }
  }
  return {
    model: 'Codex', verdict: 'Cannot tell', looked: 'the plan',
    reason: session ? 'This example has no independent review for that change.' : 'There is no task branch to read yet.',
  }
}

export function checksFor(plan: WorkPlan, task: Work) {
  return plan.criteria.filter(c => c.task === task.id)
}

export function canMark(plan: WorkPlan, task: Work, state: Data) {
  if (!task.session || state.sessions[task.session]?.state !== 'finished') return false
  const sent = state.items[task.session]?.some(i => i.kind === 'you') || state.terminals[task.session]?.some(i => 'you' in i)
  if (!sent && task.brief !== undefined) return false
  const check = state.checks[task.session]
  if (check && (check.cause || check.state === 'failed' || check.state === 'running')) return false
  const checks = checksFor(plan, task)
  if (!checks.length && plan.sources) return false
  return checks.every(c => c.text.trim() && (!c.check || standing(c, state).proof === 'applies'))
}

export function manualCheck(task: string, text = ''): Requirement {
  return { id: crypto.randomUUID(), text, proof: 'none', task }
}

export function briefFor(plan: WorkPlan, task: Work) {
  const inputs = dependencies(plan, task).map(t => {
    const source = t.session && data.get().sessions[t.session]
    return t.title + (source ? ' (' + source.branch + ')' : ' (not started)')
  })
  return [
    task.title, task.detail, 'Goal\n' + plan.goal,
    plan.question && plan.question.answer !== undefined && 'Decision\n' + choice(plan),
    task.paths && 'Files\n' + task.paths,
    inputs.length && 'Needs\n' + inputs.join(', '),
    ...checksFor(plan, task).map(c => 'Done when\n' + c.text + (c.find ? '\nLook in ' + c.find.path + ' for “' + c.find.text + '”.' : '')),
  ].filter(Boolean).join('\n\n')
}

// Keep only plans and their task sessions across a reload of this tab.
const key = 'paradox.planning.1'

function savePlans() {
  const s = data.get()
  const plans = s.planOrder.map(id => s.plans[id])
  const sessions = new Set(plans.flatMap(p => p.tasks.flatMap(t => t.session ?? [])))
  const order = s.order.filter(id => sessions.has(id))
  const pick = <T,>(record: Record<string, T>) => Object.fromEntries(order.map(id => [id, record[id]]))
  try {
    sessionStorage.setItem(key, JSON.stringify({
      plans, order, sessions: pick(s.sessions), items: pick(s.items), terminals: pick(s.terminals),
      files: pick(s.files), checks: pick(s.checks), drafts: pick(s.drafts),
    }))
  } catch {
    // Planning still works when the browser refuses storage.
  }
}

function restorePlans() {
  const s = data.get()
  const saved: Omit<Data, 'plans'> & { plans: WorkPlan[] } = JSON.parse(sessionStorage.getItem(key) ?? 'null')
  if (!saved?.plans) return
  for (const id of saved.order) {
    const session = saved.sessions[id]
    if (session.state === 'working') {
      session.state = 'interrupted'
      session.summary = 'The prototype reloaded during this turn.'
    }
    if (saved.checks[id]?.state === 'running') saved.checks[id].state = 'none'
  }
  for (const p of saved.plans) {
    for (const c of p.criteria) {
      c.running = false
      c.asking = false
    }
  }
  data.set({
    plans: { ...s.plans, ...Object.fromEntries(saved.plans.map(p => [p.id, p])) },
    planOrder: [...new Set([...saved.plans.map(p => p.id), ...s.planOrder])],
    order: [...saved.order.filter(id => !s.sessions[id]), ...s.order],
    sessions: { ...s.sessions, ...saved.sessions }, files: { ...s.files, ...saved.files },
    items: { ...s.items, ...saved.items }, terminals: { ...s.terminals, ...saved.terminals },
    checks: { ...s.checks, ...saved.checks }, drafts: { ...s.drafts, ...saved.drafts },
  })
  for (const p of saved.plans.filter(p => p.drafting)) {
    cancelDraft(p.id)
    draftPlan(p.id)
  }
}

export function watchPlans() {
  try { restorePlans() } catch { /* An older draft cannot prevent startup. */ }
  window.addEventListener('pagehide', savePlans)
  onReset(() => {
    timers.forEach(t => clearTimeout(t))
    timers.clear()
  })
  let previous = data.get()
  data.subscribe(() => {
    const s = data.get()
    const last = previous
    previous = s
    if (last.files === s.files && last.plans === s.plans && last.checks === s.checks && last.sessions === s.sessions) return
    for (const p of Object.values(s.plans)) {
      if (p.state !== 'progress') continue
      for (const t of p.tasks) {
        const session = t.session && s.sessions[t.session]
        if (t.brief && session && session.state === 'finished' && session.summary === 'Working') {
          patchSession(session.id, { summary: 'Codex reported Finished. Review the files and checks.' })
        }
      }
      const invalid = p.tasks.filter(t => t.done && t.session && !canMark(p, t, s))
      const expired = p.criteria.filter(c => {
        const session = c.covers?.session ?? c.session ?? p.tasks.find(t => t.id === c.task)?.session
        return c.opinion && session && s.files[session] !== last.files[session]
      })
      if (invalid.length || expired.length) patchPlan(p.id, {
        tasks: p.tasks.map(t => invalid.includes(t) ? { ...t, done: false } : t),
        criteria: p.criteria.map(c => expired.includes(c) ? { ...c, opinion: undefined } : c),
      })
    }
  })
}
