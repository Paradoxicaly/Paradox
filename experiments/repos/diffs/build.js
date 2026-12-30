'use strict';
const esbuild = require('esbuild'); const path = require('node:path');
module.exports = async function build() {
  await esbuild.build({ entryPoints: { cm: 'app/cm.js', pierre: 'app/pierre.js' }, outdir: 'dist', bundle: true, format: 'iife', platform: 'browser', target: 'chrome140', sourcemap: false, minify: false, logLevel: 'warning', loader: { '.css': 'text' }, define: { 'process.env.NODE_ENV': '"production"' }, external: [] });
};
if (require.main === module) module.exports();
