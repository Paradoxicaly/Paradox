// Bundles the two variants (plain CodeMirror Markdown, and the live extension if its file exists) into scratch/d-build/<name>/
import esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCRATCH } from '../lib/gen.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
export async function build(extPath) {
  const outRoot = path.join(SCRATCH, 'd-build');
  fs.rmSync(outRoot, { recursive: true, force: true });
  // one copy of CodeMirror for both variants: the one next to the extension, so versions match the app
  let cmRoot = path.join(here, '..');
  if (extPath) { let d = path.dirname(path.resolve(extPath)); while (d !== '/' && !fs.existsSync(path.join(d, 'node_modules/@codemirror/state'))) d = path.dirname(d); if (d !== '/') cmRoot = d; }
  const uniq = { name: 'one-copy', setup(b) { b.onResolve({ filter: /^(@codemirror|@lezer|codemirror|style-mod|crelt|w3c-keyname|@marijn)(\/|$)/ }, async (a) => { if (a.pluginData?.skip) return; const r = await b.resolve(a.path, { resolveDir: cmRoot, kind: a.kind, pluginData: { skip: true } }); return r; }); } };
  const common = { bundle: true, format: 'iife', platform: 'browser', target: 'chrome140', sourcemap: false, minify: false, plugins: [uniq], loader: { '.woff2': 'dataurl', '.woff': 'dataurl', '.css': 'css' }, logLevel: 'error', define: { 'process.env.NODE_ENV': '"production"' } };
  const variants = {
    plain: `import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { syntaxHighlighting, defaultHighlightStyle } from '@codemirror/language';
import { setup } from ${JSON.stringify(path.join(here, 'renderer-common.js'))};
setup({ name: 'plain', extensions: () => [markdown({ base: markdownLanguage }), syntaxHighlighting(defaultHighlightStyle)] });`,
  };
  if (extPath) variants.live = `import { liveMarkdown } from ${JSON.stringify(path.resolve(extPath))};
import { setup, liveOptions } from ${JSON.stringify(path.join(here, 'renderer-common.js'))};
${fs.existsSync(path.join(path.dirname(path.resolve(extPath)), '../styles/tokens.css')) ? `import ${JSON.stringify(path.join(path.dirname(path.resolve(extPath)), '../styles/tokens.css'))}; import ${JSON.stringify(path.join(path.dirname(path.resolve(extPath)), '../styles/base.css'))};` : ''}
setup({ name: 'live', extensions: () => liveMarkdown(liveOptions) });`;
  const info = { cmRoot, ext: extPath ? path.resolve(extPath) : null };
  for (const [name, code] of Object.entries(variants)) {
    const dir = path.join(outRoot, name); fs.mkdirSync(dir, { recursive: true });
    await esbuild.build({ ...common, stdin: { contents: code, resolveDir: here, sourcefile: name + '-entry.js', loader: 'js' }, outfile: path.join(dir, 'bundle.js') });
    fs.copyFileSync(path.join(here, 'page.html'), path.join(dir, 'page.html'));
    if (!fs.existsSync(path.join(dir, 'bundle.css'))) fs.writeFileSync(path.join(dir, 'bundle.css'), '');
  }
  info.variants = Object.keys(variants); info.root = outRoot;
  return info;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(await build(process.argv[2]));
