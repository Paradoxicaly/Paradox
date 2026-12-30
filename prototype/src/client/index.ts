// The typed client the screens talk to. Here invented data answers. In M1 the
// host answers, and nothing outside this folder has to change.

import { changes, conversations, notes, projects, sessions, terminals, trees, versions } from '../mock'
import { bigChanges, extraSession, moreSessions } from '../mock/bulk'
import { todos } from '../mock/orders'
import { plans } from '../mock/plans'
import { pictureOf, sizeOf } from '../mock/pictures'
import { PRACTICE, practiceTree } from '../mock/practice'
import { settings } from '../state/settings'
import type { AgentId, Tree, Change, Comment, Criterion, Item, Note, Plan, Project, Run, Said, SavedCode, Session, State, TerminalLine, Todo } from '../model'
import { createStore, load, save, useSelect } from '../state/store'
import { changedLines } from '../text/diff'
import { clockTime } from '../ui'
import { judge, judgeCheck, type Failure } from './checks'
import { currentFile, inspect, preparePlan, review, watchPlans, type WorkPlan } from './manager'

export interface Cause { path: string; line: number; by: 'you' | 'agent' }

export interface Check {
  name: string
  command: string
  state: 'none' | 'running' | 'passed' | 'failed'
  at?: string
  seconds?: number
  /** The exact files the last run looked at. */
  seen?: Record<string, string | null>
  /** Changed lines since then, by path. Empty means the result still applies. */
  breaks: Record<string, number[]>
  cause?: Cause
  authors?: Record<string, Cause['by']>
  failure?: Failure
}

export interface Revision { at: string; by: string; body: string }

export interface Pending { text: string; auto: boolean }

export interface Data {
  projects: Project[]
  sessions: Record<string, Session>
  order: string[]
  items: Record<string, Item[]>
  /** Text an agent is writing at this moment. */
  partial: Record<string, string | undefined>
  terminals: Record<string, TerminalLine[]>
  files: Record<string, Change[]>
  checks: Record<string, Check>
  comments: Record<string, Comment[]>
  drafts: Record<string, string>
  queued: Record<string, Pending[]>
  running: Record<string, string | undefined>
  notes: Record<string, Note>
  noteOrder: string[]
  history: Record<string, Revision[]>
  plans: Record<string, WorkPlan>
  planOrder: string[]
  /** Code kept in notes, by its address. */
  saved: Record<string, SavedCode>
  /** Text another program wrote to a note that you are editing. */
  conflicts: Record<string, string | undefined>
  runs: Record<string, Run>
  runOrder: string[]
  todos: Todo[]
  /** The conversation with the orchestrator. */
  said: Said[]
  /** What the orchestrator does at this moment, in words. */
  thinking?: string
  /** Files you kept, on top of what a project came with. null means the file is gone. */
  base: Record<string, Record<string, string | null>>
}

const commands: Record<string, [name: string, command: string]> = {
  'expired-seats': ['Seat holds', 'pnpm vitest run'],
  midnight: ['Crossings', 'pnpm vitest run crossings'],
  'frost-alerts': ['Frost alerts', 'pnpm vitest run frost'],
  'boarding-totals': ['Boarding totals', 'pnpm vitest run boarding-totals'],
  'fare-table': ['Fares', 'pnpm vitest run fares'],
  'refund-window': ['Refunds', 'pnpm vitest run refunds'],
}

/** Which sessions start with a check that still applies. */
const proven: Record<string, string> = { 'expired-seats': '14:02', manifests: '11:20', 'return-vehicle': 'yesterday, 16:41', capacity: 'Tuesday, 10:12' }

function firstCheck(id: string, files: Change[], project?: string): Check {
  const [name, command] = commands[id] ?? (project === PRACTICE ? ['The page', 'npx html-validate .'] : ['All tests', 'pnpm vitest run'])
  const seen = Object.fromEntries(files.map(f => [f.path, f.after]))
  if (proven[id]) return { name, command, state: 'passed', at: proven[id], seconds: 3.1, seen, breaks: {} }
  if (id === 'boarding-totals') return { name, command, state: 'failed', at: '12:47', seconds: 2.4, seen, breaks: {}, failure: judge(id, files) ?? undefined }
  return { name, command, state: 'none', breaks: {} }
}

