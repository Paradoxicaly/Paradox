// The orchestrator. You say what you want in any project. It opens the project,
// splits the work, starts agents as soon as the parts they wait for are done,
// and comes back only with a decision that is yours.

import { orders, type JobPlan, type OrderPlan } from '../mock/orders'
import { PRACTICE, practiceOrders } from '../mock/practice'
import { combine as merge } from '../text/versions'
import type { Approval, Attached, Job, Project, Run, Said, State } from '../model'
import { createSession, data, exampleTime, filesOf, onReset, patchSession, runCheck, treeOf, writeFile, type Data } from '.'
import { cli } from './cli'
import { play, stop, type Beat } from './turns'
import type { CliBeat } from './scripts'

/** The interface opens tabs. This file does not know what a tab is. */
export const stage: { show: (project: string, front: boolean) => void; inbox: () => void } = { show: () => {}, inbox: () => {} }

const timers = new Set<number>()
const later = (ms: number, run: () => void) => {
  const timer = window.setTimeout(() => { timers.delete(timer); run() }, ms)
  timers.add(timer)
}
onReset(() => { timers.forEach(clearTimeout); timers.clear(); plans.clear() })

const plans = new Map<string, OrderPlan | undefined>()
const say = (said: Said) => data.set(s => ({ said: [...s.said, said], thinking: undefined }))
const answer = (text: string, more: Partial<Extract<Said, { by: 'orchestrator' }>> = {}) => say({ by: 'orchestrator', at: exampleTime(), text, ...more })
const patchRun = (id: string, patch: Partial<Run>) => data.set(s => ({ runs: { ...s.runs, [id]: { ...s.runs[id], ...patch } } }))

// What a run is doing ----------------------------------------------------------

export type JobState = State | 'waiting'
export const jobState = (job: Job, s: Data): JobState => (job.session ? s.sessions[job.session]?.state ?? 'unknown' : 'waiting')
export const asking = (run: Run) => !!run.question && run.question.answer === undefined && !run.stopped

/** Why a job has not started yet, in words. */
export function waitsFor(job: Job, run: Run, s: Data): string {
  if (run.stopped) return 'Not started'
  if (job.asks && asking(run)) return 'Waits for your answer'
  const open = run.jobs.filter(j => job.after.includes(j.id) && jobState(j, s) !== 'finished')
  return open.length ? 'Waits for “' + open[0].title + '”' : 'Starts now'
}

export type RunState = 'needs' | 'working' | 'finished' | 'failed' | 'interrupted'
export function runState(run: Run, s: Data): RunState {
  if (run.result) return 'finished'
  if (run.stopped) return 'interrupted'
  const states = run.jobs.map(j => jobState(j, s))
  if (asking(run) || states.includes('needs')) return 'needs'
  if (states.includes('working')) return 'working'
  if (states.some(x => x === 'failed' || x === 'unknown')) return 'failed'
  if (states.every(x => x === 'finished')) return 'working'
  return states.includes('interrupted') ? 'interrupted' : 'working'
}
export const active = (run: Run) => !run.result && !run.stopped

/** The one copy in which all parts came together. */
export const finalOf = (run: Run) => run.jobs.find(j => j.id === 'final')?.session
/** A result that waits for your decision. */
export const undecided = (run: Run, s: Data) => !!run.result && run.kept === undefined && !!s.files[finalOf(run) ?? '']?.length

/** Everything of one project that is going on, for a line in the overview. */
export function going(project: string, s: Data) {
  const sessions = s.order.map(id => s.sessions[id]).filter(x => x.project === project)
  const runs = s.runOrder.map(id => s.runs[id]).filter(r => r.project === project)
  return {
    runs,
    working: sessions.filter(x => x.state === 'working').length,
    needs: sessions.filter(x => x.state === 'needs').length + runs.filter(r => asking(r) || undecided(r, s)).length + s.todos.filter(t => t.project === project).length,
    direct: sessions.filter(x => !x.run && (x.state === 'working' || x.state === 'needs')),
    latest: sessions.reduce((ago, x) => Math.min(ago, x.ago), Infinity),
  }
}

// Starting and finishing jobs --------------------------------------------------

