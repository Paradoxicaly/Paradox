// The smallest layer that lets CodeMirror 6 keep the bytes of a Markdown file.
//
// CodeMirror splits lines on CR, LF and CRLF and joins them with one separator, so line endings are not
// kept. Decoding with a plain UTF-8 decoder drops a byte-order mark and turns invalid bytes into U+FFFD.
// This layer keeps what the editor cannot:
//   1. a BOM flag,
//   2. one line ending per line break (stored only where it differs from the file's most common one),
//   3. invalid UTF-8 bytes, as lone surrogates U+DC80..U+DCFF (the "surrogateescape" idea from Python).
// The editor sees plain "\n" text. Only erasable TypeScript is used, so Node can run this file as it is.
import { EditorState, StateEffect, StateField, type ChangeSet, type Extension } from '@codemirror/state';
import { invertedEffects } from '@codemirror/commands';

export interface SourceMeta {
  bom: boolean;
  /** The ending used for line breaks without a mark, and for newly typed ones. */
  defaultEol: '\n' | '\r\n' | '\r';
  /** True if some byte was not valid UTF-8 (those bytes are in the text as U+DC80..U+DCFF). */
  hadInvalid: boolean;
}

const strict = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const enc = new TextEncoder();

/** Decode bytes to a string without losing any byte: each invalid byte becomes U+DC00 + byte. */
export function decodeLossless(b: Uint8Array): { text: string; hadInvalid: boolean } {
  try { return { text: strict.decode(b), hadInvalid: false }; } catch {}
  const out: string[] = [];
  let i = 0, run = i;
  const n = b.length;
  const flush = (to: number) => { if (to > run) out.push(strict.decode(b.subarray(run, to))); };
  while (i < n) {
    const c = b[i];
    if (c < 0x80) { i++; continue; }
    let len = 0, min = 0, cp = 0;
    if (c >= 0xc2 && c <= 0xdf) { len = 2; cp = c & 0x1f; min = 0x80; }
    else if (c >= 0xe0 && c <= 0xef) { len = 3; cp = c & 0x0f; min = 0x800; }
    else if (c >= 0xf0 && c <= 0xf4) { len = 4; cp = c & 0x07; min = 0x10000; }
    let ok = len > 0 && i + len <= n;
    if (ok) for (let k = 1; k < len; k++) { const x = b[i + k]; if ((x & 0xc0) !== 0x80) { ok = false; break; } cp = (cp << 6) | (x & 0x3f); }
    if (ok && (cp < min || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff))) ok = false;
    if (ok) { i += len; continue; }
    flush(i); out.push(String.fromCharCode(0xdc00 + c)); i++; run = i;
  }
  flush(n);
  return { text: out.join(''), hadInvalid: true };
}

