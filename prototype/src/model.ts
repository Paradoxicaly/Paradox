// What the screens know. In the prototype invented data answers with these
// shapes. In M1 the host answers instead, and the screens stay the same.

export type AgentId = 'codex' | 'claude'

/** One set of words for sessions, tasks and checks. See docs/DESIGN_SYSTEM.md, "States". */
export type State = 'needs' | 'working' | 'finished' | 'interrupted' | 'failed' | 'unknown' | 'unreachable'

export interface Project {
  id: string
  name: string
  /** Shown to the user, always with a tilde. */
  path: string
  trust: 'trusted' | 'unasked'
  /** Set when the folder or its computer cannot be reached. */
  offline?: string
  /** The project of the tutorial. Nothing in it is yours. */
  practice?: boolean
}

export interface Session {
  id: string
  project: string
  title: string
  agent: AgentId
  model: string
  state: State
  /** Finished since you last looked. */
  unread?: boolean
  /** Minutes since the last activity. */
  ago: number
  branch: string
  place: 'worktree' | 'checkout'
  /** One line for the Inbox, written from records: what it changed or what it waits for. */
  summary: string
  /** Tasks of one plan work in one worktree. This names the session that owns it. */
  shares?: string
  /** The order this agent works on. The lead of the project started it, not you. */
  run?: string
}

/** Something you gave to an agent. You see a name, the agent gets the path. */
export interface Attached {
  name: string
  path: string
  kind: 'file' | 'image' | 'folder' | 'page'
  project?: string
  /** You pointed at this in the browser. The agent gets what stands there and where. */
  part?: { kind: string; words: string; path: string; html: string }
}

/** One piece of an order. It starts when everything it waits for has finished. */
export interface Job {
  id: string
  title: string
  agent: AgentId
  after: string[]
  /** Cannot start before you answered the question of the order. */
  asks?: boolean
  session?: string
}

/** What you asked for in one project, and who does which part of it. */
export interface Run {
  id: string
  project: string
  goal: string
  at: string
  files: Attached[]
  jobs: Job[]
  question?: { text: string; why: string; options: string[]; answer?: number }
  /** Set when every job has finished. */
  result?: string
  /** Your decision about the result. Until then nothing in your own files has changed. */
  kept?: boolean
  stopped?: boolean
  /** Finished since you last looked. */
  unread?: boolean
}

/** Something no agent can do. */
export interface Todo { id: string; project: string; title: string; why: string }

export type Said =
  | { by: 'you'; at: string; text: string; files: Attached[] }
  | { by: 'orchestrator'; at: string; text: string; runs?: string[]; /** An order that has just finished. */ done?: string; /** Projects to choose from. */ which?: { goal: string; files: Attached[] }; /** There is no project yet. */ start?: boolean }

/** The committed files of a project: path to full text. */
export type Tree = Record<string, string>

export interface Change {
  path: string
  /** null when the file is new. */
  before: string | null
  /** null when the file is deleted. */
  after: string | null
  /** The old path of a renamed file. */
  from?: string
  /** Sizes in bytes. Set for files that are not text. */
  binary?: { before: number; after: number }
}

export type Step =
  | { do: 'read'; path: string; lines?: string }
  | { do: 'search'; query: string; hits: number }
  | { do: 'edit'; path: string; add: number; del: number }
  | { do: 'run'; command: string; ok: boolean; seconds: number; output: string }

export interface Approval {
  id: string
  /** What the agent wants, as one plain sentence. */
  title: string
  command: string
  where: string
  /** Why the agent asks, in its words. */
  why: string
  /** What happens if you allow it, in Paradox's words. */
  effect: string
}

export type Item =
  | { kind: 'you'; text: string; at: string }
  /** `text` is Markdown: paragraphs, lists, **bold**, `code`, fenced code. */
  | { kind: 'agent'; text: string; at: string }
  | { kind: 'work'; steps: Step[]; seconds: number }
  | { kind: 'approval'; approval: Approval; answer?: 'allowed' | 'denied' | 'expired' }
  | { kind: 'notice'; tone: 'plain' | 'failed'; text: string }

/** What a command-line agent has printed so far, oldest first. */
export type TerminalLine =
  | { you: string }
  | { say: string }
  | { tool: string; target: string; result?: string[] }

export interface Note {
  id: string
  title: string
  /** 'Ferrywell', 'Potting Shed', 'Reading' or '' for the top level. */
  folder: string
  /** Complete Markdown source, with frontmatter where the note has any. */
  body: string
  /** Minutes since the last edit. */
  ago: number
}

export interface Task {
  id: string
  title: string
  detail?: string
  agent: AgentId
  session?: string
  done: boolean
}

export interface Opinion {
  model: string
  verdict: 'Met' | 'Not met' | 'Cannot tell'
  reason: string
  looked: string
}

export interface Criterion {
  id: string
  text: string
  /** Name of the check that proves it. A criterion without one has to be judged by a person. */
  check?: string
  proof: 'applies' | 'stale' | 'failed' | 'none'
  at?: string
  /** Why the proof no longer applies, as one sentence. */
  cause?: string
  /** The session whose files the check looks at. */
  session?: string
  /** For a check that is not a session's own: the file it depends on, and the text it saw. */
  covers?: { session: string; path: string; seen?: string | null }
  running?: boolean
  opinion?: Opinion
  asking?: boolean
}

export interface Plan {
  id: string
  title: string
  project: string
  goal: string
  state: 'progress' | 'draft' | 'done'
  tasks: Task[]
  criteria: Criterion[]
  /** Note ids the plan relies on. */
  uses: string[]
  /** What the planner did while it wrote the draft. It only reads. */
  log?: Step[]
  drafting?: boolean
  question?: { text: string; why: string; options: string[]; answer?: number }
}

export interface Comment {
  id: string
  path: string
  /** First and last line in the new version. */
  from: number
  to: number
  /** The text of the first line when the comment was written. */
  code: string
  text: string
  outdated?: boolean
}

/** Lines of code as they were when you saved them to a note. */
export interface SavedCode {
  session: string
  path: string
  from: number
  text: string
  at: string
}
