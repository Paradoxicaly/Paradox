import {_electron as electron} from 'playwright-core'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
const app=await electron.launch({args:['.', '--user-data-dir='+mkdtempSync(join(tmpdir(),'pd-check-'))]})
try {
const p=await app.firstWindow()
p.on('console',m=>{if(m.type()=='error')console.log(m.text().slice(0,200))})
p.on('pageerror',e=>console.log(e))
await p.waitForSelector('.pd-app',{timeout:5500})
console.log(await p.evaluate(()=>[innerWidth,innerHeight,document.documentElement.dataset]))
for(const i of [1,2,3,4,5,6,7]){
  if(i<=5)await p.keyboard.press('Control+'+i)
  if(i===6){await p.keyboard.press('Control+1');await p.locator('.pd-mode').click();await p.getByLabel('Toggle theme').click()}
  if(i===7)await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(1024,700))
  await p.waitForTimeout(260)
  await p.screenshot({path:'/tmp/paradox-check-'+i+'.png'})
}
console.log(await app.evaluate(({app})=>app.getAppMetrics().map(m=>[m.type,Math.round(m.memory.workingSetSize/1024)])))
}finally{await app.close()}
