// The browser inside the window. A web page gets a view, a process and a session of its own,
// and nothing of Paradox: no bridge, no files, no permissions, no windows.

const { WebContentsView, ipcMain, session, shell } = require('electron')

const isWeb = url => /^https?:\/\//i.test(url)
/** This Mac and the network around it: routers, printers, and every server a developer runs. */
function isLocal(url) {
  try {
    const host = new URL(url).hostname.replace(/^\[|\]$/g, '').toLowerCase()
    return /^(localhost|.*\.(localhost|local|internal)|0\.0\.0\.0|127\..*|10\..*|192\.168\..*|169\.254\..*|172\.(1[6-9]|2\d|3[01])\..*|::1?|::ffff:.*|f[cd][0-9a-f]{2}:.*|fe80:.*)$/.test(host) || !/[.:]/.test(host)
  } catch { return false }
}
/** A world inside the page that the page's own scripts cannot see. */
const POINTING = 1001

module.exports = function connectBrowser(windowNow) {
  /** @type {WebContentsView | undefined} */
  let view
  let failed
  let asked = ''

  // Focusing a page also brings its window forward, and the check of this window must not do that.
  const focus = page => { if (!process.env.PARADOX_QUIET) page?.focus() }
  const ours = event => event.sender === windowNow()?.webContents
  const tell = (channel, value) => { const win = windowNow(); if (win && !win.isDestroyed()) win.webContents.send(channel, value) }

  let ready = false
  function prepare() {
    const web = session.fromPartition('persist:web')
    if (ready) return web
    ready = true
    // Sites see an ordinary Chrome. The name of this app is nobody's business, and some sites refuse unknown ones.
    web.setUserAgent(web.getUserAgent().replace(/ (?!Mozilla|AppleWebKit|Chrome|Safari)[\w-]+\/[\d.]+/g, ''))
    web.setPermissionRequestHandler((_page, _permission, answer) => answer(false))
    web.setPermissionCheckHandler(() => false)
    web.setDevicePermissionHandler(() => false)
    web.webRequest.onBeforeRequest(({ url, resourceType, frame }, answer) => {
      // A page from the internet must not look around on this Mac. You can still go to a local address yourself.
      const spying = resourceType !== 'mainFrame' && /^(http|ws)/i.test(url) && isLocal(url) && !isLocal(frame?.top?.url ?? '')
      answer({ cancel: spying || !/^(https?|wss?|data|blob):/i.test(url) })
    })
    web.on('will-download', (event, item) => { event.preventDefault(); tell('web-note', { download: item.getFilename() }) })
    return web
  }

  function report() {
    if (!view) { tell('web-state', null); return }
    const page = view.webContents
    const { navigationHistory: past } = page
    tell('web-state', { url: failed?.url || page.getURL() || asked, title: page.getTitle(), loading: page.isLoadingMainFrame(), back: past.canGoBack(), forward: past.canGoForward(), failed })
  }

  function create() {
    view = new WebContentsView({ webPreferences: { session: prepare(), sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false, navigateOnDragDrop: false, safeDialogs: true } })
    view.setBackgroundColor('#ffffff')
    view.setVisible(false)
    windowNow().contentView.addChildView(view)
    const page = view.webContents
    const only = event => { if (!isWeb(event.url)) event.preventDefault() }
    page.on('will-navigate', only)
    page.on('will-redirect', only)
    page.on('will-frame-navigate', event => { if (!/^(https?|data|blob|about):/i.test(event.url)) event.preventDefault() })
    // A link that wants a new window opens in this one.
    page.setWindowOpenHandler(({ url }) => { if (isWeb(url)) void page.loadURL(url).catch(() => {}); return { action: 'deny' } })
    page.on('will-prevent-unload', event => event.preventDefault())
    page.on('did-start-navigation', event => { if (event.isMainFrame && !event.isSameDocument) failed = undefined })
    page.on('did-fail-load', (_event, code, reason, url, main) => { if (main && code !== -3) { failed = { code, reason, url }; report() } })
    page.on('render-process-gone', () => { failed = { code: 0, reason: 'crashed', url: page.getURL() }; report() })
    for (const change of ['did-start-loading', 'did-stop-loading', 'did-navigate', 'did-navigate-in-page', 'page-title-updated']) page.on(change, report)
    page.on('focus', () => tell('web-focus'))
    // Shortcuts of Paradox work also while the keyboard is in the page. Editing and the Mac's own shortcuts stay as they are.
    page.on('before-input-event', (event, { type, key, code, meta, shift, alt, control }) => {
      const wanted = code === 'F6' || meta && (alt ? /^(Digit\d|Arrow\w+|Backslash)$/ : control ? /^KeyS$/ : shift ? /^(KeyL|KeyP|Backslash|Slash|Enter)$/ : /^(Key[IJKLNPRUW]|Digit\d|Bracket(Left|Right)|Backslash|Slash|Comma)$/).test(code)
      if (type !== 'keyDown' || !wanted) return
      event.preventDefault()
      focus(windowNow()?.webContents)
      tell('web-key', { key, code, metaKey: meta, shiftKey: shift, altKey: alt, ctrlKey: control })
    })
  }

  function close() {
    if (!view) return
    const old = view
    view = failed = undefined
    asked = ''
    const win = windowNow()
    if (win && !win.isDestroyed()) win.contentView.removeChildView(old)
    old.webContents.close()
    report()
  }

  ipcMain.on('web-open', (event, url) => {
    if (!ours(event) || typeof url !== 'string' || !isWeb(url)) return
    if (!view) create()
    asked = url
    failed = undefined
    void view.webContents.loadURL(url).catch(() => {}) // did-fail-load says why
    report()
  })
  ipcMain.on('web-place', (event, box) => {
    if (!ours(event) || !view) return
    if (!box) {
      const typing = view.webContents.isFocused()
      view.setVisible(false)
      // Nobody can type into a page they do not see.
      if (typing) focus(event.sender)
      return
    }
    const zoom = event.sender.getZoomFactor()
    const [x, y, right, bottom] = [box.x, box.y, box.x + box.width, box.y + box.height].map(n => Math.round(n * zoom))
    view.setBounds({ x, y, width: right - x, height: bottom - y })
    view.setVisible(true)
  })
  ipcMain.on('web-go', (event, where) => {
    if (!ours(event) || !view) return
    const page = view.webContents
    if (where === 'back') page.navigationHistory.goBack()
    else if (where === 'forward') page.navigationHistory.goForward()
    else if (where === 'reload') { if (failed) void page.loadURL(failed.url).catch(() => {}); else page.reload() }
    else if (where === 'stop') page.stop()
    else if (where === 'close') close()
    else if (where === 'focus') focus(page)
    else if (where === 'outside' && isWeb(page.getURL())) void shell.openExternal(page.getURL())
  })
  /** A picture of the page. It stands in for the page while a menu or a dialog lies over it. */
  ipcMain.handle('web-still', async event => {
    if (!ours(event) || !view?.getVisible()) return null
    const picture = await view.webContents.capturePage().catch(() => null)
    return picture && !picture.isEmpty() ? picture.toDataURL() : null
  })
  ipcMain.handle('web-point', async (event, on) => {
    if (!ours(event) || !view) return null
    const page = view.webContents
    if (!on) { await page.executeJavaScriptInIsolatedWorld(POINTING, [{ code: 'globalThis.paradoxStopPointing?.()' }]).catch(() => {}); return null }
    const { point } = await import('./src/browser/point.js')
    focus(page)
    // Another page can load before anybody has pointed. Then there is nothing to wait for.
    let left
    const gone = new Promise(resolve => { left = () => resolve(null); page.once('did-navigate', left) })
    const found = await Promise.race([page.executeJavaScriptInIsolatedWorld(POINTING, [{ code: `(${point})(document)` }]).catch(() => null), gone])
    page.off('did-navigate', left)
    focus(windowNow()?.webContents)
    return found
  })
  ipcMain.handle('web-forget', async event => {
    if (!ours(event)) return
    close()
    const web = session.fromPartition('persist:web')
    await Promise.all([web.clearStorageData(), web.clearCache(), web.clearAuthCache()])
  })

  /** The window loads again or goes away, and the page must not stay on top of it. */
  return { hide: () => view?.setVisible(false), close }
}
