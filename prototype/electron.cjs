// The Mac window for the prototype. Its own page has no network, no new windows and no Node.
// Web pages live beside it in browser.cjs, apart from everything here.

const { app, BrowserWindow, Menu, Tray, dialog, nativeImage, ipcMain, nativeTheme, protocol, session } = require('electron')
const { homedir } = require('node:os')
const { readFile } = require('node:fs/promises')
const path = require('node:path')
const connectBrowser = require('./browser.cjs')

const DIST = path.join(__dirname, 'dist')
const START = 'app://study/index.html'
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' }
// Only the small appearance script in index.html may run before the bundle.
const POLICY = "default-src 'none'; script-src 'self' 'sha256-HsZ80KT98nfiQJkTOefM6wgtbltgVBl/aJ8GOp03pYM='; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'none'; base-uri 'none'; form-action 'none'"

// A name of its own, so that the study never shares a folder with the later app.
app.setName('Paradox Study')
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true } }])

/** The lights sit in the middle of the header, which is 44 or 34 points high. */
const lights = dense => (dense ? { x: 13, y: 10 } : { x: 16, y: 15 })

let quitting = false
let listening = false
let pendingQuit = false
let tray
let main
const web = connectBrowser(() => main)

/** The check of this window runs while you work, so it must not take the keyboard. */
const reveal = win => (process.env.PARADOX_QUIET ? win.showInactive() : win.show())

function showWindow() {
  if (!main || main.isDestroyed()) return createWindow()
  if (main.isMinimized()) main.restore()
  reveal(main)
}

function updateMenu(sessions) {
  if (!sessions.length) {
    tray?.destroy()
    tray = undefined
    return
  }
  tray ??= new Tray(nativeImage.createEmpty())
  tray.setTitle('Paradox')
  tray.setToolTip(sessions.length + ' working')
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Show Paradox', click: showWindow },
    { type: 'separator' },
    { label: 'Working', enabled: false },
    ...sessions.map(({ id, title }) => ({
      label: title,
      click: () => { showWindow(); main.webContents.send('show-session', id) },
    })),
    { type: 'separator' },
    { label: 'Quit Paradox', click: () => app.quit() },
  ]))
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1440, height: 920, minWidth: 720, minHeight: 520, show: false,
    titleBarStyle: 'hidden', trafficLightPosition: lights(true),
    acceptFirstMouse: Boolean(process.env.PARADOX_QUIET), // the check clicks without bringing the window forward
    vibrancy: 'sidebar', visualEffectState: 'followWindow', backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false,
      backgroundThrottling: false,
    },
  })
  main = win
  win.webContents.on('did-start-loading', () => { listening = false; web.hide() })
  win.on('close', event => {
    if (quitting) return
    event.preventDefault()
    win.hide()
  })
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', event => event.preventDefault())
  Promise.all([
    new Promise(resolve => win.once('ready-to-show', resolve)),
    new Promise(resolve => win.webContents.once('did-finish-load', resolve)),
  ]).then(() => {
    if (!win.isDestroyed()) reveal(win)
  })
  win.loadURL(START)
}

// Keep the same renderer alive when the last window closes. It owns the scripted turns.
app.on('before-quit', event => {
  if (quitting || !main || main.isDestroyed() || main.webContents.isCrashed()) {
    quitting = true
    return
  }
  event.preventDefault()
  if (listening) main.webContents.send('request-quit')
  else pendingQuit = true
})

ipcMain.on('confirm-quit', event => {
  if (event.sender !== main?.webContents) return
  quitting = true
  app.quit()
})
ipcMain.on('hide-window', event => {
  if (event.sender === main?.webContents) main.hide()
})
ipcMain.on('show-quit', event => {
  if (event.sender === main?.webContents) showWindow()
})
ipcMain.on('working', (event, sessions) => {
  if (event.sender !== main?.webContents) return
  listening = true
  updateMenu(sessions)
  if (pendingQuit) {
    pendingQuit = false
    main.webContents.send('request-quit')
  }
})

// Only the name of the folder goes to the page. Nothing opens or reads it.
ipcMain.handle('pick-folder', async event => {
  if (event.sender !== main?.webContents) return null
  const { filePaths: [folder] } = await dialog.showOpenDialog(main, { properties: ['openDirectory', 'createDirectory'], buttonLabel: 'Add', message: 'Choose the folder of your project' })
  return folder ? folder.replace(homedir(), '~') : null
})

ipcMain.on('look', (event, look) => {
  const win = BrowserWindow.fromWebContents(event.sender)
  if (!win || !look) return
  nativeTheme.themeSource = ['light', 'dark'].includes(look.theme) ? look.theme : 'system'
  win.setWindowButtonPosition?.(lights(Boolean(look.dense)))
  win.setVibrancy?.(look.clear ? 'sidebar' : null)
})

app.whenReady().then(() => {
  protocol.handle('app', async request => {
    const file = path.normalize(path.join(DIST, decodeURIComponent(new URL(request.url).pathname)))
    const type = TYPES[path.extname(file)]
    if (!file.startsWith(DIST + path.sep) || !type) return new Response(null, { status: 404 })
    try {
      return new Response(await readFile(file), { headers: { 'Content-Type': type, 'Content-Security-Policy': POLICY } })
    } catch {
      return new Response(null, { status: 404 })
    }
  })
  session.defaultSession.setPermissionRequestHandler((_page, _permission, answer) => answer(false))
  session.defaultSession.webRequest.onBeforeRequest(({ url }, answer) => answer({ cancel: !/^(app|data|devtools):/.test(url) }))
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Paradox', submenu: [
      { role: 'about' }, { type: 'separator' }, { role: 'services' }, { type: 'separator' },
      { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' },
      { label: 'Quit Paradox', accelerator: 'Command+Q', click: () => app.quit() },
    ] },
    // The page uses ⌘W for a pane, so the window closes with ⇧⌘W.
    { label: 'File', submenu: [
      { label: 'Show Paradox', click: showWindow },
      { role: 'close', label: 'Close window and keep working', accelerator: 'Shift+Command+W' },
    ] },
    { role: 'editMenu' },
    { label: 'View', submenu: [{ role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }, { role: 'toggleDevTools' }] },
    { role: 'windowMenu' },
  ]))
  createWindow()
  app.on('activate', showWindow)
})