const HONEST = 'In this prototype agents only follow scripts, and there is none for this. So I changed nothing. In the real app the work would happen here.'

/** An order without a script still shows how the parts depend on each other. It never invents a result. */
function generic(project: string): JobPlan[] {
  const tree = Object.keys(treeOf({ project }))
  const source = tree.filter(p => p.startsWith('src/'))
  const read = (path: string, ms: number): Beat => ({ step: { do: 'read', path }, ms })
  const files = (from: number) => source.slice(from, from + 2)
  return [
    { id: 'look', title: 'Look at the project and plan', agent: 'codex', after: [], brief: 'Find the places this touches.',
      codex: () => [...(tree.includes('README.md') ? [read('README.md', 1600)] : [{ wait: 1600 }]), ...files(0).map(p => read(p, 1900)), { say: HONEST }, { end: 'finished', summary: 'Looked at the project. Changed nothing.' }] },
    { id: 'build', title: 'Make the change', agent: 'claude', after: ['look'], brief: 'Make the change in its own copy.',
      claude: (): CliBeat[] => [...files(2).map(target => ({ after: 2300, line: { tool: 'Read', target } })), { after: 2200, line: { say: HONEST } }] },
    { id: 'test', title: 'Prepare the checks', agent: 'codex', after: ['look'], brief: 'Write tests for the change.',
      codex: () => [...files(4).map(p => read(p, 2100)), { say: HONEST }, { end: 'finished', summary: 'Changed nothing.' }] },
    { id: 'final', title: 'Put it together and check it', agent: 'codex', after: ['build', 'test'], brief: 'Bring all parts into one copy and run every test.' },
  ]
}

const jobsOf = (run: Run) => plans.get(run.id)?.jobs ?? generic(run.project)

const permission = (command: string): Approval => ({
  id: 'check', title: 'Codex wants to run a check on the page', command, where: 'Its own copy of the project',
  why: 'I want to know whether the page still works.', effect: 'Reads the files in the copy. Your own files are not touched.',
})

/** All parts land in one copy, so that you review one thing and not four. */
function combine(run: Run, id: string): Beat[] {
  const parts = data.get().runs[run.id].jobs.flatMap(j => (j.session && j.session !== id ? [j.session] : []))
  const end: Beat = { end: 'finished', summary: plans.get(run.id)?.result ?? '' }
  const test: Beat[] = [
    { test: data.get().checks[id].command, ms: 3200 },
    { say: 'All parts are in this copy and the check passes for me. Your own files are unchanged until you keep the result.' },
    end,
  ]
  return [
    { wait: 900 },
    () => {
      let count = 0
      for (const part of parts) for (const { path, before, after } of filesOf(part)) if (after !== null) {
        // You may have kept another result while this one was made. Both belong in the copy.
        const here = treeOf(run)[path] ?? null
        const both = here === before || here === null || before === null ? after : merge(before, here, after)
        if (both !== null) writeFile(id, path, both, 'agent')
        else data.set(s => ({ files: { ...s.files, [id]: [...(s.files[id] ?? []), { path, before, after }] } }))
        count++
      }
      if (!count) return [{ say: HONEST }, { end: 'finished', summary: 'Changed nothing.' }]
      return [
        { step: { do: 'run', command: 'git merge --no-ff ' + parts.map(p => data.get().sessions[p].branch).join(' '), ok: true, seconds: 1, output: 'Merge made by the ort strategy.' } },
        ...(run.project === PRACTICE ? [{ ask: permission(data.get().checks[id].command), yes: test, no: [{ say: 'Then I leave the check out. Paradox still runs its own before you see the result.' }, end] }] : test),
      ]
    },
  ]
}

