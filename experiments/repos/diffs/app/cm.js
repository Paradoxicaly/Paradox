// CodeMirror-only engine: @codemirror/merge unifiedMergeView per file, our own section virtualization.
import { EditorView, lineNumbers, gutter, GutterMarker, Decoration, WidgetType, drawSelection } from '@codemirror/view';
import { EditorState, StateField, StateEffect, RangeSetBuilder } from '@codemirror/state';
import { unifiedMergeView, MergeView, getChunks, Chunk } from '@codemirror/merge';
import { javascript } from '@codemirror/lang-javascript';
import { syntaxHighlighting, HighlightStyle } from '@codemirror/language';
import { openSearchPanel, search, highlightSelectionMatches } from '@codemirror/search';
import { tags as t } from '@lezer/highlight';
import { run } from './harness.js';

const LINE = 19, HEADER = 30, GAP = 8, BUFFER = 1500;
const hl = HighlightStyle.define([{ tag: t.keyword, color: '#ff7b72' }, { tag: [t.string, t.special(t.string)], color: '#a5d6ff' }, { tag: t.comment, color: '#8b949e' }, { tag: [t.number, t.bool, t.null], color: '#79c0ff' }, { tag: [t.function(t.variableName), t.propertyName], color: '#d2a8ff' }]);
const theme = EditorView.theme({ '&': { backgroundColor: '#0d1117', color: '#e6edf3', fontSize: '12px' }, '.cm-content': { fontFamily: 'ui-monospace, Menlo, monospace', lineHeight: LINE + 'px' }, '.cm-gutters': { backgroundColor: '#0d1117', color: '#6e7681', border: 'none' }, '.cm-changedLine': { backgroundColor: '#12261e !important' }, '.cm-deletedChunk': { backgroundColor: '#2d1618' }, '.cm-collapsedLines': { color: '#8b949e', background: '#161b22', padding: '2px 8px', cursor: 'pointer' } }, { dark: true });

const makeExtensions = (f, extra = []) => [theme, syntaxHighlighting(hl), javascript(), lineNumbers(), drawSelection(), search({ top: true }), ...extra,
  unifiedMergeView({ original: f.old, gutter: true, mergeControls: false, highlightChanges: true, syntaxHighlightDeletions: true, allowInlineDiffs: true, diffConfig: { timeout: 1500 }, collapseUnchanged: { margin: 3, minSize: 4 } })];

let S; // state
function estimate(f) { const n = (f.adds || 0) + (f.dels || 0); const hunks = Math.max(1, Math.ceil(n / 3.5)); return HEADER + (n + hunks * 6) * LINE + (hunks + 1) * 22 + GAP; }
function relayout(from = 0) { for (let i = Math.max(1, from); i <= S.sections.length; i++) { const p = S.sections[i - 1]; if (i === S.sections.length) { S.total = p.top + p.height; } else S.sections[i].top = p.top + p.height; } if (from === 0) S.sections[0].top = 0; S.spacer.style.height = S.total + 'px'; }
function position(sec) { sec.el.style.transform = `translateY(${sec.top}px)`; }
function mount(i) {
  const sec = S.sections[i]; if (sec.view) return; const f = sec.file;
  const el = document.createElement('div'); el.style.cssText = `position:absolute;left:0;right:0;top:0;border:1px solid #30363d;border-radius:6px;background:#0d1117;overflow:hidden`;
  const head = document.createElement('div'); head.style.cssText = `height:${HEADER}px;line-height:${HEADER}px;padding:0 10px;background:#161b22;font:12px ui-monospace,Menlo,monospace`; head.textContent = `${f.status} ${f.prevPath ? f.prevPath + ' → ' : ''}${f.path}  +${f.adds ?? '-'} -${f.dels ?? '-'}`;
  el.appendChild(head); sec.el = el; S.spacer.appendChild(el);
  if (f.binary) { const b = document.createElement('div'); b.textContent = 'Binary file differs'; b.style.padding = '8px 10px'; el.appendChild(b); sec.view = { destroy() {}, binary: true }; }
  else {
    const host = document.createElement('div'); el.appendChild(host);
    const t0 = performance.now();
    sec.view = new EditorView({ parent: host, state: EditorState.create({ doc: f.new, extensions: makeExtensions(f, f.status === 'M' ? [] : []) }) });
    sec.mountMs = performance.now() - t0; S.mountTimes.push(sec.mountMs);
  }
  position(sec); S.ro.observe(el); el.__sec = sec; sec.index = i;
}
function unmount(i) { const sec = S.sections[i]; if (!sec.view) return; S.ro.unobserve(sec.el); sec.view.destroy(); sec.el.remove(); sec.view = null; sec.el = null; }
function visibleRange() { const top = S.root.scrollTop - BUFFER, bot = S.root.scrollTop + S.root.clientHeight + BUFFER; let lo = 0, hi = S.sections.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (S.sections[m].top + S.sections[m].height < top) lo = m + 1; else hi = m; } let a = lo, b = lo; while (b + 1 < S.sections.length && S.sections[b + 1].top < bot) b++; return [a, b]; }
function update() { S.pending = false; const [a, b] = visibleRange(); for (let i = 0; i < S.sections.length; i++) { if (i >= a && i <= b) mount(i); else if (S.sections[i].view) unmount(i); } }
function schedule() { if (!S.pending) { S.pending = true; requestAnimationFrame(update); } }

