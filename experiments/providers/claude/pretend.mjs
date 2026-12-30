#!/usr/bin/env node
// Stands in for Claude Code in the tests: same switch, same reports, same hooks, no account.
import { spawnSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'

if (process.argv.includes('--version')) { console.log('2.1.334 (pretend)'); process.exit(0) }
const { hooks } = JSON.parse(process.argv[process.argv.indexOf('--settings') + 1])
const report = body => process.stdout.write('\x1b]7501;' + body + '\x07')
const tell = (event, extra) => {
  const input = JSON.stringify({ hook_event_name: event, session_id: 'pretend-1', cwd: process.cwd(), ...extra })
  for (const { hooks: list } of hooks[event] ?? []) for (const hook of list) spawnSync('/bin/sh', ['-c', hook.command], { input })
}
const turn = work => { tell('UserPromptSubmit', { prompt: 'secret text' }); report('state=working'); work(); report('state=done'); tell('Stop', { last_assistant_message: 'secret text' }) }

process.stdin.setRawMode(true)
process.stdin.on('data', data => {
  const keys = data.toString()
  if (keys.includes('7501;?:')) return process.stdout.write('answered ')
  for (const key of keys) {
    if (key === 'e') turn(() => { appendFileSync('named.txt', 'x\n'); tell('PostToolUse', { tool_name: 'Edit', tool_input: { file_path: process.cwd() + '/named.txt', new_string: 'secret text' } }) })
    if (key === 's') turn(() => appendFileSync('by-command.txt', 'x\n'))
    if (key === 'q') { tell('SessionEnd', { reason: 'prompt_input_exit' }); process.exit(0) }
  }
})
report('?')
tell('SessionStart', { source: 'startup' })
report('state=idle')
process.stdout.write('ready ')
