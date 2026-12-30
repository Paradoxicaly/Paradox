import { DatabaseSync } from 'node:sqlite';
const db = new DatabaseSync(':memory:');
const out = { node: process.versions.node, electron: process.versions.electron ?? null, sqlite: db.prepare('select sqlite_version() v').get().v };
for (const tok of ['unicode61', 'trigram', "unicode61 remove_diacritics 2", "porter unicode61"]) {
  try { db.exec(`create virtual table t_${tok.replace(/\W/g,'_')} using fts5(x, tokenize='${tok}')`); out[tok] = 'ok'; } catch (e) { out[tok] = String(e.message); }
}
db.exec("create virtual table t using fts5(x, tokenize='unicode61')");
db.exec("insert into t values('hello 世界 مرحبا بالعالم'),('中文搜索测试')");
const q = (s) => db.prepare("select count(*) c from t where t match ?").get(s).c;
out.matchHello = q('hel*'); out.matchArabic = q('مرحبا'); out.matchChineseWord = q('中文搜索测试'); out.matchChinesePart = q('搜索');
const opts = db.prepare("select compile_options as name from pragma_compile_options where compile_options like 'ENABLE_FTS%' or compile_options like 'THREADSAFE%'").all().map(r=>r.name);
out.compile = opts; out.stmtColumns = typeof db.prepare('select 1').setReadBigInts;
console.log(JSON.stringify(out));
