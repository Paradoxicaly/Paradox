import { ArrowDown, ArrowUp, ChevronRight, Square, X } from 'lucide-react'
import { memo, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { data, filesOf, onReset, outOfReach, treeOf, useData, worktreeOf } from '../client'
import { endCommand, removeQueued, send, stop, targetOf, useDoing } from '../client/turns'
import type { Item, Session, Step } from '../model'
import { jumpTo, openBeside, workspace } from '../state/ui'
import { IconButton, plural } from '../ui'
import { ApprovalCard } from './ApprovalCard'
import { Copy, Prose, words, type FileLink } from './Prose'
import './conversation.css'

const verbs: Record<Step['do'], string> = { read: 'Read', search: 'Searched', edit: 'Edited', run: 'Ran' }

function summary(steps: Step[]): string {
  const of = (kind: Step['do']) => steps.filter(s => s.do === kind)
  const edited = new Set(of('edit').map(targetOf)).size
  const parts = [
    edited && 'edited ' + plural(edited, 'file'),
    of('run').length && 'ran ' + plural(of('run').length, 'command'),
    of('read').length && 'read ' + plural(of('read').length, 'file'),
    of('search').length && 'searched ' + (of('search').length > 1 ? of('search').length + ' times' : 'once'),
  ].filter(Boolean) as string[]
  const text = parts.join(', ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function showFile(id: string, path: string, line: number, changed: boolean) {
  workspace.current?.restoreTabset()
  // Last turn can omit migrations and images from a large diff.
  const inChanges = changed && !/migrations|\.png$/.test(path)
  jumpTo(id, path, line, inChanges ? 'changes' : 'files')
}

function StepRow({ step, session }: { step: Step; session: string }) {
  const [open, setOpen] = useState(false)
  if (step.do === 'run') {
    return (
      <li onKeyDown={e => {
        if (open && e.key === 'Escape') {
          e.stopPropagation()
          setOpen(false)
          e.currentTarget.querySelector('button')?.focus()
        }
      }}>
        <button type="button" className="step" aria-expanded={open} onClick={() => setOpen(!open)}>
          <span className="step-verb">{verbs.run}</span><code>{step.command}</code>
          <span className={'step-end ' + (step.ok ? 'faint' : 'step-failed')}>{step.ok ? step.seconds + ' s' : 'failed'}</span>
        </button>
        {open && <div className="run-output"><Copy text={step.output} what="output" /><pre className="raw">{step.output}</pre></div>}
      </li>
    )
  }
  const changed = step.do === 'edit'
  const go = () => {
    if (step.do === 'search') return
    showFile(session, step.path, changed ? 1 : parseInt(step.lines ?? '') || 1, changed)
  }
  return (
    <li>
      <button type="button" className="step" onClick={go} disabled={step.do === 'search'}>
        <span className="step-verb">{verbs[step.do]}</span><code>{targetOf(step)}</code>
        <span className="step-end faint">
          {step.do === 'search' && plural(step.hits, 'match', 'matches')}
          {step.do === 'read' && step.lines}
          {changed && <><span className="plus">+{step.add}</span> <span className="minus">−{step.del}</span></>}
        </span>
      </button>
    </li>
  )
}

function Work({ item, session }: { item: Extract<Item, { kind: 'work' }>; session: string }) {
  const commands = item.steps.filter(s => s.do === 'run')
  const failed = commands.filter(s => !s.ok).length
  const [open, setOpen] = useState(false)
  const time = item.seconds > 90 ? Math.round(item.seconds / 60) + ' min' : item.seconds + ' s'
  return (
    <div className="work-line" onKeyDown={e => {
      if (open && e.key === 'Escape') {
        setOpen(false)
        e.currentTarget.querySelector('button')?.focus()
      }
    }}>
      <button type="button" className="work-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <ChevronRight size={13} strokeWidth={1.8} className={open ? 'turned' : ''} />
        <span>{summary(item.steps)}</span>
        {failed > 0 && <span className={commands.at(-1)?.ok ? 'faint' : 'step-failed'}>{failed} failed</span>}
        <span className="faint num">{time}</span>
      </button>
      {open && <ul className="steps">{item.steps.map((s, i) => <StepRow key={i} step={s} session={session} />)}</ul>}
    </div>
  )
}

function Message({ item, file, writing }: { item: Extract<Item, { kind: 'agent' | 'you' }>; file: FileLink; writing?: boolean }) {
  const you = item.kind === 'you'
  return (
    <article className={'said ' + item.kind}>
      <header className="meta">
        <span>{you ? 'You' : 'Codex reports'}</span>
        <time>{item.at}</time>
        {!writing && <Copy text={item.text} what={you ? 'message' : 'report'} />}
      </header>
      {you ? <p>{words(item.text, file, true)}</p> : <Prose text={item.text} file={file} />}
    </article>
  )
}

const Entry = memo(function Entry({ item, session, file }: { item: Item; session: string; file: FileLink }) {
  switch (item.kind) {
    case 'you':
    case 'agent': return <Message item={item} file={file} />
    case 'work': return <Work item={item} session={session} />
    case 'approval': return <ApprovalCard session={session} item={item} />
    case 'notice': return <p className="notice" data-tone={item.tone}>{item.text}</p>
  }
})

function useMentions(session: Session, text: string, cursor: number) {
  const notes = useData(s => s.notes)
  const files = useData(s => s.files[worktreeOf(session.id)])
  return useMemo(() => {
    const match = /(?:^|\s)@([^\s@]*)$|\[\[([^\[\]\n]*)$/.exec(text.slice(0, cursor))
    if (!match) return null
    const note = match[2] !== undefined
    const query = match[2] ?? match[1]
    const keys = query.toLowerCase()
    const list: { name: string; detail?: string; insert: string }[] = []
    if (note) {
      const names = new Set<string>()
      const duplicates = new Set<string>()
      for (const n of Object.values(notes)) {
        if (names.has(n.title)) duplicates.add(n.title)
        names.add(n.title)
      }
      for (const n of Object.values(notes)) {
        const path = n.folder + '/' + n.title
        if (!path.toLowerCase().includes(keys)) continue
        list.push({ name: n.title, detail: n.folder, insert: (duplicates.has(n.title) ? path : n.title) + ']]' })
        if (list.length === 20) break
      }
    } else {
      const paths = new Set([...(files ?? []).map(f => f.path), ...Object.keys(treeOf(session))])
      for (const f of files ?? []) {
        if (f.after === null) paths.delete(f.path)
        if (f.from) paths.delete(f.from)
      }
      for (const path of paths) {
        if (!path.toLowerCase().includes(keys)) continue
        list.push({ name: path, insert: path })
        if (list.length === 20) break
      }
    }
    return { from: cursor - query.length, list, note }
  }, [session, text, cursor, notes, files])
}

function Composer({ session, away, latest }: { session: Session; away: boolean; latest: () => void }) {
  const { id, state } = session
  const text = useData(s => s.drafts[id]) ?? ''
  const queued = useData(s => s.queued[id])
  const offline = useData(s => outOfReach(id, s))
  const working = state === 'working'
  const busy = working || state === 'needs'
  const field = useRef<HTMLTextAreaElement>(null)
  const caret = useRef<number | null>(null)
  const [cursor, setCursor] = useState(0)
  const [at, setAt] = useState(0)
  const [hide, setHide] = useState(true)
  const choices = useId()
  const mentions = useMentions(session, text, cursor)
  const open = hide ? null : mentions
  const count = open?.list.length ?? 0
  const chosen = Math.min(at, count - 1)
  const write = (value: string) => data.set(s => ({ drafts: { ...s.drafts, [id]: value } }))
  const canSend = !offline && !!text.trim()

  useLayoutEffect(() => {
    if (caret.current === null) return
    field.current?.setSelectionRange(caret.current, caret.current)
    caret.current = null
  }, [text])
  useLayoutEffect(() => {
    if (chosen >= 0) document.getElementById(choices + chosen)?.scrollIntoView({ block: 'nearest' })
  }, [chosen, choices])

  const submit = (now = false) => {
    if (!canSend) return
    send(id, text, now)
    write('')
    setHide(true)
    setCursor(0)
    field.current?.focus()
  }
  const choose = (value: string) => {
    if (!open) return
    const tail = text.slice(cursor)
    const rest = open.note ? tail.replace(/^\]\]?/, '') : tail
    const before = text.slice(0, open.from) + value + (/^\s/.test(rest) ? '' : ' ')
    caret.current = before.length
    write(before + rest)
    setHide(true)
  }
  const keys = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return
    if (open && e.key === 'Escape') { e.preventDefault(); setHide(true); return }
    if (open && count && !e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        setAt((chosen + (e.key === 'ArrowDown' ? 1 : count - 1)) % count)
        return
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault()
        if (!e.repeat) choose(open.list[chosen].insert)
        return
      }
    }
    if (e.key === 'ArrowUp' && !text && !e.shiftKey && !e.metaKey && !e.altKey && !e.ctrlKey) {
      const previous = data.get().items[id]?.findLast(item => item.kind === 'you')
      if (previous?.kind === 'you') {
        e.preventDefault()
        write(previous.text)
        setHide(true)
      }
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.altKey && !e.ctrlKey) {
      e.preventDefault()
      if (!e.repeat) submit(e.metaKey && working)
    }
  }
  const hint = offline ? offline + '. Write a draft.' : busy ? 'Write a message for the next turn.' : 'Message Codex. @ for files, [[ for notes.'
  return (
    <div className="composer">
      {!!queued?.length && (
        <div className="queue" aria-label="Unsent messages">
          {queued.map((message, i) => (
            <div className="queued" key={i}>
              <span className="faint">{message.auto ? 'Next' : 'Unsent'}</span>
              <span className="cut grow" title={message.text}>{message.text}</span>
              <button type="button" className="btn quiet" onClick={() => {
                write(text ? text + '\n' + message.text : message.text)
                removeQueued(id, message)
                field.current?.focus()
              }}>{text ? 'Add to draft' : 'Edit'}</button>
              <IconButton icon={X} label="Do not send" size={13} onClick={() => removeQueued(id, message)} />
            </div>
          ))}
        </div>
      )}
      {open && (
        <div id={choices} className="mentions menu" role="listbox" aria-label={open.note ? 'Notes' : 'Files'}>
          {!count && <div className="menu-label">{open.note ? 'No matching notes' : 'No matching files'}</div>}
          {open.list.map((entry, i) => (
            <div key={i} id={choices + i} role="option" aria-selected={i === chosen} className="menu-item" title={entry.name}
              onMouseDown={e => e.preventDefault()} onClick={() => choose(entry.insert)} onMouseMove={() => setAt(i)}>
              <span className="cut grow">{entry.name}</span>{entry.detail && <span className="cut faint">{entry.detail}</span>}
            </div>
          ))}
        </div>
      )}
      <div className="composer-box">
        <textarea
          ref={field} data-focus rows={1} value={text} aria-label="Message Codex" placeholder={hint}
          aria-autocomplete="list" aria-controls={open ? choices : undefined} aria-activedescendant={chosen >= 0 ? choices + chosen : undefined}
          onChange={e => { write(e.target.value); setCursor(e.target.selectionStart); setAt(0); setHide(false) }}
          onSelect={e => setCursor(e.currentTarget.selectionStart)} onKeyDown={keys} onBlur={() => setHide(true)}
        />
        <div className="composer-row">
          {away && !open && <button type="button" className="btn quiet latest" aria-label="Latest" onClick={latest}><ArrowDown size={13} strokeWidth={2} /><span>Latest</span></button>}
          <span className="meta cut">{session.model}</span>
          <span className="grow" />
          {busy && !offline && <button type="button" className="btn quiet stop" onClick={() => stop(id)} title="Stop this turn"><Square size={9} fill="currentColor" strokeWidth={0} />Stop</button>}
          {working && canSend && <button type="button" className="btn" title="Send during this turn (⌘↩)" onClick={() => submit(true)}>Send now</button>}
          {busy
            ? canSend && <button type="button" className="btn main" title="Send after this turn (↩)" onClick={() => submit()}>Send next</button>
            : <button type="button" className="send" disabled={!canSend} aria-label="Send" title="Send (↩)" onClick={() => submit()}><ArrowUp size={15} strokeWidth={2.2} /></button>}
        </div>
      </div>
    </div>
  )
}

