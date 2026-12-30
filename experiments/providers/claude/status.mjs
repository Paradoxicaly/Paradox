import { isUtf8 } from 'node:buffer'

const states = new Set(['idle', 'working', 'blocked', 'done', 'error', 'clear'])
const kinds = new Set(['permission', 'question', 'auth'])
const prefix = '7501;'

function validText(value, limit) {
  if (value.length > Math.ceil(limit / 3) * 4) return false
  const bytes = Buffer.from(value, 'base64')
  if (bytes.length > limit || !isUtf8(bytes)) return false
  const padded = bytes.toString('base64')
  if (value !== padded && value !== padded.replace(/=+$/, '')) return false
  return !/\p{Cc}/u.test(bytes.toString())
}

function rootReport(body) {
  let state
  let kind
  for (const pair of body.split(':')) {
    const index = pair.indexOf('=')
    if (index < 1) continue
    const key = pair.slice(0, index).trim()
    const value = pair.slice(index + 1).trim()
    if (key.length > 16 || key === 'id') return
    if (key === 'msg' && !validText(value, 2048)) return
    if (key === 'title' && !validText(value, 192)) return
    if (key === 'app' && value.length > 32) return
    if (!/^[a-z]+$/.test(key) || !/^[A-Za-z0-9_.,+/=-]*$/.test(value)) continue
    if (key === 'state') state = value
    if (key === 'kind') kind = value
  }
  if (!states.has(state)) return
  if (state === 'blocked' && kinds.has(kind)) return { state, kind }
  return { state }
}

export function decode(chunks) {
  const reports = []
  let probes = 0
  let discarded = 0
  let frame = null
  let escape = false
  let bad = false

  function finish(ms, terminatorSize) {
    if (!frame?.startsWith(prefix)) return
    if (bad || frame.length + 2 + terminatorSize > 4096) {
      discarded++
      return
    }
    const body = frame.slice(prefix.length)
    if (body === '?') {
      probes++
      return
    }
    const report = rootReport(body)
    if (report) reports.push({ ms, ...report })
    else discarded++
  }

  for (const { bytes, ms } of chunks) {
    for (const byte of bytes) {
      if (escape) {
        if (byte === 0x5c) finish(ms, 2)
        else if (frame?.startsWith(prefix)) discarded++
        frame = byte === 0x5d ? '' : null
        escape = byte === 0x1b
        bad = false
      } else if (byte === 0x1b) {
        escape = true
      } else if (byte === 0x07) {
        finish(ms, 1)
        frame = null
      } else if (frame !== null && !bad) {
        if (byte < 0x20 || byte > 0x7e || frame.length >= 4093) bad = true
        else frame += String.fromCharCode(byte)
      }
    }
  }
  if (frame?.startsWith(prefix)) discarded++
  return { reports, probes, discarded }
}
