// Electron main process for the typing-speed harness. The window is shown without taking focus and closed at the end.
const { app, BrowserWindow, screen } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const cfg = JSON.parse(process.env.D_CONFIG);
if (process.platform === 'darwin') app.setActivationPolicy('accessory'); // no Dock icon, never becomes the active app
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const q = (a, p) => (a.length ? +[...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))].toFixed(2) : null);

app.whenReady().then(async () => {
  const out = { electron: process.versions.electron, chrome: process.versions.chrome, node: process.versions.node, pid: process.pid, display: null, config: cfg, runs: [] };
  const d = screen.getPrimaryDisplay(); out.display = { hz: d.displayFrequency, scale: d.scaleFactor, size: d.size };
  const win = new BrowserWindow({ width: cfg.width || 1100, height: cfg.height || 760, x: 40, y: 60, show: false, focusable: false, backgroundColor: '#ffffff', webPreferences: { backgroundThrottling: false, contextIsolation: false, nodeIntegration: false, sandbox: true } });
  win.showInactive();
  const wc = win.webContents;
  const ev = (code) => wc.executeJavaScript(code, true);
  const load = async (variant) => { await win.loadFile(path.join(cfg.buildRoot, variant, 'page.html')); for (let i = 0; i < 100 && (await ev('document.title')) !== 'ready'; i++) await sleep(50); await sleep(200); };
  const key = async (k, ch) => { wc.sendInputEvent({ type: 'keyDown', keyCode: k }); wc.sendInputEvent({ type: 'char', keyCode: ch ?? k }); wc.sendInputEvent({ type: 'keyUp', keyCode: k }); };
  const words = 'the quick brown fox jumps over the lazy dog and keeps typing in the middle of a note ';
  async function typeRun(n, seqKind) {
    let i = 0;
    for (let sent = 0; sent < n; sent++) {
      if (seqKind === 'wikilink') {
        const s = ['[', '[', 'b', 'a', 'k', 'u', 'Escape', 'Backspace', 'Backspace', 'Backspace', 'Backspace', 'Backspace', 'Backspace'][sent % 13];
        if (s === 'Escape' || s === 'Backspace') { wc.sendInputEvent({ type: 'keyDown', keyCode: s }); wc.sendInputEvent({ type: 'keyUp', keyCode: s }); } else await key(s);
      } else {
        const c = words[i++ % words.length];
        if (sent % 23 === 22) { wc.sendInputEvent({ type: 'keyDown', keyCode: 'Backspace' }); wc.sendInputEvent({ type: 'keyUp', keyCode: 'Backspace' }); } else await key(c === ' ' ? 'Space' : c, c);
      }
      await sleep(cfg.keyIntervalMs + Math.random() * 30);
    }
  }
  async function scrollRun(seconds, sign) {
    const { width, height } = wc.getOwnerBrowserWindow().getContentBounds();
    const steps = Math.round((seconds * 1000) / 16);
    for (let s = 0; s < steps; s++) { wc.sendInputEvent({ type: 'mouseWheel', x: Math.round(width / 2), y: Math.round(height / 2), deltaX: 0, deltaY: sign * (s < steps / 2 ? 90 : 240), canScroll: true }); await sleep(16); }
  }
  let sign = -1;
  const docLens = [];
  try {
    for (let rep = 0; rep < cfg.reps; rep++) {
      for (const size of cfg.sizes) {
        const order = rep % 2 === 0 ? cfg.variants : [...cfg.variants].reverse();
        for (const variant of order) {
          const run = { rep, size, variant };
          await load(variant);
          run.env = await ev('__api.env()');
          // open a note: a few times, each from a fresh view
          const opens = []; let info;
          for (let k = 0; k < cfg.opens; k++) { info = await ev(`__api.open(${size})`); opens.push(info.open_to_paint_ms); }
          run.doc = info; run.open_ms = { runs: opens, p50: q(opens, 0.5), p95: q(opens, 0.95), max: q(opens, 1) };
          // typing in the middle
          run.middle = await ev('__api.prepareMiddle()');
          await ev('__api.resetStats()');
          await typeRun(cfg.keys, 'plain');
          run.typing = await ev('__api.keyStats()'); run.typing.doc_len_before = run.doc.doc_bytes;
          // typing a wiki link (completion list)
          await ev('__api.resetStats()');
          await typeRun(cfg.completionKeys, 'wikilink');
          run.typing_wikilink = await ev('__api.keyStats()');
          // scrolling from the top
          await ev('__api.toTop()');
          await ev('__api.resetStats(); __api.startFrames()');
          await scrollRun(cfg.scrollSeconds, sign);
          let st = await ev('__api.scrollStats()');
          if (st.scrollTop === 0 && st.scrollable_px > 0 && sign === -1) { sign = 1; await ev('__api.toTop()'); await ev('__api.resetStats(); __api.startFrames()'); await scrollRun(cfg.scrollSeconds, sign); st = await ev('__api.scrollStats()'); }
          await ev('__api.stopFrames()');
          run.scroll = st; run.scroll.wheel_sign = sign;
          run.memory = await ev('__api.memory()');
          const m = app.getAppMetrics().map((x) => ({ type: x.type, rss_mb: Math.round((x.memory.workingSetSize || 0) / 1024), cpu: +x.cpu.percentCPUUsage.toFixed(1) }));
          run.processes = m;
          out.runs.push(run);
          await ev('__api.destroy()');
        }
      }
    }
    if (cfg.calibrate) {
      await load(cfg.variants[0]); await ev('__api.open(2048)'); await ev('__api.prepareMiddle()'); await ev('__api.calibrate(true); __api.resetStats()');
      await typeRun(40, 'plain'); const c = await ev('__api.keyStats()'); out.calibration = { expected: 'every 5th key (8 of 40) takes 30 ms or more', input_to_paint_ms: c.input_to_paint_ms, slow_keys: c.raw.filter((x) => x >= 30).length };
    }
  } catch (e) { out.error = String(e && e.stack || e); }
  fs.writeFileSync(cfg.out, JSON.stringify(out, null, 1));
  win.destroy();
  app.quit();
});
app.on('window-all-closed', () => {});
