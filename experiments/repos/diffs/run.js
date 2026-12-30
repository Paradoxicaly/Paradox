'use strict';
// npm run measure  ->  results/diffs.json (+ results/runs/*.json, results/screens/*.png). Env: REPS (default 3), SIZES (default 5000,25000,100000), SKIP_GIT=1, SKIP_ELECTRON=1.
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { spawnSync } = require('node:child_process');
const { SCRATCH, stats } = require('./common.js');
const REPS = +process.env.REPS || 3; const RES = path.join(__dirname, 'results'); fs.mkdirSync(path.join(RES, 'runs'), { recursive: true });
const get = (o, p) => p.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
(async () => {
  const prev = process.env.SKIP_ELECTRON && fs.existsSync(path.join(RES, 'diffs.json')) ? JSON.parse(fs.readFileSync(path.join(RES, 'diffs.json'), 'utf8')) : {};
  const out = { ...prev, when: new Date().toISOString(), reps: REPS, host: { model: os.cpus()[0].model, cpus: os.cpus().length, memGB: Math.round(os.totalmem() / 2 ** 30), os: os.release() }, versions: {} };
  for (const p of ['electron', '@pierre/diffs', '@codemirror/merge', '@codemirror/view', '@codemirror/state', '@codemirror/search', 'codemirror']) { const j = require(`./node_modules/${p}/package.json`); out.versions[p] = { version: j.version, license: j.license }; }
  const bin = path.join(__dirname, 'node_modules/electron/dist/Electron.app');
  if (!fs.existsSync(bin)) spawnSync(process.execPath, [path.join(__dirname, 'node_modules/electron/install.js')], { stdio: 'inherit' });
  await require('./build.js')();
  // bundle sizes, minified
  { const esbuild = require('esbuild'); out.bundleKB = {}; for (const [k, f] of [['cm', 'app/cm.js'], ['pierre', 'app/pierre.js']]) { const r = await esbuild.build({ entryPoints: [f], bundle: true, minify: true, write: false, format: 'iife', platform: 'browser', target: 'chrome140', define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'silent' }); out.bundleKB[k] = { minified: Math.round(r.outputFiles[0].contents.length / 1024), gzip: Math.round(require('node:zlib').gzipSync(r.outputFiles[0].contents).length / 1024) }; } }
  if (!process.env.SKIP_ELECTRON) {
    const { buildDiffFixture } = require('./fixtures.js'); const runOne = require('./run-one.js');
    const fx = path.join(SCRATCH, 'diffs-fixture'); console.log('building diff fixture'); out.fixture = buildDiffFixture(fx);
    const runs = { cm: [], pierre: [] };
    for (let i = 0; i < REPS; i++) for (const engine of (i % 2 ? ['pierre', 'cm'] : ['cm', 'pierre'])) {
      console.log(`electron ${engine} run ${i + 1}/${REPS}`); const of = path.join(RES, 'runs', `${engine}-${i}.json`);
      const r = await runOne(engine, out.fixture.dataFile, of, 300000); runs[engine].push({ timedOut: r.timedOut, code: r.code, result: r.result, stderrTail: r.result && r.result.finished ? undefined : r.stderrTail });
    }
    out.runs = runs; out.summary = {};
    const metrics = ['firstPaintMs', 'highlightedMs', 'listUsableMs', 'jumpToLastMs', 'sidebarListMs', 'scroll.seconds', 'scroll.frameMs.median', 'scroll.frameMs.p95', 'scroll.frameMs.max', 'scroll.over33ms', 'scroll.over100ms', 'scroll.blankSampleRatio',
      'memBaseline.footprintMB', 'memFirstViewport.footprintMB', 'memAfterScroll.footprintMB', 'memFinal.footprintMB', 'memFirstViewport.footprintRendererMB', 'memAfterScroll.footprintRendererMB', 'memFinal.footprintRendererMB', 'memBaseline.jsHeapUsedMB', 'memFirstViewport.jsHeapUsedMB', 'memAfterScroll.jsHeapUsedMB', 'memFinal.jsHeapUsedMB',
      'jumps.big10k.ms', 'jumps.oneline1mb.ms', 'jumps.rename.ms', 'keystroke.ordinary file (~200 lines).median', 'keystroke.10,000-line file.median', 'keystroke.1 MB single line.median'];
    // keys contain dots/spaces: resolve manually
    const pick = (r, m) => { if (m.startsWith('keystroke.')) { const rest = m.slice(10); const k = rest.slice(0, rest.lastIndexOf('.')); return r.keystroke && r.keystroke[k] && r.keystroke[k].median; } return get(r, m); };
    for (const e of Object.keys(runs)) { out.summary[e] = {}; for (const m of metrics) { const v = runs[e].map((r) => r.result && r.result.finished ? pick(r.result, m) : null).filter((x) => typeof x === 'number'); out.summary[e][m] = v.length ? { median: stats(v).median, p95: stats(v).p95, n: v.length, raw: v } : null; } }
    out.summary.initBreakdownPierre = runs.pierre.map((r) => r.result && r.result.initInfo);
    out.features = { cm: runs.cm[0].result && runs.cm[0].result.features, pierre: runs.pierre[0].result && runs.pierre[0].result.features };
    fs.rmSync(fx, { recursive: true, force: true });
  }
  if (!process.env.SKIP_GIT) { console.log('git side'); out.git = require('./git-side.js').main((process.env.SIZES || '5000,25000,100000').split(',').map(Number), REPS); }
  fs.writeFileSync(path.join(RES, 'diffs.json'), JSON.stringify(out, null, 1)); console.log('wrote results/diffs.json');
})().catch((e) => { console.error(e); process.exit(1); });
