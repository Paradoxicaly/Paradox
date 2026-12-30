// A small client for `codex app-server` over standard input and output.
// It knows nothing about the meaning of a message. Everything is kept, in order.

import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'

export function start({ env = {}, args = [], onRequest = () => undefined, onEvent = () => {} } = {}) {
  const child = spawn('codex', ['app-server', ...args], { env: { ...process.env, ...env }, stdio: ['pipe', 'pipe', 'pipe'] })
  const log = []
  const waiting = new Map()
  const listeners = new Set()
  let next = 1
  let errors = ''
  child.stderr.on('data', d => { errors += d })
  const send = message => {
    log.push({ at: Date.now(), dir: 'out', message })
    child.stdin.write(JSON.stringify(message) + '\n')
  }
  createInterface({ input: child.stdout }).on('line', line => {
    let message
    try { message = JSON.parse(line) } catch { log.push({ at: Date.now(), dir: 'in', unreadable: line.slice(0, 200) }); return }
    log.push({ at: Date.now(), dir: 'in', message })
    if (message.id !== undefined && message.method) {
      // The server asks us something, for example whether a command may run.
      Promise.resolve(onRequest(message)).then(result => {
        if (result !== undefined) send({ id: message.id, result })
        else send({ id: message.id, error: { code: -32601, message: 'Not supported by this client' } })
      })
    } else if (message.id !== undefined) {
      const { resolve, reject } = waiting.get(message.id) ?? {}
      waiting.delete(message.id)
      if (message.error) reject?.(Object.assign(new Error(message.error.message), { code: message.error.code, data: message.error.data }))
      else resolve?.(message.result)
    }
    onEvent(message)
    for (const listener of listeners) listener(message)
  })
  const exited = new Promise(resolve => child.on('exit', (code, signal) => {
    for (const { reject } of waiting.values()) reject(new Error('The server ended'))
    waiting.clear()
    for (const listener of [...listeners]) listener(null)
    resolve({ code, signal })
  }))
  const call = (method, params, ms = 30_000) => new Promise((resolve, reject) => {
    const id = next++
    const timer = setTimeout(() => { waiting.delete(id); reject(new Error('No answer to ' + method)) }, ms)
    waiting.set(id, { resolve: r => { clearTimeout(timer); resolve(r) }, reject: e => { clearTimeout(timer); reject(e) } })
    send({ id, method, params })
  })
  /** Resolves with the first message that matches, from now on. */
  const until = (test, ms = 120_000) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => { listeners.delete(look); reject(new Error('Timed out waiting for a message')) }, ms)
    const look = message => {
      if (message && !test(message)) return
      clearTimeout(timer)
      listeners.delete(look)
      if (message) resolve(message)
      else reject(new Error('The server ended'))
    }
    listeners.add(look)
  })
  return {
    child, log, call, until, exited,
    errors: () => errors,
    async hello(capabilities = null) {
      const answer = await call('initialize', { clientInfo: { name: 'local-check', title: 'Local check', version: '0.0.1' }, capabilities })
      send({ method: 'initialized' })
      return answer
    },
    async stop() { child.stdin.end(); setTimeout(() => child.kill(), 3000).unref(); return exited },
  }
}
