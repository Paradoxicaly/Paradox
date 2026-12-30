import { data, useData, worktreeOf } from '../client'
import type { AgentId, Session } from '../model'
import { active, going, runState } from '../client/orchestra'
import type { View } from '../state/ui'
import { Mark } from '../ui'
import { inboxCount } from '../views/Inbox'

export const agentName = (agent: AgentId) => (agent === 'codex' ? 'Codex' : 'Claude Code')

const names: Partial<Record<View['kind'], string>> = {
  changes: 'Changes', files: 'Files', shell: 'Terminal', preview: 'Preview', proof: 'Evidence', links: 'Linked work', history: 'History', inbox: 'Inbox', home: 'Orchestrator', board: 'Projects', browser: 'Browser',
}

export function titleOf(view: View): string {
  const s = data.get()
  if (view.kind === 'session') return s.sessions[view.id]?.title ?? ''
  if (view.kind === 'plan') return s.plans[view.id]?.title ?? ''
  if (view.kind === 'note') return s.notes[view.id]?.title ?? ''
  if (view.kind === 'project' || view.kind === 'team') return s.projects.find(p => p.id === view.id)?.name ?? ''
  return names[view.kind] ?? ''
}

/** What a tab or a pane title says. */
export function Title({ view }: { view: View }) {
  useData(s => (view.kind === 'note' ? s.notes[view.id]?.title : view.kind === 'plan' ? s.plans[view.id]?.title : null))
  const session = useData(s => (view.kind === 'session' ? s.sessions[view.id] : undefined))
  const count = useData(s => (view.kind === 'changes' ? s.files[worktreeOf(view.session)]?.length ?? 0 : view.kind === 'inbox' ? inboxCount(s) : 0))
  const team = useData(s => {
    if (view.kind !== 'team') return undefined
    const { runs, needs } = going(view.id, s)
    const run = runs.find(active)
    return needs ? 'needs' : run ? runState(run, s) : runs.some(r => r.unread) ? 'finished' : undefined
  })
  const title = titleOf(view)
  return (
    <>
      {session && (session.state !== 'finished' || session.unread) && <Mark state={session.state} unread={session.unread} />}
      {team && <Mark state={team} />}
      <span className="cut" title={title}>{title}</span>
      {count > 0 && <span className="count">{count}</span>}
    </>
  )
}

export function placeOf(session: Session): string {
  if (session.place === 'checkout') return 'your checkout'
  return session.branch.split('/').pop() ?? session.branch
}
