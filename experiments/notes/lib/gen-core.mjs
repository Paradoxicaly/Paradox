// Deterministic synthetic note generator. No real text: words are built from syllables, plus short
// hand-written word lists for several scripts. Ground truth (links, tags, headings) is recorded by construction.

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ONSET = ['b', 'k', 'd', 'f', 'g', 'h', 'l', 'm', 'n', 'p', 'r', 's', 't', 'v', 'z', 'br', 'tr', 'st', 'pl', 'gr'];
const NUCL = ['a', 'e', 'i', 'o', 'u', 'ai', 'ou'];
const CODA = ['', '', 'n', 'r', 'l', 's', 'x', 'm'];
export const SCRIPTS = {
  zh: ['搜索', '测试', '数据库', '笔记', '知识', '图谱', '编辑器', '标签', '链接', '历史', '索引', '性能', '文件夹', '同步', '版本', '研究', '计划', '日志', '实验', '结果', '内存', '速度', '中文分词', '全文检索'],
  ar: ['مرحبا', 'بالعالم', 'ملاحظة', 'بحث', 'قاعدة', 'بيانات', 'ملف', 'مجلد', 'تجربة', 'نتيجة', 'ذاكرة', 'سرعة', 'كتاب', 'معرفة', 'تحرير', 'رابط'],
  ja: ['ノート', '検索', '設計', 'データベース', '実験', '結果', '速度', 'メモリ', 'ファイル', 'テスト', 'こんにちは', '世界'],
  ru: ['заметка', 'поиск', 'база', 'данных', 'файл', 'папка', 'опыт', 'результат', 'память', 'скорость', 'знание', 'ссылка'],
  el: ['σημείωση', 'αναζήτηση', 'αρχείο', 'φάκελος', 'πείραμα', 'αποτέλεσμα', 'μνήμη', 'ταχύτητα'],
  hi: ['नोट', 'खोज', 'फ़ाइल', 'प्रयोग', 'परिणाम', 'स्मृति', 'गति', 'ज्ञान'],
};
const SCRIPT_MIX = [['zh', 0.14], ['ar', 0.08], ['ja', 0.05], ['ru', 0.05], ['el', 0.03], ['hi', 0.03]];

function makeVocab(r, n) {
  const set = new Set();
  while (set.size < n) {
    const syl = 1 + Math.floor(r() * 3);
    let w = '';
    for (let i = 0; i < syl; i++) w += ONSET[Math.floor(r() * ONSET.length)] + NUCL[Math.floor(r() * NUCL.length)] + (i === syl - 1 ? CODA[Math.floor(r() * CODA.length)] : '');
    if (w.length >= 3) set.add(w);
  }
  const base = [...set];
  const out = [];
  for (const w of base) {
    out.push(w);
    if (r() < 0.25) out.push(w + 'ing');
    if (r() < 0.2) out.push(w + 'ed');
  }
  return out;
}

