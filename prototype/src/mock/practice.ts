// The project people learn with: one page of an invented bakery. Everything
// an agent does here can be seen without reading code.

import type { Attached, Project, Tree } from '../model'
import type { OrderPlan, Wish } from './orders'
import { PICTURE } from './pictures'

export const PRACTICE = 'corner-bakery'
export const practice: Project = { id: PRACTICE, name: 'Corner Bakery', path: '~/Paradox/corner-bakery', trust: 'trusted', practice: true }

const page = `<!doctype html>
<html lang="en">
<head>
  <title>Corner Bakery</title>
  <link rel="stylesheet" href="style.css">
</head>
<body>
  <header>
    <div class="number">12</div>
    <h1>Corner Bakery</h1>
    <p>Bread from our own oven since 1987</p>
  </header>
  <main>
    <section>
      <h2>Every morning</h2>
      <p>Sourdough, rye and seeded rolls. When it is gone, it is gone.</p>
    </section>
  </main>
  <footer>12 Mill Lane</footer>
</body>
</html>
`

const style = `@font-face { font-family: Sign; src: url('bakery-sign.woff2'); }
@font-face { font-family: Text; src: url('bakery-text.woff2'); font-weight: 300 900; }

body { --field: #1c3f9f; --sign: #ffffff; --paper: #e8effa; --ink: #0f1d45; }

* { box-sizing: border-box; margin: 0; }
body { background: var(--ink); color: var(--ink); font: 500 17px/1.5 Text, sans-serif; }

/* The front of the shop */
header { position: relative; min-height: 420px; padding: 28px 32px 32px; background: var(--field); color: var(--sign); display: flex; flex-direction: column; align-items: flex-start; }
h1 { margin-top: auto; padding-top: 40px; font: 400 clamp(72px, 19vw, 190px)/0.82 Sign, serif; letter-spacing: -0.025em; }
header p { margin-top: 20px; font-size: 18px; text-wrap: balance; }

/* The enamel plate with our house number */
.number { width: 72px; height: 72px; display: grid; place-items: center; border-radius: 12px; background: var(--sign); color: var(--field); box-shadow: inset 0 0 0 4px var(--sign), inset 0 0 0 6px var(--field); font: 400 38px/1 Sign, serif; }

/* A picture stands beside the name */
header:has(img) { padding-right: calc(41% + 20px); }
header img { position: absolute; top: 0; right: 0; width: 41%; height: 100%; object-fit: cover; object-position: 50% 82%; }
header:has(img) h1 { font-size: clamp(44px, 11.6vw, 148px); }

main { display: grid; grid-template-columns: repeat(auto-fit, minmax(max(220px, 40%), 1fr)); gap: 44px 32px; padding: 44px 32px 52px; background: var(--paper); }
h2 { margin-bottom: 6px; font: 400 clamp(22px, 3.4vw, 34px)/1.15 Sign, serif; letter-spacing: -0.015em; }
main p { font-size: 18px; max-width: 24em; text-wrap: pretty; }
.big { margin-bottom: 2px; font: 400 clamp(32px, 6.2vw, 68px)/1.2 Sign, serif; letter-spacing: -0.02em; white-space: nowrap; }

table { grid-column: 1 / -1; width: 100%; border-collapse: collapse; font: 400 clamp(26px, 4.6vw, 48px)/1.35 Sign, serif; letter-spacing: -0.015em; }
td { padding: 0; }
td + td { text-align: right; font-variant-numeric: tabular-nums; }

footer { padding: 26px 32px 30px; color: var(--paper); }
`

const prices = `Sourdough      5.80
Rye            4.90
Seeded roll    1.20
`

export const practiceTree: Tree = { 'index.html': page, 'prices.txt': prices, 'style.css': style }

/** What lies on the desk of somebody who has just started. */
export const practiceFiles: (Attached & { ago: number })[] = [
  { name: 'our-bread.jpg', path: '~/Pictures/our-bread.jpg', kind: 'image', ago: 3 },
  { name: 'ideas for the page.txt', path: '~/Desktop/ideas for the page.txt', kind: 'file', ago: 64 },
]

export const lesson = 'Put our opening hours on the page.'

/** Things to try afterwards. The scripts below can really do all of them. */
export const tries = [
  { name: 'Add a price list', text: 'Add our price list to the page.' },
  { name: 'Use warmer colors', text: 'Make the colors of the page warmer.' },
  { name: 'What is going on?', text: 'What is going on?' },
]

