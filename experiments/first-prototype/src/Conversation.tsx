import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ArrowRight, ArrowUp, AtSign, Check, ChevronDown, ChevronRight, CircleAlert, FileCode2, Files, ListTree, MoreHorizontal, Paperclip, Square, SquareTerminal, UserRound, Waves, X } from 'lucide-react'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'
import { sessions } from './fixtures'
import './conversation.css'

interface Props {
  id: number
  title: string
  provider: string
  feedback?: { text: string; serial: number }
  onResolve: () => void
  onChanges: () => void
  compact?: boolean
}
interface Message { author: 'You' | 'Codex'; text: string }
type Decision = 'pending' | 'allowed' | 'denied'
type Run = 'ready' | 'streaming' | 'interrupted' | 'offline'
interface Thread {
  messages: Message[]
  decision?: Decision
  run: Run
  partial: string
  target: string
  attachment: string
  activity: boolean
}
const threads = new Map<number, Thread>()
const drafts = new Map<number, string>()
const reviewed = new Set<string>()
const terminalInputs = new Map<number, string>()
const terminalDecisions = new Map<number, string>()
const files = ['holds.ts', 'seat-map.tsx', 'holds.test.ts']
const testFiles = ['fares.ts', 'fares.test.ts']
const localFiles = (id: number) => id === 0 ? files : id === 2 ? testFiles : id === 6 ? ['boarding-totals.ts', 'boarding-totals.test.ts'] : ['session-notes.md']
function draftKey(id: number) { return 'paradox.m0.conversation.draft.' + id }
function initialDraft(id: number) {
  if (id >= 200) return drafts.get(id) ?? ''
  try { return drafts.get(id) ?? localStorage.getItem(draftKey(id)) ?? '' } catch { return drafts.get(id) ?? '' }
}
function initialThread(id: number): Thread {
  return threads.get(id) ?? { messages: [], run: id === 10 ? 'interrupted' : 'ready', partial: '', target: '', attachment: '', activity: false }
}
function modelReply(prompt: string, id: number) {
  if (id >= 200) return 'Your message was received in this simulated session.'
  if (id === 0 && /comment|line 42|two tabs|race/i.test(prompt)) return 'I’ll check the two-tab case against the expiry boundary. The fixture holds the same seat in both tabs, advances the server clock, and verifies that only one payment can claim it.'
  if (/test|check|proof/i.test(prompt)) return 'I would start with the boundary case, then verify the value the page receives. The Changes pane links each check to the version of the code it covers.'
  if (id === 0) return 'The hold expires against the server clock. The page can close or go to sleep without extending it. To inspect the exact expiry condition, open holds.ts in Changes.'
  if (id === 2) return 'I’ll keep passenger type and vehicle class separate in the fare table, then compare the resulting prices against the sample crossings.'
  return 'I’ve added your direction to this session. The next step is to check it against the current change and its acceptance criteria.'
}
function Author({ user = false, time }: { user?: boolean; time?: string }) {
  return <div className="cv-author"><span className={user ? 'cv-avatar cv-person' : 'cv-avatar cv-agent'}>{user ? <UserRound size={13} /> : <Waves size={15} />}</span><strong>{user ? 'You' : 'Codex'}</strong>{time && <time>{time}</time>}</div>
}
function Activity({ id, open, toggle }: { id: number; open: boolean; toggle: () => void }) {
  const isFare = id === 2
  const boarding = id === 6
  const readOnly = isFare || boarding
  const command = boarding ? 'pnpm test boarding-totals' : isFare ? 'pnpm test fares' : 'pnpm test holds'
  const output = boarding ? 'Expected 17 boardings, received 18.\n1 suite failed' : isFare ? 'Fixture missing: vehicle_class\n1 suite failed' : 'holds.test.ts\n6 passed · 0 failed'
  return <div className="cv-activity"><button type="button" aria-expanded={open} onClick={toggle}><ListTree size={15}/><span>{readOnly ? 'Read 2 files, ran a command' : 'Edited 3 files, ran a command'}</span>{open ? <ChevronDown size={13}/> : <ChevronRight size={13}/>}</button>
    {open && <div className="cv-activity-log">{localFiles(id).slice(0, readOnly ? 2 : 3).map(f => <div key={f}><FileCode2 size={13}/><span>{f}</span><small>{readOnly ? 'Read' : 'Edited'}</small></div>)}<div><SquareTerminal size={13}/><span>{command}</span><small className={readOnly ? 'cv-error' : ''}>{readOnly ? 'Exit 1' : 'Exit 0'}</small></div><pre>{output}</pre></div>}
  </div>
}
function NativeTerminal({ id, title, compact, feedback, onResolve, onChanges }: Props) {
  const panel = useRef<HTMLDivElement>(null)
  const terminal = useRef<Terminal | undefined>(undefined)
  const action = useRef(onResolve)
  action.current = onResolve
  const [decision, setDecision] = useState(terminalDecisions.get(id) ?? '')
  const [reviewDraft, setReviewDraft] = useState(() => initialDraft(id))
  const [copied, setCopied] = useState(false)
  function updateReview(value: string) {
    drafts.set(id, value)
    try { if (id < 200) localStorage.setItem(draftKey(id), value) } catch { /* Keep the in-memory draft. */ }
    setReviewDraft(value)
    setCopied(false)
  }
  useEffect(() => {
    if (!feedback || reviewed.has(id + '/' + feedback.serial) || !feedback.text.trim()) return
    reviewed.add(id + '/' + feedback.serial)
    updateReview([initialDraft(id), feedback.text].filter(Boolean).join('\n'))
  }, [feedback, id])
  useEffect(() => {
    const node = panel.current
    if (!node) return
    const css = () => getComputedStyle(node)
    const value = (key: string) => css().getPropertyValue(key).trim()
    const theme = () => ({ background: value('--canvas'), foreground: value('--ink'), cursor: value('--ink'), black: value('--secondary'), brightBlack: value('--secondary'), yellow: value('--warning'), blue: value('--proof'), selectionBackground: value('--selected') })
    const term = new Terminal({ fontFamily: value('--mono') || 'monospace', fontSize: compact ? 12 : 13, lineHeight: 1.42, cursorBlink: false, cursorStyle: 'bar', theme: theme(), convertEol: true, scrollback: 150, screenReaderMode: true })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.open(node)
    terminal.current = term
    const resize = new ResizeObserver(() => { if (node.clientWidth && node.clientHeight) fit.fit() })
    resize.observe(node)
    const style = new MutationObserver(() => { term.options.theme = theme() })
    style.observe(document.documentElement, { attributes: true, subtree: true, attributeFilter: ['data-theme', 'data-layout'] })
    if (node.clientWidth && node.clientHeight) fit.fit()
    term.writeln('\x1b[1mClaude Code\x1b[0m')
    term.writeln('\x1b[90m' + ('~/' + (id >= 200 ? 'Ferrywell' : sessions(id + 1)[id]?.project ?? 'Workspace')) + '\x1b[0m\r\n')
    if (id < 200) term.writeln('› ' + (id === 1 ? 'Keep late-night crossings on the right service day.' : id === 3 ? 'Only notify me once for each frost alert.' : title))
    term.writeln('')
    if (id >= 200) {
      term.write('› ')
    } else if (id === 1) {
      term.writeln('The 00:10 crossing can disappear at the day boundary.')
      term.writeln('I’ll use local calendar boundaries to select departures.\r\n')
      term.writeln('  Read    crossings.ts')
      term.writeln('  Edit    crossings.ts\r\n')
      if (!terminalDecisions.has(id)) {
        term.writeln('\x1b[33m! Permission requested\x1b[0m')
        term.writeln('  Run the service-day fixture in this worktree?')
        term.writeln('  pnpm test crossings.test.ts\r\n')
        term.write('Allow once? [y/n] ')
      } else term.writeln(terminalDecisions.get(id) === 'allowed' ? 'Allowed once. Service-day fixture passed.\r\n› ' : 'Request denied. Command skipped.\r\n› ')
    } else {
      term.writeln(id === 3 ? 'I kept one warning for each overnight cold spell.' : 'The local session is ready for review.')
      term.writeln(id === 3 ? '  Edited  frost.ts\r\n  Ran     pnpm test frost' : '  Reviewed the current task.')
      term.writeln('\r\nTurn finished.'); term.write('› ')
    }
    let input = terminalInputs.get(id) ?? ''
    if (input) term.write(input)
    const handle = term.onData(data => {
      if (data === '\x03') { input = ''; terminalInputs.delete(id); term.write('^C\r\n' + (id === 1 && !terminalDecisions.has(id) ? 'Allow once? [y/n] ' : '› ')); return }
      for (const ch of data) {
        if (ch === '\r' || ch === '\n') {
          const reply = input.trim().toLowerCase()
          term.write('\r\n')
          if (id === 1 && !terminalDecisions.has(id)) {
            if (['y','yes','n','no'].includes(reply)) {
              const next = reply.startsWith('y') ? 'allowed' : 'denied'
              terminalDecisions.set(id, next); setDecision(next)
              term.writeln(next === 'allowed' ? 'Allowed once.\r\n1 service-day fixture passed.' : 'Request denied. Command skipped.')
              action.current()
              term.write('\r\n› ')
            } else term.write('Type y or n and press Enter.\r\nAllow once? [y/n] ')
          } else { if (reply) term.writeln('Demo terminal · input received.'); term.write('› ') }
          input = ''
        } else if (ch === '\x7f' || ch === '\b') {
          if (input) { input = input.slice(0, -1); term.write('\b \b') }
        } else if (ch >= ' ' && ch !== '\x7f' && input.length < 300) { input += ch; term.write(ch) }
      }
      terminalInputs.set(id, input)
    })
    return () => { handle.dispose(); style.disconnect(); resize.disconnect(); terminal.current = undefined; term.dispose() }
  }, [id, title, compact])
  const waiting = id === 1 && !decision
  return <section className={'cv-thread cv-native' + (compact ? ' cv-compact' : '')} aria-label={title + ' terminal'}>
    <div className="cv-terminal-bar"><span><SquareTerminal size={14}/>Terminal</span><span>Simulated session</span></div>
    <div className="cv-xterm" ref={panel}/>
    {reviewDraft && <div className="cv-native-draft"><label>Review draft<textarea value={reviewDraft} onChange={e => updateReview(e.target.value)}/></label><div><button onClick={() => updateReview('')}>Dismiss</button><button onClick={async () => { try { await navigator.clipboard.writeText(reviewDraft); setCopied(true) } catch { const field = panel.current?.parentElement?.querySelector<HTMLTextAreaElement>('.cv-native-draft textarea'); field?.focus(); field?.select() } }}>{copied ? 'Copied' : 'Copy for terminal'}</button></div></div>}
    <div className="cv-terminal-foot"><span className={waiting ? 'cv-warning' : ''}>{waiting ? 'Waiting for terminal input' : decision === 'denied' ? 'Request denied' : id >= 200 ? 'Ready for input' : 'Turn finished'}</span><button onClick={() => waiting || id >= 200 ? terminal.current?.focus() : onChanges()}>{waiting || id >= 200 ? 'Focus terminal' : 'View changes'} <ArrowRight size={13}/></button></div>
  </section>
}
function Chat({ id, title, feedback, onResolve, onChanges, compact }: Props) {
  const [state, setState] = useState<Thread>(() => initialThread(id))
  const [draft, setDraft] = useState(() => initialDraft(id))
  const [menu, setMenu] = useState<'files'|'mentions'|'fixtures' | null>(null)
  const [away, setAway] = useState(false)
  const scroll = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const popover = useRef<HTMLDivElement>(null)
  function write(value: string) {
    drafts.set(id, value)
    try { if (id < 200) localStorage.setItem(draftKey(id), value) } catch { /* Retain the in-memory draft. */ }
    setDraft(value)
  }
  useLayoutEffect(() => { threads.set(id, state) }, [id, state])
  useEffect(() => {
    if (!feedback || reviewed.has(id + '/' + feedback.serial) || !feedback.text.trim()) return
    reviewed.add(id + '/' + feedback.serial)
    const previous = initialDraft(id)
    write(previous ? previous + '\n' + feedback.text : feedback.text)
    input.current?.focus()
  }, [feedback, id])
  useEffect(() => {
    if (!menu) return
    const close = (e: PointerEvent) => { if (!popover.current?.contains(e.target as Node)) setMenu(null) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setMenu(null); input.current?.focus() } }
    document.addEventListener('pointerdown', close); document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', esc) }
  }, [menu])
  useEffect(() => {
    if (state.run !== 'streaming') return
    const delay = state.partial.length === 56 ? 600 : 45
    const timeout = window.setTimeout(() => setState(prev => {
      const partial = prev.target.slice(0, prev.partial.length + 7)
      return partial === prev.target ? { ...prev, messages: [...prev.messages, { author: 'Codex', text: partial }], run: 'ready', target: '', partial: '' } : { ...prev, partial }
    }), delay)
    return () => window.clearTimeout(timeout)
  }, [state.run, state.partial])
  useLayoutEffect(() => {
    if (!away && scroll.current && (state.messages.length || state.partial || state.decision || state.run !== 'ready')) scroll.current.scrollTop = scroll.current.scrollHeight
  }, [state.messages.length, state.partial, state.decision, state.run, away])
  function send() {
    const content = draft.trim()
    if (!content || state.run === 'offline' || state.run === 'streaming') return
    const msg = state.attachment ? content + '\nAttached: ' + state.attachment : content
    setMenu(null); setAway(false); write('')
    setState(p => ({ ...p, messages: [...p.messages, { author: 'You', text: msg }], partial: '', target: modelReply(content, id), attachment: '', run: 'streaming' }))
    input.current?.focus()
  }
  function stop() {
    setState(p => ({ ...p, messages: p.partial ? [...p.messages, { author: 'Codex', text: p.partial }] : p.messages, run: 'interrupted', partial: '', target: '' }))
  }
  function decide(allowed: boolean) {
    setState(p => ({ ...p, decision: allowed ? 'allowed' : 'denied' })); onResolve()
  }
  const isOriginal = id === 0
  const isFare = id === 2
  return <section className={'cv-thread' + (compact ? ' cv-compact' : '')} aria-label={title + ' conversation'}>
    <div ref={scroll} className="cv-scroll" onScroll={e => { const el = e.currentTarget; setAway(el.scrollHeight - el.scrollTop - el.clientHeight > 52) }}>
      <div className="cv-transcript">
        {id < 200 && <><div className="cv-user-block"><Author user time="10:42"/><p>{isOriginal ? 'Seats stay blocked when someone closes the tab. Free unpaid holds after ten minutes, even if the page never opens again.' : isFare ? 'Separate foot-passenger fares from vehicle fares in the booking table.' : title}</p></div>
        <div className="cv-answer">
          <Author time="10:44"/>
          {(isOriginal || isFare || id === 6) && <Activity id={id} open={state.activity} toggle={() => setState(p => ({ ...p, activity: !p.activity }))}/>}
          <h3>{isOriginal ? 'The server now owns the clock.' : isFare ? 'The fare table has two pricing paths.' : id === 6 ? 'The boarding total is one too high.' : 'I reviewed the current change.'}</h3>
          <p>{isOriginal ? <>I moved expiry into <code>holds.ts</code>. An unpaid seat goes back on sale after ten minutes, even when its original tab is closed.</> : isFare ? <>Passenger fares now use the crossing rate. Vehicle fares also use the vehicle class.</> : id === 6 ? <>The same boarding scan is counted twice when the scanner retries. The daily total check stopped at that fixture.</> : <>The session’s changes are ready to inspect alongside this conversation.</>}</p>
          {isOriginal && <p>The seat map reads the remaining time from the server. The new test advances the clock to the ten-minute mark and checks that the seat is free.</p>}
          {id === 6 && <div className="cv-failure"><CircleAlert size={15}/><div><b>Boarding total check failed</b><span>Expected 17 boardings, received 18. Command exited with code 1.</span></div></div>}
          {isFare && <div className="cv-failure"><CircleAlert size={15}/><div><b>Fare fixture failed</b><span>Missing vehicle class in the sample crossing.</span></div></div>}
          <button onClick={onChanges} className="cv-review"><Files size={14}/>{isOriginal ? 'Review 3 changed files' : 'Review changes'}<ArrowRight size={13}/></button>
        </div></>}
        {state.messages.map((m,i) => <div key={i} className={m.author === 'You' ? 'cv-user-block' : 'cv-answer'}><Author user={m.author === 'You'}/><p className="cv-preserve">{m.text}</p></div>)}
        {state.run === 'streaming' && <div className="cv-answer"><Author/><p>{state.partial || 'Working…'}<span className="cv-caret"/></p></div>}
        {state.run === 'interrupted' && <div className="cv-state-note">Turn interrupted. Your draft is available below.</div>}
        {state.run === 'offline' && <div className="cv-state-note">Connection interrupted. Your draft is saved. <button onClick={() => setState(p => ({ ...p, run: p.target ? 'streaming' : 'ready' }))}>Reconnect</button></div>}
        {state.decision && <div className="cv-approval"><div><CircleAlert size={15}/><b>{state.decision === 'pending' ? 'Permission requested' : state.decision === 'allowed' ? 'Allowed once' : 'Request denied'}</b></div><p>Run <code>pnpm test</code> in this task’s worktree.</p>{state.decision === 'pending' && <footer><button onClick={() => decide(false)}>Deny</button><button className="cv-primary" onClick={() => decide(true)}>Allow once</button></footer>}</div>}
      </div>
    </div>
    {away && <button className="cv-latest" onClick={() => { setAway(false); if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight }}>Latest <ChevronDown size={13}/></button>}
    <div className="cv-compose-area" ref={popover}>
      <div className="cv-composer">
        {state.attachment && <div className="cv-attachment"><FileCode2 size={12}/>{state.attachment}<button title="Remove attachment" aria-label="Remove attachment" onClick={() => setState(p => ({ ...p, attachment: '' }))}><X size={12}/></button></div>}
        <textarea ref={input} aria-label="Message Codex" placeholder="Message Codex…" value={draft} rows={2} onChange={e => write(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send() } }}/>
        <div className="cv-compose-tools"><button aria-label="Attach example file" title="Attach example file" aria-expanded={menu === 'files'} onClick={() => setMenu(menu === 'files' ? null : 'files')}><Paperclip size={15}/></button><button aria-label="Mention a file" title="Mention a file" aria-expanded={menu === 'mentions'} onClick={() => setMenu(menu === 'mentions' ? null : 'mentions')}><AtSign size={15}/></button><button aria-label="Conversation options" title="Conversation options" aria-expanded={menu === 'fixtures'} onClick={() => setMenu(menu === 'fixtures' ? null : 'fixtures')}><MoreHorizontal size={17}/></button><span className="cv-spacer"/>{state.run === 'streaming' ? <button className="cv-send" aria-label="Stop response" onClick={stop}><Square size={12} fill="currentColor"/></button> : <button className="cv-send" aria-label="Send message" title={draft.trim() ? 'Send message' : 'Type a message to send'} disabled={!draft.trim() || state.run === 'offline'} onClick={send}><ArrowUp size={16}/></button>}</div>
      </div>
      {menu && <div className="cv-menu" aria-label="Conversation options">{menu === 'fixtures' ? <><strong>Prototype scenarios</strong><button onClick={() => { setState(p => ({ ...p, decision: 'pending' })); setAway(false); setMenu(null) }}>Request approval</button><button onClick={() => { stop(); setAway(false); setMenu(null) }}>Interrupt turn</button><button onClick={() => { setState(p => ({ ...p, run: 'offline' })); setAway(false); setMenu(null) }}>Drop connection</button></> : <><strong>{menu === 'files' ? 'Attach example file' : 'Mention a file'}</strong>{localFiles(id).map(f => <button key={f} onClick={() => { if (menu === 'files') setState(p => ({ ...p, attachment: f })); else write((draft ? draft + ' ' : '') + '@' + f + ' '); setMenu(null); input.current?.focus() }}><FileCode2 size={13}/>{f}{state.attachment === f && <Check size={12}/>}</button>)}</>}</div>}
    </div>
  </section>
}
export function Conversation(props: Props) {
  return /claude/i.test(props.provider) ? <NativeTerminal {...props} key={'terminal-' + props.id}/> : <Chat {...props} key={'chat-' + props.id}/>
}
