// @pierre/diffs engine: CodeView (virtualized list of diff items) fed with the patch Git produced.
import { CodeView, parsePatchFiles, parseDiffFromFile } from '@pierre/diffs';
import { run } from './harness.js';

let S; let cv;
const adapter = {
  async init(root, data) {
    const t0 = performance.now();
    const parsed = parsePatchFiles(data.patch); const tParse = performance.now() - t0;
    const fds = parsed.flatMap((p) => p.files);
    S = { root, files: data.files, byName: new Map(), version: 1, items: [] };
    S.items = fds.map((fd) => { S.byName.set(fd.name, fd); return { id: fd.name, type: 'diff', fileDiff: fd, version: 1 }; });
    cv = new CodeView({ theme: { dark: 'github-dark', light: 'github-light' }, themeType: 'dark', diffStyle: 'unified', overflow: 'scroll', hunkSeparators: 'line-info', renderAnnotation: (a) => { const e = document.createElement('div'); e.className = 'line-comment'; e.textContent = 'reviewer comment'; return e; }, onSearchStateChange: (st) => { S.lastSearch = st; } });
    cv.setup(root); const t1 = performance.now(); cv.setItems(S.items); const tSet = performance.now() - t1;
    window.__cv = cv;
    return { parsePatchMs: +tParse.toFixed(1), setItemsMs: +tSet.toFixed(1), items: S.items.length, patchMB: +(data.patch.length / 1048576).toFixed(1) };
  },
  contentState() { const lines = lineCount(); return { lines, highlighted: lines > 0 && highlightedCount() > 0 }; },
  async listReady() { for (let i = 0; i < 600; i++) { if (cv.items && cv.items.length >= S.items.length && !cv.renderState.measurementsPending) return; await new Promise((r) => requestAnimationFrame(r)); } },
  jump(i) { const f = S.files[i]; const id = this.idFor(f); cv.scrollTo({ type: 'item', id, align: 'start', behavior: 'instant' }); },
  idFor(f) { return S.byName.has(f.path) ? f.path : f.path; },
  sectionReady(i) {
    const f = S.files[i];
    const el = cv.getRenderedItems().find(item => item.id === f.path)?.element;
    return !!el && (f.binary || !!(el.shadowRoot || el).querySelector('[data-line]'));
  },
  async keystroke(i, k) {
    const f = S.files[i]; const id = this.idFor(f);
    // Paradox flow: the user types in CodeMirror (not measured here); the diff engine receives the new text.
    const base = f.new; const pos = f.special === 'oneline1mb' ? 3 : Math.min(base.length, nth(base, 5) + 3); const text = base.slice(0, pos) + 'x'.repeat(k + 1) + base.slice(pos);
    const fd = parseDiffFromFile({ name: f.path, contents: f.old }, { name: f.path, contents: text });
    S.version++; cv.updateItem({ id, type: 'diff', fileDiff: fd, version: S.version }); cv.render(true);
  },
  async features(files) {
    const r = {}; const paint2 = async () => { for (let k = 0; k < 4; k++) await new Promise((x) => requestAnimationFrame(x)); };
    r.customGutter = { note: 'renderGutterUtility(getHoveredRow) puts an element in the number column of the HOVERED row only; no persistent per-line column option found in the public options. Workaround: unsafeCSS with [data-line] selectors.' };
    // line comments via annotations
    const i = files.findIndex((f) => f.path.endsWith('p0012-mod.js')); const id = files[i].path; this.jump(i); await paint2();
    const it = cv.getItem(id); const h = it.fileDiff.hunks[0];
    cv.updateItem({ ...it, annotations: [{ side: 'additions', lineNumber: h.additionStart + 1, metadata: {} }], version: (it.version || 1) + 1 }); cv.render(true); await paint2();
    let found = 0; for (const c of containers()) found += (c.shadowRoot || c).querySelectorAll('.line-comment, [data-annotation-slot], slot[name^="annotation"]').length + c.querySelectorAll('.line-comment').length;
    r.lineComment = { elementsFound: found, note: 'LineAnnotation { side, lineNumber, metadata } + renderAnnotation callback: first-class; annotations are keyed to line numbers, so after an edit the host must remap them' };
    // side by side
    const t0 = performance.now(); cv.setOptions({ ...cv.options, diffStyle: 'split' }); cv.render(true); await paint2();
    let cols = 0; for (const c of containers()) { const rt = c.shadowRoot || c; cols = Math.max(cols, rt.querySelectorAll('[data-additions]').length && rt.querySelectorAll('[data-deletions]').length ? 2 : 1); }
    r.sideBySide = { columnsDetected: cols, switchMs: +(performance.now() - t0).toFixed(0), note: 'diffStyle option on the same component' };
    cv.setOptions({ ...cv.options, diffStyle: 'unified' }); cv.render(true); await paint2();
    // Search an offscreen patch line. The full file can contain text absent from the patch.
    const far = files[Math.floor(files.length * 0.9)];
    const needle = cv.getItem(far.path).fileDiff.additionLines.find(line => line?.trim().length > 32).trim();
    S.lastSearch = undefined; cv.openSearch({ mode: 'find', scope: 'all', query: needle }); for (let k = 0; k < 120 && !(S.lastSearch && S.lastSearch.matchCount); k++) await new Promise((x) => setTimeout(x, 50));
    r.findInDiff = { needle, state: JSON.parse(JSON.stringify(S.lastSearch || null, (k, v) => (typeof v === 'string' && v.length > 80 ? v.slice(0, 80) : v))), note: 'built-in search panel with scope "all" scans every item, rendered or not' };
    return r;
  },
};
function nth(s, n) { let p = 0; for (let i = 1; i < n; i++) { const end = s.indexOf('\n', p); if (end < 0) break; p = end + 1; } return p; }
function containers() { return Array.from(document.querySelectorAll('diffs-container')); }
function lineCount() { let n = 0; for (const c of containers()) n += (c.shadowRoot || c).querySelectorAll('[data-line]').length; return n; }
function highlightedCount() { let n = 0; for (const c of containers()) n += (c.shadowRoot || c).querySelectorAll('[data-line] span[style*="color"], [data-line] span[style*="--"]').length; return Math.min(n, 1); }
window.__adapter = adapter; run(adapter).catch((e) => { window.require('electron').ipcRenderer.send('done', { error: String(e && e.stack || e) }); });