/** What somebody sees after a download: nothing but their own projects. */
function empty(): Data {
  const own = load<Pick<Data, 'projects' | 'base'>>('own', { projects: [], base: {} })
  // A practice page kept before the page was redrawn would bring the old one back.
  const { [PRACTICE]: page, ...others } = own.base
  if (page?.['index.html'] && !page['index.html'].includes('class="number"')) own.base = others
  return {
    projects: own.projects, base: own.base, sessions: {}, order: [], items: {}, partial: {}, terminals: {}, files: {}, checks: {}, comments: {},
    drafts: {}, queued: {}, running: {}, notes: {}, noteOrder: [], history: {}, plans: {}, planOrder: [], saved: {}, conflicts: {},
    runs: {}, runOrder: [], todos: [], said: [], thinking: undefined,
  }
}

function initial(): Data {
  if (!settings.get().examples) return empty()
  const everything = [...sessions, extraSession].sort((a, b) => a.ago - b.ago)
  const files: Record<string, Change[]> = { ...structuredClone(changes), ...bigChanges() }
  for (const session of everything) files[session.id] ??= []
  return {
    projects: structuredClone(projects),
    sessions: Object.fromEntries(structuredClone(everything).map(s => [s.id, s])),
    order: everything.map(s => s.id),
    items: structuredClone(conversations),
    partial: {},
    terminals: structuredClone(terminals),
    files,
    checks: Object.fromEntries(everything.map(s => [s.id, firstCheck(s.id, files[s.id])])),
    comments: {},
    drafts: {},
    queued: {},
    running: {},
    notes: Object.fromEntries(structuredClone(notes).map(n => [n.id, n])),
    noteOrder: notes.map(n => n.id),
    history: structuredClone(versions),
    plans: Object.fromEntries(structuredClone(plans).map(p => [p.id, preparePlan(p)])),
    planOrder: plans.map(p => p.id),
    saved: {},
    conflicts: {},
    runs: {},
    runOrder: [],
    todos: structuredClone(todos),
    said: [],
    thinking: undefined,
    base: {},
  }
}

// A reload restores unsent writing. Nothing from the old window may send itself.
const seed = initial()
let examples = new Set(seed.order)
/** What the window started with. Everything else is yours. */
export const started = { with: seed }
const savedDrafts = load<Record<string, string>>('drafts', {})
const savedQueue = load<Record<string, Pending[]>>('queued', {})
for (const session of load<Session[]>('draftSessions', [])) {
  const { id, project } = session
  if (seed.sessions[id] || !seed.projects.some(p => p.id === project)) continue
  if (!savedDrafts[id] && !savedQueue[id]?.length) continue
  const text = 'This example kept your unsent messages. Earlier turns and file edits were cleared on reload.'
  seed.sessions[id] = { ...session, state: 'unknown', unread: false, summary: text }
  seed.order.unshift(id)
  seed.items[id] = [{ kind: 'notice', tone: 'plain', text }]
  seed.files[id] = []
  seed.checks[id] = firstCheck(id, [], project)
}
for (const id of seed.order) {
  if (savedDrafts[id]) seed.drafts[id] = savedDrafts[id]
  if (savedQueue[id]?.length) seed.queued[id] = savedQueue[id].map(({ text }) => ({ text, auto: false }))
}
export const data = createStore<Data>(seed)
let { drafts, queued } = seed
data.subscribe(() => {
  const current = data.get()
  if (current.drafts === drafts && current.queued === queued) return
  if (current.drafts !== drafts) save('drafts', current.drafts)
  if (current.queued !== queued) save('queued', current.queued)
  drafts = current.drafts
  queued = current.queued
  const ids = new Set([...Object.keys(drafts), ...Object.keys(queued)])
  const kept = [...ids].filter(id => !examples.has(id) && (drafts[id] || queued[id]?.length))
  save('draftSessions', kept.map(id => current.sessions[id]))
})
export const useData = <V,>(pick: (state: Data) => V) => useSelect(data, pick)

// The example's last messages are just before 14:04.
let opened = Date.now()
export const exampleTime = () => clockTime(settings.get().examples ? new Date(2026, 11, 17, 14, 4, 0, Date.now() - opened) : new Date())

