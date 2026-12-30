import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { parseDiffFromFile } from '@pierre/diffs'
import { tsxLanguage } from '@codemirror/lang-javascript'
import { classHighlighter, highlightTree } from '@lezer/highlight'
import {
  ArrowUpRight, ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown,
  FileText, MessageSquarePlus, Pencil, Trash2, Undo2, WrapText, X
} from 'lucide-react'
import './review.css'

type Verdict = 'passed' | 'stale' | 'failed'
type Props = {
  id: number
  onProof: (state: Verdict, detail: string) => void
  onSend: (text: string) => void
  onNote: () => void
  run: number
}
type FileSample = { name: string; start: number; before: string[]; after: string[] }
type Changes = Record<string, string>
type Anchor = { name: string; number: number; removed: boolean }
type Comment = Anchor & { code: string; text: string }
type Snapshot = { edits: Changes; failed: boolean; time: string }
type Session = {
  expanded: string[]
  edits: Changes
  checked: Snapshot
  comments: Comment[]
  draft?: Comment
  wrap: boolean
  top: number
}

// These small, hand-written hunks stand in for files. The old and new texts
// go through Pierre before rendering so context edits also change the diff.
function sample(name: string, start: number, patch: string): FileSample {
  const lines = patch.split('\n')
  return {
    name, start,
    before: lines.filter(l => l[0] !== '+').map(l => l.slice(1)),
    after: lines.filter(l => l[0] !== '-').map(l => l.slice(1)),
  }
}

const samples = [
  [
    sample('holds.ts', 37, ` export function remaining(id: string) {
   const hold = findHold(id)
   if (!hold) return 0
   const now = clock()
-  const left = TEN_MINUTES - hold.age
+  const left = hold.expiresAt - now
+  if (left <= 0) free(id)
   return Math.max(0, left)
 }`),
    sample('seat-map.tsx', 83, ` function SeatTimer({ hold }: Props) {
-  const left = hold.duration
+  const end = hold.expiresAt
+  const left = useCountdown(end)
+  if (!left) return null
   return <Timer value={left} />
 }`),
    sample('holds.test.ts', 26, `+it('rejects payment at expiry', () => {
+  const id = reserve('B12')
+  clock.advance(TEN_MINUTES)
+  expect(pay(id)).toBe(false)
+  expect(remaining(id)).toBe(0)
+  expect(isFree('B12')).toBe(true)
+})`),
  ],
  [
    sample('crossings.ts', 117, ` export function bounds(at: Date) {
   const day = zone.startOfDay(at)
-  const next = day + 24 * HOUR
+  const next = zone.addDays(day, 1)
   return { day, next }
 }
 
 export function forDay(at: Date) {
   const { day, next } = bounds(at)
-  return departures.until(next)
+  return departures.between(day, next, {
+    includeEnd: false
+  })
 }`),
    sample('crossings.test.ts', 40, `+it('keeps the 00:15 boat', () => {
+  const trip = crossing('00:15')
+  const list = forDay(trip.at)
+  expect(list).toContain(trip)
+})`),
  ],
  [
    sample('fares.ts', 26, ` export function fare(ride: Ride) {
   const { vehicle, riders } = ride
-  return baseFare * riders
+  if (!vehicle) return adultFare * riders
+  const base = rates[vehicle]
+  const extra = Math.max(0, riders - 1)
+  return base + extra * adultFare
 }`),
    sample('fare-table.tsx', 15, ` function FareTable({ ride }: Props) {
-  const label = 'Fare'
+  const label = ride.vehicle
+    ? 'Vehicle and passengers'
+    : 'Foot passengers'
   return <Row title={label} />
 }`),
    sample('fares.test.ts', 42, `+it('includes the driver', () => {
+  const trip = car({ riders: 1 })
+  expect(fare(trip)).toBe(rates.car)
+})`),
  ],
  [
    sample('frost-alerts.ts', 14, ` export function alert(day: Forecast) {
-  if (day.low < 0) notify(day)
+  const cold = day.low <= 0
+  if (!cold || sent(day)) return
+  notify(day)
+  markSent(day)
 }`),
    sample('frost-alerts.test.ts', 32, `+it('warns once per night', () => {
+  alert(tonight)
+  alert(tonight)
+  expect(sentCount()).toBe(1)
+})`),
  ],
]

const sessions = new Map<number, Session>()
const keyOf = (a: Anchor) => a.name + ':' + (a.removed ? 'old-' : '') + a.number
const labelOf = (a: Anchor) => a.name + ', line ' + a.number + (a.removed ? ' (removed)' : '')