/** Things to say about a part you pointed at. */
export const pointedTries = [
  { name: 'Make this bigger', text: 'Make this bigger.' },
  { name: 'Make this red', text: 'Make this red.' },
  { name: 'Write something else', text: 'Change this to “Fresh bread every day”.' },
]

const colors: Record<string, string> = { red: '#c8321f', orange: '#d9630b', yellow: '#f2b51d', green: '#1f7a45', blue: '#2456d6', pink: '#d63f86', white: '#ffffff', black: '#111111' }

/** The one edit that does what you said to the part you pointed at. Nothing, if this script cannot do it. */
function editFor(files: Attached[], { goal, tree }: Wish): [string, string, string] | undefined {
  const part = files.find(f => f.part && f.project === PRACTICE)?.part
  const [html, css] = [tree['index.html'], tree['style.css']]
  if (!part || !html || !css) return undefined
  const quoted = /[“"](.+?)[”"]/.exec(goal)?.[1]
  const plain = /\b(?:change|turn|rename)\b.*?\b(?:to|into)\s+(.+)$/i.exec(goal)?.[1].replace(/[.\s]+$/, '')
  const said = quoted ?? (plain && !(plain.toLowerCase() in colors) ? plain : undefined)
  const color = Object.keys(colors).find(name => new RegExp('\\b' + name + '\\b', 'i').test(goal))
  const rule = (style: string): [string, string, string] => {
    const end = css.trimEnd().split('\n').slice(-3).join('\n')
    return ['style.css', end, end + '\n\n/* You pointed at this and said: ' + goal.replaceAll('*/', '') + ' */\n' + part.path + ' { ' + style + ' }']
  }
  if (!said && /\b(big|bigger|larger|smaller|small)\b/i.test(goal)) {
    const zoom = [...css.matchAll(/^(.+) \{ zoom: ([\d.]+); \}$/gm)].findLast(m => m[1] === part.path)?.[2] ?? '1'
    return rule(`zoom: ${+(+zoom * (/small/i.test(goal) ? 0.8 : part.kind === 'h1' ? 1.1 : 1.4)).toFixed(2)};`)
  }
  const line = html.split('\n').findLast(l => l.includes('<' + part.kind) && l.includes('>' + part.words + '<'))
  if (!said && color) return rule(`color: ${colors[color]};`)
  if (!line) return undefined
  if (/\b(remove|delete|take (this|it) (away|out))\b/i.test(goal)) return [PAGE, line + '\n', '']
  if (said) return [PAGE, line, line.replace('>' + part.words + '<', () => '>' + said.replace(/[.\s]+$/, '').replaceAll('&', '&amp;').replaceAll('<', '&lt;') + '<')]
  return undefined
}

const times = [
  { say: 'Every day, 7:00 to 15:00', time: '7:00 to 15:00', days: 'Every day.' },
  { say: '7:00 to 15:00, closed on Sunday', time: '7:00 to 15:00', days: 'Monday to Saturday. Closed on Sunday.' },
  { say: '8:00 to 18:00, closed on Monday', time: '8:00 to 18:00', days: 'Tuesday to Sunday. Closed on Monday.' },
]

const PAGE = 'index.html'
/** New parts go below this one. */
const MORNING = '      <p>Sourdough, rye and seeded rolls. When it is gone, it is gone.</p>\n    </section>\n'
const look = (path: string, ms: number) => ({ step: { do: 'read' as const, path }, ms })
const check = { id: 'final', title: 'Check that everything works', agent: 'codex' as const, brief: 'Bring all parts into one copy and check the page.' }