const resets = new Set<() => void>()
export const onReset = (fn: () => void) => { resets.add(fn) }
export function reset() {
  opened = Date.now()
  if (!settings.get().examples) { save('own', null); settings.set({ learned: false }) }
  begin()
}

function begin() {
  const next = initial()
  examples = new Set(next.order)
  started.with = next
  data.set(next)
  for (const fn of resets) fn()
}

/** The prototype is empty or full of invented work. Switching starts over. */
export function fill(on: boolean) {
  settings.set({ examples: on })
  opened = Date.now()
  begin()
}

/** Task sessions of one plan share a worktree, so they share its files and its check. */
export const worktreeOf = (id: string) => data.get().sessions[id]?.shares ?? id

export const filesOf = (id: string) => data.get().files[worktreeOf(id)] ?? []
const EMPTY_TREE = {}
const cameWith = (project: string): Tree => (project === PRACTICE ? practiceTree : trees[project] ?? EMPTY_TREE)
const merged = new Map<string, { from: object; tree: Tree }>()
/** The files of a project as they are in your own folder now. */
export function treeOf(of: { project: string } | undefined): Tree {
  const project = of?.project ?? ''
  const kept = data.get().base[project]
  if (!kept) return cameWith(project)
  const known = merged.get(project)
  if (known?.from === kept) return known.tree
  const tree = Object.fromEntries(Object.entries({ ...cameWith(project), ...kept }).filter((e): e is [string, string] => e[1] !== null))
  merged.set(project, { from: kept, tree })
  return tree
}

export function addProject(project: Project) {
  data.set(s => ({ projects: s.projects.some(p => p.id === project.id) ? s.projects : [...s.projects, project] }))
}

/** A free name for a folder, as an id. */
export function idFor(name: string) {
  const slug = name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'project'
  let id = slug
  for (let n = 2; data.get().projects.some(p => p.id === id); n++) id = slug + '-' + n
  return id
}

{
  let { projects, base } = data.get()
  data.subscribe(() => {
    const next = data.get()
    if (settings.get().examples || next.projects === projects && next.base === base) return
    ;({ projects, base } = next)
    save('own', { projects, base })
  })
}

export function patchSession(id: string, patch: Partial<Session>) {
  data.set(s => ({ sessions: { ...s.sessions, [id]: { ...s.sessions[id], ...patch } } }))
}

export function setItems(id: string, change: (items: Item[]) => Item[]) {
  data.set(s => ({ items: { ...s.items, [id]: change(s.items[id] ?? []) } }))
}

export function look(id: string) {
  if (data.get().sessions[id]?.unread) patchSession(id, { unread: false })
}

export function manySessions(on: boolean) {
  data.set(s => {
    const extra = moreSessions()
    const order = s.order.filter(id => !id.startsWith('more-'))
    if (!on) return { order }
    return {
      sessions: { ...s.sessions, ...Object.fromEntries(extra.map(x => [x.id, x])) },
      files: { ...s.files, ...Object.fromEntries(extra.map(x => [x.id, []])) },
      checks: { ...s.checks, ...Object.fromEntries(extra.map(x => [x.id, firstCheck(x.id, [])])) },
      order: [...order, ...extra.map(x => x.id)],
    }
  })
}

// Files, comments and proof ------------------------------------------------

/** A comment stays with its line. If the line is gone, it says so. */
function follow(comment: Comment, lines: string[]): Comment {
  if (lines[comment.from - 1] === comment.code) return comment.outdated ? { ...comment, outdated: false } : comment
  for (let step = 1; step < 60; step++) {
    for (const at of [comment.from + step, comment.from - step]) {
      if (lines[at - 1] === comment.code) return { ...comment, from: at, to: at + comment.to - comment.from, outdated: false }
    }
  }
  return { ...comment, outdated: true }
}

