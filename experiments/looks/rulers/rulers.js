const rulers = [
  { id: 'alexander', name: 'Alexander the Great', own: 'ΑΛΕΞΑΝΔΡΟΣ', years: '356 to 323 BC', line: 'Undefeated in battle. His empire broke apart soon after he died.', face: [.52, .42, .5] },
  { id: 'qin', name: 'Qin Shi Huang', own: '秦始皇', years: '259 to 210 BC', line: 'Planned a dynasty for ten thousand generations. It lasted about fifteen years.', face: [.5, .3, .62] },
  { id: 'caesar', name: 'Julius Caesar', own: 'CAESAR', years: '100 to 44 BC', line: 'Refused a crown. His name became the word for emperor.', face: [.55, .2, .42] },
  { id: 'genghis', name: 'Genghis Khan', own: 'ЧИНГИС ХААН', years: 'about 1162 to 1227', line: 'Began the largest land empire in history. Nobody knows where he is buried.', face: [.56, .47, .5] },
]
const state = { ruler: 'caesar', dark: false, screen: 'launch', ...JSON.parse(localStorage.getItem('rulers') ?? '{}'), ...Object.fromEntries([...new URLSearchParams(location.hash.slice(1))].map(([k, v]) => [k, k === 'dark' ? v === '1' : v])) }
const app = document.getElementById('app')
const icon = (d, size = 16) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`
const I = {
  panel: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18"/>', search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-5-5"/>', plus: '<path d="M5 12h14M12 5v14"/>', up: '<path d="m5 12 7-7 7 7M12 19V5"/>',
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5.1 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.8 4H7.2a2 2 0 0 0-1.7 1.1z"/>', pen: '<path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.4 2.6a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4Z"/>',
  book: '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2zM22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>', plan: '<path d="m3 17 2 2 4-4M3 7l2 2 4-4M13 6h8M13 12h8M13 18h8"/>', down: '<path d="m6 9 6 6 6-6"/>', tune: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
}
const now = () => rulers.find(r => r.id === state.ruler)
const figure = (id, kind, color) => `<canvas class="figure ${id}" data-art="${id}-${kind}" data-color="${color}" aria-hidden="true"></canvas>`
const coin = (id, size) => `<canvas class="coin" width="${size * 2}" height="${size * 2}" style="width:${size}px;height:${size}px" data-coin="${id}" aria-hidden="true"></canvas>`

const launch = () => `<main class="launch" role="radiogroup" aria-label="Choose a ruler">${rulers.map(r => `
  <section class="poster ${r.id}" data-ruler="${r.id}" data-on="${r.id === state.ruler}">
    ${figure(r.id, r.id === 'alexander' ? 'ink' : 'paper', r.id === 'alexander' ? '#241600' : '#fff4e8')}
    <div class="shade"></div><div class="word" aria-hidden="true">PARADOX</div>
    <button class="hit" role="radio" aria-checked="${r.id === state.ruler}" aria-label="${r.name}" data-pick="${r.id}" tabindex="${r.id === state.ruler ? 0 : -1}"></button>
    <div class="caption"><h2>${r.name}</h2><p class="own">${r.own}</p>${r.id === state.ruler ? `<p class="line">${r.line}</p><button class="go" data-screen="home">Continue</button>` : ''}</div>
  </section>`).join('')}<h1 class="ask">Choose who sets the tone</h1><a class="plain" href="../index.html#look=blend&dark=0&step=0">Something plainer</a></main>`

const recent = [['Free expired seats', '2m'], ['Midnight crossings', 'Needs you'], ['Fare table', 'Working'], ['Refund window', 'Working'], ['Frost alerts', '17h']]
const side = on => `<nav class="side"><div class="lights"><i></i><i></i><i></i><span class="grow"></span>${icon(I.panel)}${icon(I.search)}</div>
  ${[['New session', I.pen, '⌘N'], ['Inbox', I.inbox, '2'], ['Plans', I.plan, ''], ['Notes', I.book, '']].map(([n, i, k], x) => `<div class="item ${on === n ? 'on' : ''}">${icon(i)}<span>${n}</span><em>${k}</em></div>`).join('')}
  <h3>Recent</h3>${recent.map(([n, t]) => `<div class="item ${on === n ? 'on' : ''}"><span>${n}</span><em class="${t === 'Needs you' ? 'needs' : ''}">${t}</em></div>`).join('')}
  <span class="grow"></span><button class="me" data-screen="launch">${coin(state.ruler, 30)}<span>${now().name}<small>Change look</small></span></button></nav>`
const status = `<div class="status"><span class="ready">Claude Code <em>ready</em></span><span class="ready">Codex <em>ready</em></span><span class="grow"></span><span>ferrywell <em>main</em></span></div>`

const home = () => `<main class="window">${side('New session')}<section class="empty">
    <header>New session ${icon(I.down, 13)}<span class="grow"></span>${icon(I.tune)}</header>
    ${figure(state.ruler, state.dark ? 'paper' : 'ink', 'accent')}
    <div class="middle"><h1 class="mark">PARADOX</h1><p>Describe the task in your own words. You see the plan first, and nothing risky runs without a yes from you.</p></div>
    <div class="composer"><p>What should be done?</p><div><span class="chip">${icon(I.plus, 15)}</span><span class="chip">Claude Code ${icon(I.down, 12)}</span><span class="chip">ferrywell ${icon(I.down, 12)}</span><span class="grow"></span><span class="send">${icon(I.up, 16)}</span></div></div>
  </section>${status}</main>`

const work = () => `<main class="window">${side('Free expired seats')}<section class="panes">
    <div class="talk"><header>Free expired seats <em>Codex</em></header><div class="text">
      <p class="you">A seat still shows as held after ten minutes. Find out why and fix it.</p>
      <p>One tick too late. <code>remaining</code> said <code>left &lt; 0</code>, so at exactly ten minutes a hold still counted, with 0 ms left.</p><p>It says <code>left &lt;= 0</code> now, and a new test stands exactly on the limit.</p>
      <p class="who">Not done</p><p>Two tabs of one visitor share a hold. I have not tested what happens when both pay at the same moment.</p></div>
      <div class="composer small"><p>Message Codex</p><div><span class="chip">${icon(I.plus, 15)}</span><span class="grow"></span><span class="send">${icon(I.up, 16)}</span></div></div></div>
    <div class="right"><div><header>holds.ts <em>+2 −1</em></header><pre class="diff"><span><i>40</i>const left = end - now()</span><span class="del"><i>41</i>if (left &lt; 0) release(seat)</span><span class="add"><i>41</i>if (left &lt;= 0) release(seat)</span><span class="add"><i>42</i>// Exactly on the limit counts as over.</span><span><i>43</i>return Math.max(0, left)</span></pre><p class="proof">23 tests passed on this version</p></div>
      <div class="term"><header>Claude Code <em>Midnight crossings</em></header><pre><b>Bash</b> pnpm vitest run crossings\n  <span class="good">✓</span> crossings.test.ts (9 tests) 12ms\n\n<span class="accent">●</span> The 23:55 ferry arrives the next day.\n  The date came from the departure.\n\n<b>Bash</b> pnpm db:migrate\n  <span class="needs">Run this command?</span>\n  <span class="accent">❯ 1. Yes</span>\n    2. No, and tell Claude what to do</pre></div></div>
  </section>${status}</main>`

const pictures = {}
const picture = name => pictures[name] ??= new Promise(done => { const im = new Image(); im.onload = () => done(im); im.src = `art/${name}.webp` })
/** Each file holds only light or only dark. Here it gets its color. */
function paint(canvas, im, color, box = [0, 0, im.width, im.height]) {
  const c = canvas.getContext('2d'), [x, y, w, h] = box
  c.globalCompositeOperation = 'source-over'; c.clearRect(0, 0, canvas.width, canvas.height); c.drawImage(im, x, y, w, h, 0, 0, canvas.width, canvas.height)
  c.globalCompositeOperation = 'source-in'; c.fillStyle = color; c.fillRect(0, 0, canvas.width, canvas.height)
}
async function pictureAll() {
  const css = getComputedStyle(document.documentElement)
  for (const el of app.querySelectorAll('[data-art]')) picture(el.dataset.art).then(im => { el.width = im.width; el.height = im.height; paint(el, im, el.dataset.color === 'accent' ? css.getPropertyValue('--accent') : el.dataset.color) })
  for (const el of app.querySelectorAll('[data-coin]')) {
    const r = rulers.find(r => r.id === el.dataset.coin), gold = r.id === 'alexander'
    picture(`${r.id}-${gold ? 'ink' : 'paper'}`).then(im => { const [x, y, s] = r.face, w = im.width * s; paint(el, im, gold ? '#241600' : '#fff4e8', [im.width * x - w / 2, im.height * y - w / 2, w, w]) })
  }
}
function draw() {
  Object.assign(document.documentElement.dataset, { ruler: state.ruler, dark: state.dark, screen: state.screen })
  const again = document.activeElement?.dataset?.pick
  app.innerHTML = { launch, home, work }[state.screen]() + `<footer class="board"><strong>Brainstorm</strong>${rulers.map(r => `<button data-look="${r.id}" aria-pressed="${r.id === state.ruler}">${r.name}</button>`).join('')}<span class="grow"></span>
    <button data-bright>${state.dark ? 'Dark' : 'Light'}</button>${[['launch', 'First launch'], ['home', 'New session'], ['work', 'At work']].map(([s, n]) => `<button data-screen="${s}" aria-pressed="${s === state.screen}">${n}</button>`).join('')}</footer>`
  if (again) app.querySelector(`[data-pick="${state.ruler}"]`)?.focus()
  localStorage.setItem('rulers', JSON.stringify(state))
  pictureAll()
}
function choose(id) {
  state.ruler = id
  if (state.screen !== 'launch') return draw()
  // Keep the posters in place, so that they can widen instead of jumping.
  const before = app.querySelector('.launch'), next = document.createElement('div')
  next.innerHTML = launch()
  for (const p of before.querySelectorAll('.poster')) {
    const q = next.querySelector(`.poster[data-ruler="${p.dataset.ruler}"]`)
    p.dataset.on = q.dataset.on
    p.querySelector('.caption').replaceWith(q.querySelector('.caption'))
    const hit = p.querySelector('.hit'); hit.ariaChecked = q.dataset.on; hit.tabIndex = q.dataset.on === 'true' ? 0 : -1
  }
  document.documentElement.dataset.ruler = id
  for (const b of app.querySelectorAll('[data-look]')) b.ariaPressed = String(b.dataset.look === id)
  localStorage.setItem('rulers', JSON.stringify(state))
}
app.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return
  if (b.dataset.pick ?? b.dataset.look) return choose(b.dataset.pick ?? b.dataset.look)
  if (b.dataset.screen) state.screen = b.dataset.screen
  if ('bright' in b.dataset) { state.dark = !state.dark; if (state.screen === 'launch') state.screen = 'home' }
  draw()
})
addEventListener('keydown', e => {
  const move = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!move || e.metaKey) return
  choose(rulers[(rulers.indexOf(now()) + move + rulers.length) % rulers.length].id)
  app.querySelector(`[data-pick="${state.ruler}"]`)?.focus()
})
draw()
