// A hook starts this helper. It passes on what happened and never what was said,
// prints nothing, and gives up after a second when nobody listens.
import { connect } from 'node:net'
import path from 'node:path'

setTimeout(() => process.exit(0), 1000)

let text = ''
process.stdin.setEncoding('utf8')
for await (const part of process.stdin) text += part

const word = value => (typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value) ? value : undefined)
let input = {}
try { input = JSON.parse(text) } catch {}

function place(file) {
  if (typeof file !== 'string' || typeof input.cwd !== 'string') return undefined
  const inside = path.relative(input.cwd, path.resolve(input.cwd, file))
  return inside && !inside.startsWith('..') && !path.isAbsolute(inside) && !/\p{Cc}/u.test(inside) ? inside.slice(0, 512) : 'a file outside the project'
}

const signal = {
  event: word(input.hook_event_name), session: word(input.session_id), tool: word(input.tool_name),
  kind: word(input.notification_type ?? input.source ?? input.reason ?? input.error),
  file: place(input.tool_input?.file_path ?? input.tool_input?.notebook_path),
}
const line = connect(process.argv[2], () => line.end(JSON.stringify(signal) + '\n'))
line.on('error', () => process.exit(0))
line.on('close', () => process.exit(0))