export function writeFile(session: string, path: string, after: string, by: 'you' | 'agent') {
  const id = worktreeOf(session)
  data.set(s => {
    const list = s.files[id] ?? []
    const known = list.some(f => f.path === path)
    const files = known
      ? list.map(f => (f.path === path ? { ...f, after } : f))
      : [...list, { path, before: treeOf(s.sessions[id])[path] ?? null, after, ...(pictureOf(path) && { binary: { before: 0, after: sizeOf(path) } }) }]
    const check = s.checks[id]
    const next: Partial<Data> = { files: { ...s.files, [id]: files } }
    if (check?.seen) {
      const then = path in check.seen ? check.seen[path] : treeOf(s.sessions[id])[path] ?? null
      const found = changedLines(then, after)
      const breaks = { ...check.breaks }
      const authors = { ...check.authors }
      if (found.length) {
        breaks[path] = found
        authors[path] ??= by
      } else {
        delete breaks[path]
        delete authors[path]
      }
      const first = Object.keys(breaks)[0]
      const cause = first ? { path: first, line: breaks[first][0], by: authors[first] } : undefined
      next.checks = { ...s.checks, [id]: { ...check, breaks, authors, cause } }
    }
    const comments = s.comments[id]
    if (comments?.length) {
      const lines = after.split('\n')
      next.comments = { ...s.comments, [id]: comments.map(c => (c.path === path ? follow(c, lines) : c)) }
    }
    return next
  })
}

export function saveComment(session: string, comment: Comment) {
  const id = worktreeOf(session)
  data.set(s => ({ comments: { ...s.comments, [id]: [...(s.comments[id] ?? []).filter(c => c.id !== comment.id), comment] } }))
}

export function dropComment(session: string, comment?: string) {
  const id = worktreeOf(session)
  data.set(s => ({ comments: { ...s.comments, [id]: comment ? (s.comments[id] ?? []).filter(c => c.id !== comment) : [] } }))
}

const timers = new Map<string, number>()
onReset(() => { timers.forEach(t => clearTimeout(t)); timers.clear() })

/** Why the files of a session cannot be reached now. */
export function outOfReach(id: string, s = data.get()) {
  const session = s.sessions[id]
  return s.projects.find(p => p.id === session?.project)?.offline ?? (session?.state === 'unreachable' ? 'Unreachable' : undefined)
}

export function runCheck(session: string) {
  const id = worktreeOf(session)
  const check = data.get().checks[id]
  if (!check || check.state === 'running' || outOfReach(session)) return
  const files = data.get().files[id]
  const set = (patch: Partial<Check>) => data.set(s => ({ checks: { ...s.checks, [id]: { ...s.checks[id], ...patch } } }))
  const before = { state: check.state, failure: check.failure }
  set({ state: 'running' })
  const seen = Object.fromEntries(files.map(f => [f.path, f.after]))
  const timer = window.setTimeout(() => {
    timers.delete(id)
    const failure = judge(id, files) ?? undefined
    const now = data.get().files[id]
    // A result counts only for the files it saw.
    if (now !== files) { set(before); return }
    set({ state: failure ? 'failed' : 'passed', failure, at: exampleTime(), seconds: 1.4, seen, breaks: {}, authors: {}, cause: undefined })
    const state = data.get().sessions[id].state
    if (failure && state === 'finished') patchSession(id, { state: 'failed', summary: failure.summary })
    if (!failure && state === 'failed' && before.failure) patchSession(id, { state: 'finished', summary: 'The check passed on the current files.' })
  }, 1100)
  timers.set(id, timer)
  return () => {
    if (timers.get(id) !== timer) return
    clearTimeout(timer)
    timers.delete(id)
    set(before)
  }
}

export interface Verdict { state: 'applies' | 'stale' | 'failed' | 'none' | 'working' | 'running'; words: string }

export function verdict(session: Session | undefined, check: Check | undefined, files: Change[]): Verdict {
  if (!session || !check) return { state: 'none', words: '' }
  if (check.state === 'running') return { state: 'running', words: 'Running ' + check.command }
  const gone = outOfReach(session.id)
  if (gone) return { state: 'none', words: gone + '. You see the last known files.' }
  if (session.state === 'working') return { state: 'working', words: 'Working. Closing this pane leaves the session running.' }
  if (check.state === 'none') return { state: 'none', words: files.length ? 'Nothing has checked this version yet.' : 'No changes yet.' }
  const result = check.state === 'passed' ? 'passed' : 'failed'
  if (check.cause) {
    const name = check.cause.path.split('/').pop()
    const who = check.cause.by === 'you' ? 'you' : session.agent === 'codex' ? 'Codex' : 'Claude Code'
    const more = Object.values(check.breaks).flat().length - 1
    return { state: 'stale', words: `Tests ${result} before ${who} edited ${name}, line ${check.cause.line}.` + (more > 0 && Object.keys(check.breaks).length > 1 ? ' More files changed since.' : '') }
  }
  if (check.state === 'failed') return { state: 'failed', words: check.failure?.summary ?? 'The check failed on this version.' }
  return { state: 'applies', words: `Tests passed on this version, ${check.at}.` }
}

