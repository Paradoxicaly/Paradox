'use strict';
// Builds the diff fixture as a real Git repository (old versions committed, new versions in the working tree),
// then asks Git for the file list, numstat and the patch. Writes data.json for the Electron window.
const fs = require('node:fs'), path = require('node:path');
const { git, rng, makeFile, scatter, codeLine } = require('./common.js');
const W = (p, c) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, c); };

function buildDiffFixture(dir, ordinary = 1000) {
  fs.rmSync(dir, { recursive: true, force: true }); const repo = path.join(dir, 'repo'); fs.mkdirSync(repo, { recursive: true });
  git(repo, ['init', '-q', '-b', 'main']); git(repo, ['config', 'gc.auto', '0']);
  const r = rng(42); const files = []; // {path, prevPath?, old, new, binary?}
  for (let i = 0; i < ordinary; i++) {
    const n = 120 + (r() * 220 | 0); const old = makeFile(r, n); const p = `pkg/p${String(i).padStart(4, '0')}-mod.js`;
    let nw = scatter(r, old, 0.05);
    const kind = i % 50 === 7 ? 'A' : i % 50 === 9 ? 'D' : 'M'; // a few added / deleted files
    if (kind === 'A') files.push({ path: p, old: null, new: nw.join('\n') + '\n' });
    else if (kind === 'D') files.push({ path: p, old: old.join('\n') + '\n', new: null });
    else files.push({ path: p, old: old.join('\n') + '\n', new: nw.join('\n') + '\n' });
  }
  // special files, named so that they sort into the middle of the list
  { const old = makeFile(r, 10000); const nw = scatter(r, old, 0.01); files.push({ path: 'pkg/p0500-big10k.js', old: old.join('\n') + '\n', new: nw.join('\n') + '\n', special: 'big10k' }); }
  { let line = ''; let k = 0; while (line.length < 1_000_000) { line += `a${k}=f(${k},"x${k % 97}");`; k++; } const old = line + '\n'; const nw = line.replace('a5000=', 'a5000x=') + '\n'; files.push({ path: 'pkg/p0501-oneline.min.js', old, new: nw, special: 'oneline1mb' }); }
  { const old = makeFile(r, 300); const nw = scatter(r, old, 0.02); files.push({ path: 'pkg/p0502-renamed-old.js', old: old.join('\n') + '\n', newPath: 'pkg/p0502-renamed-new.js', new: nw.join('\n') + '\n', special: 'rename' }); }
  { const b = Buffer.alloc(20000); for (let i = 0; i < b.length; i++) b[i] = r() * 256 | 0; b[0] = 0; const b2 = Buffer.from(b); b2[100] ^= 255; files.push({ path: 'pkg/p0503-logo.png', oldBin: b, newBin: b2, special: 'binary' }); }
  // commit old state
  for (const f of files) { if (f.old != null) W(path.join(repo, f.path), f.old); if (f.oldBin) fs.writeFileSync(path.join(repo, f.path), f.oldBin); }
  git(repo, ['add', '-A']); git(repo, ['commit', '-q', '-m', 'base']);
  // working tree: new state
  for (const f of files) {
    if (f.special === 'rename') { fs.rmSync(path.join(repo, f.path)); W(path.join(repo, f.newPath), f.new); }
    else if (f.new == null && !f.newBin) fs.rmSync(path.join(repo, f.path));
    else if (f.newBin) fs.writeFileSync(path.join(repo, f.path), f.newBin);
    else W(path.join(repo, f.path), f.new);
  }
  git(repo, ['add', '-A', '-N']); // intent-to-add so `git diff` sees new files, like a snapshot index would
  const patch = git(repo, ['diff', '-M', '-U3', '--no-color', '--no-ext-diff', '--no-textconv', 'HEAD']);
  const ns = git(repo, ['diff', '-M', '--numstat', '-z', 'HEAD']).split('\0'); const raw = git(repo, ['diff', '-M', '--raw', '-z', 'HEAD']).split('\0');
  const info = new Map(); // by final path
  for (let i = 0; i < ns.length; i++) { const m = /^(\S+)\t(\S+)\t(.*)$/.exec(ns[i]); if (!m) continue; let p = m[3], prev; if (p === '') { prev = ns[++i]; p = ns[++i]; } info.set(p, { adds: m[1] === '-' ? null : +m[1], dels: m[2] === '-' ? null : +m[2], prev }); }
  const out = []; for (const f of files) {
    const p = f.newPath || f.path; const n = info.get(p) || info.get(f.path); if (!n) throw new Error('no numstat for ' + p);
    out.push({ path: p, prevPath: f.special === 'rename' ? f.path : undefined, status: f.special === 'rename' ? 'R' : f.old == null && !f.oldBin ? 'A' : f.new == null && !f.newBin ? 'D' : 'M', adds: n.adds, dels: n.dels, binary: !!f.oldBin, old: f.old ?? '', new: f.new ?? '', special: f.special });
  }
  out.sort((a, b) => (a.path < b.path ? -1 : 1));
  const dataFile = path.join(dir, 'data.json'); fs.writeFileSync(dataFile, JSON.stringify({ files: out, patch }));
  return { repo, dataFile, files: out.length, patchBytes: patch.length };
}
module.exports = { buildDiffFixture };
if (require.main === module) console.log(buildDiffFixture(process.argv[2] || '/private/tmp/paradox-experiments/exp-repos/diffs-fixture'));
