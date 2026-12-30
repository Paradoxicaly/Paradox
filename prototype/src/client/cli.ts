// A stand-in for a command-line agent, written by hand for the prototype. It
// behaves like one: it owns the screen, takes every key and redraws its prompt.
// The real, unmodified Claude Code takes its place in M1.

import type { Terminal } from '@xterm/xterm'
import type { TerminalLine } from '../model'
import { settings } from '../state/settings'
import { data, onReset, patchSession, setState } from '.'
import { applyEdits, report, view } from './turns'
import { cliAsks, cliReply, type CliBeat } from './scripts'

const dim = (s: string) => `\x1b[90m${s}\x1b[39m`
const bold = (s: string) => `\x1b[1m${s}\x1b[22m`
const warn = (s: string) => `\x1b[33m${s}\x1b[39m`

/** Wraps at spaces. Escape codes are added after wrapping, so lengths are honest. */
function wrap(source: string, width: number, indent = ''): string[] {
  const out: string[] = []
  const room = Math.max(1, width - indent.length)
  for (const paragraph of source.split('\n')) {
    let line = ''
    for (const word of paragraph.split(' ')) {
      const next = line ? line + ' ' + word : word
      if (next.length > room && line) { out.push(indent + line); line = word } else line = next
      while (line.length > room) { out.push(indent + line.slice(0, room)); line = line.slice(room) }
    }
    out.push(indent + line)
  }
  return out
}

export interface Ask { title: string; command: string; options: string[]; yes: () => CliBeat[]; no: CliBeat[] }

class Cli {
  private term: Terminal | null = null
  private input = ''
  private at = 0
  private choice = 0
  private ask: Ask | null
  private busy: { since: number; word: string } | null = null
  /** Rows between the top of the live part and the cursor. */
  private above = 0
  private cancel?: () => void
  private closed = false
  private ticking = 0

  constructor(readonly id: string) {
    const state = data.get().sessions[id]?.state
    this.ask = state === 'needs' ? cliAsks[id] ?? null : null
    this.closed = state === 'unknown' || state === 'unreachable'
    if (state === 'working') this.busy = { since: performance.now(), word: 'Working' }
  }

  get ended() { return this.closed }
  private get lines() { return data.get().terminals[this.id] ?? [] }
  private get cols() { return Math.max(24, this.term?.cols ?? 80) }

  attach(term: Terminal) {
    this.term = term
    term.write('\x1b[?2004h')
    this.redrawAll()
    if (this.busy && !this.ticking) this.ticking = window.setInterval(() => this.refresh(), 1000)
    const keys = term.onData(chunk => this.type(chunk))
    const size = term.onResize(() => this.redrawAll())
    return () => { keys.dispose(); size.dispose(); if (this.term === term) this.term = null }
  }

  dispose() {
    this.cancel?.()
    clearInterval(this.ticking)
  }

  private print(line: TerminalLine): string {
    const width = this.cols - 2
    if ('you' in line) return '\r\n' + wrap(line.you, width - 2).map((l, i) => (i ? '  ' : dim('> ')) + bold(l)).join('\r\n') + '\r\n'
    if ('say' in line) return '\r\n' + wrap(line.say, width - 2).map((l, i) => (i ? '  ' : '• ') + l).join('\r\n') + '\r\n'
    const head = '\r\n  ' + bold(line.tool) + ' ' + line.target
    const rows = (line.result ?? []).map(r => {
      const color = /^\s*\d*\s*\+/.test(r) ? 32 : /^\s*\d*\s*[−-]/.test(r) ? 31 : 90
      return wrap(r, width, '    ').map(text => `\r\n\x1b[${color}m${text}\x1b[39m`).join('')
    })
    return head + rows.join('') + '\r\n'
  }