function start(run: Run, job: Job) {
  const plan = jobsOf(run).find(p => p.id === job.id)
  const s = data.get()
  const name = s.projects.find(p => p.id === run.project)?.name
  const id = createSession({ project: run.project, title: job.title, agent: job.agent, place: 'worktree', run: run.id })
  patchRun(run.id, { jobs: data.get().runs[run.id].jobs.map(j => (j.id === job.id ? { ...j, session: id } : j)) })
  const files = run.files.length ? ' Files from you: ' + run.files.map(f => f.path).join(', ') : ''
  const brief = (plan?.brief ?? job.title) + files
  const wish = { goal: run.goal, tree: treeOf(run) }
  if (plan?.claude) { void cli(id).work(brief, plan.claude(run.question?.answer, run.files, wish)); return }
  data.set(d => ({ items: { ...d.items, [id]: [{ kind: 'notice', tone: 'plain', text: `The orchestrator gave Codex this job in ${name}: ${brief}` }] } }))
  const beats = job.id === 'final' ? combine(run, id) : plan?.codex?.(run.question?.answer, run.files, wish) ?? [{ wait: 1500 }, { say: HONEST }, { end: 'finished', summary: 'Changed nothing.' }]
  void play(id, beats)
}

/** “It passes for me” is what an agent says. The check runs again here, on the files as they are. */
function proven(run: Run): boolean {
  const last = finalOf(run)
  if (!last || !filesOf(last).length) return true
  const { state } = data.get().checks[last]
  if (state === 'none') runCheck(last)
  // A failed check turns the session to “failed”, and that brings it to your inbox.
  return state === 'passed'
}

function finish(run: Run) {
  const s = data.get()
  const plan = plans.get(run.id)
  const last = finalOf(run)
  const changed = last ? filesOf(last).length : 0
  const result = changed && plan ? plan.result : 'The agents went through all steps and changed nothing. This prototype has no script for it.'
  patchRun(run.id, { result, unread: true })
  if (plan?.todo && changed) data.set(d => ({ todos: [...d.todos, { ...plan.todo!, id: run.id + plan.todo!.id, project: run.project }] }))
  const name = s.projects.find(p => p.id === run.project)?.name
  answer(`**${name}** is done. ${result}${changed ? ' The check passed. Look at it, then keep it or not. Until then your own files stay as they are.' : ''}`, { done: run.id })
}

function advance() {
  for (const id of data.get().runOrder) {
    let run = data.get().runs[id]
    if (!active(run)) continue
    const plan = plans.get(id)
    const first = plan?.asksAfter && run.jobs.find(j => j.id === plan.asksAfter)
    if (first && plan.question && !run.question && jobState(first, data.get()) === 'finished') patchRun(id, { question: { ...plan.question } })
    for (const { id: jobId } of run.jobs) {
      run = data.get().runs[id]
      const s = data.get()
      const job = run.jobs.find(j => j.id === jobId)!
      if (job.session) {
        // A part that is done is news for the lead, not for you.
        if (s.sessions[job.session]?.unread) patchSession(job.session, { unread: false })
        continue
      }
      if (job.asks && (asking(run) || plan?.question && !run.question)) continue
      if (job.after.every(a => jobState(run.jobs.find(j => j.id === a)!, s) === 'finished')) start(run, job)
    }
    run = data.get().runs[id]
    if (run.jobs.every(j => jobState(j, data.get()) === 'finished') && proven(run)) finish(run)
  }
}
let due = false
data.subscribe(() => {
  if (due || !data.get().runOrder.length) return
  due = true
  queueMicrotask(() => { due = false; advance() })
})

// Orders -----------------------------------------------------------------------

function planFor(project: string, goal: string, files: Attached[]) {
  const tree = treeOf({ project })
  return (project === PRACTICE ? practiceOrders : orders).find(o => o.project === project && o.match.test(goal) && (o.fits ? o.fits(files, { goal, tree }) : !o.there?.(tree) &&
    // The same script cannot run twice on the same files.
    !Object.values(data.get().runs).some(r => plans.get(r.id) === o && !r.stopped && r.kept !== false)))
}

export function order(project: string, goal: string, files: Attached[] = []): string {
  const plan = planFor(project, goal, files)
  let n = data.get().runOrder.length + 1
  while (data.get().runs['run-' + n]) n++
  const id = 'run-' + n
  plans.set(id, plan)
  const jobs = (plan?.jobs ?? generic(project)).map(({ id, title, agent, after, asks }): Job => ({ id, title, agent, after, asks }))
  const run: Run = { id, project, goal, files, jobs, at: exampleTime(), question: plan?.question && !plan.asksAfter ? { ...plan.question } : undefined }
  data.set(s => ({ runs: { ...s.runs, [id]: run }, runOrder: [id, ...s.runOrder] }))
  return id
}