const ESC = /(?<![\ud800-\udbff])[\udc80-\udcff]/g; // a low surrogate that is not the second half of a real pair
const HAS_ESC = /(?<![\ud800-\udbff])[\udc80-\udcff]/;
export function encodeLossless(s: string): Uint8Array {
  if (!HAS_ESC.test(s)) return enc.encode(s);
  const parts: Uint8Array[] = []; let last = 0, total = 0;
  for (const m of s.matchAll(ESC)) {
    const a = enc.encode(s.slice(last, m.index)); parts.push(a, Uint8Array.of(m[0].charCodeAt(0) - 0xdc00)); total += a.length + 1; last = m.index + 1;
  }
  const tail = enc.encode(s.slice(last)); parts.push(tail); total += tail.length;
  const out = new Uint8Array(total); let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

/** Where a line break is not the default one: [position of its "\n" in the editor text, its real ending], sorted. */
type Marks = ReadonlyArray<readonly [number, string]>;

/** Put a mark back. History sends this when an undo re-inserts a line break that carried a mark. */
const restoreMark = StateEffect.define<{ pos: number; eol: string }>({
  map: (v, ch) => ({ pos: ch.mapPos(v.pos, 1), eol: v.eol }),
});

function deletedRanges(ch: ChangeSet): Array<[number, number]> {
  const r: Array<[number, number]> = [];
  ch.iterChangedRanges((fromA, toA) => { if (toA > fromA) r.push([fromA, toA]); });
  return r;
}
const isDeleted = (dels: Array<[number, number]>, p: number) => dels.some(([a, b]) => a <= p && b >= p + 1);

export const eolField = StateField.define<{ marks: Marks; meta: SourceMeta }>({
  create: () => ({ marks: [], meta: { bom: false, defaultEol: '\n', hadInvalid: false } }),
  update(v, tr) {
    let marks = v.marks;
    if (tr.docChanged && marks.length) {
      const dels = deletedRanges(tr.changes);
      marks = marks.filter(([p]) => !isDeleted(dels, p)).map(([p, e]) => [tr.changes.mapPos(p, 1), e] as const);
    }
    for (const e of tr.effects) if (e.is(restoreMark)) marks = [...marks, [e.value.pos, e.value.eol] as const].sort((x, y) => x[0] - y[0]);
    return marks === v.marks ? v : { ...v, marks };
  },
});

// When a change deletes a marked line break, tell history how to bring the mark back on undo.
const keepMarksOnUndo = invertedEffects.of((tr) => {
  const marks = tr.startState.field(eolField).marks;
  if (!tr.docChanged || !marks.length) return [];
  const dels = deletedRanges(tr.changes);
  return marks.filter(([p]) => isDeleted(dels, p)).map(([pos, eol]) => restoreMark.of({ pos, eol }));
});

export interface Opened { text: string; marks: Marks; meta: SourceMeta }

/** Bytes to editor text plus the side information. */
export function openSource(bytes: Uint8Array): Opened {
  const bom = bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
  const { text: raw, hadInvalid } = decodeLossless(bom ? bytes.subarray(3) : bytes);
  const counts = { '\n': 0, '\r\n': 0, '\r': 0 };
  const eols: string[] = [];
  let text = raw;
  if (raw.includes('\r')) {
    const parts = raw.split(/(\r\n|\r|\n)/); // alternating text, separator
    const lines: string[] = [];
    for (let i = 0; i < parts.length; i += 2) { lines.push(parts[i]); if (i + 1 < parts.length) eols.push(parts[i + 1]); }
    text = lines.join('\n');
  } else {
    for (let i = raw.indexOf('\n'); i >= 0; i = raw.indexOf('\n', i + 1)) eols.push('\n');
  }
  for (const e of eols) counts[e as keyof typeof counts]++;
  const defaultEol = (counts['\r\n'] > counts['\n'] && counts['\r\n'] >= counts['\r'] ? '\r\n' : counts['\r'] > counts['\n'] && counts['\r'] > counts['\r\n'] ? '\r' : '\n') as SourceMeta['defaultEol'];
  const marks: Array<readonly [number, string]> = [];
  if (eols.some((e) => e !== defaultEol)) {
    let k = 0;
    for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1), k++) if (eols[k] !== defaultEol) marks.push([i, eols[k]] as const);
  }
  return { text, marks, meta: { bom, defaultEol, hadInvalid } };
}

/** The extension, plus the initial state. Use instead of EditorState.create({ doc }). */
export function createSourceState(bytes: Uint8Array, extensions: Extension = []): EditorState {
  const o = openSource(bytes);
  return EditorState.create({
    doc: o.text,
    extensions: [eolField.init(() => ({ marks: o.marks, meta: o.meta })), keepMarksOnUndo, extensions],
  });
}

/** Editor state back to the bytes to write. */
export function saveSource(state: EditorState): Uint8Array {
  const { marks, meta } = state.field(eolField);
  const doc = state.doc;
  const special = new Map<number, string>();
  for (const [p, e] of marks) special.set(p, e);
  let out = '';
  for (let i = 1; i <= doc.lines; i++) {
    const line = doc.line(i);
    out += line.text;
    if (i < doc.lines) out += special.get(line.to) ?? meta.defaultEol;
  }
  const body = encodeLossless(out);
  if (!meta.bom) return body;
  const r = new Uint8Array(body.length + 3); r.set([0xef, 0xbb, 0xbf]); r.set(body, 3); return r;
}