function fresh(id: number, files: FileSample[]): Session {
  return {
    expanded: files.slice(0, 2).map(f => f.name),
    edits: {}, comments: [], wrap: true, top: 0,
    checked: { time: id === 1 ? '14:31' : '14:02', edits: {}, failed: false },
  }
}
function codeAt(files: FileSample[], edits: Changes, row: Anchor) {
  const file = files.find(f => f.name === row.name)!
  const i = row.number - file.start
  return row.removed ? file.before[i] : (edits[keyOf(row)] ?? file.after[i])
}

function diff(file: FileSample, edits: Changes) {
  const { name, before, start } = file
  const after = file.after.map((text, i) => edits[name + ':' + (start + i)] ?? text)
  const asFile = (lines: string[]) => ({ name, contents: lines.map(l => l + '\n').join('') })
  const parsed = parseDiffFromFile(asFile(before), asFile(after), { context: 100 })
  const rows: (Anchor & { kind: 'same' | 'del' | 'add'; code: string })[] = []
  let added = 0, deleted = 0
  for (const hunk of parsed.hunks) {
    for (const part of hunk.hunkContent) {
      if (part.type === 'change') {
        deleted += part.deletions
        added += part.additions
        for (let n = 0; n < part.deletions; n++) {
          const i = part.deletionLineIndex + n
          rows.push({ name, number: start + i, removed: true, code: before[i], kind: 'del' })
        }
      }
      const count = part.type === 'change' ? part.additions : part.lines
      for (let n = 0; n < count; n++) {
        const i = part.additionLineIndex + n
        rows.push({ name, number: start + i, removed: false, code: after[i],
          kind: part.type === 'change' ? 'add' : 'same' })
      }
    }
  }
  // Reverting a one-line patch may leave an empty diff. Keep it editable.
  if (rows.length === 0) after.forEach((code, i) =>
    rows.push({ name, number: start + i, removed: false, code, kind: 'same' }))
  return { name, rows, added, deleted }
}

function Syntax({ code }: { code: string }) {
  const spans = useMemo(() => {
    const pieces = []
    let offset = 0
    highlightTree(tsxLanguage.parser.parse(code), classHighlighter, (from, to, cls) => {
      if (offset < from) pieces.push(code.slice(offset, from))
      pieces.push(<span key={from} className={cls}>{code.slice(from, to)}</span>)
      offset = to
    })
    pieces.push(code.slice(offset))
    return pieces
  }, [code])
  return <>{spans}</>
}

function differences(edits: Changes, checked: Changes) {
  return new Set([...Object.keys(edits), ...Object.keys(checked)].filter(k => edits[k] !== checked[k]))
}

function simulatedCheck(id: number, edits: Changes): Snapshot {
  // No user code runs. This one fixture models a regression at the boundary.
  const target = edits['holds.ts:42']
  const failed = id === 0 && target !== undefined && (!target.trim() || /left\s*<\s*0/.test(target))
  return { edits, failed, time: new Date().toTimeString().slice(0, 5) }
}

export function Review(props: Props) {
  if (!samples[props.id]) return <NoChanges {...props} />
  return <ReviewSession key={props.id} {...props} />
}

function NoChanges({id, run, onProof}: Props) {
  const announce = useRef(onProof)
  useLayoutEffect(() => { announce.current = onProof })
  useEffect(() => { announce.current('stale', 'No changes to check.') }, [id, run])
  return <section className="review-pane" aria-label="Changes">
    <header className="rv-header"><strong>Changes</strong><span className="rv-scope">Last turn</span></header>
    <div className="rv-empty"><FileText />No changes in this turn</div>
  </section>
}