  private live(): { rows: string[]; row: number; col: number } {
    const width = this.cols - 1
    const rule = dim('─'.repeat(width))
    if (this.closed) return { rows: ['', dim(' End of the recorded terminal.')], row: 1, col: 0 }
    if (this.ask) {
      const rows = [rule, ...wrap(this.ask.title, width, ' ').map(bold), ...wrap(this.ask.command, width, '   ')]
      const start = rows.length
      this.ask.options.forEach((option, i) => rows.push(i === this.choice ? warn(' › ') + bold(`${i + 1}. ${option}`) : `   ${i + 1}. ${option}`))
      rows.push(dim(' ↑↓ choose   ↵ answer   Esc no'))
      if (this.input) rows.push(dim(' Draft kept for the next prompt.'))
      return { rows, row: start + this.choice, col: 1 }
    }
    if (this.busy) {
      const seconds = Math.round((performance.now() - this.busy.since) / 1000)
      return { rows: ['', ` ${this.busy.word} ` + dim(`${seconds}s · Esc to interrupt`), '', rule, dim('> '), rule], row: 4, col: 2 }
    }
    const typed = this.input.split('\n')
    const rows = typed.flatMap((line, i) => {
      const parts: string[] = []
      for (let k = 0; k === 0 || k < line.length; k += width - 3) parts.push((i + k ? '  ' : dim('> ')) + line.slice(k, k + width - 3))
      return parts
    })
    const before = this.input.slice(0, this.at).split('\n')
    let row = 0
    for (let i = 0; i < before.length - 1; i++) row += Math.max(1, Math.ceil(before[i].length / (width - 3)))
    const last = before[before.length - 1].length
    const line = Math.max(0, Math.ceil(last / (width - 3)) - 1)
    row += line
    const room = Math.max(1, (this.term?.rows ?? 10) - 4)
    const from = Math.max(0, row + 1 - room)
    return { rows: ['', rule, ...rows.slice(from, from + room), rule, dim(settings.get().free ? ' all permissions open' : ' /help for shortcuts')], row: 2 + row - from, col: 2 + last - line * (width - 3) }
  }

  private erase(): string { return (this.above ? `\x1b[${this.above}A` : '') + '\r\x1b[J' }

  private draw(): string {
    const { rows, row, col } = this.live()
    this.above = row
    const up = rows.length - 1 - row
    return rows.join('\r\n') + (up ? `\x1b[${up}A` : '') + '\r' + (col ? `\x1b[${col}C` : '') + (this.busy || this.closed ? '\x1b[?25l' : '\x1b[?25h')
  }

  private redrawAll() {
    if (!this.term) return
    const session = data.get().sessions[this.id]
    this.above = 0
    const term = this.term
    const scroll = term.buffer.active.viewportY < term.buffer.active.baseY ? term.buffer.active.viewportY : null
    term.write('\x1b[H\x1b[2J\x1b[3J' + bold('Claude Code') + dim(`  ${session.branch}`) + '\r\n' + this.lines.map(l => this.print(l)).join('') + this.draw(), () => {
      if (scroll !== null && this.term === term) term.scrollToLine(scroll)
    })
  }

  private refresh() { this.term?.write(this.erase() + this.draw()) }

  private add(line: TerminalLine) {
    data.set(s => ({ terminals: { ...s.terminals, [this.id]: [...(s.terminals[this.id] ?? []), line] } }))
    this.term?.write(this.erase() + this.print(line) + this.draw())
  }

  /** Text arrives at the prompt exactly as if it had been pasted. You still press Return. */
  paste(text: string) {
    const clean = text.replace(/\r\n?/g, '\n').replace(/[\x00-\x09\x0b-\x1f\x7f]/g, ' ')
    this.insert(this.input ? '\n' + clean : clean)
    if (!this.ask && !this.busy && !this.closed) this.term?.focus()
  }

  /** The name of a file, at the cursor. */
  mention(text: string) {
    if (this.closed) return
    this.insert((this.at && !/\s$/.test(this.input.slice(0, this.at)) ? ' ' : '') + text)
  }

  focus() { this.term?.focus() }

  private insert(text: string) {
    this.input = this.input.slice(0, this.at) + text + this.input.slice(this.at)
    this.at += text.length
    this.refresh()
  }

