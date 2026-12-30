import { RotateCcw, X } from 'lucide-react'
import { fill, manySessions, reset, useData } from '../client'
import { useSettings } from '../state/settings'
import { choosePreset, isDark, toggleStudy, ui, useUi, type Preset, type Serif, type Theme } from '../state/ui'
import { rulerName, rulers } from '../state/rulers'
import { Menu } from '../ui'
import { focusNext } from '../ui/focus'
import { screens } from './keys'

const directions: [Preset, string, string][] = [
  ['instrument', 'Instrument', 'Refined and quiet. One companion at a time.'],
  ['blend', 'Blend', 'Instrument’s look with Console’s density and tabs.'],
  ['console', 'Console', 'Everything in view. Tabs, columns and key hints.'],
]
const serifs: [Serif, string][] = [['source', 'Source Serif'], ['newsreader', 'Newsreader'], ['literata', 'Literata'], ['system', 'System sans']]
const themes: [Theme, string][] = [['light', 'Light'], ['dark', 'Dark'], ['system', 'Same as the Mac']]

/** The strip for the study itself. It is not part of the product, and looks like it. */
export function Study() {
  const preset = useUi(s => s.preset)
  const theme = useUi(s => s.theme)
  const serif = useUi(s => s.serif)
  const ruler = useUi(s => s.ruler)
  const count = useData(s => s.order.length)
  const overlay = useUi(s => s.overlay)
  const big = useUi(s => s.big)
  const dark = useUi(isDark)
  const filled = useSettings(s => s.examples)
  return (
    <aside inert={overlay} className="study" aria-label="Design study, not part of Paradox" data-region>
      <span className="study-name">Design study</span>
      <div className="study-set" role="radiogroup" aria-label="Direction" onKeyDown={e => {
        if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return
        e.preventDefault()
        const index = directions.findIndex(([id]) => id === preset)
        const next = (index + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : 2)) % directions.length
        e.currentTarget.querySelectorAll('button')[next].click()
      }}>
        {directions.map(([id, name, what]) => (
          <button type="button" key={id} role="radio" tabIndex={preset === id ? 0 : -1} aria-checked={preset === id} title={what} onClick={e => {
            const button = e.currentTarget
            choosePreset(id)
            focusNext(() => button.focus())
          }}>{name}</button>
        ))}
      </div>
      <Menu side="top" align="start" trigger={<button type="button" className="study-btn">{dark ? 'Dark' : 'Light'}</button>}
        items={[
          { title: 'Appearance' }, ...themes.map(([id, name]) => ({ label: name, checked: theme === id, run: () => ui.set({ theme: id }) })),
          { title: 'Note typeface' }, ...serifs.map(([id, name]) => ({ label: name, checked: serif === id, run: () => ui.set({ serif: id }) })),
        ]}
      />
      <Menu side="top" align="start" trigger={<button type="button" className="study-btn">{rulerName(ruler)}</button>}
        items={[{ title: 'Look' }, ...rulers.map(r => ({ label: r.name, checked: ruler === r.id, run: () => ui.set({ ruler: r.id }) })), { label: 'Plain', checked: ruler === 'plain', run: () => ui.set({ ruler: 'plain' }) }]}
      />
      <Menu side="top" align="start" trigger={<button type="button" className="study-btn">Screens</button>}
        items={screens.map((s, i) => ({ label: s.name, keys: '⌥⌘' + (i + 1), run: s.go }))}
      />
      <button type="button" className="study-btn study-main" onClick={() => ui.set({ dialog: 'tour' })}>What to try</button>
      <span className="grow" />
      <button type="button" className="study-btn study-extra" aria-pressed={filled} onClick={() => fill(!filled)}>Invented work</button>
      <button type="button" className="study-btn study-extra" disabled={!filled} aria-pressed={big} onClick={() => { manySessions(!big); ui.set({ big: !big }) }}>{big ? count + ' sessions' : 'Many sessions'}</button>
      <button type="button" className="study-btn" title="Put everything back to the start" onClick={reset}><RotateCcw size={12} strokeWidth={2} /> Reset</button>
      <button type="button" className="study-btn" aria-label="Hide this strip" title="Hide this strip. ⌥⌘0 brings it back." onClick={toggleStudy}><X size={13} strokeWidth={2} /></button>
    </aside>
  )
}
