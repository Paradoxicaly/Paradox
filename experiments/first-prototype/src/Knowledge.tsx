import React, { useEffect, useMemo, useRef, useState } from 'react';
import { EditorState } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { basicSetup } from 'codemirror';
import { markdown } from '@codemirror/lang-markdown';
import { ArrowLeft, ArrowRight, Braces, Check, Clock3, Code2, FileText, History, Link2, MoreHorizontal, PanelRight, X } from 'lucide-react';
import './knowledge.css';

/** Invented data, kept in this browser window only. */
export const notes: string[] = [
  'Seat holds', 'Refund rules', 'Time zones', 'Winter timetable', 'Week 51',
  'Operator handover', 'Payment states', 'Crossing capacity', 'Vehicle fares', 'Booking flow',
  'Late arrivals', 'Accessibility notes', 'Customer messages', 'Harbor terminals', 'Offline tickets',
  'Release checklist', 'Settlement report', 'Pricing decisions', 'Waitlist', 'Service alerts',
  'Morning crossing', 'Data retention', 'Support questions', 'API notes', 'Ticket scanner',
  'Seasonal schedules', 'Route map', 'Incident log', 'Week 50', 'Research notes',
  'Seed starting', 'Garden journal', 'Potting mix', 'Watering', 'Planting calendar',
  'Reading list', 'Ideas', 'Meeting notes', 'Archive', 'Research notes',
];

const initialNotes: Record<number, string> = {
  0: `## The server owns the clock\n\nA seat is held for ten minutes. The page counts down, but only the server decides when the hold is over. See [[Refund rules]].\n\n## Why not trust the page?\n\nA laptop that slept for an hour can still show nine minutes. We check the expiry when a passenger tries to pay, not just when the timer reaches zero.\n\n## Still open\n\nCan staff extend a hold without asking the passenger to start again?`,
  1: `## The short version\n\nA passenger can cancel before departure for a full refund. After departure, an operator can review the booking.\n\nA seat that was never paid for is released, not refunded. See [[Seat holds]].\n\n## Questions\n\n- Should a partial refund release every seat?\n- What should the confirmation email say?`,
  2: `## Crossing midnight\n\nStore departure times with the port's time zone. Show the local date and time on the passenger's ticket.\n\nSee [[Winter timetable]] for the first schedule that needs this.`,
  3: `## Winter timetable\n\nThe first crossing leaves before sunrise. Some trips arrive on the following day; the date should travel with the time.\n\nRelated: [[Time zones]] and [[Seat holds]].`,
  4: `## Notes from this week\n\nThe hold expiry is now checked on the server. The next question is how an operator can safely extend it.\n\nSee [[Seat holds]].`,
};

type NoteVersion = { label: string; time: string; body: string };
let rememberedDrafts: Record<number, string> = { ...initialNotes };
const rememberedHistory: Record<number, NoteVersion[]> = {};

const fallback = (id: number) => `## ${notes[id] || 'Untitled'}\n\nA place to collect the details, decisions and questions that matter.\n\nLink this note to another with [[Seat holds]].`;
const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function inline(text: string) {
  return escapeHtml(text)
    .replace(/\[\[([^\]]+)\]\]/g, (_match, title: string) => {
      const found = notes.findIndex(n => n.toLowerCase() === title.toLowerCase());
      return `<a href="#" class="kn-wikilink${found < 0 ? ' kn-wikilink-missing' : ''}" data-note="${found}">${title}</a>`;
    })
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>');
}

