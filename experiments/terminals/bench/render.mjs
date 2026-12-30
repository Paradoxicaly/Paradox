// How fast terminals read, draw and answer, and whether they do what programs expect of them.
import { join } from 'node:path';
import '../lib/log.js';
import { headlessTerminal } from '../lib/snapshot.mjs';
import { differences } from './reference.mjs';
import { GEN, launch, newDir, NODE, owner, ROOT, sleep, started } from './app.mjs';

async function open(which, o) {
  const app = await launch({ ...owner(which, newDir('run')), ...o }), own = (await app.t('call', 'owner')).pid;
  if (own) started.add(own);
  app.terminal = async (opts = {}) => { const s = await app.t('start', { file: NODE, args: [GEN], cwd: ROOT, ...opts }); started.add(s.pid); return s.id; };
  app.done = async () => { await app.t('call', 'stopAll'); await app.close(); };
  return app;
}
const WORK = '\x01', BURST = '\x02', FLOOD = '\x05', STOP = '\x06';

/** Megabytes a second for log output that is already in memory. */
export async function parse(runs = 3) {
  const lines = 100000, out = { headless: [], dom: [], webgl: [] }, app = await open('helper');
  for (let r = 0; r < runs; r++) {
    const term = headlessTerminal({ cols: 100, rows: 30, scrollback: 5000 }), chunks = [];
    for (let i = 0; i < lines; i += 1000) chunks.push(logLines(i, 1000));
    const bytes = chunks.reduce((n, c) => n + Buffer.byteLength(c), 0), t0 = performance.now();
    await Promise.all(chunks.map((c) => new Promise((done) => term.write(c, done))));
    out.headless.push(bytes / 1e6 / ((performance.now() - t0) / 1000));
    for (const renderer of ['dom', 'webgl']) { const p = await app.t('parse', renderer, 5000, lines); out[renderer].push(p.bytes / 1e6 / (p.ms / 1000)); }
  }
  await app.done();
  return out;
}

/** Key to echo while other terminals work, frame times, and a burst from program to screen. */
export async function latency(which, renderer = 'webgl', runs = 3, frames = true) {
  const app = await open(which), typed = await app.terminal({ renderer }), others = [], out = { owner: which, renderer, echo: {}, frames: {}, burst: [] };
  for (let i = 0; i < 4; i++) others.push(await app.terminal({ renderer }));
  await sleep(1000);
  const tell = async (ids, key) => { for (const id of ids) await app.t('type', id, key); await sleep(key === STOP ? 1500 : 700); };
  for (let r = 0; r < runs; r++) {
    for (const [name, ids, key] of [['quiet', [], STOP], ['4 streaming', others, WORK], ['1 flooding', others.slice(0, 1), FLOOD]]) {
      await tell(ids, key);
      (out.echo[name] ??= []).push(await app.t('echo', typed, 100)); // [read, painted] in milliseconds
      if (ids.length && frames) (out.frames[name] ??= []).push(await app.t('frames', 5000));
      await tell(ids, STOP);
    }
    out.burst.push(await app.t('burst', [typed]));
    await sleep(500);
  }
  out.errors = app.errors;
  await app.done();
  return out;
}

/** More WebGL terminals than Chromium allows contexts. */
export async function contexts(count = 20, limit = null) {
  const app = await open('helper', limit ? { switches: [['max-active-webgl-contexts', String(limit)]] } : {});
  await app.page(`(async () => {
    window.gone = {};
    for (let i = 1; i <= ${count}; i++) {
      const v = t.view(-i, { renderer: 'webgl', scrollback: 1000 });
      for (const c of v.el.querySelectorAll('canvas')) c.addEventListener('webglcontextlost', () => { gone[i] ??= performance.now(); }, true);
      await new Promise((r) => v.term.write('terminal ' + i + ' is still here', r));
      await t.painted(v);
    }
  })()`);
  // Show only the last terminal that lost its context. What does a person see, now and after more output?
  const top = await app.page(`(async () => { const i = Math.max(0, ...Object.keys(gone).map(Number)); for (const v of t.views.values()) v.el.hidden = !!i && v.id !== -i; await sleep(60); return i; })()`);
  const light = { atOnce: await app.call('bright') };
  if (top) await app.page(`new Promise((r) => t.views.get(-${top}).term.write('\\r\\n' + 'more text '.repeat(9), r)).then(() => sleep(400))`);
  light.afterMoreOutput = await app.call('bright');
  if (top) await app.call('capture', join(ROOT, 'results', 'webgl-context-lost.png'));
  await sleep(5000);
  light.afterFallback = await app.call('bright');
  const state = (await app.t('state')).views, gone = await app.page('gone');
  const out = { count, limit: limit ?? 'default', shown: top, light, lost: state.filter((v) => v.lost).map((v) => -v.id), stillWebgl: state.filter((v) => v.webgl).length,
    untilNoticedMs: state.filter((v) => v.lost).map((v) => Math.round(v.lost - gone[-v.id])) };
  // After the loss the DOM renderer takes over. Does it show the text?
  out.textAfterFallback = await app.page(`[...t.views.values()].filter((v) => v.lost).every((v) => v.el.querySelector('.xterm-rows')?.textContent.includes('is still here'))`);
  await app.done();
  return out;
}