export function Outcome({ session }: { session: Session }) {
  const check = useData(s => s.checks[worktreeOf(session.id)])
  const gone = useData(s => outOfReach(session.id, s))
  const message = gone
    ? gone + '. A message you write stays here as a draft.'
    : session.state === 'unknown'
      ? 'The last result is unknown. A new message starts another turn.'
      : session.state === 'failed'
        ? check?.failure && !check.cause ? check.failure.summary + ' Review the changes and run the check again.' : 'The turn failed. Check the last output and review the files before trying again.'
        : session.state === 'interrupted'
          ? 'Review the edits or send a message to continue.'
          : ''
  return message ? <p className="outcome">{message}</p> : null
}

const recent = new Map<string, number>()
onReset(() => recent.clear())

export function Conversation({ session }: { session: Session }) {
  const { id } = session
  const items = useData(s => s.items[id])
  const partial = useData(s => s.partial[id])
  const command = useData(s => s.running[id])
  const doing = useDoing(id)
  const scroller = useRef<HTMLDivElement>(null)
  const follow = useRef(!recent.has(id))
  const size = useRef({ width: 0, height: 0 })
  const [away, setAway] = useState(!follow.current)
  const latest = () => {
    const box = scroller.current!
    follow.current = true
    recent.delete(id)
    box.scrollTop = box.scrollHeight
    setAway(false)
  }

  useLayoutEffect(() => {
    const box = scroller.current!
    box.scrollTop = recent.get(id) ?? box.scrollHeight
    const watch = new ResizeObserver(() => {
      if (!box.clientHeight) return
      size.current = { width: box.clientWidth, height: box.clientHeight }
      if (follow.current) box.scrollTop = box.scrollHeight
    })
    watch.observe(box)
    return () => watch.disconnect()
  }, [id])
  useLayoutEffect(() => {
    const box = scroller.current!
    const selection = window.getSelection()
    if (!selection?.isCollapsed && box.contains(selection?.anchorNode ?? null)) {
      follow.current = false
      recent.set(id, box.scrollTop)
      setAway(true)
    }
    if (follow.current) box.scrollTop = box.scrollHeight
  }, [items, partial, doing, command, session.state])

  const file = useCallback<FileLink>(name => {
    if (name.startsWith('[[')) {
      const title = name.slice(2, -2).split(/[|#]/)[0].toLowerCase()
      const note = Object.values(data.get().notes).find(n => (title.includes('/') ? n.folder + '/' + n.title : n.title).toLowerCase() === title)
      return note ? () => { workspace.current?.restoreTabset(); openBeside({ kind: 'note', id: note.id }) } : null
    }
    const target = name.replace(/^(@|\.\/|paradox:\/\/code\/)/, '')
    const prefix = target.split(/(?::\d+|#L\d+|\?line=\d+)/)[0]
    const line = Number(/^(?::|#L|\?line=)(\d+)/.exec(target.slice(prefix.length))?.[1]) || 1
    if (!prefix.includes('.')) return null
    const matches = (path: string) => path === prefix || path.endsWith('/' + prefix)
    const changed = filesOf(id).find(f => matches(f.path))
    const path = changed?.path ?? Object.keys(treeOf(session)).find(matches)
    if (!path) return null
    return () => showFile(id, path, line, !!changed)
  }, [id, session.project])

  const entries = useMemo(() => items?.map((item, i) => <Entry key={i} item={item} session={id} file={file} />), [items, id, file])
  return (
    <div className="conversation">
      <div className="talk" tabIndex={0} role="region" aria-label="Conversation" ref={scroller} onScroll={e => {
        const box = e.currentTarget
        if (!box.clientHeight) return
        // During a resize Chrome can scroll before the observer sees the new pane.
        if (follow.current && (box.clientHeight !== size.current.height || box.clientWidth !== size.current.width)) return
        const end = box.scrollHeight - box.scrollTop - box.clientHeight < 2
        follow.current = end
        if (end) recent.delete(id)
        else recent.set(id, box.scrollTop)
        setAway(!end)
      }}>
        <div className="column">
          {!entries?.length && !partial && !doing && (
            <div className="first">
              <h2>{session.title}</h2>
              <p className="quiet">{session.ago || session.summary ? 'This example has no earlier messages.' : session.place === 'worktree' ? 'Codex works in a separate copy on ' + session.branch + '. Your checkout stays as it is.' : 'Codex works directly in your checkout.'}</p>
            </div>
          )}
          {entries}
          {partial !== undefined && <Message item={{ kind: 'agent', at: '', text: partial }} file={file} writing />}
          {doing && partial === undefined && <p className="doing" role="status">{doing}</p>}
          <Outcome session={session} />
        </div>
      </div>
      {command && (
        <div className="running-command" role="status">
          <span>Development server <code>{command}</code> {session.state === 'working' ? 'is running.' : 'is still running.'}</span>
          <button type="button" className="btn" onClick={() => endCommand(id)}>End command</button>
        </div>
      )}
      <Composer session={session} away={away} latest={latest} />
    </div>
  )
}