  private type(chunk: string) {
    const pasted = /^\x1b\[200~([\s\S]*?)(\x1b\[201~)?$/.exec(chunk)
    if (this.closed) return
    if (pasted) { this.paste(pasted[1]); return }
    if (this.ask) {
      const count = this.ask.options.length
      if (chunk === '\x1b[A' || chunk === '\x1bOA') this.choice = (this.choice + count - 1) % count
      else if (chunk === '\x1b[B' || chunk === '\x1bOB') this.choice = (this.choice + 1) % count
      else if (/^[1-9]$/.test(chunk) && +chunk <= count) { this.answer(+chunk - 1); return }
      else if (chunk === '\r') { this.answer(this.choice); return }
      else if (chunk === '\x1b' || chunk === '\x03') { this.answer(count - 1); return }
      this.refresh()
      return
    }
    if (this.busy) {
      if (chunk === '\x1b' || chunk === '\x03') this.interrupt()
      return
    }
    switch (chunk) {
      case '\r': this.submit(); return
      case '\x7f': if (this.at) { this.input = this.input.slice(0, this.at - 1) + this.input.slice(this.at); this.at-- } break
      case '\x1b[D': case '\x1bOD': this.at = Math.max(0, this.at - 1); break
      case '\x1b[C': case '\x1bOC': this.at = Math.min(this.input.length, this.at + 1); break
      case '\x1b[A': {
        if (!this.input) {
          const last = this.lines.findLast(l => 'you' in l)
          if (last && 'you' in last) this.insert(last.you)
        }
        return
      }
      case '\x01': this.at = 0; break
      case '\x05': this.at = this.input.length; break
      case '\x15': case '\x03': this.input = ''; this.at = 0; break
      case '\x1b\r': this.insert('\n'); return
      default: if (chunk >= ' ' && !chunk.startsWith('\x1b')) { this.insert(chunk); return }
    }
    this.refresh()
  }

  private submit() {
    const text = this.input.trim()
    if (!text) return
    this.input = ''
    this.at = 0
    this.add({ you: text })
    void this.play(cliReply(this.id, text))
  }

  private answer(index: number) {
    const ask = this.ask
    if (!ask || data.get().sessions[this.id]?.state !== 'needs') return
    this.ask = null
    this.choice = 0
    const allowed = index < ask.options.length - 1
    this.add({ tool: allowed ? 'Allowed once' : 'Refused', target: ask.command })
    void this.play(allowed ? ask.yes() : ask.no)
  }

  /** All permissions are open now, so an open request is answered. */
  allow() { if (this.ask) this.answer(0) }

  resume() {
    if (data.get().sessions[this.id]?.state !== 'unknown') return
    this.closed = false
    this.refresh()
    this.term?.focus()
  }

  private interrupt() {
    this.cancel?.()
    report(this.id)
    this.rest()
    this.add({ say: 'Interrupted. What should I do instead?' })
    setState(this.id, 'interrupted', 'You stopped it.')
  }

  private rest() {
    clearInterval(this.ticking)
    this.ticking = 0
    this.busy = null
    this.refresh()
  }

  /** The lead of a project starts Claude Code with a first message. Its terminal shows both. */
  work(brief: string, beats: CliBeat[]) {
    this.add({ you: brief })
    return this.play(beats)
  }

  halt() { if (this.busy) this.interrupt() }

  private async play(beats: CliBeat[]) {
    this.busy = { since: performance.now(), word: 'Working…' }
    setState(this.id, 'working', 'Working')
    this.refresh()
    this.ticking = window.setInterval(() => this.refresh(), 1000)
    for (const beat of beats) {
      const proceed = await new Promise<boolean>(resolve => {
        const timer = window.setTimeout(() => resolve(true), beat.after)
        this.cancel = () => { clearTimeout(timer); resolve(false) }
      })
      this.cancel = undefined
      if (!proceed) return
      if (beat.edits) {
        const result = applyEdits(this.id, beat.edits)
        if (typeof result === 'string') {
          const text = `${result} changed. I could not apply the edit.`
          this.add({ say: text })
          this.rest()
          report(this.id)
          setState(this.id, 'failed', 'Claude Code reports “' + text + '”')
          return
        }
      }
      this.add(beat.line)
      // What the app learns from Claude Code's own hooks. It is a report, so it is worded as one.
      if ('tool' in beat.line) report(this.id, `Reports ${beat.line.tool.toLowerCase()} ${beat.line.target.split('/').pop()?.slice(0, 40)}`)
    }
    report(this.id)
    this.rest()
    const said = beats.findLast(b => 'say' in b.line)
    const summary = said && 'say' in said.line ? said.line.say.split('. ')[0].replace(/\.$/, '') : ''
    setState(this.id, 'finished', summary ? 'Claude Code reports “' + summary + '.”' : 'Claude Code reported that it finished.')
    patchSession(this.id, { unread: !view.shows(this.id) })
  }
}

const all = new Map<string, Cli>()
onReset(() => { all.forEach(c => c.dispose()); all.clear(); window.setTimeout(() => { if (settings.get().free) allowTerminals() }, 60) })

/** Every terminal that waits for a permission gets it. */
export function allowTerminals() {
  for (const id of data.get().order) if (data.get().sessions[id].state === 'needs' && data.get().sessions[id].agent === 'claude') cli(id).allow()
}

export function cli(id: string): Cli {
  let found = all.get(id)
  if (!found) all.set(id, (found = new Cli(id)))
  return found
}
