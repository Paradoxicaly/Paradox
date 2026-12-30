import { useCallback, useState } from 'react'
import { outOfReach, useData } from '../client'
import { shell } from '../client/shell'
import { Term } from './Term'
import './terminal.css'

export function Shell({ session }: { session: string }) {
  const gone = useData(s => outOfReach(session, s))
  const program = shell(session)
  const [ended, setEnded] = useState(program.ended)
  const attach = useCallback<Parameters<typeof Term>[0]['attach']>(term => program.attach(term, () => setEnded(true)), [program])
  if (gone) return <div className="blank"><p>{gone}. A terminal can open here when the folder is back.</p></div>
  return (
    <div className="term-frame">
      <Term label="Terminal" attach={attach} />
      {ended && (
        <div className="term-end" role="status">
          <span>The shell ended. Its output stays here.</span>
          <button type="button" data-focus className="btn" onClick={() => { program.restart(); setEnded(false) }}>New shell</button>
        </div>
      )}
    </div>
  )
}

export function ShellTools({ session }: { session: string }) {
  const { folder } = shell(session)
  return <span className="meta cut" title={folder}>zsh, {folder}</span>
}