export function sessionProof(id: string): 'applies' | 'stale' | 'failed' | 'none' {
  const s = data.get()
  const state = verdict({ ...s.sessions[id], state: 'finished' }, s.checks[worktreeOf(id)], filesOf(id)).state
  return state === 'running' || state === 'working' ? 'none' : state
}

// Notes ----------------------------------------------------------------------

export function writeNote(id: string, body: string) {
  data.set(s => {
    const note = s.notes[id]
    if (!note || note.body === body) return {}
    const history = s.history[id] ?? [{ at: 'Yesterday, 17:20', by: 'You', body: note.body }]
    return { notes: { ...s.notes, [id]: { ...note, body, ago: 0 } }, history: { ...s.history, [id]: history } }
  })
}

/** A revision is kept when you pause or leave, not for every key. */
export function keepRevision(id: string, by = 'You') {
  data.set(s => {
    const note = s.notes[id]
    const history = s.history[id]
    if (!note || !history || history[0]?.body === note.body) return {}
    return { history: { ...s.history, [id]: [{ at: 'Today, ' + exampleTime(), by, body: note.body }, ...history] } }
  })
}

/** The disk with a project goes away, and comes back. */
export function unplug(id: string) {
  data.set(s => ({ projects: s.projects.map(p => (p.id === id ? { ...p, offline: p.offline ? undefined : 'Disk not connected' } : p)) }))
}

/** Another program saves the same file. Your text and its text both survive. */
export function outsideEdit(id: string) {
  data.set(s => {
    const note = s.notes[id]
    if (!note) return {}
    const theirs = note.body.replace(/\s*$/, '') + '\n\nAdded in another editor: staff ask for this about twice a week.\n'
    return { conflicts: { ...s.conflicts, [id]: theirs } }
  })
}

export function resolveConflict(id: string, keep: 'mine' | 'theirs') {
  data.set(s => {
    const note = s.notes[id]
    const theirs = s.conflicts[id]
    if (!note || theirs === undefined) return {}
    const at = 'Today, ' + exampleTime()
    const mine: Revision = { at, by: 'You', body: note.body }
    const other: Revision = { at, by: 'Another program', body: theirs }
    const old = s.history[id] ?? []
    return {
      conflicts: { ...s.conflicts, [id]: undefined },
      notes: { ...s.notes, [id]: { ...note, body: keep === 'mine' ? note.body : theirs, ago: 0 } },
      history: { ...s.history, [id]: keep === 'mine' ? [other, mine, ...old] : [other, mine, ...old] },
    }
  })
}

export function restoreNote(id: string, body: string) {
  keepRevision(id)
  writeNote(id, body)
  keepRevision(id)
}

export function createNote(title: string, folder = 'Ferrywell', body = ''): string {
  const slug = title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'untitled'
  const { notes } = data.get()
  let id = slug
  for (let n = 2; notes[id]; n++) id = slug + '-' + n
  data.set(s => ({ notes: { ...s.notes, [id]: { id, title, folder, body, ago: 0 } }, noteOrder: [id, ...s.noteOrder] }))
  return id
}

export function setState(id: string, state: State, summary?: string) {
  patchSession(id, { state, ago: 0, ...(summary ? { summary } : {}) })
}

export function createSession(input: { project: string; title: string; agent: AgentId; place: Session['place']; shares?: string; run?: string }): string {
  const slug = input.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'session'
  let id = slug
  for (let n = 2; data.get().sessions[id]; n++) id = slug + '-' + n
  const model = Object.values(data.get().sessions).find(s => s.agent === input.agent && s.model)?.model ?? (input.agent === 'codex' ? 'GPT-5 Codex' : 'Opus 5.6')
  const branch = input.shares ? data.get().sessions[input.shares].branch : input.place === 'worktree' ? 'paradox/' + slug : 'main'
  const session: Session = { ...input, id, model, state: 'finished', ago: 0, branch, summary: '' }
  data.set(s => ({
    sessions: { ...s.sessions, [id]: session },
    order: [id, ...s.order],
    items: { ...s.items, [id]: [] },
    terminals: { ...s.terminals, [id]: [] },
    files: { ...s.files, [id]: [] },
    checks: { ...s.checks, [id]: firstCheck(id, [], input.project) },
  }))
  return id
}