export function answerRun(id: string, choice: number) {
  const { question } = data.get().runs[id]
  if (question && question.answer === undefined) patchRun(id, { question: { ...question, answer: choice } })
}

export function stopRun(id: string) {
  const run = data.get().runs[id]
  if (!run || !active(run)) return
  patchRun(id, { stopped: true })
  for (const { session, agent } of run.jobs) {
    const state = session && data.get().sessions[session]?.state
    if (!session || (state !== 'working' && state !== 'needs')) continue
    if (agent === 'claude') cli(session).halt()
    else stop(session)
  }
}

export const todoDone = (id: string) => data.set(s => ({ todos: s.todos.filter(t => t.id !== id) }))
export const seeRun = (id: string) => { if (data.get().runs[id]?.unread) patchRun(id, { unread: false }) }

/** Your decision about a result. Keeping it copies the files into your own folder, and undoing puts the old ones back. */
export function decide(id: string, kept: boolean | undefined): string | undefined {
  const run = data.get().runs[id]
  const last = finalOf(run)
  if (!last) return
  const now = treeOf(run)
  const next: Record<string, string | null> = { ...data.get().base[run.project] }
  if (kept) {
    for (const file of filesOf(last)) {
      const here = now[file.path] ?? null
      const both = here === file.before || here === file.after ? file.after : file.before !== null && here !== null && file.after !== null ? merge(file.before, here, file.after) : null
      // Two results changed the same lines. Nobody should guess which of them you want.
      if (both === null && file.after !== null) return file.path
      next[file.path] = both
    }
  } else if (run.kept) {
    for (const file of filesOf(last)) {
      const back = file.after === now[file.path] ? file.before : file.before !== null && file.after !== null ? merge(file.after, now[file.path] ?? '', file.before) : file.before
      if (back === null && file.before !== null) return file.path
      next[file.path] = back
    }
  }
  data.set(s => ({ base: { ...s.base, [run.project]: next } }))
  patchRun(id, { kept, unread: false })
}

/** A word to the lead of one project. While it works, your message becomes one more job. */
export function tellLead(project: string, text: string, files: Attached[]) {
  const run = data.get().runOrder.map(id => data.get().runs[id]).find(r => r.project === project && active(r))
  const last = run?.jobs.find(j => j.id === 'final')
  if (!run || !last || last.session) { stage.show(project, true); order(project, tidy(text), files); return }
  const id = 'extra-' + run.jobs.length
  const job: Job = { id, title: tidy(text), agent: 'codex', after: [] }
  patchRun(run.id, { files: [...run.files, ...files], jobs: [...run.jobs.filter(j => j !== last), job, { ...last, after: [...last.after, id] }] })
}

// Understanding a message ------------------------------------------------------

/** Every name a person would use for a project. */
function names(project: Project): string[] {
  const words = project.name.toLowerCase().split(' ')
  return [project.name.toLowerCase(), project.id, project.id.replaceAll('-', ' '), words[0]].filter((n, i, all) => n.length > 3 && all.indexOf(n) === i)
}
const mentioned = (text: string) => data.get().projects.filter(p => names(p).some(n => new RegExp('\\b' + n + '\\b', 'i').test(text)))

function tidy(text: string) {
  const clean = text.replace(/\s+/g, ' ').replace(/^[\s,.:;–-]+|[\s,.:;–-]+$/g, '').replace(/^(and|then|also|please|can you|could you|i want you to|i want to|to)\s+/i, '')
  return clean.charAt(0).toUpperCase() + clean.slice(1)
}

const OPENING = /^(open|go to|switch to|take me to)\b/i
const LOOKING = /^(show|show me|look at)$/i

