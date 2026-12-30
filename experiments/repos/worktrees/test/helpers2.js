'use strict';
const fs = require('node:fs'), path = require('node:path');
const RES = path.join(__dirname, '..', 'results');
// Test evidence rows; merged into results/situations.json after the run (one file per process).
function rec(row) { fs.mkdirSync(RES, { recursive: true }); fs.appendFileSync(path.join(RES, 'situations.ndjson'), JSON.stringify(row) + '\n'); }
module.exports = { rec };
