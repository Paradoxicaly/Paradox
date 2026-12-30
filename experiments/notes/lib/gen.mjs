import fs from 'node:fs';
import path from 'node:path';
import { makeGenerator, rng, SCRIPTS } from './gen-core.mjs';
export { makeGenerator, rng, SCRIPTS };

const GEN_VERSION = 2;
export function writeFixture(count, dir, seed = 42) {
  const marker = path.join(dir, '.done');
  if (fs.existsSync(marker)) { const m = JSON.parse(fs.readFileSync(marker, 'utf8')); if (m.v === GEN_VERSION) return m; }
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const g = makeGenerator(count, seed);
  let bytes = 0;
  const truths = count <= 2000 ? [] : null;
  for (let i = 0; i < count; i++) {
    const n = g.note(i);
    const p = path.join(dir, n.path);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, n.text);
    bytes += Buffer.byteLength(n.text);
    if (truths) truths.push({ path: n.path, title: n.title, truth: n.truth });
  }
  if (truths) fs.writeFileSync(path.join(dir, '.truth.json'), JSON.stringify(truths));
  const info = { count, bytes, avg: Math.round(bytes / count), seed, v: GEN_VERSION };
  fs.writeFileSync(marker, JSON.stringify(info));
  return info;
}

export const SCRATCH = process.env.NOTES_EXP_SCRATCH || path.join(path.dirname(new URL(import.meta.url).pathname), '..', '.scratch');
export function fixtureDir(n) { return path.join(SCRATCH, 'fixtures', `n${n}`); }