/** "In A do this and in B do that" becomes two orders. A sentence without a name belongs to the one before it. */
export function understand(text: string): { project: string; goal: string }[] {
  const pieces = text.split(/(?<=[.;!?])\s+|\n+|,?\s+(?:and|then)\s+(?=(?:also\s+)?(?:in|on|for)\s)/i).filter(p => p.trim())
  const found: { project: string; goal: string }[] = []
  let loose = ''
  for (const piece of pieces) {
    const here = mentioned(piece)
    if (!here.length) {
      const last = found.at(-1)
      if (last) last.goal += (last.goal ? '. ' : '') + tidy(piece)
      else loose += (loose ? '. ' : '') + tidy(piece)
      continue
    }
    for (const project of here) {
      let goal = piece
      for (const p of here) for (const n of names(p)) goal = goal.replace(new RegExp('(?:,?\\s*\\b(?:in|on|for|at|to)\\s+)?(?:my |the )?\\b' + n + '\\b(?:\\s+project)?\\s*[:,]?', 'gi'), ' ')
      goal = tidy(goal)
      goal = LOOKING.test(goal) ? '' : tidy(goal.replace(OPENING, ''))
      found.push({ project: project.id, goal: [loose, goal].filter(Boolean).join('. ') })
      loose = ''
    }
  }
  return found
}

function status() {
  const s = data.get()
  const lines = s.projects.map(p => {
    const { working, needs } = going(p.id, s)
    const words = [working && working + ' working', needs && needs + (needs === 1 ? ' needs you' : ' need you')].filter(Boolean).join(', ')
    return `- **${p.name}:** ${words || 'quiet'}.`
  })
  answer(lines.join('\n'))
}

function carryOut(list: { project: string; goal: string }[], files: Attached[]) {
  const s = data.get()
  const words: string[] = []
  const runs: string[] = []
  list.forEach(({ project: id, goal }, i) => {
    const project = s.projects.find(p => p.id === id)!
    stage.show(id, !i)
    if (project.trust !== 'trusted') { words.push(`You have not decided whether agents may work in **${project.name}**. I opened it so that you can look first.`); return }
    if (project.offline) { words.push(`**${project.name}** cannot be reached: ${project.offline.toLowerCase()}. I can start when it is back.`); return }
    if (!goal) { words.push(`**${project.name}** is open.`); return }
    if (id === PRACTICE && !planFor(id, goal, files) && practiceOrders.some(o => o.match.test(goal) && o.there?.(treeOf({ project: id })))) { words.push(`That is already in **${project.name}**. Try something else, such as a price list or warmer colors.`); return }
    const run = order(id, goal, files)
    runs.push(run)
    const { jobs, question } = data.get().runs[run]
    const first = jobs.filter(j => !j.after.length && !j.asks).length
    words.push(`I split the work in **${project.name}** into ${jobs.length} parts. ${first === 1 ? 'The first starts' : first + ' start'} now, the others follow by themselves.${question ? ' I have one question for you, and the rest goes on meanwhile.' : ''}`)
  })
  answer(words.join('\n\n'), { runs })
}

/** The project you are looking at, for a message that names none. */
export function tell(text: string, files: Attached[], current?: string) {
  const message = text.trim()
  if (!message && !files.length) return
  say({ by: 'you', at: exampleTime(), text: message, files })
  data.set({ thinking: 'Reading your message' })
  later(650, () => {
    const list = understand(message)
    if (list.length) { carryOut(list, files); return }
    if (/\b(status|going on|happening|how (far|is it|are)|progress|who is working)\b/i.test(message)) { status(); return }
    if (/\b(inbox|need(s)? (me|from me)|waiting for me|approv\w+|questions?)\b/i.test(message)) { stage.inbox(); answer('Your inbox is open on the right.'); return }
    const { projects } = data.get()
    if (!projects.length) { answer('I need a project first. A project is a folder with everything that belongs together, such as a website.', { start: true }); return }
    const from = files.map(f => f.project).find(Boolean) ?? current ?? (projects.length === 1 ? projects[0].id : undefined)
    if (from) { carryOut([{ project: from, goal: tidy(message) || 'Look at the files' }], files); return }
    answer('Which project is this for?', { which: { goal: tidy(message) || 'Look at the files', files } })
  })
}

/** You chose a project under the question above. */
export function chooseProject(index: number, project: string) {
  const said = data.get().said[index]
  if (said?.by !== 'orchestrator' || !said.which) return
  const { goal, files } = said.which
  const name = data.get().projects.find(p => p.id === project)!.name
  data.set(s => ({ said: s.said.map((x, i) => (i === index ? { ...said, which: undefined, text: 'Which project is this for? **' + name + '.**' } : x)) }))
  carryOut([{ project, goal }], files)
}
