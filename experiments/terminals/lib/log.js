// The log lines that the generator prints and the throughput test parses: about 82 bytes and some color each.
globalThis.LOG = ['\x1b[32m✓\x1b[0m Read \x1b[1msrc/app/session.ts\x1b[0m (214 lines)', '\x1b[2m  │ const next = await store.load(id);\x1b[0m',
  '\x1b[38;2;215;119;87m●\x1b[0m Update(\x1b[36mlib/terminal.ts\x1b[0m) and run the tests again', '  \x1b[31m- return cache.get(key);\x1b[0m',
  '  \x1b[32m+ return cache.get(key) ?? load(key);\x1b[0m', '    PASS  tests/session.test.ts (18 tests) 212 ms'];
globalThis.logLines = (from, count) => {
  let s = '';
  for (let n = from; n < from + count; n++) s += `\x1b[90m${String(n).padStart(7, '0')}\x1b[0m ${LOG[n % LOG.length]} ${'compiled module '.repeat(n % 3)}\r\n`;
  return s;
};
