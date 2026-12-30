// The index: one SQLite file (node:sqlite) with an FTS5 table and plain tables for links, tags, headings, aliases.
// Used inside a worker thread (a/index-worker.mjs); also callable inline for the "same work on the main thread" control.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { scan, lezerExtract, splitFrontmatter } from './extract.mjs';

const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu;
const CJK_RUN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー]+/gu;
const seg = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter('zh', { granularity: 'word' }) : null;
export const splitCjk = (s) => s.replace(CJK, ' $& ');
export const segCjk = (s) => s.replace(CJK_RUN, (run) => ' ' + [...seg.segment(run)].map((x) => x.segment).join(' ') + ' ');

export const VARIANTS = {
  // name: [fts tokenize option, prefix option, text preprocessing]
  u61: ["unicode61 remove_diacritics 2", '', 'none'],
  u61_p23: ["unicode61 remove_diacritics 2", ", prefix='2 3'", 'none'],
  u61cjk: ["unicode61 remove_diacritics 2", '', 'cjk'],
  u61cjk_p23: ["unicode61 remove_diacritics 2", ", prefix='2 3'", 'cjk'],
  u61seg: ["unicode61 remove_diacritics 2", '', 'seg'],
  trigram: ["trigram", '', 'none'],
};
const esc = (s) => s.replace(/"/g, '""');

export class Indexer {
  constructor() { this.t = { read: 0, extract: 0, sql: 0, prep: 0 }; }
  init({ file, root, variant, extractor = 'lezer', cacheKiB = 65536, sync = 'NORMAL' }) {
    this.root = root; this.variant = variant; this.extract = extractor === 'scanner' ? scan : lezerExtract; this.extractorName = extractor;
    const [tok, prefix, pre] = VARIANTS[variant];
    this.pre = pre === 'cjk' ? splitCjk : pre === 'seg' ? segCjk : (x) => x;
    this.preKind = pre;
    for (const f of [file, file + '-wal', file + '-shm']) fs.rmSync(f, { force: true });
    this.file = file;
    const db = (this.db = new DatabaseSync(file));
    db.exec(`pragma journal_mode=WAL; pragma synchronous=${sync}; pragma cache_size=-${cacheKiB}; pragma temp_store=memory;`);
    db.exec(`
      create table note(id integer primary key, path text not null unique, title text not null, key text not null, mtime_ms real, size integer);
      create index note_key on note(key);
      create table alias(note integer not null, alias text not null, key text not null);
      create index alias_key on alias(key); create index alias_note on alias(note);
      create table heading(note integer not null, level integer not null, text text not null);
      create index heading_note on heading(note);
      create table link(src integer not null, target_key text not null, kind text not null);
      create index link_target on link(target_key); create index link_src on link(src);
      create table tag(note integer not null, tag text not null);
      create index tag_tag on tag(tag); create index tag_note on tag(note);
      create virtual table fts using fts5(title, aliases, headings, tags, body, tokenize='${tok}'${prefix});
    `);
    this.s = {
      getId: db.prepare('select id from note where path=?'),
      insNote: db.prepare('insert into note(path,title,key,mtime_ms,size) values(?,?,?,?,?) returning id'),
      updNote: db.prepare('update note set title=?, key=?, mtime_ms=?, size=? where id=?'),
      insAlias: db.prepare('insert into alias values(?,?,?)'),
      insHeading: db.prepare('insert into heading values(?,?,?)'),
      insLink: db.prepare('insert into link values(?,?,?)'),
      insTag: db.prepare('insert into tag values(?,?)'),
      insFts: db.prepare('insert into fts(rowid,title,aliases,headings,tags,body) values(?,?,?,?,?,?)'),
      delFts: db.prepare('delete from fts where rowid=?'),
      delA: db.prepare('delete from alias where note=?'), delH: db.prepare('delete from heading where note=?'),
      delL: db.prepare('delete from link where src=?'), delT: db.prepare('delete from tag where note=?'),
      delNote: db.prepare('delete from note where id=?'),
      renNote: db.prepare('update note set path=?, title=?, key=? where id=?'),
      updFtsTitle: db.prepare('update fts set title=? where rowid=?'),
    };
    return { sqlite: db.prepare('select sqlite_version() v').get().v };
  }
  walk() {
    const out = [];
    const rec = (d, rel) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (e.name.startsWith('.')) continue; const r = rel ? rel + '/' + e.name : e.name; if (e.isDirectory()) rec(path.join(d, e.name), r); else if (e.name.endsWith('.md')) out.push(r); } };
    rec(this.root, '');
    return out;
  }
  // index one file; caller owns the transaction
  upsert(rel) {
    const t0 = performance.now();
    const abs = path.join(this.root, rel);
    const st = fs.statSync(abs);
    const text = fs.readFileSync(abs, 'utf8');
    const t1 = performance.now();
    const items = this.extract(text);
    const t2 = performance.now();
    const stem = path.basename(rel, '.md');
    const aliases = [], headings = [], tags = [], links = [];
    for (const x of items) {
      const k = x[0], v = x.slice(2);
      if (k === 'a') aliases.push(v); else if (k === 't') tags.push(v); else if (k === 'w') links.push([v, 'wiki']);
      else if (k === 'm') links.push([path.basename(v, '.md').toLowerCase(), 'md']);
      else if (k === 'h') { const i = v.indexOf(':'); headings.push([+v.slice(0, i), v.slice(i + 1)]); }
    }
    const body = splitFrontmatter(text).body;
    const pb = this.pre(body), pt = this.pre(stem), pa = this.pre(aliases.join('\n')), ph = this.pre(headings.map((h) => h[1]).join('\n')), pg = tags.join(' ');
    const t3 = performance.now();
    const s = this.s;
    const ex = s.getId.get(rel);
    let id;
    if (ex) { id = ex.id; s.delA.run(id); s.delH.run(id); s.delL.run(id); s.delT.run(id); s.delFts.run(id); s.updNote.run(stem, stem.toLowerCase(), st.mtimeMs, st.size, id); }
    else id = s.insNote.get(rel, stem, stem.toLowerCase(), st.mtimeMs, st.size).id;
    for (const a of aliases) s.insAlias.run(id, a, a.toLowerCase());
    for (const [l, t] of headings) s.insHeading.run(id, l, t);
    for (const [k, kind] of links) s.insLink.run(id, k, kind);
    for (const t of new Set(tags)) s.insTag.run(id, t);
    s.insFts.run(id, pt, pa, ph, pg, pb);
    const t4 = performance.now();
    this.t.read += t1 - t0; this.t.extract += t2 - t1; this.t.prep += t3 - t2; this.t.sql += t4 - t3;
    return id;
  }
  remove(rel) {
    const r = this.s.getId.get(rel); if (!r) return false;
    const id = r.id, s = this.s;
    s.delA.run(id); s.delH.run(id); s.delL.run(id); s.delT.run(id); s.delFts.run(id); s.delNote.run(id);
    return true;
  }
  rename(from, to) {
    const r = this.s.getId.get(from); if (!r) return this.upsert(to);
    const stem = path.basename(to, '.md');
    this.s.renNote.run(to, stem, stem.toLowerCase(), r.id);
    this.s.updFtsTitle.run(this.pre(stem), r.id);
  }
  tx(fn) { this.db.exec('begin immediate'); try { const r = fn(); this.db.exec('commit'); return r; } catch (e) { this.db.exec('rollback'); throw e; } }
  build({ batch = 500 } = {}) {
    const t0 = performance.now();
    const files = this.walk();
    const tw = performance.now() - t0;
    for (let i = 0; i < files.length; i += batch) this.tx(() => { for (const f of files.slice(i, i + batch)) this.upsert(f); });
    const tb = performance.now() - t0;
    this.db.exec('pragma wal_checkpoint(TRUNCATE)');
    return { notes: files.length, walk_ms: tw, build_ms: tb, ...this.t };
  }
  apply(changes) {
    const t0 = performance.now();
    this.tx(() => { for (const c of changes) { if (c.op === 'upsert') this.upsert(c.path); else if (c.op === 'delete') this.remove(c.path); else if (c.op === 'rename') this.rename(c.from, c.path); } });
    return { ms: performance.now() - t0 };
  }
  optimize() { const t0 = performance.now(); this.db.exec("insert into fts(fts) values('optimize')"); this.db.exec('pragma wal_checkpoint(TRUNCATE)'); return { ms: performance.now() - t0 }; }
  // build an FTS5 MATCH expression from user text
  matchExpr(q, { column } = {}) {
    const terms = q.trim().split(/\s+/).filter(Boolean);
    const parts = terms.map((t) => {
      if (this.variant === 'trigram') return `"${esc(t)}"`;
      const hasCjk = CJK.test(t); CJK.lastIndex = 0;
      if (this.preKind === 'cjk' && hasCjk) return `"${esc(splitCjk(t).trim().replace(/\s+/g, ' '))}"` + '*';
      if (this.preKind === 'seg' && hasCjk) return `"${esc(segCjk(t).trim().replace(/\s+/g, ' '))}"` + '*';
      return `"${esc(t)}"*`;
    });
    const e = parts.join(' ');
    return column ? `{${column}} : (${e})` : e;
  }
  // ranked search with snippets. mode 'two' = rank first, snippet only for the page; 'naive' = snippet inside the ranked query
  search({ q, limit = 20, mode = 'two', column }) {
    const m = this.matchExpr(q, { column });
    const db = this.db;
    if (mode === 'naive') {
      return db.prepare(`select n.path, n.title, snippet(fts, 4, '[', ']', '…', 12) sn, bm25(fts, 10.0, 6.0, 4.0, 3.0, 1.0) r from fts join note n on n.id = fts.rowid where fts match ? order by r limit ?`).all(m, limit);
    }
    const ids = (this._rank ??= db.prepare(`select rowid, bm25(fts, 10.0, 6.0, 4.0, 3.0, 1.0) r from fts where fts match ? order by r limit ?`)).all(m, limit);
    if (!ids.length) return [];
    const list = ids.map((x) => x.rowid).join(',');
    const sn = db.prepare(`select rowid, snippet(fts, 4, '[', ']', '…', 12) sn from fts where fts match ? and rowid in (${list})`).all(m);
    const snm = new Map(sn.map((x) => [x.rowid, x.sn]));
    const names = new Map(db.prepare(`select id, path, title from note where id in (${list})`).all().map((x) => [x.id, x]));
    return ids.map((x) => ({ ...names.get(x.rowid), sn: snm.get(x.rowid), r: x.r }));
  }
  allIds() { return this.db.prepare('select id, path from note').all(); }
  searchIds({ q }) { return this.db.prepare('select rowid id from fts where fts match ?').all(this.matchExpr(q)).map((x) => x.id); }
  noteKeys(id) { const n = this.db.prepare('select key from note where id=?').get(id); const a = this.db.prepare('select key from alias where note=?').all(id).map((x) => x.key); return [n.key, ...a]; }
  backlinks({ path: rel }) {
    const r = this.s.getId.get(rel); if (!r) return [];
    const keys = this.noteKeys(r.id);
    const ph = keys.map(() => '?').join(',');
    return this.db.prepare(`select distinct n.path, n.title from link l join note n on n.id = l.src where l.target_key in (${ph}) and l.src != ? limit 500`).all(...keys, r.id);
  }
  outgoing({ path: rel }) {
    const r = this.s.getId.get(rel); if (!r) return [];
    return this.db.prepare(`select distinct l.target_key, (select count(*) from note n where n.key=l.target_key) as resolved from link l where l.src=?`).all(r.id);
  }
  byTag({ tag }) {
    return this.db.prepare(`select n.path, n.title from tag t join note n on n.id=t.note where t.tag = ? or (t.tag >= ? and t.tag < ?) limit 500`).all(tag, tag + '/', tag + '0');
  }
  tagList() { return this.db.prepare('select tag, count(*) c from tag group by tag order by c desc limit 100').all(); }
  unlinked({ path: rel }) {
    const r = this.s.getId.get(rel); if (!r) return [];
    const n = this.db.prepare('select title from note where id=?').get(r.id);
    const keys = this.noteKeys(r.id);
    const ph = keys.map(() => '?').join(',');
    const phrase = this.variant === 'trigram' ? `"${esc(n.title)}"` : `"${esc(this.pre(n.title).trim().replace(/\s+/g, ' '))}"`;
    return this.db.prepare(`select n.path, snippet(fts, 4, '[', ']', '…', 10) sn from fts join note n on n.id=fts.rowid where fts match ? and fts.rowid != ? and fts.rowid not in (select src from link where target_key in (${ph})) limit 50`).all(`{body} : ${phrase}`, r.id, ...keys);
  }
  stats() {
    const db = this.db;
    const c = (t) => db.prepare(`select count(*) c from ${t}`).get().c;
    let size = 0; for (const f of [this.file, this.file + '-wal']) if (fs.existsSync(f)) size += fs.statSync(f).size;
    return { notes: c('note'), links: c('link'), tags: c('tag'), headings: c('heading'), aliases: c('alias'), db_bytes: size };
  }
  check() {
    try { this.db.exec("insert into fts(fts, rank) values('integrity-check', 1)"); return 'ok'; } catch (e) { return String(e.message); }
  }
  close() { this.db.close(); }
}
