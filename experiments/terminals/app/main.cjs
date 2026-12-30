// The smallest shell around the experiment: one small window and one utility process, steered by the test runner.
const { app, BrowserWindow, MessageChannelMain, utilityProcess, screen } = require('electron');
const { join } = require('node:path');
const cfg = JSON.parse(process.env.EXPERIMENT);

app.setPath('userData', cfg.userData);
app.commandLine.appendSwitch('js-flags', '--expose-gc');
for (const [name, value] of cfg.switches ?? []) app.commandLine.appendSwitch(name, value);
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
if (cfg.single && !app.requestSingleInstanceLock()) { process.send?.({ event: 'second' }); app.exit(7); }

app.whenReady().then(async () => {
  const [width, height] = cfg.small ? [180, 110] : [740, 470], area = screen.getPrimaryDisplay().workArea;
  const win = new BrowserWindow({ width, height, x: area.x + area.width - width - 20 * (cfg.place ?? 0), y: area.y + area.height - height - 20 * (cfg.place ?? 0),
    show: false, focusable: false, frame: false, webPreferences: { preload: join(__dirname, 'preload.cjs'), backgroundThrottling: false } });
  win.setIgnoreMouseEvents(true); // clicks go to whatever is below
  const host = cfg.empty ? null : utilityProcess.fork(join(__dirname, 'host.mjs'), [], { serviceName: 'terminal host', execArgv: ['--expose-gc'], env: process.env });
  win.webContents.on('console-message', (e) => { if (e.level === 'error') process.send?.({ event: 'console', text: e.message }); });
  await win.loadFile(join(__dirname, 'page.html'));
  if (host) {
    const { port1, port2 } = new MessageChannelMain();
    host.postMessage('page', [port1]);
    win.webContents.postMessage('port', null, [port2]);
  }
  win.showInactive();

  const commands = {
    page: (js) => win.webContents.executeJavaScript(js),
    metrics: () => app.getAppMetrics().map((m) => ({ pid: m.pid, type: m.type, name: m.name, rss: m.memory.workingSetSize * 1024 })),
    capture: async (path) => { require('node:fs').writeFileSync(path, (await win.webContents.capturePage()).toPNG()); },
    bright: async () => { // how many pixels of the window show light text
      const b = (await win.webContents.capturePage()).toBitmap();
      let n = 0;
      for (let i = 0; i < b.length; i += 4) if (b[i] > 180 && b[i + 1] > 180 && b[i + 2] > 180) n++;
      return n;
    },
    display: () => { const d = screen.getPrimaryDisplay(); return { size: d.size, scale: d.scaleFactor, hz: d.displayFrequency }; },
    quit: () => { setTimeout(() => app.quit(), 10); },
  };
  process.on('message', async ({ id, name, arg }) => {
    try { process.send({ id, result: await commands[name](arg) }); } catch (e) { process.send({ id, error: String(e.stack ?? e) }); }
  });
  process.send({ event: 'open' });
});
process.on('disconnect', () => app.exit(0)); // never outlive the test runner
app.on('window-all-closed', () => app.quit());
