// Compares two texts line by line, then word by word inside each changed place.
// CodeMirror's own diff works on characters. It gives up on a file with 10,000
// lines and a few dozen edits, and then calls everything changed.

import { Change, Chunk, presentableDiff } from '@codemirror/merge'
import type { Text } from '@codemirror/state'

type Region = [fromA: number, toA: number, fromB: number, toB: number]

/** Above this many differences the search for the shortest answer costs too much. */
const MOST = 3000

/** Pairs of lines that occur once in both texts, in rising order. They split a hard comparison into easy ones. */
function anchors(x: Uint32Array, y: Uint32Array): [number, number][] {
  const once = (lines: Uint32Array) => {
    const at = new Map<number, number>()
    lines.forEach((line, i) => at.set(line, at.has(line) ? -1 : i))
    return at
  }
  const inY = once(y)
  const pairs: { i: number; j: number; before: number }[] = []
  // The longest rising run: tails[k] is the pair with the smallest j that ends a run of k + 1.
  const tails: number[] = []
  for (const [line, i] of once(x)) {
    const j = inY.get(line) ?? -1
    if (i < 0 || j < 0) continue
    let low = 0
    let high = tails.length
    while (low < high) { const half = (low + high) >> 1; if (pairs[tails[half]].j < j) low = half + 1; else high = half }
    pairs.push({ i, j, before: low ? tails[low - 1] : -1 })
    tails[low] = pairs.length - 1
  }
  const out: [number, number][] = []
  for (let at = tails.at(-1) ?? -1; at >= 0; at = pairs[at].before) out.push([pairs[at].i, pairs[at].j])
  return out.reverse()
}

/** Myers' algorithm on whole lines. Returns the regions that differ, as line indexes. */
export function diffLines(a: readonly string[], b: readonly string[]): Region[] {
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start++
  let endA = a.length
  let endB = b.length
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB-- }
  const n = endA - start
  const m = endB - start
  if (!n && !m) return []
  if (!n || !m) return [[start, endA, start, endB]]

  const ids = new Map<string, number>()
  const id = (line: string) => { let k = ids.get(line); if (k === undefined) ids.set(line, (k = ids.size)); return k }
  const x = Uint32Array.from({ length: n }, (_, i) => id(a[start + i]))
  const y = Uint32Array.from({ length: m }, (_, i) => id(b[start + i]))

  const most = Math.min(MOST, n + m)
  const reach = new Int32Array(2 * most + 3)
  const middle = most + 1
  const trace: Int32Array[] = []
  let found = -1
  for (let d = 0; d <= most && found < 0; d++) {
    trace.push(reach.slice(middle - d - 1, middle + d + 2))
    for (let k = -d; k <= d; k += 2) {
      let i = k === -d || (k !== d && reach[middle + k - 1] < reach[middle + k + 1]) ? reach[middle + k + 1] : reach[middle + k - 1] + 1
      let j = i - k
      while (i < n && j < m && x[i] === y[j]) { i++; j++ }
      reach[middle + k] = i
      if (i >= n && j >= m) { found = d; break }
    }
  }
  if (found < 0) {
    const fixed = anchors(x, y)
    if (!fixed.length) return [[start, endA, start, endB]]
    const parts: Region[] = []
    let i = 0
    let j = 0
    for (const [nextI, nextJ] of [...fixed, [n, m]]) {
      const a0 = start + i
      const b0 = start + j
      for (const [fromA, toA, fromB, toB] of diffLines(a.slice(a0, start + nextI), b.slice(b0, start + nextJ))) parts.push([a0 + fromA, a0 + toA, b0 + fromB, b0 + toB])
      i = nextI + 1
      j = nextJ + 1
    }
    return parts
  }

  // Walk back and collect what was inserted or deleted.
  const goneA = new Uint8Array(n)
  const newB = new Uint8Array(m)
  let i = n
  let j = m
  for (let d = found; d > 0; d--) {
    const before = trace[d]
    const at = (k: number) => before[k + d + 1]
    const k = i - j
    const down = k === -d || (k !== d && at(k - 1) < at(k + 1))
    const from = down ? k + 1 : k - 1
    const pi = at(from)
    const pj = pi - from
    if (down) newB[pj] = 1
    else goneA[pi] = 1
    i = pi
    j = pj
  }
  const out: Region[] = []
  for (i = 0, j = 0; i < n || j < m;) {
    if (i < n && j < m && !goneA[i] && !newB[j]) { i++; j++; continue }
    const fromA = i
    const fromB = j
    while (i < n && goneA[i]) i++
    while (j < m && newB[j]) j++
    out.push([start + fromA, start + i, start + fromB, start + j])
  }
  return out
}

/** A final newline belongs to the preceding line. An empty file has no lines. */
export function fileLines(text: string | null) {
  return text?.match(/[^\n]*\n|[^\n]+$/g) ?? []
}

export const regionsOf = (before: string | null, after: string | null) => diffLines(fileLines(before), fileLines(after))

const words = (a: string, b: string) => presentableDiff(a, b, { scanLimit: 400, timeout: 40 })

/** The same regions in the form that CodeMirror's merge package works with. */
export function chunksBetween(a: Text, b: Text): Chunk[] {
  const regions = regionsOf(a.toString(), b.toString())
  const startA = (i: number) => (i < a.lines ? a.line(i + 1).from : a.length + 1)
  const startB = (i: number) => (i < b.lines ? b.line(i + 1).from : b.length + 1)
  return regions.map(([fromA, toA, fromB, toB]) => {
    const a0 = startA(fromA)
    const a1 = startA(toA)
    const b0 = startB(fromB)
    const b1 = startB(toB)
    const changes = fromA < toA && fromB < toB ? words(a.sliceString(a0, a1 - 1), b.sliceString(b0, b1 - 1)) : []
    return new Chunk(changes, a0, a1, b0, b1)
  })
}

const startsOf = (text: string) => {
  const starts = [0]
  for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) starts.push(i + 1)
  return starts
}

/** For CodeMirror's side by side view, which asks for characters. */
export function diffText(a: string, b: string): Change[] {
  const startsA = startsOf(a)
  const startsB = startsOf(b)
  return diffLines(a.split('\n'), b.split('\n')).flatMap(([fromA, toA, fromB, toB]) => {
    let a0 = startsA[fromA] ?? a.length + 1
    let b0 = startsB[fromB] ?? b.length + 1
    // Lines added or removed at the very end take the line break before them along.
    if (a0 > a.length || b0 > b.length) { a0--; b0-- }
    const a1 = Math.min(startsA[toA] ?? a.length, a.length)
    const b1 = Math.min(startsB[toB] ?? b.length, b.length)
    if (a0 === a1 || b0 === b1) return [new Change(a0, a1, b0, b1)]
    return words(a.slice(a0, a1), b.slice(b0, b1)).map(c => new Change(a0 + c.fromA, a0 + c.toA, b0 + c.fromB, b0 + c.toB))
  })
}