// Deliberately small local Markdown renderer for the round-one fixture.
function markdownHtml(source: string) {
  const blocks = source.replace(/\r\n/g, '\n').split(/\n{2,}/);
  return blocks.map(block => {
    const lines = block.split('\n');
    if (lines.every(line => /^[-*] /.test(line))) return `<ul>${lines.map(line => `<li>${inline(line.slice(2))}</li>`).join('')}</ul>`;
    if (/^### /.test(block)) return `<h3>${inline(block.slice(4))}</h3>`;
    if (/^## /.test(block)) return `<h2>${inline(block.slice(3))}</h2>`;
    if (/^# /.test(block)) return `<h1>${inline(block.slice(2))}</h1>`;
    return `<p>${lines.map(inline).join('<br>')}</p>`;
  }).join('');
}

function inlineMarkdown(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent || '';
  if (!(node instanceof HTMLElement)) return '';
  const contents = Array.from(node.childNodes).map(inlineMarkdown).join('');
  if (node.tagName === 'BR') return '\n';
  if (node.tagName === 'STRONG' || node.tagName === 'B') return `**${contents}**`;
  if (node.tagName === 'EM' || node.tagName === 'I') return `*${contents}*`;
  if (node.tagName === 'CODE') return `\`${contents}\``;
  if (node.classList.contains('kn-wikilink')) return `[[${contents}]]`;
  return contents;
}

function editorMarkdown(root: HTMLElement) {
  return Array.from(root.childNodes).map(node => {
    if (!(node instanceof HTMLElement)) return inlineMarkdown(node);
    const content = Array.from(node.childNodes).map(inlineMarkdown).join('');
    if (node.tagName === 'H1') return `# ${content}`;
    if (node.tagName === 'H2') return `## ${content}`;
    if (node.tagName === 'H3') return `### ${content}`;
    if (node.tagName === 'UL' || node.tagName === 'OL') return Array.from(node.children).map(item => `- ${Array.from(item.childNodes).map(inlineMarkdown).join('')}`).join('\n');
    return content;
  }).join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
}

type KnowledgeProps = { noteId: number; onOpenSession: (id: number) => void; onSelectNote: (id: number) => void };
type Companion = 'linked' | 'compare' | 'history';

export function Knowledge({ noteId, onOpenSession, onSelectNote }: KnowledgeProps) {
  const safeId = noteId >= 0 && noteId < notes.length ? noteId : 0;
  const [drafts, setDrafts] = useState<Record<number, string>>(() => ({ ...rememberedDrafts }));
  const [, refreshHistory] = useState(0);
  const [viewVersion, setViewVersion] = useState<NoteVersion | null>(null);
  const [mode, setMode] = useState<'write' | 'source'>('write');
  const [companion, setCompanion] = useState<Companion>('linked');
  const [menuOpen, setMenuOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const liveRef = useRef<HTMLDivElement>(null);
  const codeRef = useRef<HTMLDivElement>(null);
  const codeViewRef = useRef<EditorView | null>(null);
  const valueRef = useRef('');
  const currentText = drafts[safeId] ?? fallback(safeId);
  valueRef.current = currentText;
  const backlinks = useMemo(() => safeId === 0 ? [1, 3, 4] : safeId === 1 ? [0] : [0, 4], [safeId]);

  const updateDraft = (id: number, text: string) => {
    rememberedDrafts = { ...rememberedDrafts, [id]: text };
    setDrafts({ ...rememberedDrafts });
  };
  const rememberVersion = (id: number, text: string) => {
    const history = rememberedHistory[id] ?? [{ label: 'Original note', time: 'Sample version', body: initialNotes[id] ?? fallback(id) }];
    if (history[0]?.body !== text) {
      history.unshift({ label: 'Edited by you', time: new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }), body: text });
      rememberedHistory[id] = history;
      refreshHistory(n => n + 1);
    } else rememberedHistory[id] = history;
  };
  const versions = rememberedHistory[safeId] ?? [{ label: 'Original note', time: 'Sample version', body: initialNotes[safeId] ?? fallback(safeId) }];
  useEffect(() => { setCompanion('linked'); setMenuOpen(false); setNotice(''); setViewVersion(null); return () => { rememberVersion(safeId, rememberedDrafts[safeId] ?? fallback(safeId)); }; }, [safeId]);
  useEffect(() => {
    if (mode === 'write' && liveRef.current) liveRef.current.innerHTML = markdownHtml(valueRef.current);
  }, [safeId, mode]);
  useEffect(() => {
    if (mode !== 'source' || !codeRef.current) return;
    const view = new EditorView({
      parent: codeRef.current,
      state: EditorState.create({ doc: valueRef.current, extensions: [basicSetup, markdown(), EditorView.lineWrapping,
        EditorView.updateListener.of(update => { if (update.docChanged) updateDraft(safeId, update.state.doc.toString()); }),
        EditorView.domEventHandlers({ blur: (_event, view) => { rememberVersion(safeId, view.state.doc.toString()); } }),
        EditorView.theme({ '&': { height: '100%' }, '.cm-scroller': { overflow: 'auto' } }),
      ] }),
    });
    codeViewRef.current = view;
    return () => { rememberVersion(safeId, view.state.doc.toString()); codeViewRef.current = null; view.destroy(); };
  }, [safeId, mode]);

  const format = (command: string) => {
    liveRef.current?.focus();
    document.execCommand(command);
    if (liveRef.current) updateDraft(safeId, editorMarkdown(liveRef.current));
  };
  const selectLink = (event: React.MouseEvent<HTMLDivElement>) => {
    const anchor = (event.target as HTMLElement).closest<HTMLAnchorElement>('[data-note]');
    if (!anchor) return;
    event.preventDefault();
    const id = Number(anchor.dataset.note);
    if (id >= 0) onSelectNote(id);
    else setNotice('This note does not exist yet.');
  };

  return <div className="knowledge" aria-label="Knowledge workspace">
    <section className="kn-main" aria-label={`${notes[safeId]} note`}>
      <header className="kn-header">
        <div className="kn-breadcrumb"><span>Knowledge</span><span className="kn-slash">/</span><span>{safeId < 30 ? 'Ferrywell' : safeId < 35 ? 'Potting Shed' : 'Reading'}</span><span className="kn-slash">/</span><strong>{notes[safeId]}</strong></div>
        <div className="kn-header-actions">
          <span className="kn-saved"><Check size={12} strokeWidth={1.7} /> Saved in preview</span>
          <div className="kn-menu-wrap"><button className="kn-icon-button" aria-label="Note options" title="Note options" onClick={() => setMenuOpen(v => !v)}><MoreHorizontal size={18} /></button>
            {menuOpen && <div className="kn-menu"><button onClick={() => { setCompanion('history'); setMenuOpen(false); }}><History size={14} /> View history</button><button onClick={() => { setNotice('This preview keeps notes in this window only.'); setMenuOpen(false); }}><FileText size={14} /> About this note</button></div>}
          </div>
        </div>
      </header>
      <div className="kn-note-scroll">
        <div className="kn-note-column">
          <div className="kn-overline"><span className="kn-doc-icon"><FileText size={13} /></span> FERRY<strong>WELL</strong> <span className="kn-overline-dot">·</span> NOTES</div>
          <div className="kn-title-row"><h1>{notes[safeId]}</h1></div>
          <div className="kn-note-meta"><span>Project note</span><span>·</span><span>Edited today at 14:10</span><span>·</span><button onClick={() => setCompanion('history')}><History size={13} /> History</button></div>
          <div className="kn-editor-bar">
            <div className="kn-mode" role="group" aria-label="Note editing mode">
              <button className={mode === 'write' ? 'is-active' : ''} onClick={() => setMode('write')}>Write</button>
              <button className={mode === 'source' ? 'is-active' : ''} onClick={() => setMode('source')}>Source</button>
            </div>
            <div className="kn-editor-actions">{mode === 'write' && <><button title="Bold" aria-label="Bold" onMouseDown={e => e.preventDefault()} onClick={() => format('bold')}><b>B</b></button><button title="Italic" aria-label="Italic" onMouseDown={e => e.preventDefault()} onClick={() => format('italic')}><i>I</i></button><span className="kn-toolbar-separator"/><button title="Bulleted list" aria-label="Bulleted list" onMouseDown={e => e.preventDefault()} onClick={() => format('insertUnorderedList')}><span className="kn-list-symbol">☷</span></button></>}<span className="kn-markdown-label">{mode === 'source' ? <><Braces size={13} /> MARKDOWN</> : 'MARKDOWN NOTE'}</span></div>
          </div>
          {mode === 'write' ? <div ref={liveRef} className="kn-live-editor" contentEditable suppressContentEditableWarning spellCheck role="textbox" aria-label="Note content" aria-multiline="true" onClick={selectLink} onInput={e => updateDraft(safeId, editorMarkdown(e.currentTarget))} onBlur={e => rememberVersion(safeId, editorMarkdown(e.currentTarget))} onPaste={e => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); }} /> : <div ref={codeRef} className="kn-source-editor" aria-label="Markdown source editor" />}
          {notice && <div className="kn-notice" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Dismiss"><X size={14} /></button></div>}
          <div className="kn-endmark"><span>✳</span></div>
        </div>
      </div>
    </section>
    <aside className="kn-companion" aria-label="Linked work and backlinks">
      <header className="kn-header kn-companion-header"><div className="kn-companion-title">{companion === 'history' ? 'Note history' : companion === 'compare' ? 'Linked change' : 'Linked work'}</div><button className="kn-icon-button" onClick={() => setCompanion(companion === 'linked' ? 'history' : 'linked')} title={companion === 'linked' ? 'View history' : 'Back to linked work'} aria-label={companion === 'linked' ? 'View note history' : 'Back to linked work'}>{companion === 'linked' ? <PanelRight size={16}/> : <X size={16}/>}</button></header>
      <div className="kn-companion-scroll">
        {companion === 'linked' && <>
          <div className="kn-aside-intro"><div className="kn-section-kicker">CONTEXT</div><h2>Connected to your work.</h2><p>Notes stay close to the decisions and changes behind them.</p></div>
          <div className="kn-rule" />
          <div className="kn-section-label"><span>LINKED WORK</span><span>{safeId === 0 ? '02' : '01'}</span></div>
          {safeId === 0 ? <>
            <button className="kn-link-item kn-stale-item" onClick={() => setCompanion('compare')}><span className="kn-stale-rail"/><span className="kn-item-icon"><Code2 size={15}/></span><span className="kn-item-text"><strong>holds.ts <span>· line 42</span></strong><small>Changed since this note was written</small><span className="kn-link-action">Compare change <ArrowRight size={13}/></span></span></button>
            <button className="kn-link-item" onClick={() => onOpenSession(0)}><span className="kn-item-icon"><FileText size={15}/></span><span className="kn-item-text"><strong>Free expired seats</strong><small>Session · Ferrywell</small></span><ArrowRight className="kn-item-arrow" size={14}/></button>
          </> : <button className="kn-link-item" onClick={() => onSelectNote(0)}><span className="kn-item-icon"><Link2 size={15}/></span><span className="kn-item-text"><strong>Seat holds</strong><small>Related note · Ferrywell</small></span><ArrowRight className="kn-item-arrow" size={14}/></button>}
          <div className="kn-rule" />
          <div className="kn-section-label"><span>BACKLINKS</span><span>{String(backlinks.length).padStart(2, '0')}</span></div>
          <p className="kn-section-hint">Notes that mention this one.</p>
          <div className="kn-backlinks">{backlinks.map(id => <button key={id} onClick={() => onSelectNote(id)}><FileText size={14}/><span>{notes[id]}</span><ArrowRight size={13}/></button>)}</div>
          <div className="kn-aside-bottom"><span className="kn-diamond">◇</span><span>Agents may read this folder</span><button onClick={() => setNotice('Folder access is simulated in this preview.')}>Details</button></div>
        </>}
        {companion === 'compare' && <>
          <button className="kn-back" onClick={() => setCompanion('linked')}><ArrowLeft size={14}/> Linked work</button>
          <div className="kn-section-kicker">OUT OF DATE</div><h2 className="kn-detail-title">The code has changed.</h2><p className="kn-detail-copy">This note links to an earlier version of <code>holds.ts</code>. Review the change before relying on it.</p>
          <div className="kn-compare-file"><div><Code2 size={15}/> <strong>holds.ts</strong><span>line 42</span></div><pre><span className="kn-code-line"><em>41</em> if (hold.expiresAt </span><span className="kn-code-removed"><em>42</em> - &lt; now) release(hold)</span><span className="kn-code-added"><em>42</em> + &lt;= now) release(hold)</span><span className="kn-code-line"><em>43</em> return hold</span></pre></div>
          <p className="kn-compare-caption">The linked line is from before this edit. The note itself has not changed.</p>
          <button className="kn-open-session" onClick={() => onOpenSession(0)}>Open Free expired seats <ArrowRight size={14}/></button>
        </>}
        {companion === 'history' && <>
          <button className="kn-back" onClick={() => setCompanion('linked')}><ArrowLeft size={14}/> Linked work</button>
          <div className="kn-section-kicker">HISTORY</div><h2 className="kn-detail-title">A record of this note.</h2><p className="kn-detail-copy">Earlier versions are here when you need to see how a thought changed.</p>
          <div className="kn-history-line"><span className="kn-history-dot is-current"/><div><strong>Current draft</strong><small>In this preview window</small><span className="kn-history-current">{viewVersion ? 'Editing in the main pane' : 'Viewing now'}</span></div></div>
          {versions.map((version, index) => <div className="kn-history-line" key={`${version.time}-${index}`}><span className="kn-history-dot"/><div><strong>{version.label}</strong><small>{version.time}</small><button onClick={() => setViewVersion(version)}><Clock3 size={13}/> View version</button></div></div>)}
          {viewVersion && <div className="kn-history-preview"><div className="kn-section-label"><span>VERSION PREVIEW</span><button onClick={() => setViewVersion(null)} aria-label="Close version preview"><X size={14}/></button></div><div className="kn-history-preview-text">{viewVersion.body}</div><button className="kn-open-session" onClick={() => { const text = viewVersion.body; updateDraft(safeId, text); rememberVersion(safeId, text); if (liveRef.current) liveRef.current.innerHTML = markdownHtml(text); if (codeViewRef.current) codeViewRef.current.dispatch({ changes: { from: 0, to: codeViewRef.current.state.doc.length, insert: text } }); setViewVersion(null); setNotice('Version restored in this preview.'); }}>Restore this version</button></div>}
          <div className="kn-history-note"><History size={15}/><span>History stays in this preview window and resets when it reloads.</span></div>
        </>}
      </div>
    </aside>
  </div>;
}
