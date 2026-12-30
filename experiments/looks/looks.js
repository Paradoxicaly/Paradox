const looks = [
  { id: 'attic', name: 'Attic', says: 'Greek vase painting. Clay and black glaze.', art: attic },
  { id: 'mechanism', name: 'Antikythera', says: 'The ancient Greek computer. Verdigris and brass.', art: mechanism },
  { id: 'impossible', name: 'Impossible', says: 'An engraving of something that cannot exist.', art: impossible },
  { id: 'blend', name: 'Blend', says: 'Quiet and native. The one you tried.', art: halves },
  { id: 'console', name: 'Console', says: 'Dense and black, for a wall of terminals.', art: halves },
  { id: 'editor', name: 'Editor', says: 'Close to the code editor you already know.', art: halves },
]
const saved = JSON.parse(localStorage.getItem('looks') ?? '{}')
const state = { look: 'attic', dark: true, step: 0, claude: 'out', sync: 'github', ...saved, claude: 'out' }
const hash = Object.fromEntries(new URLSearchParams(location.hash.slice(1)))
if (hash.look) Object.assign(state, { look: hash.look, dark: hash.dark !== '0', step: +(hash.step ?? 0) })
const app = document.getElementById('app')

const picks = () => looks.map(l => `
  <button class="pick" role="radio" aria-checked="${l.id === state.look}" data-pick="${l.id}" tabindex="${l.id === state.look ? 0 : -1}">
    <span class="mini" data-look="${l.id}" data-dark="${state.dark}"><i class="m-side"><b></b><b></b><b></b></i><i class="m-main"><b></b><b></b><em></em></i><i class="m-term"><b></b><b></b></i></span>
    <span class="pick-name">${l.name}</span><span class="pick-says">${l.says}</span>
  </button>`).join('')

const steps = [
  () => `<h1>Choose a look</h1><p class="lead">It changes the whole app. You can switch at any time.</p>
    <div class="picks" role="radiogroup" aria-label="Look">${picks()}</div>
    <div class="row"><div class="seg" role="group" aria-label="Brightness"><button data-dark="0" aria-pressed="${!state.dark}">Light</button><button data-dark="1" aria-pressed="${state.dark}">Dark</button></div><span class="grow"></span><button class="go" data-step="1">Continue</button></div>`,
  () => `<h1>Connect your agents</h1><p class="lead">Paradox runs the programs already on your Mac, with the plan you already pay for. No API key.</p>
    <div class="agents">
      <div class="agent"><div><strong>Claude Code</strong><span>${{ out: 'Found on this Mac. Not signed in.', busy: 'Waiting for your browser.', in: 'Signed in with your Claude plan.' }[state.claude]}</span></div>
        ${state.claude === 'in' ? '<span class="ok">Ready</span>' : `<button class="btn" data-claude ${state.claude === 'busy' ? 'disabled' : ''}>Sign in</button>`}</div>
      ${state.claude === 'out' ? '' : `<pre class="shell"><span class="dim">$</span> claude auth login\n${state.claude === 'busy' ? 'Opening your browser to sign in.' : 'Opening your browser to sign in.\nSigned in.'}</pre>`}
      <div class="agent"><div><strong>Codex</strong><span>Signed in with your ChatGPT plan.</span></div><span class="ok">Ready</span></div>
      <div class="agent"><div><strong>Any other agent</strong><span>Works in a plain terminal pane.</span></div></div>
    </div>
    <p class="fine">You sign in on Anthropic’s and OpenAI’s own pages. Paradox never sees a password.</p>
    <div class="row"><button class="plain" data-step="0">Back</button><span class="grow"></span><button class="go" data-step="2">${state.claude === 'in' ? 'Continue' : 'Continue without Claude Code'}</button></div>`,
  () => `<h1>Take it with you</h1><p class="lead">Your look, shortcuts, settings, notes and plans, the same on every Mac.</p>
    <div class="agents" role="radiogroup" aria-label="Sync">
      <button class="agent choice" role="radio" aria-checked="${state.sync === 'github'}" data-sync="github"><div><strong>Sign in with GitHub</strong><span>Saved to a private repository that belongs to you.</span></div></button>
      <button class="agent choice" role="radio" aria-checked="${state.sync === 'none'}" data-sync="none"><div><strong>Keep it on this Mac</strong><span>No account. You can turn sync on later.</span></div></button>
    </div>
    <p class="fine">Your code stays in its own repositories. Agent sign-ins and terminal text are never synced.</p>
    <div class="row"><button class="plain" data-step="1">Back</button><span class="grow"></span><button class="go" data-step="3">Open Paradox</button></div>`,
]