/** Bringing back a terminal that was disposed. */
export async function restore(runs = 5) {
  const app = await open('helper'), out = {};
  for (const scrollback of [1000, 5000, 10000]) {
    const id = await app.terminal({ scrollback });
    await app.t('burst', [id]);
    out[scrollback] = [];
    for (let r = 0; r < runs; r++) { await app.t('dispose', id); await sleep(300); out[scrollback].push(await app.t('show', id, { scrollback })); await sleep(200); }
    await app.t('dispose', id);
  }
  await app.done();
  return out;
}

/** What programs expect, tried through a real terminal. */
export async function features(renderer = 'webgl') {
  const app = await open('helper'), id = await app.terminal({ renderer, scrollback: 1000 }), out = { renderer };
  const print = async (s) => { // in pieces, because a terminal hands over at most 1 KB of input at once
    for (let b = Buffer.from(s), i = 0; i < b.length; i += 600) { await app.t('type', id, '\x10' + b.subarray(i, i + 600).toString('base64')); await sleep(30); }
    await sleep(120);
  };
  const v = `t.views.get(${id})`, line = (n) => app.page(`${v}.term.buffer.active.getLine(${v}.term.buffer.active.baseY + ${n}).translateToString(true)`);
  const kind = () => app.page(`${v}.term.buffer.active.type`), cursorX = () => app.page(`${v}.term.buffer.active.cursorX`);

  await print('\x1b[2J\x1b[Hnormal text');
  await print('\x1b[?1049h\x1b[2J\x1b[Hinside');
  const inside = [await kind(), await line(0)];
  await print('\x1b[?1049l');
  out.alternateScreen = inside.join() === 'alternate,inside' && await kind() === 'normal' && await line(0) === 'normal text';

  await print('\x1b[2J\x1b[H\x1b[38;2;12;34;56;48;2;200;100;50mX\x1b[0m');
  out.truecolor = await app.page(`(() => { const c = ${v}.term.buffer.active.getLine(${v}.term.buffer.active.baseY).getCell(0); return c.isFgRGB() && c.getFgColor() === 0x0c2238 && c.isBgRGB() && c.getBgColor() === 0xc86432; })()`);

  out.widths = {};
  for (const [name, text, want] of [['CJK', '漢', 2], ['full width', 'Ａ', 2], ['Hangul', '한', 2], ['emoji', '😀', 2], ['combining mark', 'é', 1], ['box drawing', '─', 1],
    ['emoji with skin tone', '👍🏽', 2], ['joined family emoji', '👨‍👩‍👧', 2], ['flag', '🇩🇪', 2], ['heart with emoji style', '❤️', 2]]) {
    await print('\x1b[2J\x1b[H' + text);
    const got = await cursorX();
    out.widths[name] = got === want ? 'ok' : `${got} cells instead of ${want}`;
  }
  // From here the program prints what it receives.
  await app.t('type', id, '\x14');
  const received = async (act) => { await print('\x1b[2J\x1b[H'); await act(); await sleep(250); return line(0); };
  await print('\x1b[?2004h');
  out.bracketedPaste = await received(() => app.page(`${v}.term.paste('one\\ntwo')`)) === '"\\u001b[200~one\\rtwo\\u001b[201~"';
  await print('\x1b[?2004l');
  await print('\x1b[?1002h\x1b[?1006h');
  out.mouse = (await received(() => app.page(`(() => {
    const el = ${v}.el.querySelector('.xterm-screen'), r = el.getBoundingClientRect(), at = { clientX: r.left + r.width / 100 * 9.5, clientY: r.top + r.height / 30 * 4.5, bubbles: true, button: 0, buttons: 1 };
    ${v}.term.element.dispatchEvent(new MouseEvent('mousedown', at)); document.dispatchEvent(new MouseEvent('mouseup', at)); })()`))).startsWith('"\\u001b[<0;10;5M');
  await print('\x1b[?1002l\x1b[?1006l');
  out.applicationCursorKeys = await (async () => { await print('\x1b[?1h'); const r = await received(() => app.page(`${v}.term.textarea.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', keyCode: 38, bubbles: true }))`)); await print('\x1b[?1l'); return r === '"\\u001bOA"'; })();
  // A program asks where the cursor is. Exactly one side may answer.
  out.answersWithView = (await received(() => print('\x1b[6n'))).match(/\[\d+;\d+R/g)?.length ?? 0;
  out.kittyKeyboard = (await received(() => print('\x1b[?u'))).includes('?') ? 'answers' : 'not supported';
  await app.t('dispose', id);
  await app.t('type', id, '\x10' + Buffer.from('\x1b[2J\x1b[H\x1b[6n').toString('base64'));
  await sleep(300);
  await app.t('show', id, { renderer, scrollback: 1000 });
  out.answersWithoutView = (await line(0)).match(/\[\d+;\d+R/g)?.length ?? 0;
  await app.t('type', id, '\x14');

  // Text wraps again when the size changes, and the invisible copy stays the same as the view. xterm.js leaves out
  // the line that holds the cursor and cuts it off, because it expects the program to print that one again.
  const long = Array.from({ length: 250 }, (_, i) => i % 10).join('') + '漢字かな'.repeat(10);
  await print('\x1b[2J\x1b[H' + long);
  await print('\r\n> ');
  const joined = () => app.page(`(() => { const b = ${v}.term.buffer.active; let s = '', n = 0; for (let y = 0; y < b.length; y++) { const l = b.getLine(y), text = l.translateToString(true); if (n ? !l.isWrapped : !text.startsWith('0123456789')) { if (n) break; continue; } s += text; n++; } return [n, s]; })()`);
  out.reflow = {};
  for (const cols of [60, 130, 37, 100]) {
    await app.t('call', 'resize', { session: id, cols, rows: 30 });
    await sleep(200);
    const [rows, text] = await joined(), seen = (await app.t('dump', id)).dump;
    await app.t('dispose', id); await app.t('show', id, { renderer, scrollback: 1000, cols });
    out.reflow[`to ${cols}`] = { rows, textKept: text === long, copySame: differences(seen, (await app.t('dump', id)).dump, 30).parts.length === 0 };
  }
  // A link survives leaving and coming back.
  await print('\x1b[2J\x1b[H\x1b]8;;https://example.com/a\x1b\\link\x1b]8;;\x1b\\ ');
  await app.t('dispose', id); await app.t('show', id, { renderer, scrollback: 1000 });
  out.linkRestored = await app.page(`(() => { const c = ${v}.term.buffer.active.getLine(${v}.term.buffer.active.baseY).getCell(0); return ${v}.term._core._oscLinkService.getLinkData(c.extended.urlId)?.uri === 'https://example.com/a'; })()`);

  const ramp = Array.from({ length: 90 }, (_, i) => `\x1b[48;2;${i * 2.8 | 0};${255 - i * 2.8 | 0};140m `).join('') + '\x1b[0m';
  await print('\x1b[2J\x1b[H' + ramp + '\r\n\x1b[1mbold\x1b[0m \x1b[3mitalic\x1b[0m \x1b[4munderline\x1b[0m \x1b[4:3;58;2;255;80;80mcurly\x1b[0m \x1b[7minverse\x1b[0m \x1b[9mstrike\x1b[0m\r\n');
  await print('漢字 かな 한국어 ＡＢＣ 😀 🚀 ✅ 👍🏽 👨‍👩‍👧 🇩🇪 ❤️ é\r\n┌──────┬──────┐\r\n│ left │ right│\r\n└──────┴──────┘\r\n');
  await app.call('capture', join(ROOT, 'results', `features-${renderer}.png`));
  await app.done();
  return out;
}
