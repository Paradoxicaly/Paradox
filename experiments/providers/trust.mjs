// Does Codex trust a folder by itself when a thread starts there?
// Uses an empty settings folder without an account, so no model can be called
// and the owner's own settings are never read or written.

import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { start } from './codex.mjs'

const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'codex-trust-')))
const version = execFileSync('codex', ['--version'], { encoding: 'utf8' }).trim()

const git = (dir, ...args) => execFileSync('git', ['-C', dir, '-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', ...args])

/** A repository with something only a trusted project may change, and a worktree beside it. */
function project(name) {
  const main = path.join(root, name, 'project')
  const worktree = path.join(root, name, 'worktree')
  mkdirSync(path.join(main, '.codex'), { recursive: true })
  writeFileSync(path.join(main, '.codex', 'config.toml'), 'model_reasoning_effort = "low"\n')
  git(main, 'init', '-q')
  git(main, 'add', '.')
  git(main, 'commit', '-qm', 'Start')
  git(main, 'worktree', 'add', '-q', worktree)
  return { main, worktree }
}

const untrusted = dir => ({ projects: { [dir]: { trust_level: 'untrusted' } } })
const trusted = dir => ({ projects: { [dir]: { trust_level: 'trusted' } } })
const write = { sandbox: 'workspace-write' }

const cases = [
  { name: 'Nothing set', params: {} },
  { name: 'Nothing set, but full access is the person\'s default', params: {}, before: () => 'sandbox_mode = "danger-full-access"\n' },
  { name: 'Read-only, then one turn that may write', params: { sandbox: 'read-only' } },
  { name: 'May write', params: write },
  { name: 'May write, with disableImplicitProjectTrust', params: { ...write, disableImplicitProjectTrust: true }, experimental: true },
  { name: 'May write, "untrusted" recorded earlier', params: write, before: p => `[projects."${p.main}"]\ntrust_level = "untrusted"\n` },
  { name: 'May write, "untrusted" sent with the thread', params: write, config: p => untrusted(p.main) },
  { name: 'May write, "untrusted" sent, approvals set', params: { ...write, approvalPolicy: 'on-request' }, config: p => untrusted(p.main) },
  { name: 'May write, "trusted" sent with the thread', params: write, config: p => trusted(p.main) },
  { name: 'Worktree, may write', params: write, worktree: true },
  { name: 'Worktree, "untrusted" sent for the worktree', params: write, worktree: true, config: p => untrusted(p.worktree) },
  { name: 'Worktree, "untrusted" sent for the main folder', params: write, worktree: true, config: p => untrusted(p.main) },
]

const rows = []
for (const [i, item] of cases.entries()) {
  const place = project('case-' + i)
  const dir = item.worktree ? place.worktree : place.main
  const home = path.join(root, 'case-' + i, 'home')
  mkdirSync(home)
  const settings = path.join(home, 'config.toml')
  if (item.before) writeFileSync(settings, item.before(place))
  const server = start({ env: { CODEX_HOME: home, OPENAI_API_KEY: '', CODEX_API_KEY: '' } })
  const row = { case: item.name }
  try {
    await server.hello(item.experimental ? { experimentalApi: true, requestAttestation: false } : null)
    const answer = await server.call('thread/start', { cwd: dir, ...item.params, ...(item.config ? { config: item.config(place) } : {}) })
    row.sandbox = answer.sandbox.type
    row.approvals = typeof answer.approvalPolicy === 'string' ? answer.approvalPolicy : 'granular'
    row.projectSettingsUsed = answer.reasoningEffort === 'low'
    // Then the user lets it write, for one turn. Without an account the turn itself fails.
    if (item.params.sandbox === 'read-only') {
      const done = server.until(m => m.method === 'turn/completed' || m.method === 'error', 20_000).catch(() => null)
      await server.call('turn/start', { threadId: answer.thread.id, input: [{ type: 'text', text: 'Say hello', text_elements: [] }], sandboxPolicy: { type: 'workspaceWrite', writableRoots: [], networkAccess: false, excludeTmpdirEnvVar: false, excludeSlashTmp: false } }).catch(e => { row.turn = e.message })
      await done
    }
  } catch (error) { row.error = error.message }
  const warnings = server.log.filter(e => /warning/i.test(e.message?.method ?? '')).map(e => JSON.stringify(e.message.params).replaceAll(root, '…').slice(0, 300))
  if (warnings.length) row.warnings = warnings
  await server.stop()
  const after = existsSync(settings) ? readFileSync(settings, 'utf8') : ''
  row.recorded = [...after.matchAll(/\[projects\."(.*?)"\]\ntrust_level = "(\w+)"/g)].map(m => path.relative(path.dirname(place.main), m[1]) + ': ' + m[2]).join(', ') || 'nothing'
  rows.push(row)
}
rmSync(root, { recursive: true, force: true })
console.log(version)
console.log(JSON.stringify(rows, null, 2))
