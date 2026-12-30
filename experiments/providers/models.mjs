// Which models and effort levels does the signed-in plan offer? No model is called.
import { start } from './codex.mjs'
const server = start()
await server.hello()
const { data } = await server.call('model/list', { includeHidden: false })
for (const m of data) console.log([m.isDefault ? '*' : ' ', m.model, m.displayName, m.supportedReasoningEfforts.map(e => e.reasoningEffort).join('/'), 'default ' + m.defaultReasoningEffort, m.description].join('  '))
await server.stop()
