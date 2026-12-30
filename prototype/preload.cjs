const { contextBridge, ipcRenderer, webUtils } = require('electron')

function listen(channel, receive) {
  const listener = (_, value) => receive(value)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

contextBridge.exposeInMainWorld('paradox', {
  look: look => ipcRenderer.send('look', look),
  working: sessions => ipcRenderer.send('working', sessions),
  onQuit: request => listen('request-quit', request),
  onSession: show => listen('show-session', show),
  showQuit: () => ipcRenderer.send('show-quit'),
  hide: () => ipcRenderer.send('hide-window'),
  quit: () => ipcRenderer.send('confirm-quit'),
  pickFolder: () => ipcRenderer.invoke('pick-folder'),
  pathOf: file => webUtils.getPathForFile(file),
  web: {
    open: url => ipcRenderer.send('web-open', url),
    place: box => ipcRenderer.send('web-place', box),
    go: where => ipcRenderer.send('web-go', where),
    still: () => ipcRenderer.invoke('web-still'),
    point: on => ipcRenderer.invoke('web-point', on),
    forget: () => ipcRenderer.invoke('web-forget'),
    onState: receive => listen('web-state', receive),
    onNote: receive => listen('web-note', receive),
    onKey: receive => listen('web-key', receive),
    onFocus: receive => listen('web-focus', receive),
  },
})
