// Shared measurement script. Runs inside the Electron renderer (nodeIntegration on, trusted local content only).
const { ipcRenderer } = window.require('electron'); const fs = window.require('fs'); const process = window.require('process');
const shot = (n) => ipcRenderer.invoke('shot', n);
let blankSamples = 0, totalSamples = 0;
function sampleBlank(scroller) { const r = scroller.getBoundingClientRect(); const rects = Array.from(scroller.querySelectorAll('.cm-editor, diffs-container')).map((e) => e.getBoundingClientRect()).filter((q) => q.bottom > r.top && q.top < r.bottom); for (let k = 1; k <= 5; k++) { const y = r.top + (r.height * k) / 6; totalSamples++; if (!rects.some((q) => q.top <= y && q.bottom >= y)) blankSamples++; } }
const raf = () => new Promise((r) => requestAnimationFrame(r));
const paint = async () => { await raf(); await raf(); };            // after the frame that contains the change was presented
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => performance.now();
const stat = (a) => { const s = [...a].sort((x, y) => x - y); const r = (p) => s[Math.min(s.length - 1, Math.ceil(p * s.length) - 1)]; return a.length ? { n: s.length, median: +r(0.5).toFixed(2), p95: +r(0.95).toFixed(2), max: +s[s.length - 1].toFixed(2), raw: a.map((x) => +x.toFixed(2)) } : null; };
const heap = () => { const m = process.memoryUsage(); return { jsHeapUsedMB: +(m.heapUsed / 1048576).toFixed(1), jsHeapTotalMB: +(m.heapTotal / 1048576).toFixed(1), externalMB: +(m.external / 1048576).toFixed(1) }; };
const phase = (n, v) => ipcRenderer.send('phase', n, v);
async function mem(label) { if (window.gc) { window.gc(); await sleep(100); } const m = await ipcRenderer.invoke('memory'); return { label, ...heap(), footprintMB: +(m.footprintTotal / 1048576).toFixed(0), footprintRendererMB: +(m.footprintRenderer / 1048576).toFixed(0), procs: m.procs.map((p) => ({ type: p.type, footprintMB: p.footprint && +(p.footprint / 1048576).toFixed(0) })) }; }

// A scripted scroll through everything: fixed step per frame, frame times recorded.
async function scrollAll(scroller, step = 700, maxFrames = 6000) {
  scroller.scrollTop = 0; await paint(); blankSamples = 0; totalSamples = 0;
  const dt = []; let last = performance.now(); let stuck = 0; let frames = 0; const t0 = last;
  while (frames < maxFrames) {
    const before = scroller.scrollTop; scroller.scrollTop = before + step;
    const t = await new Promise((r) => requestAnimationFrame(r)); sampleBlank(scroller); dt.push(t - last); last = t; frames++;
    if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2) { if (++stuck >= 6) break; } else stuck = 0;
  }
  const d = dt.slice(1);
  return { frames, seconds: +((performance.now() - t0) / 1000).toFixed(1), frameMs: stat(d), over33ms: d.filter((x) => x > 33.4).length, over100ms: d.filter((x) => x > 100).length, blankSampleRatio: +(blankSamples / Math.max(1, totalSamples)).toFixed(3), scrollHeightPx: scroller.scrollHeight, stepPx: step };
}

