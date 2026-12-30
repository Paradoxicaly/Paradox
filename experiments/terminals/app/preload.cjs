const { ipcRenderer } = require('electron');
ipcRenderer.on('port', (e) => window.postMessage('port', '*', e.ports));
