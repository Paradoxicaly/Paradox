// Stands in for a test run. It reads the text you see, so an edit can really
// break a check, and undoing the edit really brings the result back.

import type { Change } from '../model'
import { languageOf } from '../text/theme'

export interface Failure {
  /** One sentence for the foot. */
  summary: string
  test: string
  output: string
}

const name = (path: string) => path.split('/').pop() ?? path

function syntaxError(files: Change[]): Failure | null {
  for (const file of files) {
    if (!file.after || !/\.(ts|tsx)$/.test(file.path) || file.after.length > 200_000) continue
    const language = languageOf(file.path)
    let at = -1
    language?.parser.parse(file.after).iterate({ enter: node => { if (at < 0 && node.type.isError) at = node.from } })
    if (at < 0) continue
    const before = file.after.slice(0, at).split('\n')
    const line = before.length
    const column = before[line - 1].length + 1
    const source = file.after.split('\n')[line - 1]
    return {
      summary: `The tests did not run. ${name(file.path)} has a syntax error on line ${line}.`,
      test: 'Transform failed',
      output: `${file.path}:${line}:${column}: ERROR: Unexpected token\n\n  ${line} | ${source}\n  ${' '.repeat(String(line).length)} | ${' '.repeat(Math.max(0, column - 1))}^`,
    }
  }
  return null
}

const find = (files: Change[], ending: string) => files.find(f => f.path.endsWith(ending))?.after ?? ''

const rules: Record<string, (files: Change[]) => Failure | null> = {
  'expired-seats'(files) {
    const holds = find(files, 'server/holds.ts')
    const limit = /if\s*\(\s*left\s*(<=?|===?|>=?)\s*(-?[\d_]+)\s*\)/.exec(holds)
    if (limit?.[1] === '<=' && Number(limit[2].replaceAll('_', '')) === 0) return null
    const line = limit ? holds.slice(0, limit.index).split('\n').length : 0
    return {
      summary: '1 of 23 tests failed on this version: frees a seat at exactly ten minutes.',
      test: 'src/server/holds.test.ts > holds > frees a seat at exactly ten minutes',
      output: [
        ' FAIL  src/server/holds.test.ts > holds > frees a seat at exactly ten minutes',
        'AssertionError: expected true to be false // Object.is equality',
        '',
        '- Expected   false',
        '+ Received   true',
        '',
        line ? ` ❯ src/server/holds.ts:${line}` : ' ❯ src/server/holds.ts',
        '',
        ' Test Files  1 failed | 1 passed (2)',
        '      Tests  1 failed | 22 passed (23)',
      ].join('\n'),
    }
  },
  'boarding-totals'(files) {
    const totals = find(files, 'server/boarding-totals.ts').split('function boarded(')[1] ?? ''
    if (/select\s+count\(\s*distinct\s+(?:sold_seats\.)?seat\s*\)\s+as people\s+from scans join sold_seats/i.test(totals)) return null
    return {
      summary: 'The boarding check counted 18 people after a repeat scan. It expected 17.',
      test: 'src/server/boarding-totals.test.ts > boarding totals > counts a rescanned ticket once',
      output: [
        ' FAIL  src/server/boarding-totals.test.ts > boarding totals > counts a rescanned ticket once',
        'AssertionError: expected 18 to be 17 // Object.is equality',
        '',
        '- Expected   17',
        '+ Received   18',
        '',
        ' Test Files  1 failed (1)',
        '      Tests  1 failed | 3 passed (4)',
      ].join('\n'),
    }
  },
}

export function judge(session: string, files: Change[]): Failure | null {
  return syntaxError(files) ?? rules[session]?.(files) ?? null
}

/** Checks that belong to a plan and not to one session. */
const planRules: Record<string, (files: Change[]) => Failure | null> = {
  'Payment after expiry': files => /remaining\(db, id\)\s*===\s*0/.test(find(files, 'server/checkout.ts')) ? null : failed('refuses payment once the hold has ended', 'promise resolved instead of rejecting'),
  'Two tabs, one payment': files => /claim\(db, hold\.id\)/.test(find(files, 'server/checkout.ts')) ? null : failed('charges once when two tabs pay at the same moment', 'expected [ 840, 840 ] to deeply equal [ 840 ]'),
}

const failed = (test: string, output: string): Failure => ({ summary: `1 of 3 tests failed: ${test}.`, test, output })

export const judgeCheck = (name: string, files: Change[]): Failure | null => syntaxError(files) ?? planRules[name]?.(files) ?? null
