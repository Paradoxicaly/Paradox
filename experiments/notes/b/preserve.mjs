// Does CodeMirror 6 keep the source? 1,000 varied files, random edits through EditorState, byte-level check.
import fs from 'node:fs';
import { performance } from 'node:perf_hooks';
import { EditorState } from '@codemirror/state';
import { history, undo } from '@codemirror/commands';
import { markdownLanguage } from '@codemirror/lang-markdown';
import { makeGenerator, rng } from '../lib/gen.mjs';
import { createSourceState, saveSource, decodeLossless, encodeLossless } from './source-text.ts';

const SEED = +process.env.SEED || 7, PER = +process.env.PER_CATEGORY || 40;
const r = rng(SEED);
const ri = (n) => Math.floor(r() * n), pick = (a) => a[ri(a.length)];
const g = makeGenerator(400, 3);
const baseText = () => g.note(ri(400)).text.slice(0, 600 + ri(1500));
const withEols = (t, f) => { const parts = t.split('\n'); return parts.map((p, i) => p + (i < parts.length - 1 ? f(i) : '')).join(''); };
const U = (s) => Buffer.from(s, 'utf8');
const BOM = Buffer.from([0xef, 0xbb, 0xbf]);
const EMOJI = ['👨‍👩‍👧‍👦', '🏳️‍🌈', '👍🏽', '🇯🇵', '1️⃣', '🧑‍💻', '❤️', 'é', 'ǆ', '한', 'ก็'];
const RTL = ['مرحبا بالعالم', 'שלום עולם', '‏مرحبا‎ abc', '⁧שלום⁩', '‫نص‬'];
const sprinkle = (t, arr, p = 0.2) => t.split('\n').map((l) => (r() < p ? l + ' ' + pick(arr) : l)).join('\n');
const insertBytes = (buf, bytes) => { const at = ri(buf.length); return Buffer.concat([buf.subarray(0, at), Buffer.from(bytes), buf.subarray(at)]); };
const CATS = {
  lf: () => U(baseText()),
  crlf: () => U(withEols(baseText(), () => '\r\n')),
  mixed_lf_crlf: () => U(withEols(baseText(), () => (r() < 0.5 ? '\r\n' : '\n'))),
  lone_cr: () => U(withEols(baseText(), () => '\r')),
  mixed_all_three: () => U(withEols(baseText(), () => pick(['\n', '\r\n', '\r']))),
  bom_lf: () => Buffer.concat([BOM, U(baseText())]),
  bom_crlf: () => Buffer.concat([BOM, U(withEols(baseText(), () => '\r\n'))]),
  no_final_newline: () => U(baseText().replace(/\n+$/, '')),
  no_final_newline_crlf: () => U(withEols(baseText().replace(/\n+$/, ''), () => '\r\n')),
  many_trailing_blank_lines: () => U(baseText().replace(/\n+$/, '') + '\n\n\n\n'),
  tabs: () => U(baseText().split('\n').map((l) => (r() < 0.4 ? '\t' + l.replace(/ /, '\t') : l)).join('\n')),
  trailing_spaces: () => U(baseText().split('\n').map((l) => (r() < 0.5 ? l + ' '.repeat(1 + ri(4)) : l)).join('\n')),
  emoji_zwj_flags: () => U(sprinkle(baseText(), EMOJI, 0.5)),
  rtl_and_bidi_marks: () => U(sprinkle(baseText(), RTL, 0.5)),
  invalid_stray_continuation: () => insertBytes(U(baseText()), [0x80, 0xbf, 0x80]),
  invalid_truncated_at_end: () => Buffer.concat([U(baseText()), Buffer.from([0xe2, 0x82])]),
  invalid_overlong_ff_fe: () => insertBytes(insertBytes(U(baseText()), [0xc0, 0xaf]), [0xff, 0xfe]),
  invalid_cesu_surrogate: () => insertBytes(U(baseText()), [0xed, 0xa0, 0x80, 0xed, 0xb0, 0x80]),
  latin1_bytes: () => { const b = Buffer.from(baseText().replace(/[^\x00-\x7f]/g, ''), 'latin1'); return insertBytes(b, [0xe9, 0xfc, 0xdf, 0xa0]); },
  utf16le_with_bom: () => Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(baseText().slice(0, 400), 'utf16le')]),
  line_separators_u2028_nel: () => U(sprinkle(baseText(), [' ', ' ', '\u0085', '\u000b', '\u000c'], 0.4)),
  nul_and_controls: () => U(sprinkle(baseText(), ['\u0000', '\u0001', '\u001b[0m', '\u007f'], 0.3)),
  tiny_files: () => pick([Buffer.alloc(0), U('\n'), U('\r\n'), U('\r'), U('a'), U('\n\n'), BOM, Buffer.concat([BOM, U('\r\n')])]),
  one_long_line: () => U(baseText().replace(/\n/g, ' ').repeat(60)),
  combining_nfd_jamo: () => U(sprinkle(baseText(), ['é', 'ạ̈', '한', 'ñ'], 0.5)),
  realistic_crlf_notes: () => Buffer.concat([BOM, U(withEols('---\ntags: [a, b]\n---\n' + baseText() + '\n| a | b |\n|---|---|\n| 1 | 2 |\n\n```js\nlet x = 1\n```\n\n> [!note] callout\n> text\n', () => '\r\n'))]),
};
const names = Object.keys(CATS);
const files = [];
for (let i = 0; i < 1000; i++) { const c = names[i % names.length]; files.push({ id: i, cat: c, bytes: new Uint8Array(CATS[c]()) }); }