function ReviewSession({id, onProof, onSend, onNote, run}: Props) {
  const files = samples[id]
  const [s, set] = useState<Session>(() => sessions.get(id) ?? fresh(id, files))
  const [editing, edit] = useState<{ key: string; initial: string }>()
  const [checking, check] = useState(false)
  const viewport = useRef<HTMLDivElement>(null)
  const top = useRef(s.top)
  const announce = useRef(onProof)
  const previousRun = useRef(run)
  const timeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const diffs = useMemo(() => files.map(file => diff(file, s.edits)), [files, s.edits])
  const changed = differences(s.edits, s.checked.edits)
  const state: Verdict = changed.size ? 'stale' : s.checked.failed ? 'failed' : 'passed'
  const first = Array.from(changed)[0]?.split(':')
  const detail = state === 'stale'
    ? `Tests ${s.checked.failed ? 'failed' : 'passed'} before you edited ${first[0]}, line ${first[1]}.`
    : state === 'failed' ? 'Failed on this version. A seat stayed held at expiry.'
    : 'Tests passed on this version, ' + s.checked.time + '.'
  const patch = (changes: Partial<Session>) => set(current => ({...current, ...changes}))

  useLayoutEffect(() => { announce.current = onProof })
  useLayoutEffect(() => { if (viewport.current) viewport.current.scrollTop = top.current }, [])
  useLayoutEffect(() => { sessions.set(id, { ...s, top: top.current }) }, [id, s])
  useEffect(() => () => clearTimeout(timeout.current), [])
  useEffect(() => {
    if (previousRun.current === run) return
    previousRun.current = run
    const snapshot = s.edits
    check(true)
    clearTimeout(timeout.current)
    timeout.current = setTimeout(() => {
      set(current => ({ ...current, checked: simulatedCheck(id, snapshot) }))
      check(false)
    }, 780)
  }, [run, id, s.edits])
  useEffect(() => {
    if (!checking) announce.current(state, detail)
  }, [state, detail, checking])

  function change(a: Anchor, value: string) {
    const edits = { ...s.edits }
    if (value === codeAt(files, {}, a)) delete edits[keyOf(a)]
    else edits[keyOf(a)] = value
    patch({ edits })
  }

  function storeComment() {
    const draft = s.draft
    if (!draft?.text.trim()) return
    const comments = s.comments.filter(c => keyOf(c) !== keyOf(draft))
    patch({ comments: [...comments, {...draft, text: draft.text.trim()}], draft: undefined })
  }

  function openComment(row: Anchor & { code: string }) {
    const old = s.draft
    const next = s.comments.find(c => keyOf(c) === keyOf(row))
    if (old && keyOf(old) === keyOf(row)) return
    const comments = old?.text.trim()
      ? [...s.comments.filter(c => keyOf(c) !== keyOf(old)), old] : s.comments
    patch({ comments, draft: next ?? { ...row, text: '' } })
  }

  function sendComments() {
    onSend(s.comments.map(c => {
      const changed = c.code !== codeAt(files, s.edits, c)
      return labelOf(c) + (changed ? ' (earlier version)' : '') + ' — ' + c.text
    }).join('\n\n'))
    patch({comments: []})
  }

  const allOpen = files.length === s.expanded.length
  const action = id % 2 ? 'Paste into Claude' : 'Send to Codex'
  return <section className="review-pane" aria-label="Changes" data-proof={state}>
    <header className="rv-header">
      <strong>Changes</strong>
      <span className="rv-total">{files.length} files</span>
      <span className="rv-scope">Last turn</span>
      <button type="button" className="rv-icon" aria-label="Wrap lines" title="Wrap lines" aria-pressed={s.wrap}
        onClick={() => patch({wrap: !s.wrap})}><WrapText /></button>
      <button type="button" className="rv-icon" aria-label={allOpen ? 'Collapse all files' : 'Expand all files'}
        title={allOpen ? 'Collapse all files' : 'Expand all files'}
        onClick={() => patch({expanded: allOpen ? [] : files.map(f => f.name)})}>
        {allOpen ? <ChevronsDownUp /> : <ChevronsUpDown />}
      </button>
    </header>

    <div className="rv-scroll" ref={viewport} onScroll={e => {
      top.current = e.currentTarget.scrollTop
      const saved = sessions.get(id)
      if (saved) saved.top = top.current
    }}>
      {diffs.map(file => {
        const isOpen = s.expanded.includes(file.name)
        const edited = Object.keys(s.edits).some(k => k.startsWith(file.name + ':'))
        return <div className="rv-file" key={file.name}>
          <button type="button" aria-expanded={isOpen} className="rv-filename"
            onClick={() => patch({expanded: isOpen ? s.expanded.filter(n => n !== file.name) : [...s.expanded, file.name]})}>
            {isOpen ? <ChevronDown /> : <ChevronRight />}
            <strong>{file.name}</strong>
            {edited && <span className="rv-edited">Edited</span>}
            <span className="rv-totals">
              {file.added > 0 && <span className="rv-plus">+{file.added}</span>}
              {file.deleted > 0 && <span className="rv-minus">−{file.deleted}</span>}
              {!file.added && !file.deleted && 'No changes'}
            </span>
          </button>
          {isOpen && <div className="rv-clip">
            <div className={'rv-lines' + (s.wrap ? '' : ' rv-raw')}>
              {file.rows.map(row => {
                const key = keyOf(row)
                const active = editing?.key === key
                const description = labelOf(row)
                const comment = s.comments.find(c => keyOf(c) === key)
                const drafting = s.draft && keyOf(s.draft) === key ? s.draft : null
                const editingHint = 'Edit ' + description
                const commentHint = 'Comment on ' + description
                return <Fragment key={key}>
                  <div className={'rv-row rv-' + row.kind + (active ? ' rv-active' : '') + (changed.has(key) ? ' rv-break' : '')}>
                    <button type="button" className="rv-number" aria-label={commentHint} title={commentHint} onClick={() => openComment(row)}>
                      <span>{row.number}</span><MessageSquarePlus />
                    </button>
                    <span className="rv-sign" aria-hidden="true">{row.kind === 'del' ? '−' : row.kind === 'add' ? '+' : ''}</span>
                    {active ?
                      <input className="rv-editor" aria-label={editingHint} autoFocus autoComplete="off" spellCheck={false}
                        value={row.code} onChange={e => change(row, e.currentTarget.value)}
                        onBlur={() => edit(undefined)}
                        onKeyDown={e => {
                          if (e.nativeEvent.isComposing) return
                          e.stopPropagation()
                          if (e.key === 'Enter' || e.key === 'Escape') {
                            e.preventDefault()
                            if (e.key === 'Escape') change(row, editing.initial)
                            edit(undefined)
                          }
                        }} />
                      : <button type="button" className="rv-source" title={row.removed ? commentHint : editingHint}
                        aria-label={(row.removed ? commentHint : editingHint) + ' — ' + row.code.trim()}
                        onClick={() => row.removed ? openComment(row) : edit({ key, initial: row.code })}>
                        <Syntax code={row.code} />
                      </button>}
                  </div>
                  {drafting ?
                    <div className="rv-thread">
                      <label>Comment on line {row.number}
                        <textarea autoFocus rows={2} value={drafting.text} placeholder="Leave feedback…"
                          onChange={e => patch({draft: {...drafting, text: e.currentTarget.value}})}
                          onKeyDown={e => {
                            e.stopPropagation()
                            if (e.key === 'Escape') patch({draft: undefined})
                            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) storeComment()
                          }} />
                      </label>
                      <div className="rv-actions">
                        <button type="button" onClick={() => patch({draft: undefined})}>Cancel</button>
                        <button type="button" className="rv-primary" onClick={storeComment} disabled={!drafting.text.trim()}>
                          {comment ? 'Save' : 'Add comment'}
                        </button>
                      </div>
                    </div>
                    : comment && <div className="rv-thread rv-saved">
                      <div><strong>You</strong>{comment.code !== row.code && <span> · Earlier version</span>}<p>{comment.text}</p></div>
                      <button type="button" className="rv-icon" title="Edit comment" aria-label="Edit comment" onClick={() => openComment(row)}><Pencil /></button>
                      <button type="button" className="rv-icon" title="Remove comment" aria-label="Remove comment" onClick={() => patch({comments: s.comments.filter(c => c !== comment)})}><Trash2 /></button>
                    </div>}
                </Fragment>
              })}
            </div>
          </div>}
        </div>
      })}
      {id === 0 && <button type="button" className="rv-note" onClick={onNote} title="Open linked note">
        <FileText /> <span>Seat holds</span> <ArrowUpRight />
      </button>}
    </div>

    <div className="rv-toolbar">
      {s.comments.length > 0 ? <>
        <span>{s.comments.length} comment{s.comments.length === 1 ? '' : 's'}</span>
        <button type="button" className="rv-primary" onClick={sendComments}>{action}</button>
      </> : editing ? <>
        <span>Return to finish · Esc to cancel</span>
        <button className="rv-icon" type="button" aria-label="Cancel edit" title="Cancel edit"
          onMouseDown={e => e.preventDefault()} onClick={() => {
            const row = diffs.flatMap(f => f.rows).find(r => keyOf(r) === editing.key)
            if (row) change(row, editing.initial)
            edit(undefined)
          }}><X /></button>
      </> : Object.keys(s.edits).length ? <>
        <span>{Object.keys(s.edits).length === 1 ? '1 line edited' : Object.keys(s.edits).length + ' lines edited'}</span>
        <button type="button" className="rv-reset" onClick={() => patch({ edits: {} })}><Undo2 />Reset edits</button>
      </> : <span>Click code to edit · Click a line number to comment</span>}
    </div>
  </section>
}
