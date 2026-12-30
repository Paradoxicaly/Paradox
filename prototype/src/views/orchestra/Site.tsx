import { Maximize2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { treeOf, useData } from '../../client'
import { embedded } from '../../mock/pictures'
import type { Change } from '../../model'
import { combine } from '../../text/versions'
import { Dialog } from '../../ui'

type Files = Record<string, string | null | undefined>
const PAGE = 'index.html'

/** The page opens where the two versions differ. The last difference counts, because the top is in view anyway. */
function marked(page: string, other: string, side: 'before' | 'after') {
  const [mine, theirs] = [page.split('\n'), other.split('\n')]
  const [now, old] = side === 'after' ? [mine, theirs] : [theirs, mine]
  const known = new Set(old)
  let at = now.findLastIndex(line => !known.has(line))
  if (at < 0) return page
  while (at > 0 && !known.has(now[at - 1])) at--
  // Before the change there is only the part that stands above it.
  if (side === 'before') { at = old.indexOf(now[at - 1]); while (at > 0 && !/<\w/.test(old[at])) at-- }
  const line = mine[at]
  if (line === undefined) return page
  mine[at] = line.replace(/<\w+/, tag => tag + ' data-shown')
  return mine.join('\n')
}

/** One document out of a page, its styles, fonts and pictures. No scripts run, and nothing is loaded. */
function build(files: Files, page = files[PAGE]) {
  // A page that a program builds would be empty here. Its result opens as changes instead.
  if (!page || page.includes('<script')) return undefined
  return page
    .replace('<head>', '<head><style>[data-shown] { scroll-initial-target: nearest; }</style><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:; font-src data:">')
    .replace(/<link rel="stylesheet" href="([^"]+)">/g, (_, path: string) => `<style>${(files[path] ?? '').replace(/url\('([^':]+)'\)/g, (all, file: string) => embedded[file] ? `url('${embedded[file]}')` : all)}</style>`)
    .replace(/src="([^":]+)"/g, (all, path: string) => files[path] && embedded[path] ? `src="${embedded[path]}"` : all)
}

const NONE: Change[] = []

/** The page as it was and as it would be, so that nobody has to read code to decide. */
export function Site({ project, changes = NONE, name, kept: done }: { project: string; changes?: Change[]; name: string; kept?: boolean }) {
  const kept = useData(s => s.base[project])
  const [after, setAfter] = useState(true)
  const [large, setLarge] = useState(false)
  const { old, now } = useMemo(() => {
    const files = treeOf({ project })
    // An open result is shown on top of what you have now, also if you kept something else meanwhile.
    const after = ({ path, before, after }: Change) => {
      const here = files[path] ?? null
      return done !== undefined || here === before || here === null || before === null || after === null ? after : combine(before, here, after) ?? after
    }
    const version = (side: (c: Change) => string | null): Files => ({ ...files, ...Object.fromEntries(changes.map(c => [c.path, side(c)])) })
    const old = done === undefined ? files : version(c => c.before)
    const now = version(after)
    const [a, b] = [old[PAGE] ?? '', now[PAGE] ?? '']
    return { old: build(old, marked(a, b, 'before')), now: build(now, marked(b, a, 'after')) }
  }, [project, changes, kept, done])
  if (!now) return null
  const title = name + (!changes.length ? '' : after ? ', with the changes' : ', as it was')
  const bar = (inside: boolean) => (
    <div className="site-bar">
      {changes.length > 0 && old ? (
        <div className="segments" role="radiogroup" aria-label="Which version" onKeyDown={e => {
          if (!e.key.startsWith('Arrow')) return
          e.preventDefault()
          setAfter(!after)
          e.currentTarget.querySelector<HTMLElement>('[aria-checked="false"]')?.focus()
        }}>
          {[false, true].map(side => <button type="button" role="radio" key={String(side)} aria-checked={after === side} tabIndex={after === side ? 0 : -1} onClick={() => setAfter(side)}>{side ? 'After' : 'Before'}</button>)}
        </div>
      ) : <span className="site-name">Your page now</span>}
      <span className="grow" />
      {!inside && <button type="button" className="btn quiet" onClick={() => setLarge(true)}><Maximize2 size={14} strokeWidth={1.8} />Open large</button>}
    </div>
  )
  const page = <iframe title={title} sandbox="" srcDoc={after || !old ? now : old} />
  return (
    <>
      <figure className="site">{bar(false)}<div className="site-small">{page}</div></figure>
      <Dialog open={large} close={() => setLarge(false)} title={name} className="site-large">{bar(true)}{page}</Dialog>
    </>
  )
}