// ---- pipelines: each has open(bytes) -> EditorState (with history), save(state) -> bytes, and how raw offsets map to doc offsets
const hist = history({ newGroupDelay: 1e9 });
const dec = new TextDecoder('utf-8');
const enc = new TextEncoder();
const PIPES = {
  naive_fs_utf8: { open: (b) => EditorState.create({ doc: Buffer.from(b).toString('utf8'), extensions: [hist] }), save: (s) => enc.encode(s.doc.toString()), norm: true, bom: 'kept', lossy: true },
  naive_textdecoder: { open: (b) => EditorState.create({ doc: dec.decode(b), extensions: [hist] }), save: (s) => enc.encode(s.doc.toString()), norm: true, bom: 'stripped', lossy: true },
  lineSeparator_LF_only: { open: (b) => EditorState.create({ doc: Buffer.from(b).toString('utf8'), extensions: [EditorState.lineSeparator.of('\n'), hist] }), save: (s) => enc.encode(s.doc.sliceString(0, s.doc.length, '\n')), norm: false, bom: 'kept', lossy: true },
  layer: { open: (b) => createSourceState(b, [hist]), save: saveSource, norm: true, bom: 'stripped', lossy: false },
};

const INS = ['x', 'hello', '\n', 'a\nb', '😀', '👨‍👩‍👧', 'ש', '\t', '  ', '[[link]]', '', '', '日本', '\n\n', '#tag'];
const isHigh = (c) => c >= 0xd800 && c <= 0xdbff, isLow = (c) => c >= 0xdc00 && c <= 0xdfff;
function okBoundary(R, p) {
  if (p < 0 || p > R.length) return false;
  if (R.charCodeAt(p - 1) === 13 && R.charCodeAt(p) === 10) return false;
  if (isHigh(R.charCodeAt(p - 1)) && isLow(R.charCodeAt(p))) return false;
  return true;
}
function makeEdits(R, minPos) {
  const k = 1 + ri(5), pts = [];
  for (let t = 0; t < 200 && pts.length < k * 2; t++) { const p = minPos + ri(R.length - minPos + 1); if (okBoundary(R, p)) pts.push(p); }
  pts.sort((a, b) => a - b);
  const edits = []; let last = -1;
  for (let i = 0; i + 1 < pts.length && edits.length < k; i += 2) {
    let from = pts[i], to = Math.min(pts[i + 1], from + ri(40));
    while (to > from && !okBoundary(R, to)) to--;
    if (from <= last) continue; // keep at least one untouched char between edits
    edits.push({ from, to, ins: pick(INS) }); last = to;
  }
  if (!edits.length) { const p = minPos; edits.push({ from: p, to: p, ins: 'x' }); }
  return edits;
}
function normMap(R) { // raw offset -> editor offset when line breaks are normalised to one char
  const m = new Int32Array(R.length + 2); let d = 0, i = 0;
  while (i < R.length) { m[i] = d; if (R[i] === '\r' && R[i + 1] === '\n') { m[i + 1] = d; i += 2; d++; } else { i++; d++; } }
  m[R.length] = d; return m;
}
function verify(R, edits, out) {
  const O = decodeLossless(out).text;
  const segs = []; let p = 0;
  for (const e of edits) { segs.push(R.slice(p, e.from)); p = e.to; }
  segs.push(R.slice(p));
  const rec = (i, pos) => {
    if (!O.startsWith(segs[i], pos)) return false;
    pos += segs[i].length;
    if (i === edits.length) return pos === O.length;
    const ins = edits[i].ins;
    for (const c of new Set([ins, ins.replace(/\n/g, '\r\n'), ins.replace(/\n/g, '\r')])) if (O.startsWith(c, pos) && rec(i + 1, pos + c.length)) return true;
    return false;
  };
  return rec(0, 0);
}
const firstDiff = (a, b) => { const n = Math.min(a.length, b.length); let i = 0; while (i < n && a[i] === b[i]) i++; return i; };