export const practiceOrders: OrderPlan[] = [
  {
    project: PRACTICE,
    match: /./,
    fits: (files, wish) => !!editFor(files, wish),
    result: 'The part you pointed at has changed. Everything else is as it was.',
    jobs: [
      { id: 'part', title: 'Change the part you pointed at', agent: 'codex', after: [], brief: 'Change only the part the user pointed at.',
        codex: (_, files = [], wish = { goal: '', tree: {} }) => {
          const edit = editFor(files, wish)
          return [look(PAGE, 1300), look('style.css', 1200), ...(edit ? [{ ms: 2200, edits: [edit] }] : []), { say: 'I changed only the part you pointed at.' }, { end: 'finished', summary: 'Changed one part of the page.' }]
        } },
      { ...check, after: ['part'] },
    ],
  },
  {
    project: PRACTICE,
    match: /\b(hours|open(s|ing)?|closed|times?|picture|photo|image|drawing)\b/i,
    asksAfter: 'read',
    there: files => files[PAGE]?.includes('<h2>Opening hours'),
    question: {
      text: 'When is the bakery open?',
      why: 'The project does not say it, and a wrong time would send people to a closed door.',
      options: times.map(t => t.say),
    },
    result: 'The opening hours are on the page.',
    jobs: [
      { id: 'read', title: 'Read your page', agent: 'codex', after: [], brief: 'Find out how the page is built and what is missing.',
        codex: () => [look(PAGE, 1700), look('style.css', 1500), look('prices.txt', 1200), { say: 'One page with one style file. The opening hours are nowhere in the project, so I have to ask.' }, { end: 'finished', summary: 'Read the page.' }] },
      { id: 'write', title: 'Put it on the page', agent: 'claude', after: ['read'], asks: true, brief: 'Add the opening hours, and the picture if there is one.',
        claude: (answer = 0, files = []) => {
          const picture = files.some(f => f.kind === 'image')
          const { time, days } = times[answer]
          return [
            { after: 1500, line: { tool: 'Read', target: PAGE } },
            { after: 2600, line: { tool: 'Update', target: PAGE, result: ['+ <h2>Opening hours</h2>'] }, edits: [
              [PAGE, MORNING, MORNING + `    <section>\n      <h2>Opening hours</h2>\n      <p class="big">${time}</p>\n      <p>${days}</p>\n    </section>\n`],
              ...(picture ? [[PAGE, '    <h1>', '    <img src="our-bread.jpg" alt="A loaf of our bread">\n    <h1>'], ['our-bread.jpg', '', PICTURE]] as [string, string, string][] : []),
            ] },
            { after: 1500, line: { say: picture ? 'The opening hours and your picture are on the page.' : 'The opening hours are on the page.' } },
          ]
        } },
      { ...check, after: ['write'] },
    ],
  },
  {
    project: PRACTICE,
    match: /\b(pric\w*|cost\w*|menu)\b/i,
    there: files => files[PAGE]?.includes('<table'),
    result: 'The page has a price list. The prices come from prices.txt in your project.',
    jobs: [
      { id: 'read', title: 'Find the prices', agent: 'codex', after: [], brief: 'Look for the prices in the project.',
        codex: () => [look(PAGE, 1300), look('prices.txt', 1500), { say: 'The prices are in `prices.txt`, so I do not have to ask for them.' }, { end: 'finished', summary: 'Found the prices.' }] },
      { id: 'write', title: 'Add the list', agent: 'claude', after: ['read'], brief: 'Add a small price list above the end of the page.',
        claude: () => [
          { after: 1400, line: { tool: 'Read', target: PAGE } },
          { after: 2600, line: { tool: 'Update', target: PAGE, result: ['+ <table aria-label="Prices">'] }, edits: [
            [PAGE, '  </main>', '    <table aria-label="Prices">\n      <tr><td>Sourdough</td><td>5.80</td></tr>\n      <tr><td>Rye</td><td>4.90</td></tr>\n      <tr><td>Seeded roll</td><td>1.20</td></tr>\n    </table>\n  </main>'],
          ] },
          { after: 1300, line: { say: 'The three prices stand in a small table.' } },
        ] },
      { ...check, after: ['write'] },
    ],
  },
  {
    project: PRACTICE,
    there: files => files['style.css']?.includes('#f6b22b'),
    match: /\b(warm\w*|colou?r\w*|design|style|nicer|prettier|beautiful)\b/i,
    result: 'The page has warm colors now. Nothing in the text has changed.',
    jobs: [
      { id: 'colors', title: 'Choose warmer colors', agent: 'codex', after: [], brief: 'Change only the colors.',
        codex: () => [look('style.css', 1500), { ms: 2800, edits: [
          ['style.css', '--field: #1c3f9f; --sign: #ffffff; --paper: #e8effa; --ink: #0f1d45;', '--field: #f6b22b; --sign: #2d1306; --paper: #fff3dc; --ink: #2d1306;'],
        ] }, { say: 'Egg yellow, flour and dark crust. The text is still easy to read.' }, { end: 'finished', summary: 'Changed the colors.' }] },
      { ...check, after: ['colors'] },
    ],
  },
]