const adapter = {
  async init(root, data) {
    const t0 = performance.now(); const files = data.files;
    S = { root, files, mountTimes: [], pending: false, sections: files.map((f) => ({ file: f, height: estimate(f), top: 0, view: null })) };
    root.style.position = 'relative'; S.spacer = document.createElement('div'); S.spacer.style.cssText = 'position:relative;width:100%'; root.appendChild(S.spacer);
    relayout(0); const tPlace = performance.now() - t0;
    S.ro = new ResizeObserver((entries) => { let minI = Infinity; for (const e of entries) { const sec = e.target.__sec; if (!sec) continue; const h = Math.ceil(e.borderBoxSize[0].blockSize) + GAP; if (Math.abs(h - sec.height) > 1) { const delta = h - sec.height; if (sec.top + sec.height <= root.scrollTop) root.scrollTop += delta; sec.height = h; minI = Math.min(minI, sec.index); } } if (minI < Infinity) { relayout(minI + 1); S.sections.forEach((s) => s.el && position(s)); } });
    root.addEventListener('scroll', schedule, { passive: true }); update();
    return { placeSectionsMs: +tPlace.toFixed(1), note: 'no diff is computed until a section mounts; heights estimated from numstat' };
  },
  contentState() { const lines = root_lines(); return { lines, highlighted: lines > 0 }; },
  async listReady() { /* every section is registered and scrollable already */ },
  jump(i) { S.root.scrollTop = S.sections[i].top; schedule(); },
  sectionReady(i) { const s = S.sections[i]; return !!(s.view && (s.view.binary || s.el.querySelector('.cm-line'))); },
  sectionInfo(i) { const s = S.sections[i]; if (!s.view || s.view.binary) return null; const ch = getChunks(s.view.state); return { textLen: s.view.dom.textContent.length, cmLines: s.view.dom.querySelectorAll('.cm-line').length, chunks: ch ? ch.chunks.length : null, mountMs: +s.mountMs.toFixed(1), heightPx: s.height }; },
  async keystroke(i, k) { const s = S.sections[i]; if (!s.view || s.view.binary) throw new Error('not mounted'); const v = s.view; const pos = s.file.special === 'oneline1mb' ? 3 : Math.min(v.state.doc.length, v.state.doc.line(Math.min(5, v.state.doc.lines)).from + 3); v.dispatch({ changes: { from: pos, insert: 'x' } }); },
  async features(files) {
    const r = {};
    // custom gutter beside the code + line comment widget + side by side + find
    const i = files.findIndex((f) => f.path.endsWith('p0012-mod.js')); const host = document.createElement('div'); host.style.cssText = 'position:fixed;left:0;top:0;width:900px;height:600px;overflow:auto;opacity:0;pointer-events:none;z-index:-1'; document.body.appendChild(host);
    class Mark extends GutterMarker { toDOM() { const e = document.createElement('span'); e.textContent = '●'; e.className = 'attr-mark'; return e; } }
    class Comment extends WidgetType { toDOM() { const e = document.createElement('div'); e.className = 'line-comment'; e.textContent = 'reviewer comment'; return e; } }
    const addComment = StateEffect.define(); const commentField = StateField.define({ create: () => Decoration.none, update: (v, tr) => { v = v.map(tr.changes); for (const e of tr.effects) if (e.is(addComment)) v = v.update({ add: [Decoration.widget({ widget: new Comment(), block: true, side: 1 }).range(e.value)] }); return v; }, provide: (f) => EditorView.decorations.from(f) });
    const attr = gutter({ class: 'cm-attr', lineMarker: (view, line) => (view.state.doc.lineAt(line.from).number % 2 ? new Mark() : null), lineMarkerChange: () => false });
    const f = files[i]; const view = new EditorView({ parent: host, state: EditorState.create({ doc: f.new, extensions: makeExtensions(f, [attr, commentField]) }) });
    { const ch = getChunks(view.state).chunks[0]; view.dispatch({ effects: addComment.of(view.state.doc.lineAt(ch.fromB).to) }); }
    for (let k = 0; k < 4; k++) await new Promise((x) => requestAnimationFrame(x));
    r.cmLinesInProbe = host.querySelectorAll('.cm-line').length;
    r.customGutter = { markersRendered: host.querySelectorAll('.attr-mark').length, note: 'gutter() extension works in the unified view; markers exist only for lines of the NEW document, deleted lines are widgets with no gutter' };
    r.lineComment = { rendered: host.querySelectorAll('.line-comment').length, note: 'block Decoration.widget in a StateField; maps through edits for free' };
    r.deletedLinesHaveGutter = host.querySelectorAll('.cm-deletedChunk .cm-attr').length > 0;
    // find in diff: text that exists only in deleted lines
    r.findInDiff = { note: '@codemirror/search covers the document text of ONE editor (new side). Deleted lines are widgets and are not searched. No cross-file search; we would own an index over all files.' };
    view.destroy();
    // side by side
    const mv = new MergeView({ a: { doc: f.old, extensions: [theme, javascript(), syntaxHighlighting(hl)] }, b: { doc: f.new, extensions: [theme, javascript(), syntaxHighlighting(hl)] }, parent: host, gutter: true, highlightChanges: true, collapseUnchanged: { margin: 3, minSize: 4 } });
    for (let k = 0; k < 4; k++) await new Promise((x) => requestAnimationFrame(x));
    r.sideBySide = { rendered: host.querySelectorAll('.cm-mergeViewEditor').length === 2 || host.querySelectorAll('.cm-editor').length === 2, note: 'separate component (MergeView, two EditorViews), not a mode of unifiedMergeView; our section virtualizer must host either' };
    mv.destroy(); host.remove(); return r;
  },
};
function root_lines() { return S.root.querySelectorAll('.cm-line').length; }
const t0load = performance.now();
window.__adapter = adapter; run(adapter).catch((e) => { window.require('electron').ipcRenderer.send('done', { error: String(e && e.stack || e) }); });
