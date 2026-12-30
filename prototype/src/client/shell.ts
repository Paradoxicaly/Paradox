// A small stand-in for a shell. A few commands really look at the example files.

import type { Terminal } from '@xterm/xterm'
import { data, filesOf, onReset, runCheck, treeOf, worktreeOf } from '.'
import { countLines } from '../text/diff'

const dim = (s: string) => `\x1b[90m${s}\x1b[39m`
const green = (s: string) => `\x1b[32m${s}\x1b[39m`
const red = (s: string) => `\x1b[31m${s}\x1b[39m`

class Shell {
  private term: Terminal | null = null
  private input = ''
  private at = 0
  private past: string[] = []
  private back = 0
  private printed = ''
  private busy = false
  private cancel?: () => void
  private onEnd?: () => void
  private cursorRow = 0
  private draft = ''
  ended = false

  constructor(readonly id: string) {}

  private get session() { return data.get().sessions[this.id] }
  get folder() {
    const { project, place, branch } = this.session
    const path = data.get().projects.find(p => p.id === project)?.path ?? '~'
    return place === 'worktree' ? path + '-' + branch.split('/').pop() : path
  }
  private get prompt() { return `${this.folder.split('/').pop()} ${dim('%')} ` }
  private get files(): Record<string, string> {
    const now: Record<string, string> = { ...treeOf(this.session) }
    for (const f of filesOf(this.id)) { if (f.after === null) delete now[f.path]; else now[f.path] = f.after }
    return now
  }

  attach(term: Terminal, onEnd: () => void) {
    this.term = term
    this.onEnd = onEnd
    term.write('\x1b[?2004h')
    if (this.printed) term.write(this.printed)
    else this.out(dim('Try git status, git diff or pnpm test.') + '\r\n\r\n')
    if (this.ended) term.write('\x1b[?25l')
    this.cursorRow = 0
    this.line()
    const keys = term.onData(chunk => this.type(chunk))
    const size = term.onResize(() => {
      if (this.busy || this.ended) return
      const scroll = term.buffer.active.viewportY < term.buffer.active.baseY ? term.buffer.active.viewportY : null
      term.write('\x1b[H\x1b[2J\x1b[3J' + this.printed)
      this.cursorRow = 0
      this.line()
      if (scroll !== null) term.write('', () => term.scrollToLine(scroll))
    })
    return () => {
      keys.dispose()
      size.dispose()
      if (this.term === term) { this.term = null; this.onEnd = undefined }
    }
  }

  restart() {
    if (!this.ended) return
    this.ended = false
    this.past = []
    this.out('\x1b[?25h\r\n' + dim('New shell in ' + this.folder) + '\r\n')
    this.line()
    this.term?.focus()
  }

  dispose() { this.cancel?.() }

  private out(text: string) { this.printed += text; this.term?.write(text) }

  private erase() {
    this.term?.write((this.cursorRow ? `\x1b[${this.cursorRow}A` : '') + '\r\x1b[J')
    this.cursorRow = 0
  }

  private line() {
    if (!this.term || this.busy || this.ended) return
    const cols = this.term.cols
    const prefix = this.folder.split('/').pop()!.length + 3
    const at = prefix + this.at
    const end = Math.floor((prefix + this.input.length - 1) / cols)
    this.erase()
    this.cursorRow = Math.min(end, Math.floor(at / cols))
    const up = end - this.cursorRow
    this.term.write(this.prompt + this.input + (up ? `\x1b[${up}A` : '') + `\x1b[${at - this.cursorRow * cols + 1}G`)
  }