export function makeGenerator(count, seed = 42) {
  const r = rng(seed);
  const vocab = makeVocab(r, 3500);
  const zipf = () => vocab[Math.floor(Math.pow(r(), 2.4) * vocab.length)];
  const pick = (a) => a[Math.floor(r() * a.length)];
  const cap = (w) => w[0].toUpperCase() + w.slice(1);
  // titles
  const titles = [];
  const used = new Set();
  for (let i = 0; i < count; i++) {
    let t;
    do {
      const nw = 1 + Math.floor(r() * 3);
      t = Array.from({ length: nw }, () => cap(vocab[Math.floor(r() * vocab.length)])).join(' ');
      if (used.has(t.toLowerCase())) t += ' ' + (1 + Math.floor(r() * 99));
    } while (used.has(t.toLowerCase()));
    used.add(t.toLowerCase());
    titles.push(t);
  }
  const slug = (t) => t;
  const paths = titles.map((t, i) => `d${String(Math.floor(i / 100)).padStart(4, '0')}/${slug(t)}.md`);
  const tagPool = Array.from({ length: 300 }, (_, i) => (i % 7 === 0 ? `area/${zipf()}` : zipf()));
  tagPool.push('项目', 'مشروع', 'проект');
  const target = () => Math.min(count - 1, Math.floor(Math.pow(r(), 2) * count)); // preferential attachment

  function note(i) {
    const truth = { links: [], tags: [], headings: [], aliases: [] };
    const title = titles[i];
    const tags = Array.from({ length: 1 + Math.floor(r() * 3) }, () => pick(tagPool));
    const aliases = [`${cap(zipf())} ${cap(zipf())} alias${i}`];
    truth.aliases = aliases;
    let s = `---\nparadox_id: "note-${i}"\ntags: [${[...new Set(tags)].join(', ')}]\naliases: ["${aliases[0]}"]\ncreated: 2026-01-${String(1 + (i % 28)).padStart(2, '0')}\n---\n`;
    for (const t of new Set(tags)) truth.tags.push(t);
    s += `# ${title}\n\n`;
    truth.headings.push(`1:${title}`);
    const sentence = () => {
      const n = 7 + Math.floor(r() * 7);
      let o = [];
      for (let k = 0; k < n; k++) o.push(zipf());
      let t = cap(o.join(' ')) + '.';
      const x = r();
      if (x < 0.1) {
        const j = target();
        const kind = r();
        const tt = titles[j];
        if (kind < 0.7) { t += ` See [[${tt}]].`; truth.links.push(`w:${tt.toLowerCase()}`); }
        else if (kind < 0.85) { t += ` See [[${tt}|${zipf()}]].`; truth.links.push(`w:${tt.toLowerCase()}`); }
        else { t += ` See [[${tt}#${cap(zipf())}]].`; truth.links.push(`w:${tt.toLowerCase()}`); }
      } else if (x < 0.115) {
        const j = target();
        t += ` Also [${zipf()}](../${paths[j].replace(/ /g, '%20')}).`;
        truth.links.push(`m:../${paths[j]}`);
      } else if (x < 0.15) {
        const tg = pick(tagPool);
        t += ` #${tg}`;
        truth.tags.push(tg);
      } else if (x < 0.19) {
        t += ` Mentions ${titles[target()]} in plain text.`; // unlinked mention
      } else if (x < 0.21) {
        t += ` Decoys: \`[[inline-code-link]]\` and \\[\\[escaped-link\\]\\] and C#, issue#5, #123, http://example.test/page#frag.`;
      }
      return t;
    };
    const sections = 2 + Math.floor(r() * 3);
    for (let sct = 0; sct < sections; sct++) {
      const lvl = 2 + Math.floor(r() * 2);
      const h = `${cap(zipf())} ${zipf()}`;
      s += `${'#'.repeat(lvl)} ${h}\n\n`;
      truth.headings.push(`${lvl}:${h}`);
      const paras = 1 + Math.floor(r() * 2);
      for (let p = 0; p < paras; p++) {
        const ns = 3 + Math.floor(r() * 3);
        s += Array.from({ length: ns }, sentence).join(' ') + '\n\n';
      }
      const x = r();
      for (const [sc, pr] of SCRIPT_MIX) {
        if (r() < pr / 1.4) {
          const words = SCRIPTS[sc];
          const sep = sc === 'zh' || sc === 'ja' ? '' : ' ';
          const n = 6 + Math.floor(r() * 10);
          const parts = Array.from({ length: n }, () => pick(words));
          s += parts.join(sep) + (sc === 'zh' || sc === 'ja' ? '。' : '.') + '\n\n';
          if (sc === 'zh' && r() < 0.3) { s += `#项目\n\n`; truth.tags.push('项目'); }
          if (sc === 'ar' && r() < 0.3) { s += `#مشروع\n\n`; truth.tags.push('مشروع'); }
          if (sc === 'ru' && r() < 0.3) { s += `#проект\n\n`; truth.tags.push('проект'); }
        }
      }
      if (x < 0.15) {
        s += `| ${zipf()} | ${zipf()} | count |\n|---|---|---:|\n`;
        for (let k = 0; k < 3; k++) s += `| ${zipf()} | ${zipf()} | ${Math.floor(r() * 1000)} |\n`;
        s += '\n';
      } else if (x < 0.3) {
        s += '```js\n// [[not-a-link]] #not-a-tag\n# not a heading either\nfunction ' + zipf() + '(a) {\n  const x = [[1, 2], [3, 4]]; // nested array\n  return a#b;\n}\n```\n\n';
      } else if (x < 0.4) {
        s += `- ${zipf()} ${zipf()}\n- ${zipf()} ${zipf()}\n  - ${zipf()}\n\n`;
      }
    }
    return { path: paths[i], title, text: s, truth };
  }
  return { count, titles, paths, note, vocab, zipf, pick, r };
}