const results = {};
const fails = {};
for (const [pn, P] of Object.entries(PIPES)) {
  const T = (results[pn] = {});
  for (const f of files) {
    const t = (T[f.cat] ??= { files: 0, roundtrip: 0, edit_one_transaction: 0, edit_sequential: 0, undo_restores: 0, edits_skipped_lossy: 0 });
    t.files++;
    const R = decodeLossless(f.bytes).text; // reference string, bijective with the bytes
    const hasBom = f.bytes[0] === 0xef && f.bytes[1] === 0xbb && f.bytes[2] === 0xbf;
    const invalid = decodeLossless(f.bytes).hadInvalid;
    let st = P.open(f.bytes);
    const rt = P.save(st);
    const same = Buffer.compare(Buffer.from(rt), Buffer.from(f.bytes)) === 0;
    if (same) t.roundtrip++; else (fails[`${pn}/${f.cat}`] ??= `no-edit round trip differs at byte ${firstDiff(rt, f.bytes)} (file ${f.id}, ${f.bytes.length} bytes -> ${rt.length})`);
    if (P.lossy && invalid) { t.edits_skipped_lossy++; continue; } // a lossy decoder cannot map edit positions; round trip already failed
    const bomLen = hasBom ? 1 : 0; // BOM is one char (U+FEFF) in R
    const edits = makeEdits(R, bomLen);
    const shift = hasBom && (P.bom === 'stripped') ? -1 : 0;
    const map = P.norm ? normMap(R) : null;
    const toDoc = (p) => (map ? map[p] : p) + shift;
    // one transaction, several changes (positions refer to the original document)
    st = P.open(f.bytes);
    const tr1 = st.update({ changes: edits.map((e) => ({ from: toDoc(e.from), to: toDoc(e.to), insert: e.ins })) });
    if (verify(R, edits, P.save(tr1.state))) t.edit_one_transaction++; else (fails[`${pn}/${f.cat}/edit`] ??= `edit changed bytes outside it (file ${f.id})`);
    // one transaction per edit, last to first (like typing in several places), then undo everything
    let s2 = P.open(f.bytes);
    for (let i = edits.length - 1; i >= 0; i--) { const e = edits[i]; s2 = s2.update({ changes: { from: toDoc(e.from), to: toDoc(e.to), insert: e.ins }, userEvent: 'input.type' }).state; }
    if (verify(R, edits, P.save(s2))) t.edit_sequential++;
    let guard = 0, cur = s2; for (; guard < 20; guard++) { let ns = null; const ok = undo({ state: cur, dispatch: (tr) => { ns = tr.state; } }); if (!ok) break; cur = ns; }
    if (Buffer.compare(Buffer.from(P.save(cur)), Buffer.from(f.bytes)) === 0) t.undo_restores++;
  }
}
// summarise per pipeline
const summary = {};
for (const [pn, T] of Object.entries(results)) {
  const tot = { files: 0, roundtrip: 0, edit_one_transaction: 0, edit_sequential: 0, undo_restores: 0, edits_skipped_lossy: 0 };
  for (const t of Object.values(T)) for (const k of Object.keys(tot)) tot[k] += t[k];
  const bad = Object.entries(T).filter(([, t]) => t.roundtrip < t.files || (t.edits_skipped_lossy < t.files && (t.edit_one_transaction < t.files - t.edits_skipped_lossy || t.edit_sequential < t.files - t.edits_skipped_lossy))).map(([c]) => c);
  summary[pn] = { ...tot, categories_with_any_failure: bad };
}
// parser effect of CR kept in the line text (lineSeparator = LF only): do Markdown nodes change?
const sig = (text) => { const out = []; markdownLanguage.parser.parse(text).iterate({ enter: (n) => { out.push(n.name); } }); return out.join(','); };
let crlfFiles = 0, treeDiffers = 0; const diffKinds = {};
for (const f of files.filter((x) => ['crlf', 'realistic_crlf_notes'].includes(x.cat))) {
  const raw = Buffer.from(f.bytes).toString('utf8').replace(/^﻿/, ''), lf = raw.replace(/\r\n/g, '\n');
  crlfFiles++;
  const a = sig(raw).split(','), b = sig(lf).split(',');
  if (a.join() !== b.join()) { treeDiffers++; const cnt = (x) => x.reduce((m, k) => ((m[k] = (m[k] || 0) + 1), m), {}); const ca = cnt(a), cb = cnt(b); for (const k of new Set([...Object.keys(ca), ...Object.keys(cb)])) if (ca[k] !== cb[k]) diffKinds[k] = (diffKinds[k] || 0) + 1; }
}
// cost of the layer on one large file (CRLF with a few LF lines, so marks exist)
const perf = {};
for (const kb of [2, 100, 1024]) {
  let t = ''; while (t.length < kb * 1024) t += baseText() + '\n';
  const lines = t.split('\n'); const raw = U(lines.map((l, i) => l + (i === lines.length - 1 ? '' : i % 50 === 7 ? '\n' : '\r\n')).join(''));
  const time = (fn) => { const a = []; for (let i = 0; i < 7; i++) { const x = performance.now(); fn(); a.push(performance.now() - x); } a.sort((x, y) => x - y); return +a[3].toFixed(2); };
  let stN, stL;
  perf[kb + ' KB'] = { bytes: raw.length, naive_open_ms: time(() => { stN = EditorState.create({ doc: raw.toString('utf8') }); }), layer_open_ms: time(() => { stL = createSourceState(new Uint8Array(raw)); }), naive_save_ms: time(() => enc.encode(stN.doc.toString())), layer_save_ms: time(() => saveSource(stL)) };
}
const out = { perf, runtime: { node: process.versions.node, electron: process.versions.electron ?? null }, seed: SEED, files: files.length, categories: names, per_category_count: PER, summary, per_category: results, first_failure_examples: fails, parser_effect_of_kept_CR: { crlf_files: crlfFiles, parse_tree_differs: treeDiffers, node_types_that_differ: diffKinds } };
const file = process.argv[2];
if (file) fs.writeFileSync(file, JSON.stringify(out, null, 1)); else console.log(JSON.stringify({ summary, parser: out.parser_effect_of_kept_CR, perf, fails }, null, 1));