const welcome = () => `
  <section class="art">${looks.find(l => l.id === state.look).art()}</section>
  <section class="flow"><div class="flow-in">
    <div class="way" aria-label="Step ${state.step + 1} of 3">${[0, 1, 2].map(i => `<i class="${i <= state.step ? 'done' : ''}" style="flex:${2 ** (2 - i)}"></i>`).join('')}<svg viewBox="-30 -24 68 34" width="34" height="17">${tortoise(0, 0, 1)}</svg></div>
    ${steps[state.step]()}
  </div></section>`

const row = (name, note, on = '', icon = '') => `<div class="item ${on}"><i>${icon}</i><span>${name}</span><em class="${/needs/i.test(note) ? 'needs' : ''}">${note}</em></div>`
const work = () => `
  <nav class="side"><div class="brand">${mark(20)}<span>Paradox</span></div>
    ${row('Search or run', '⌘K')}${row('Inbox', '2')}
    <h3>Ferrywell</h3>${row('Free expired seats', '2m', 'on')}${row('Midnight crossings', 'Needs you', '', '!')}${row('Fare table', 'Working', '', '◐')}${row('Refund window', 'Working', '', '◐')}${row('Boarding totals', '1h')}
    <h3>Potting Shed</h3>${row('Frost alerts', '17h')}${row('Seed packet photos', '4d')}
    <span class="grow"></span><svg class="frieze" viewBox="0 0 242 14" height="14" preserveAspectRatio="xMinYMid slice"><path d="${strip(24, 12)}"/></svg></nav>
  <section class="talk"><header>Free expired seats<em>Codex</em></header><div class="text">
    <p class="you">A seat still shows as held after ten minutes. Find out why and fix it.</p>
    <p class="who">Codex reports</p><p>One tick too late. <code>remaining</code> said <code>left &lt; 0</code>, so at exactly ten minutes a hold still counted, with 0 ms left.</p>
    <p>It says <code>left &lt;= 0</code> now, and a new test stands exactly on the limit.</p>
    <p class="who">Not done</p><p>Two tabs of one visitor share a hold. I have not tested what happens when both pay at the same moment.</p></div>
    <div class="write">Message Codex</div></section>
  <section class="right"><div class="diff"><header>holds.ts<em>+2 −1</em></header><pre><span class="ln">40</span>  const left = end - now()\n<span class="del"><span class="ln">41</span>  if (left &lt; 0) release(seat)</span><span class="add"><span class="ln">41</span>  if (left &lt;= 0) release(seat)</span><span class="add"><span class="ln">42</span>  // Exactly on the limit counts as over.</span><span class="ln">43</span>  return Math.max(0, left)</pre>
      <p class="proof">23 tests passed on this version, 14:02</p></div>
    <div class="term"><header>Claude Code<em>Midnight crossings</em></header><pre><b>Bash</b> pnpm vitest run crossings\n  <span class="good">✓</span> crossings.test.ts (9 tests) 12ms\n\n<span class="mark-dot">●</span> The 23:55 ferry arrives the next day.\n  The date came from the departure.\n\n<b>Bash</b> pnpm db:migrate\n<span class="ask">  Run this command?</span>\n  <span class="cursor">❯ 1. Yes</span>\n    2. No, and tell Claude what to do</pre></div></section>`

function draw() {
  document.documentElement.dataset.look = state.look
  document.documentElement.dataset.dark = state.dark
  const active = document.activeElement?.dataset ?? {}
  app.innerHTML = `<main class="${state.step === 3 ? 'work' : 'welcome'}">${state.step === 3 ? work() : welcome()}</main>
    <footer class="board"><strong>Brainstorm</strong>${looks.map(l => `<button data-pick="${l.id}" aria-pressed="${l.id === state.look}">${l.name}</button>`).join('')}<span class="grow"></span>
      <button data-dark="${state.dark ? 0 : 1}">${state.dark ? 'Dark' : 'Light'}</button><button data-step="0" aria-pressed="${state.step < 3}">First launch</button><button data-step="3" aria-pressed="${state.step === 3}">At work</button></footer>`
  const again = Object.entries(active).map(([k, v]) => `[data-${k}="${v}"]`).join('')
  if (again) app.querySelector('main ' + again)?.focus()
  localStorage.setItem('looks', JSON.stringify(state))
}
app.addEventListener('click', e => {
  const b = e.target.closest('button')
  if (!b) return
  const d = b.dataset
  if (d.pick) state.look = d.pick
  if (d.dark) state.dark = d.dark === '1'
  if (d.step) state.step = +d.step
  if (d.sync) state.sync = d.sync
  if ('claude' in d) { state.claude = 'busy'; setTimeout(() => { state.claude = 'in'; draw() }, 1400) }
  draw()
})
addEventListener('keydown', e => {
  const move = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
  if (!move || e.metaKey) return
  e.preventDefault()
  state.look = looks[(looks.findIndex(l => l.id === state.look) + move + looks.length) % looks.length].id
  draw()
  app.querySelector('.pick[aria-checked="true"]')?.focus()
})
draw()
