// Turns the raw numbers in results/ into tables.   node bench/report.mjs
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const quantile = (a, q) => { const s = a.filter((x) => x !== undefined && x !== null).toSorted((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * q))]; };
const mid = (a) => quantile(a, .5);
const table = (head, rows) => [`| ${head.join(' | ')} |`, `|${head.map((_, i) => (i ? '---:' : '---')).join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');
const n0 = (x) => (x === undefined ? '–' : String(Math.round(x))), n1 = (x) => (x === undefined ? '–' : x.toFixed(1));

export function report(dir) {
  const read = (name) => (existsSync(join(dir, `${name}.json`)) ? JSON.parse(readFileSync(join(dir, `${name}.json`))) : null), out = [];
  const cost = read('cost'), render = read('render'), persist = read('persist'), snaps = read('snapshots'), any = cost ?? render ?? persist ?? snaps;
  if (!any) return 'No results yet.';
  const m = any.machine;
  out.push(`${m.chip}, ${m.cores} cores, ${m.memoryGB} GB, macOS ${m.macOS}, ${m.display.size.width}×${m.display.size.height} at ${m.display.scale}×, ${Math.round(m.display.hz)} Hz, ${m.power}. Electron ${m.electron}, xterm.js ${m.packages['@xterm/xterm']}, node-pty ${m.packages['node-pty']}. Load average ${[cost, render, persist].filter(Boolean).map((x) => `${n1(x.load.before)}–${n1(x.load.after)}`).join(', ')}.`);

  if (cost) {
    const by = Map.groupBy(cost.runs, (r) => r.name), get = (rs, f) => mid(rs.map((r) => { try { return f(r); } catch { return undefined; } }));
    const row = ([name, rs]) => [name, ...['idle', 'steady', 'after burst'].map((s) => n0(get(rs, (r) => r.memory[s].footprint.total))), n0(get(rs, (r) => r.memory.idle.rss.total)), n0(get(rs, (r) => r.memory['after burst'].rss.total)),
      n1(get(rs, (r) => r.cpu.idle.total)), n1(get(rs, (r) => r.cpu.steady.total))];
    const order = [...by].toSorted((a, b) => a[0].localeCompare(b[0], 'en', { numeric: true }));
    const plain = order.filter(([k]) => /terminals$|window/.test(k)).toSorted((a, b) => (a[0] === 'window only' ? -1 : b[0] === 'window only' ? 1 : 0)), head = ['Terminals', 'idle MB', 'streaming MB', 'after burst MB', 'RSS idle MB', 'RSS after burst MB', 'CPU idle %', 'CPU streaming %'];
    out.push(`### Cost (median of ${mid([...by.values()].map((r) => r.length))}, physical footprint unless marked RSS, CPU in percent of one core)`, table(head, plain.map(row)), table(['Eight terminals, one change', ...head.slice(1)], order.filter(([k]) => /^8/.test(k)).map(row)));
    const groups = ['main', 'gpu', 'page', 'network', 'host', 'owner'];
    out.push('### By process, footprint in MB (idle / streaming / after burst)', table(['', ...groups], order.filter(([k]) => /^(0|1|8|16) terminals$|DOM|Rust|disposed|hidden|area|optimized|in the app/.test(k)).map(([name, rs]) => [name, ...groups.map((g) => ['idle', 'steady', 'after burst'].map((s) => n0(get(rs, (r) => r.memory[s].footprint[g]))).join(' / '))])));
    out.push('### CPU by process while streaming, percent of one core', table(['', ...groups, 'the programs'], order.filter(([k]) => /^(1|4|8|16) terminals$|DOM|Rust|disposed|hidden|in the app$/.test(k)).map(([name, rs]) => [name, ...[...groups, 'generators'].map((g) => n1(get(rs, (r) => r.cpu.steady[g])))])));
    if (!cost.runtimes.failed) out.push('### The detached helper with one terminal', table(['Runs in', 'processes', 'footprint MB', 'RSS MB'], Object.entries(cost.runtimes).map(([k, r]) => [k, mid(r.map((x) => x.processes)), n0(mid(r.map((x) => x.footprint))), n0(mid(r.map((x) => x.rss)))])));
  }
  if (render) {
    const rows = [];
    for (const l of render.latency.filter((x) => !x.failed)) for (const [state, runs] of Object.entries(l.echo)) {
      const read = runs.flat().map((s) => s[0]), painted = runs.flat().map((s) => s[1]);
      rows.push([`${l.owner}, ${l.renderer}, ${state}`, painted.length, n1(quantile(read, .5)), n1(quantile(read, .95)), n1(quantile(painted, .5)), n1(quantile(painted, .95)), n1(Math.max(...painted))]);
    }
    out.push('### Key to echo, milliseconds', table(['', 'samples', 'read p50', 'read p95', 'painted p50', 'painted p95', 'painted max'], rows));
    const frames = render.latency.filter((l) => !l.failed).flatMap((l) => Object.entries(l.frames).map(([k, v]) => [`${l.renderer}, ${k}`, n1(mid(v.map((x) => x.p50))), n1(mid(v.map((x) => x.p95))), n1(Math.max(...v.map((x) => x.max))), v.reduce((n, x) => n + x.late, 0) + ' of ' + v.reduce((n, x) => n + x.n, 0), n0(Math.max(...v.map((x) => x.longest)))]));
    out.push('### Frame intervals, milliseconds', table(['', 'p50', 'p95', 'max', 'late frames', 'longest task'], frames));
    out.push('### Speed', table(['', 'median', 'all'], [
      ...Object.entries(render.parse).map(([k, v]) => [`read log output, ${k}, MB/s`, n0(mid(v)), v.map(n0).join(', ')]),
      ...render.latency.filter((l) => !l.failed).map((l) => [`100,000 lines, program to painted, ${l.owner}, ${l.renderer}, ms`, n0(mid(l.burst.map((b) => b.painted))), l.burst.map((b) => n0(b.painted)).join(', ')]),
      ...Object.entries(render.restore).map(([k, v]) => [`bring back a disposed terminal with ${k} lines, ms`, n0(mid(v.map((x) => x.painted))), v.map((x) => n0(x.painted)).join(', ')]),
    ]));
    out.push('### WebGL contexts', ...render.contexts.map((c) => `- Limit ${c.limit}: of ${c.count} terminals, ${c.lost.length} lost their context (${c.lost.join(', ') || 'none'}), noticed after ${c.untilNoticedMs[0] ?? '–'} ms. Light pixels at once ${c.light?.atOnce}, after more output ${c.light?.afterMoreOutput}, after the fallback ${c.light?.afterFallback}. Text back: ${c.textAfterFallback}.`));
    out.push('### Features', '```json', ...render.features.map((f) => JSON.stringify(f)), '```');
  }
  if (snaps) {
    const line = (s) => [s.how === 'ours' ? 'our snapshot' : "xterm's SerializeAddon", `${s.identical} of ${s.compared}`, n1(s.ms.p50), n1(s.ms.p95), n0(s.kilobytes.p50)];
    out.push('### Snapshots cut at random bytes', table(['', 'identical', 'ms p50', 'ms p95', 'KB p50'], [line(snaps.ours), line(snaps.addon)]),
      `Characters lost when a chunk of bytes ends inside them: ${snaps.splitCharacters.lostAsBytes || 'none'} of ${snaps.splitCharacters.tried}. As text: ${snaps.splitCharacters.lostAsText || 'none'}.`);
  }
  if (persist) {
    const ok = persist.kills.filter((k) => !k.failed), sum = (k, f, how) => k.rounds.filter((r) => !how || r.how === how).reduce((n, r) => n + r[f], 0), all = (k, f) => k.rounds.flatMap((r) => r[f]);
    const share = (k, f, how) => `${sum(k, f, how)} of ${sum(k, 'screens', how)}`;
    // How much a program may print while the app is away. Only up to its first wrong screen, because that one stays wrong.
    const away = (k) => {
      const good = [], bad = [];
      for (let s = 0; s < 4; s++) for (const r of [...k.rounds, k.longAbsence]) { if (!r.printedWhileAway) return '–'; (r.same[s] ? good : bad).push(r.printedWhileAway[s] / 1000); if (!r.same[s]) break; }
      return `${n0(Math.max(...good))} / ${bad.length ? n0(Math.min(...bad)) : 'none'}`;
    };
    out.push('### Killing the app', table(['', ...ok.map((k) => k.owner)], [
      ['identical after SIGKILL', ...ok.map((k) => share(k, 'identical', 'SIGKILL'))], ['of these, visible part identical', ...ok.map((k) => share(k, 'visible', 'SIGKILL'))],
      ['identical after an ordinary quit', ...ok.map((k) => share(k, 'identical', 'quit'))], ['identical after a two-second freeze', ...ok.map((k) => `${k.frozen.identical} of ${k.frozen.screens}`)],
      ['identical after 5 MB printed without the app', ...ok.map((k) => `${k.longAbsence.identical} of ${k.longAbsence.screens}`)],
      ['first wrong screen in restart', ...ok.map((k) => { const i = k.rounds.findIndex((r) => r.identical < r.screens); return i < 0 ? 'none' : `${i + 1} of ${k.rounds.length}`; })],
      ['printed while away, KB: most that was exact / least that was not', ...ok.map(away)],
      ['places with wrong bytes', ...ok.map((k) => sum(k, 'wrongBytes'))], ['live MB compared', ...ok.map((k) => n0(sum(k, 'liveBytes') / 1e6))], ['changed process numbers', ...ok.map((k) => k.pidChanged)],
      ['Electron processes left', ...ok.map((k) => k.electronLeft)], ['bytes written = arrived', ...ok.map((k) => `${k.totals.filter((t) => t.written === t.arrived).length} of ${k.totals.length}`)],
      ['restore one terminal, ms p50 / p95', ...ok.map((k) => `${n0(mid(all(k, 'restoreMs')))} / ${n0(quantile(all(k, 'restoreMs'), .95))}`)],
      ['app start until ready, ms p50 / p95', ...ok.map((k) => `${n0(mid(k.rounds.map((r) => r.launchMs)))} / ${n0(quantile(k.rounds.map((r) => r.launchMs), .95))}`)],
      ['until every process of the app is gone, ms, SIGKILL / quit (longest)', ...ok.map((k) => ['SIGKILL', 'quit'].map((h) => n0(Math.max(...k.rounds.filter((r) => r.how === h).map((r) => r.allGoneMs)))).join(' / '))],
    ]));
    for (const k of ok) { const c = {}; for (const r of k.rounds) for (const [kind, parts] of Object.entries(r.differ)) for (const p of parts) c[`${kind} ${p}`] = (c[`${kind} ${p}`] ?? 0) + 1; if (Object.keys(c).length) out.push(`${k.owner}, what differed: ${Object.entries(c).map(([a, b]) => `${a} ${b}`).join(', ')}.`); }
    out.push('### Two copies at once, bare clients', table(['', ...persist.race.map((r) => r.owner)], [['pairs', 'pairs'], ['exactly one connected', 'oneConnected'], ['both connected', 'bothConnected'], ['none connected', 'noneConnected'], ['two owners alive', 'twoOwnersAlive']].map(([l, f]) => [l, ...persist.race.map((r) => r[f] ?? 'failed')])));
    out.push('### Other checks', '```json', ...[...persist.twoCopies, ...persist.replacedBuild, ...persist.stop.flat(), persist.orphans].filter(Boolean).map((x) => JSON.stringify(x)), '```');
  }
  return out.join('\n\n').replace(/```json\n\n/g, '```json\n').replace(/\n\n```/g, '\n```').replace(/\}\n\n\{/g, '}\n{').replace(/\n\n- Limit/g, '\n- Limit');
}
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(report(join(fileURLToPath(new URL('..', import.meta.url)), 'results')));
