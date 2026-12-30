// Two ways to pull links, tags, headings and aliases out of a note.
//  scan(text)        a small line scanner, no dependencies
//  lezerExtract(text) @lezer/markdown (GFM + wiki link + tag inline extensions), then a tree walk
// Both return the same normalised strings:
//   w:<target lowercase>  wiki link     m:<path>  local Markdown link     t:<tag>  h:<level>:<text>  a:<alias>
import { parser as baseParser, GFM } from '@lezer/markdown';

// ---------- shared: frontmatter ----------
export function splitFrontmatter(text) {
  let s = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  const m = /^---[ \t]*\r?\n/.exec(text.slice(s, s + 8));
  if (!m) return { fm: null, body: text, offset: 0 };
  const start = s + m[0].length;
  const re = /\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/g;
  re.lastIndex = Math.max(0, start - 1);
  const e = re.exec(text);
  if (!e) return { fm: null, body: text, offset: 0 };
  const fm = text.slice(start, e.index);
  const end = e.index + e[0].length;
  return { fm, body: text.slice(end), offset: end };
}

const unq = (x) => x.trim().replace(/^["']|["']$/g, '');
export function parseFmLists(fm) {
  const out = { tags: [], aliases: [] };
  if (!fm) return out;
  const lines = fm.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const m = /^(tags|tag|aliases|alias):[ \t]*(.*)$/.exec(lines[i]);
    if (!m) continue;
    const key = m[1].startsWith('tag') ? 'tags' : 'aliases';
    let v = m[2].trim();
    if (v.startsWith('[')) v.replace(/^\[|\]\s*$/g, '').split(',').map(unq).filter(Boolean).forEach((x) => out[key].push(x));
    else if (v) v.split(key === 'tags' ? /[ ,]+/ : /,/).map(unq).filter(Boolean).forEach((x) => out[key].push(x));
    else while (i + 1 < lines.length && /^\s*-\s+/.test(lines[i + 1])) out[key].push(unq(lines[++i].replace(/^\s*-\s+/, '')));
  }
  out.tags = out.tags.map((t) => t.replace(/^#/, ''));
  return out;
}

const TAG_CHAR = /[\p{L}\p{N}_\-\/]/u;
function tagAt(s, i) {
  // s[i] === '#', previous char already checked. Returns tag text or null.
  let j = i + 1;
  while (j < s.length && TAG_CHAR.test(s[j])) j++;
  const t = s.slice(i + 1, j);
  if (!t || /^[\p{N}]+$/u.test(t)) return null;
  return t.replace(/[\-\/]+$/, '') || null;
}
const isSpace = (c) => c === undefined || /\s/.test(c);

export function wikiTarget(inner) {
  let t = inner.split('|')[0];
  t = t.split('#')[0].split('^')[0];
  return t.trim().toLowerCase();
}
function mdTarget(raw) {
  let t = raw.trim();
  if (t.startsWith('<')) t = t.slice(1, t.indexOf('>') > 0 ? t.indexOf('>') : undefined);
  else t = t.replace(/\s+"[^"]*"$/, '');
  if (/^[a-z][a-z0-9+.-]*:/i.test(t) || t.startsWith('#') || t === '') return null; // external, anchor
  try { t = decodeURIComponent(t); } catch {}
  return t.split('#')[0];
}

// ---------- 1. the small scanner ----------
export function scan(text) {
  const { fm, body } = splitFrontmatter(text);
  const out = new Set();
  const fl = parseFmLists(fm);
  fl.tags.forEach((t) => out.add('t:' + t));
  fl.aliases.forEach((a) => out.add('a:' + a));
  let fence = null; // [char, length]
  const lines = body.split(/\r\n|\n|\r/);
  for (const line of lines) {
    const f = /^[ \t]*(`{3,}|~{3,})/.exec(line);
    if (fence) {
      if (f && f[1][0] === fence[0] && f[1].length >= fence[1] && /^[ \t]*[`~]+[ \t]*$/.test(line)) fence = null;
      continue;
    }
    if (f && !(f[1][0] === '`' && line.indexOf('`', f.index + f[0].length) >= 0)) { fence = [f[1][0], f[1].length]; continue; }
    let s = line;
    const h = /^ {0,3}(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/.exec(line) || /^ {0,3}(#{1,6})[ \t]*$/.exec(line);
    if (h) { s = h[2] ?? ''; out.add(`h:${h[1].length}:${s.trim()}`); }
    inline(s, out);
  }
  return out;
}

function inline(s, out) {
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '\\') { i++; continue; }
    if (c === '`') {
      let n = 1;
      while (s[i + n] === '`') n++;
      const close = s.indexOf('`'.repeat(n), i + n);
      if (close >= 0) { i = close + n - 1; continue; }
      i += n - 1; continue;
    }
    if (c === '[' && s[i + 1] === '[') {
      const e = s.indexOf(']]', i + 2);
      const inner = e > 0 ? s.slice(i + 2, e) : null;
      if (inner !== null && !/[\[\]]/.test(inner)) { const t = wikiTarget(inner); if (t) out.add('w:' + t); i = e + 1; continue; }
      continue;
    }
    if (c === '[') {
      const m = /^\[([^\]]*)\]\(((?:<[^>]*>|[^)\s]+)(?:\s+"[^"]*")?)\)/.exec(s.slice(i));
      if (m && s[i - 1] !== '!') { const t = mdTarget(m[2]); if (t) out.add('m:' + t); i += m[0].length - 1; continue; }
    }
    if (c === '#' && isSpace(s[i - 1])) {
      const t = tagAt(s, i);
      if (t) { out.add('t:' + t); i += t.length; }
    }
  }
}

// ---------- 2. @lezer/markdown ----------
const WikiLink = {
  defineNodes: [{ name: 'WikiLink' }],
  parseInline: [{
    name: 'WikiLink',
    before: 'Link',
    parse(cx, next, pos) {
      if (next !== 91 || cx.char(pos + 1) !== 91) return -1;
      const t = cx.slice(pos + 2, cx.end);
      const e = t.indexOf(']]');
      if (e < 0) return -1;
      const inner = t.slice(0, e);
      if (/[\[\]\n]/.test(inner)) return -1;
      return cx.addElement(cx.elt('WikiLink', pos, pos + 2 + e + 2));
    },
  }, {
    name: 'WikiEmbed',
    before: 'Image',
    parse(cx, next, pos) {
      if (next !== 33 || cx.char(pos + 1) !== 91 || cx.char(pos + 2) !== 91) return -1;
      const t = cx.slice(pos + 3, cx.end);
      const e = t.indexOf(']]');
      if (e < 0 || /[\[\]\n]/.test(t.slice(0, e))) return -1;
      return cx.addElement(cx.elt('WikiLink', pos + 1, pos + 3 + e + 2));
    },
  }],
};
const Tag = {
  defineNodes: [{ name: 'Tag' }],
  parseInline: [{
    name: 'Tag',
    parse(cx, next, pos) {
      if (next !== 35) return -1;
      if (pos > cx.offset && !/\s/.test(String.fromCharCode(cx.char(pos - 1)))) return -1;
      const t = cx.slice(pos, Math.min(cx.end, pos + 200));
      const tag = tagAt(t, 0);
      if (!tag) return -1;
      return cx.addElement(cx.elt('Tag', pos, pos + 1 + tag.length));
    },
  }],
};
export const lezerParser = baseParser.configure([GFM, WikiLink, Tag]);

export function lezerExtract(text) {
  const { fm, body } = splitFrontmatter(text);
  const out = new Set();
  const fl = parseFmLists(fm);
  fl.tags.forEach((t) => out.add('t:' + t));
  fl.aliases.forEach((a) => out.add('a:' + a));
  const tree = lezerParser.parse(body);
  tree.iterate({
    enter(n) {
      const name = n.name;
      if (name === 'WikiLink') {
        const t = wikiTarget(body.slice(n.from + 2, n.to - 2));
        if (t) out.add('w:' + t);
      } else if (name === 'Tag') {
        out.add('t:' + body.slice(n.from + 1, n.to));
      } else if (name === 'Link') {
        const u = n.node.getChild('URL');
        if (u) { const t = mdTarget(body.slice(u.from, u.to)); if (t) out.add('m:' + t); }
      } else if (name.startsWith('ATXHeading') || name.startsWith('SetextHeading')) {
        const lvl = +name.slice(-1);
        let from = n.from, to = n.to;
        const marks = n.node.getChildren('HeaderMark');
        if (name.startsWith('ATX')) {
          if (marks[0]) from = marks[0].to;
          if (marks.length > 1) to = marks[marks.length - 1].from;
        } else if (marks[0]) to = marks[0].from;
        out.add(`h:${lvl}:${body.slice(from, to).trim()}`);
      }
    },
  });
  return out;
}

export function lezerParseOnly(text) {
  return lezerParser.parse(splitFrontmatter(text).body);
}