  private type(chunk: string) {
    if (this.ended) return
    if (this.busy) {
      if (chunk === '\x03') {
        this.cancel?.()
        this.busy = false
        this.out('^C\r\n')
        this.line()
      }
      return
    }
    if (chunk === '\x04' && !this.input) {
      this.input = 'exit'
      chunk = '\r'
    }
    switch (chunk) {
      case '\r': {
        const text = this.input.trim()
        this.erase()
        this.out(this.prompt + this.input + '\r\n')
        this.input = ''; this.at = 0; this.back = 0
        if (text) { this.past.push(text); this.run(text) }
        if (!this.busy) this.line()
        return
      }
      case '\x7f': if (this.at) { this.input = this.input.slice(0, this.at - 1) + this.input.slice(this.at); this.at-- } break
      case '\x1b[D': this.at = Math.max(0, this.at - 1); break
      case '\x1b[C': this.at = Math.min(this.input.length, this.at + 1); break
      case '\x1b[A': case '\x1b[B': {
        if (!this.back) this.draft = this.input
        this.back = Math.max(0, Math.min(this.past.length, this.back + (chunk === '\x1b[A' ? 1 : -1)))
        this.input = this.back ? this.past[this.past.length - this.back] : this.draft
        this.at = this.input.length
        break
      }
      case '\x01': this.at = 0; break
      case '\x05': this.at = this.input.length; break
      case '\x03': this.erase(); this.out(this.prompt + this.input + '^C\r\n'); this.input = ''; this.at = 0; this.back = 0; break
      case '\x15': this.input = this.input.slice(this.at); this.at = 0; break
      case '\x0c': this.printed = ''; this.term?.clear(); break
      case '\t': this.complete(); break
      default: {
        const text = chunk.replace(/\x1b\[20[01]~/g, '').replace(/[\r\n]+/g, ' ')
        if (/[\x00-\x1f\x7f]/.test(text)) return
        this.input = this.input.slice(0, this.at) + text + this.input.slice(this.at)
        this.at += text.length
      }
    }
    this.line()
  }

  private complete() {
    const word = this.input.slice(0, this.at).split(' ').pop() ?? ''
    if (!word) return
    const hits = Object.keys(this.files).filter(p => p.startsWith(word))
    if (!hits.length) return
    let same = hits[0]
    for (const hit of hits) while (!hit.startsWith(same)) same = same.slice(0, -1)
    this.input = this.input.slice(0, this.at) + same.slice(word.length) + this.input.slice(this.at)
    this.at += same.length - word.length
  }

  private say(lines: string[]) { this.out(lines.map(l => l + '\r\n').join('')) }

  private run(text: string) {
    const [name, ...rest] = text.split(/\s+/)
    const arg = rest.filter(r => !r.startsWith('-'))[0]
    const changed = filesOf(this.id)
    if (name === 'exit' || name === 'logout') {
      this.ended = true
      this.out('\x1b[?25l')
      this.onEnd?.()
    } else if (name === 'ls') {
      const at = arg ? arg.replace(/\/$/, '') + '/' : ''
      const names = new Set(Object.keys(this.files).filter(p => p.startsWith(at)).map(p => { const r = p.slice(at.length); return r.includes('/') ? r.split('/')[0] + '/' : r }))
      this.say(names.size ? [[...names].sort().join('  ')] : [`ls: ${arg}: No such file or directory`])
    } else if (name === 'cat') {
      const file = arg && Object.hasOwn(this.files, arg) ? this.files[arg] : undefined
      this.say(file !== undefined && arg ? file.replace(/[\x00-\x08\x0b-\x1f\x7f]/g, ' ').replace(/\n$/, '').split('\n').slice(0, 400) : [`cat: ${arg ?? ''}: No such file or directory`])
    } else if (name === 'pwd') this.say([this.folder])
    else if (name === 'echo') this.say([rest.join(' ')])
    else if (name === 'clear') { this.printed = ''; this.term?.write('\x1b[H\x1b[2J\x1b[3J') }
    else if (name === 'git' && rest[0] === 'status') {
      this.say([`On branch ${this.session.branch}`, ...(changed.length ? ['Changes not staged for commit:', ...changed.slice(0, 40).map(f => red(`        ${f.before === null ? 'new file:   ' : f.after === null ? 'deleted:    ' : 'modified:   '}${f.path}`)), ...(changed.length > 40 ? [dim(`        and ${changed.length - 40} more`)] : [])] : ['nothing to commit, working tree clean'])])
    } else if (name === 'git' && rest[0] === 'diff') {
      this.say(changed.slice(0, 40).map(f => { const c = f.binary ? { add: 0, del: 0 } : countLines(f.before, f.after); return ` ${f.path} | ${c.add + c.del} ${green('+'.repeat(Math.min(24, c.add)))}${red('-'.repeat(Math.min(24, c.del)))}` }))
    } else if (name === 'git' && rest[0] === 'log') this.say([dim('7c1e2f0') + ' Keep the seat map in one component', dim('41ab9d3') + ' Name the piers in the timetable'])
    else if ((name === 'pnpm' || name === 'npm') && /test|vitest/.test(text)) this.test()
    else if (name === 'claude' || name === 'codex') this.say([dim('In the app this starts the real program here. Sessions in the sidebar are the better place for it.')])
    else if (name === 'help') this.say(['ls, cat, pwd, echo, clear, git status, git diff, git log, pnpm test, exit'])
    else this.say([`zsh: command not found: ${name}`])
  }

  /** Runs the same check as the button in the foot, so both always agree. */
  private test() {
    const place = worktreeOf(this.id)
    const files = filesOf(this.id)
    const interrupt = runCheck(this.id)
    if (!interrupt) { this.say(['Check unavailable or already running.']); return }
    this.busy = true
    this.say(['', dim(' RUN  v4.0.4 ') + dim(this.folder), ''])
    const stop = data.subscribe(() => {
      const check = data.get().checks[place]
      if (check.state === 'running') return
      stop()
      if (!this.busy) return
      this.busy = false
      this.cancel = undefined
      if (files !== filesOf(this.id)) this.say(['Files changed during the check. Run it again.'])
      else if (check.failure) this.say(check.failure.output.split('\n').map((l, i) => (i === 0 ? red(l) : l)))
      else this.say([green(' ✓ ') + check.name + dim('  ' + (check.seconds ?? 1) + ' s'), '', ' Test Files  ' + green('all passed')])
      this.line()
    })
    this.cancel = () => { stop(); interrupt(); this.cancel = undefined }
  }
}

const all = new Map<string, Shell>()
onReset(() => { all.forEach(s => s.dispose()); all.clear() })

export function shell(id: string): Shell {
  let found = all.get(id)
  if (!found) all.set(id, (found = new Shell(id)))
  return found
}
