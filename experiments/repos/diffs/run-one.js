'use strict';
// Runs one engine once in a fresh Electron process. Only ever kills the PID it spawned.
const { spawn } = require('node:child_process'); const fs = require('node:fs'), path = require('node:path');
module.exports = function runOne(engine, dataFile, outFile, timeoutMs = 300000) {
  return new Promise((resolve) => {
    fs.rmSync(outFile, { force: true });
    const bin = path.join(__dirname, 'node_modules/electron/dist', require('fs').readFileSync(path.join(__dirname, 'node_modules/electron/path.txt'), 'utf8'));
    const c = spawn(bin, [path.join(__dirname, 'app/main.js'), '--no-sandbox'].slice(0, 1), { env: { ...process.env, DIFF_ENGINE: engine, DIFF_DATA: dataFile, DIFF_OUT: outFile, ELECTRON_ENABLE_LOGGING: '0' }, stdio: ['ignore', 'ignore', 'pipe'] });
    let err = ''; c.stderr.on('data', (d) => { err += d; if (err.length > 20000) err = err.slice(-20000); });
    let timedOut = false; const timer = setTimeout(() => { timedOut = true; try { process.kill(c.pid, 'SIGKILL'); } catch {} }, timeoutMs);
    c.on('exit', (code) => { clearTimeout(timer); let r = null; try { r = JSON.parse(fs.readFileSync(outFile, 'utf8')); } catch {} resolve({ engine, code, timedOut, pid: c.pid, result: r, stderrTail: err.split('\n').filter((l) => !/CoreText|IMKCFRunLoop|ERROR:/.test(l)).slice(-5).join('\n') }); });
  });
};
if (require.main === module) { const [, , engine, data, out] = process.argv; module.exports(engine, data, out || '/private/tmp/paradox-experiments/one.json', +process.env.TIMEOUT || 240000).then((r) => { console.log(JSON.stringify({ ...r, result: undefined })); console.log(JSON.stringify(r.result, (k, v) => (k === 'raw' || k === 'procs' ? undefined : v), 1)); }); }
