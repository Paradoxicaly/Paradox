import type { Change } from '../model'
import { regionsOf } from './lines'

export interface Place { path: string; line: number; column?: number }
export interface Hit extends Place { from: number; to: number; removed?: number }

const index = new WeakMap<Change, { stops: number[]; regions: ReturnType<typeof regionsOf> }>()

function indexOf(file: Change) {
  let found = index.get(file)
  if (!found) {
    const last = (file.after ?? '').split('\n').length
    const regions = regionsOf(file.before, file.after)
    const stops = regions.map(([, , from]) => Math.min(from + 1, last))
    found = { regions, stops: stops.length ? stops : [1] }
    index.set(file, found)
  }
  return found
}

export function added(file: Change, line: number) {
  return indexOf(file).regions.some(([, , from, to]) => line > from && line <= to)
}

export function stopsOf(file: Change) {
  return indexOf(file).stops
}

export function since(files: Change[], snapshot?: Change[]) {
  if (!snapshot) return files
  const earlier = new Map(snapshot.map(f => [f.path, f]))
  return files.flatMap(file => {
    const old = earlier.get(file.path)
    if (!old) return [file]
    if (file.after === old.after && file.binary === old.binary) return []
    return [{ ...file, before: old.after, from: undefined }]
  })
}

export function findIn(files: Change[], query: string): Hit[] {
  if (!query) return []
  const pattern = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi')
  const matches: Hit[] = []
  for (const { path, before, after, binary } of files) {
    if (binary) continue
    const text = after ?? ''
    const hits: Hit[] = []
    let line = 1
    let start = 0
    let end = text.indexOf('\n')
    for (const match of text.matchAll(pattern)) {
      const from = match.index!
      while (end >= 0 && end < from) {
        start = end + 1
        line++
        end = text.indexOf('\n', start)
      }
      hits.push({ path, line, column: from - start, from, to: from + query.length })
    }
    if (before && before.search(pattern) !== -1) {
      const old = before.split('\n')
      for (const [a, end, b] of regionsOf(before, text)) {
        for (let i = a; i < end; i++) {
          for (const m of old[i].matchAll(pattern)) hits.push({ path, line: b + 1, removed: i + 1, from: m.index!, to: m.index! + query.length })
        }
      }
    }
    hits.sort((a, b) => a.line - b.line || (a.removed ?? Infinity) - (b.removed ?? Infinity) || a.from - b.from)
    for (const hit of hits) matches.push(hit)
  }
  return matches
}
