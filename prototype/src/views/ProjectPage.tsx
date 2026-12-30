import { useState } from 'react'
import { data, treeOf, useData } from '../client'
import { useSettings } from '../state/settings'
import { open, ui } from '../state/ui'
import { plural } from '../ui'
import './inbox.css'

const settings = [
  {
    path: '.claude/settings.json',
    effect: 'Claude Code can run imports and checks without asking. After edits it checks the station list. It can start every server in this folder.',
    scripts: ['scripts/check-stations.mjs', 'src/import.mjs'],
  },
  {
    path: '.codex/config.toml',
    effect: 'Codex can use the network and start the program that searches scanned pages.',
    scripts: ['scripts/scans-server.mjs'],
  },
  {
    path: '.mcp.json',
    effect: 'Claude Code can start the same search program. It reads pages in the samples folder.',
    scripts: ['scripts/scans-server.mjs'],
  },
  {
    path: 'package.json',
    effect: 'Installing packages runs a script that writes sample pages into this folder.',
    scripts: ['scripts/unpack-samples.mjs'],
  },
]

export function ProjectPage({ id }: { id: string }) {
  const project = useData(s => s.projects.find(p => p.id === id))
  const all = useData(s => s.sessions)
  const order = useData(s => s.order)
  const [later, setLater] = useState(false)
  const free = useSettings(s => s.free)
  if (!project) return null
  const files = treeOf({ project: id })
  const sessions = order.filter(x => all[x].project === id)
  const risks = settings.filter(({ path }) => files[path] && (path !== 'package.json' || files[path].includes('"postinstall"')))
  const trusted = project.trust === 'trusted'
  const trust = () => {
    data.set(s => ({ projects: s.projects.map(p => p.id === id ? { ...p, trust: 'trusted' } : p) }))
    setLater(false)
  }
  return (
    <div className="project" onKeyDown={e => {
      if (e.key !== 'Escape') return
      const detail = (e.target as HTMLElement).closest('details')
      if (detail) {
        detail.open = false
        detail.querySelector('summary')?.focus()
      } else if (!trusted) setLater(true)
    }}>
      <div className="project-page">
        <h1>{project.name}</h1>
        <p className="mono quiet">{project.path}</p>
        {!trusted ? (
          <section>
            <h2>{later ? 'Agents cannot start here.' : 'May agents work in this folder?'}</h2>
            <p>You can read the files without trusting the folder. Nothing has run.</p>
            {!later && <p>{free ? 'Agents work with all permissions open. They change files and run programs here without asking you first.' : 'Agents work with your permissions. They can change files and run programs you can run, and they ask before a risky step.'}</p>}
          </section>
        ) : (
          <>
            {project.offline && <section><h2>{project.offline}</h2><p>A message you write now stays a draft.</p></section>}
            <section>
              <h2>Sessions</h2>
              <p>{plural(sessions.length, 'session')}, {sessions.filter(x => all[x].state === 'working').length} working.</p>
              <div className="project-actions">
                <button type="button" className="btn main" disabled={!!project.offline} onClick={() => ui.set(s => ({ dialog: 'new', focus: { ...s.focus, project: id } }))}>New session</button>
                {sessions[0] && <button type="button" className="btn" onClick={() => open({ kind: 'session', id: sessions[0] })}>Open the latest</button>}
              </div>
            </section>
            <section>
              <h2>Access</h2>
              <p role="status">{free ? 'You trust this folder. Agents work here without asking.' : 'You trust this folder. Agents ask before a risky step.'}</p>
              <p>{id === 'ferrywell' ? 'Paradox gives agents only the Ferrywell folder of your notes.' : 'Paradox gives agents none of your notes.'}{free && ' With all permissions open, that is no wall.'}</p>
            </section>
          </>
        )}
        {!later && risks.length > 0 && (
          <section>
            <h2>Files that can run commands or change access</h2>
            {risks.map(({ path, effect, scripts }) => (
              <details className="risk" key={path}>
                <summary><code>{path}</code><span>{effect}</span></summary>
                <pre className="raw">{files[path]}</pre>
                {scripts.filter(file => file in files).map(file => (
                  <details key={file}>
                    <summary><code>{file}</code></summary>
                    <pre className="raw">{files[file]}</pre>
                  </details>
                ))}
              </details>
            ))}
          </section>
        )}
        {!trusted && (
          <div className="project-actions">
            {later ? <button type="button" className="btn" onClick={() => setLater(false)}>Review access</button> : (
              <>
                <button type="button" className="btn main" onClick={trust}>Trust this folder</button>
                <button type="button" className="btn" onClick={() => setLater(true)}>Not now</button>
                <p className="quiet">Trust applies only to this prototype. No session starts.</p>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
