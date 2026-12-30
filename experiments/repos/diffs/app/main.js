'use strict';
// Measurement window. One process per run so memory numbers are not shared between engines.
const { app, BrowserWindow, ipcMain } = require('electron');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs'), path = require('node:path');
const [engine, dataFile, outFile] = [process.env.DIFF_ENGINE, process.env.DIFF_DATA, process.env.DIFF_OUT];
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('js-flags', '--expose-gc');
let win;
let result = { engine, phases: {} };
const write = (extra) => { result = { ...result, ...extra }; fs.writeFileSync(outFile, JSON.stringify(result)); };
function footprintBytes(pid) {
  try { const o = execFileSync('/usr/bin/footprint', ['-p', String(pid)], { encoding: 'utf8', timeout: 20000 }); const m = /Footprint:\s+([\d.]+)\s+(KB|MB|GB|B)\b/.exec(o); if (!m) return null; return Math.round(+m[1] * { B: 1, KB: 1024, MB: 1048576, GB: 1073741824 }[m[2]]); } catch { return null; }
}
ipcMain.handle('memory', () => {
  const procs = app.getAppMetrics().map((m) => ({ pid: m.pid, type: m.type, workingSetKB: m.memory.workingSetSize, privateKB: m.memory.privateBytes, footprint: footprintBytes(m.pid) }));
  return { procs, footprintTotal: procs.reduce((a, p) => a + (p.footprint || 0), 0), footprintRenderer: procs.filter((p) => p.type === 'Tab').reduce((a, p) => a + (p.footprint || 0), 0) };
});
ipcMain.on('phase', (e, name, value) => { result.phases[name] = value; write({}); });
ipcMain.handle('shot', async (e, name) => { try { const img = await win.webContents.capturePage(); const dir = path.join(path.dirname(outFile), 'screens'); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, `${engine}-${name}.png`), img.toPNG()); return true; } catch { return false; } });
ipcMain.on('done', (e, r) => { write({ ...r, phases: result.phases, finished: true }); setTimeout(() => app.quit(), 100); });
app.whenReady().then(() => {
  if (process.platform === 'darwin') { try { app.setActivationPolicy('accessory'); } catch {} app.dock && app.dock.hide(); }
  win = new BrowserWindow({ width: 1400, height: 900, x: 60, y: 60, show: false, focusable: false, webPreferences: { nodeIntegration: true, contextIsolation: false, sandbox: false, backgroundThrottling: false } });
  win.once('ready-to-show', () => win.showInactive());
  win.webContents.on('render-process-gone', (e, d) => { write({ crashed: d.reason }); app.quit(); });
  win.loadFile(path.join(__dirname, 'index.html'), { query: { engine, data: dataFile } });
  write({ pid: process.pid, electron: process.versions.electron, chrome: process.versions.chrome, node: process.versions.node });
});
app.on('window-all-closed', () => app.quit());
