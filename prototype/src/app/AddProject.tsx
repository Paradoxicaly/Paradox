import { ChevronLeft, CornerDownLeft, FolderOpen, GraduationCap, Plus, ShieldOff } from 'lucide-react'
import { useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { idFor } from '../client'
import { nameOf } from '../state/files'
import { startGuide } from '../state/guide'
import { startProject } from '../state/ui'
import { Access } from './Settings'

type Icon = typeof FolderOpen
function Choice({ icon: Icon, name, about, first, run }: { icon: Icon; name: string; about: string; first?: boolean; run: () => void }) {
  const id = useId()
  return (
    <button type="button" className={first ? 'choice first-choice' : 'choice'} data-focus={first} aria-labelledby={id} aria-describedby={id + 'about'} onClick={run}>
      <span className="tile"><Icon size={first ? 20 : 19} strokeWidth={1.6} /></span>
      <span className="grow"><b id={id}>{name}</b><span id={id + 'about'} className="quiet">{about}</span></span>
      {first && <span className="key" aria-hidden><CornerDownLeft size={13} strokeWidth={1.8} /></span>}
    </button>
  )
}

/** A project is a folder. You choose one you have, start with a name, or practice first. */
export function AddProject({ finish }: { finish: (run: () => void) => void }) {
  const pick = window.paradox?.pickFolder
  const [step, setStep] = useState<'choose' | 'folder' | 'name'>('choose')
  const [text, setText] = useState('')
  const field = useRef<HTMLInputElement>(null)
  const back = useRef(false)
  const list = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (step !== 'choose') field.current?.focus()
    else if (back.current) list.current?.querySelector('button')?.focus()
    back.current = true
  }, [step])
  const add = (path: string, name: string) => finish(() => startProject({ id: idFor(name), name, path, trust: 'trusted' }))
  const choose = async () => {
    if (!pick) { setText(''); setStep('folder'); return }
    const found = await pick()
    if (found) add(found, nameOf(found))
  }
  const typed = text.trim().replace(/\/$/, '')
  const path = step === 'name' && typed ? '~/Paradox/' + idFor(typed) : typed
  const submit = (e: FormEvent) => { e.preventDefault(); if (path) add(path, step === 'name' ? typed : nameOf(path)) }
  let body: ReactNode
  if (step === 'choose') body = (
    <div ref={list}>
      <Choice first icon={FolderOpen} name="Choose a folder" about="A website, an app, or anything else you work on" run={choose} />
      <p className="choices-or">Or begin another way</p>
      <div className="choices">
        <Choice icon={Plus} name="Start something new" about="Give it a name and begin with nothing" run={() => { setText(''); setStep('name') }} />
        <Choice icon={GraduationCap} name="Practice first" about="Change the page of a small bakery, two minutes" run={() => finish(startGuide)} />
      </div>
    </div>
  )
  else body = (
    <form onSubmit={submit}>
      <button type="button" className="form-back" onClick={() => setStep('choose')}><ChevronLeft size={16} strokeWidth={1.8} />Back</button>
      <label className="add-field">{step === 'name' ? 'What is it called?' : 'Where is it?'}
        <input ref={field} className="field" value={text} onChange={e => setText(e.target.value)} placeholder={step === 'name' ? 'My website' : '~/Documents/my-website'} />
      </label>
      <p className="add-where cut">{step === 'name' && path && 'Goes to ' + path}</p>
      <div className="form-end"><button type="submit" className="btn main" disabled={!path}>Add project<kbd>↩</kbd></button></div>
    </form>
  )
  return (
    <div className="form">
      {body}
      <Access icon={ShieldOff} where="in this folder" finish={finish} note="The prototype remembers only the name and opens nothing." />
    </div>
  )
}