export async function run(adapter) {
  const q = new URLSearchParams(location.search); const out = { engine: q.get('engine'), phases: {} };
  let t = now(); const data = JSON.parse(fs.readFileSync(q.get('data'), 'utf8')); out.loadDataMs = +(now() - t).toFixed(0);
  const files = data.files; const root = document.getElementById('scroller'); const list = document.getElementById('list');
  // Engine-independent file list (sidebar). Built before timing starts; clicking jumps.
  t = now(); const frag = document.createDocumentFragment();
  files.forEach((f, i) => { const d = document.createElement('div'); d.textContent = `${f.status} ${f.path}  +${f.adds ?? '-'} -${f.dels ?? '-'}`; d.onclick = () => adapter.jump(i); frag.appendChild(d); }); list.appendChild(frag); await paint();
  out.sidebarListMs = +(now() - t).toFixed(0);
  await sleep(300); out.memBaseline = await mem('baseline (sidebar only)'); phase('memBaseline', out.memBaseline);

  // 1. data -> first painted viewport; data -> whole list usable
  t = now(); const info = await adapter.init(root, data);
  const tInit = now() - t; let firstContent = null, highlighted = null;
  for (let i = 0; i < 600; i++) { await raf(); const s = adapter.contentState(); if (firstContent == null && s.lines > 0) { firstContent = now() - t; await paint(); out.firstPaintMs = +(now() - t).toFixed(0); } if (s.lines > 0 && s.highlighted) { highlighted = now() - t; break; } }
  out.initSyncMs = +tInit.toFixed(0); out.firstContentMs = firstContent && +firstContent.toFixed(0); out.highlightedMs = highlighted && +highlighted.toFixed(0); out.initInfo = info;
  phase('firstViewport', { initSyncMs: out.initSyncMs, firstPaintMs: out.firstPaintMs, highlightedMs: out.highlightedMs, info });
  await adapter.listReady(); out.listUsableMs = +(now() - t).toFixed(0); phase('listUsableMs', out.listUsableMs);
  const tj = now(); adapter.jump(files.length - 1); await paint(); for (let i = 0; i < 300 && adapter.contentState().lines === 0; i++) await raf(); await paint(); out.jumpToLastMs = +(now() - tj).toFixed(0);
  root.scrollTop = 0; await sleep(500);
  await shot('first-viewport');
  out.memFirstViewport = await mem('after first viewport'); phase('memFirstViewport', out.memFirstViewport);

  // 2. scripted scroll through everything
  out.scroll = await scrollAll(root); phase('scroll', out.scroll);
  await sleep(500); out.memAfterScroll = await mem('after full scroll'); phase('memAfterScroll', out.memAfterScroll);

  // 3. jump to the awkward files: time from request to painted content
  out.jumps = {};
  for (const sp of ['big10k', 'oneline1mb', 'rename', 'binary']) {
    const i = files.findIndex((f) => f.special === sp); if (i < 0) continue;
    root.scrollTop = 0; await sleep(300); const t1 = now(); adapter.jump(i); await paint();
    let waited = 0; while (waited++ < 600 && !adapter.sectionReady(i)) await raf(); await paint();
    out.jumps[sp] = { index: i, ms: +(now() - t1).toFixed(0), ready: adapter.sectionReady(i), dom: adapter.sectionInfo && adapter.sectionInfo(i) }; await shot('jump-' + sp); phase('jumps', out.jumps);
  }
  // 4. keystroke -> updated diff painted
  out.keystroke = {};
  for (const [label, sp] of [['ordinary file (~200 lines)', null], ['10,000-line file', 'big10k'], ['1 MB single line', 'oneline1mb']]) {
    const i = sp ? files.findIndex((f) => f.special === sp) : files.findIndex((f) => f.status === 'M' && !f.special && f.path.endsWith('p0012-mod.js'));
    root.scrollTop = 0; await sleep(300); adapter.jump(i); await paint(); for (let k = 0; k < 300 && !adapter.sectionReady(i); k++) await raf(); await sleep(400);
    const ts = []; const n = sp === 'oneline1mb' ? 3 : 7;
    for (let k = 0; k < n; k++) { const t1 = now(); await adapter.keystroke(i, k); await paint(); ts.push(now() - t1); await sleep(100); }
    out.keystroke[label] = stat(ts); phase('keystroke', out.keystroke);
  }
  out.memFinal = await mem('final'); out.features = adapter.features ? await adapter.features(files) : null; phase('features', out.features);
  ipcRenderer.send('done', out);
}
