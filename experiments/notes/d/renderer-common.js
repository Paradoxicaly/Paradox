// Runs inside the Electron window. Same code for the plain editor and for the live extension.
import { EditorState } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { history, historyKeymap, defaultKeymap } from '@codemirror/commands';
import { makeGenerator } from '../lib/gen-core.mjs';

const gen = makeGenerator(10000, 42);
const NOTES = gen.titles.map((t, i) => ({ title: t, aliases: [], folder: gen.paths[i].split('/')[0] }));
export const liveOptions = { notes: () => NOTES, headings: () => ['Intro', 'Details'], tags: () => ['area/a', 'b', 'c'], open() {}, placeholder: '' };

function makeDoc(bytes) {
  let out = gen.note(0).text; let i = 1;
  while (out.length < bytes) out += '\n' + gen.note(i++ % 10000).text.replace(/^---\n[\s\S]*?\n---\n/, '');
  return out.slice(0, Math.max(bytes, 1500));
}

const nextPaint = () => new Promise((res) => requestAnimationFrame(() => { const ch = new MessageChannel(); ch.port1.onmessage = () => res(performance.now()); ch.port2.postMessage(0); }));
const q = (a, p) => (a.length ? +[...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))].toFixed(2) : null);
const stat = (a) => ({ n: a.length, p50: q(a, 0.5), p95: q(a, 0.95), p99: q(a, 0.99), max: q(a, 1), over50: a.filter((x) => x > 50).length, over100: a.filter((x) => x > 100).length });

export function setup({ name, extensions }) {
  let view = null; const keyLat = [], wheelLat = [], frames = []; let keyPend = [], wheelPend = [], long = [], recFrames = false, lastFrame = 0;
  Document.prototype.hasFocus = () => true; // the window is never made key (it must not take focus), so tell the page it has focus
  new PerformanceObserver((l) => { for (const e of l.getEntries()) long.push(e.duration); }).observe({ entryTypes: ['longtask'] });
  const evt = []; try { new PerformanceObserver((l) => { for (const e of l.getEntries()) evt.push({ type: e.name, duration: e.duration }); }).observe({ type: 'event', durationThreshold: 16, buffered: false }); } catch {}
  addEventListener('keydown', (e) => { keyPend.push(e.timeStamp); schedule(); }, true);
  addEventListener('wheel', (e) => { wheelPend.push(e.timeStamp); schedule(); }, { capture: true, passive: true });
  let sched = false;
  function schedule() { if (sched) return; sched = true; nextPaint().then((t) => { sched = false; for (const s of keyPend) keyLat.push(t - s); for (const s of wheelPend) wheelLat.push(t - s); keyPend = []; wheelPend = []; }); }
  function frameLoop(t) { if (!recFrames) return; if (lastFrame) frames.push(t - lastFrame); lastFrame = t; requestAnimationFrame(frameLoop); }
  window.__api = {
    name,
    env: () => ({ dpr: devicePixelRatio, w: innerWidth, h: innerHeight, ua: navigator.userAgent }),
    async open(bytes) {
      if (view) { view.destroy(); view = null; document.getElementById('host').textContent = ''; }
      await nextPaint();
      const doc = makeDoc(bytes);
      const t0 = performance.now();
      view = new EditorView({ parent: document.getElementById('host'), state: EditorState.create({ doc, extensions: [history(), keymap.of([...defaultKeymap, ...historyKeymap]), EditorView.lineWrapping, extensions()] }) });
      const t1 = await nextPaint();
      return { live_extension_active: !!document.querySelector('.lm-editor'), decorated_lines_in_view: document.querySelectorAll('.cm-line[class*="lm-"]').length, doc_bytes: doc.length, lines: view.state.doc.lines, open_to_paint_ms: +(t1 - t0).toFixed(1), scrollable_px: view.scrollDOM.scrollHeight - view.scrollDOM.clientHeight, content_height: view.contentHeight };
    },
    async prepareMiddle() {
      const mid = view.state.doc.length >> 1; const l = view.state.doc.lineAt(mid);
      let pos = l.to; // end of a line near the middle, so typing extends a paragraph
      view.dispatch({ selection: { anchor: pos }, scrollIntoView: true, effects: EditorView.scrollIntoView(pos, { y: 'center' }) });
      view.focus(); await nextPaint(); await new Promise((r) => setTimeout(r, 300)); await nextPaint();
      return { line: l.number, active: document.activeElement === view.contentDOM, line_text_len: l.length };
    },
    async toTop() { view.scrollDOM.scrollTop = 0; await nextPaint(); await new Promise((r) => setTimeout(r, 200)); },
    resetStats() { keyLat.length = 0; wheelLat.length = 0; frames.length = 0; long = []; evt.length = 0; },
    startFrames() { recFrames = true; lastFrame = 0; requestAnimationFrame(frameLoop); },
    stopFrames() { recFrames = false; },
    async keyStats() { await new Promise((r) => setTimeout(r, 300)); return { input_to_paint_ms: stat(keyLat), raw: keyLat.map((x) => +x.toFixed(1)), long_tasks_ms: long.map((x) => +x.toFixed(0)), slow_events_16ms_plus: evt.filter((e) => e.type.startsWith('key') || e.type === 'beforeinput' || e.type === 'input').length, doc_len: view.state.doc.length }; },
    async scrollStats() { await new Promise((r) => setTimeout(r, 300)); return { wheel_to_paint_ms: stat(wheelLat), frame_interval_ms: stat(frames), frames: frames.length, long_tasks_ms: long.map((x) => +x.toFixed(0)), scrollTop: view.scrollDOM.scrollTop, scrollable_px: view.scrollDOM.scrollHeight - view.scrollDOM.clientHeight }; },
    // calibration: block the main thread for 30 ms on every 5th key press; the numbers must show it
    calibrate(on) { let n = 0; if (on) addEventListener('keydown', window.__cal = () => { if (++n % 5 === 0) { const t = performance.now(); while (performance.now() - t < 30) {} } }, true); else removeEventListener('keydown', window.__cal, true); },
    docLength: () => view.state.doc.length,
    memory: () => (performance.memory ? { js_heap_mb: Math.round(performance.memory.usedJSHeapSize / 1048576) } : null),
    destroy() { if (view) view.destroy(); view = null; },
  };
  document.title = 'ready';
}
