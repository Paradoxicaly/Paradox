import { parentPort } from 'node:worker_threads';
import { Indexer } from '../lib/indexer.mjs';
const ix = new Indexer();
parentPort.on('message', ({ id, cmd, args }) => {
  try { parentPort.postMessage({ id, res: ix[cmd](args) }); }
  catch (e) { parentPort.postMessage({ id, err: String(e.stack || e) }); }
});