// Plans ------------------------------------------------------------------------

export function patchPlan(id: string, patch: Partial<WorkPlan> | ((plan: WorkPlan) => Partial<WorkPlan>)) {
  data.set(s => {
    const plan = s.plans[id]
    return plan ? { plans: { ...s.plans, [id]: { ...plan, ...(typeof patch === 'function' ? patch(plan) : patch) } } } : {}
  })
}

const patchCriterion = (plan: string, id: string, patch: Partial<Criterion>) =>
  patchPlan(plan, p => ({ criteria: p.criteria.map(c => (c.id === id ? { ...c, ...patch } : c)) }))

export interface Standing { proof: Criterion['proof']; at?: string; cause?: string; running?: boolean }

/** What a criterion is worth right now. It follows the files, so an edit anywhere shows here too. */
export function standing(c: Criterion, s: Data): Standing {
  if (c.session && c.check) {
    const files = s.files[c.session] ?? []
    const { state, words } = verdict({ ...s.sessions[c.session], state: 'finished' }, s.checks[c.session], files)
    return { proof: state === 'running' || state === 'working' ? 'none' : state, at: s.checks[c.session]?.at, cause: state === 'applies' ? undefined : words, running: state === 'running' }
  }
  if (c.running) return { proof: 'none', running: true }
  if ((c.proof === 'applies' || c.proof === 'failed') && c.covers) {
    const now = currentFile(s, c.covers)
    if (c.covers.seen !== undefined && now !== c.covers.seen) {
      return { proof: 'stale', at: c.at, cause: `The check ${c.proof === 'applies' ? 'passed' : 'failed'} at ${c.at}. Then ${c.covers.path.split('/').pop()} changed.` }
    }
  }
  return c
}

export function runPlanCheck(plan: string, criterion: string) {
  const c = data.get().plans[plan]?.criteria.find(x => x.id === criterion)
  if (!c?.check || c.running) return
  if (c.session) { runCheck(c.session); return }
  if (!c.covers) {
    patchCriterion(plan, criterion, { cause: 'There is no task branch to check yet.' })
    return
  }
  const files = data.get().files[c.covers.session]
  const seen = currentFile(data.get(), c.covers)
  patchCriterion(plan, criterion, { running: true })
  timers.set(plan + criterion, window.setTimeout(() => {
    const now = data.get().plans[plan]?.criteria.find(x => x.id === criterion)
    if (!now?.running || now.covers !== c.covers || now.check !== c.check) return
    const cause = c.find ? inspect(c.find, seen) : judgeCheck(c.check!, files)?.summary
    patchCriterion(plan, criterion, { running: false, proof: cause ? 'failed' : 'applies', at: exampleTime(), cause, covers: { ...c.covers!, seen } })
  }, 900))
}

/** A second model reads and gives its opinion. An opinion is never proof. */
export function askOpinion(plan: string, criterion: string) {
  const current = data.get().plans[plan]?.criteria.find(c => c.id === criterion)
  if (!current || current.asking) return
  patchCriterion(plan, criterion, { asking: true })
  timers.set('ask' + plan + criterion, window.setTimeout(() => {
    const p = data.get().plans[plan]
    const c = p?.criteria.find(c => c.id === criterion)
    if (c?.asking) patchCriterion(plan, criterion, { asking: false, opinion: review(p, c) })
  }, 1400))
}

export function createPlan(project = 'ferrywell'): string {
  const taken = data.get().plans
  let n = 1
  while (taken['goal-' + n]) n++
  const id = 'goal-' + n
  const plan: Plan = { id, title: 'New goal', project, goal: '', state: 'draft', tasks: [], criteria: [], uses: [] }
  data.set(s => ({ plans: { ...s.plans, [id]: plan }, planOrder: [id, ...s.planOrder] }))
  return id
}

watchPlans()
