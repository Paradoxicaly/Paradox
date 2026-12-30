const {app,BrowserWindow,session,Menu} = require('electron')
const path = require('node:path')
app.setName('Paradox')
function createWindow(){
  const win = new BrowserWindow({
    width:1460,height:926,minWidth:780,minHeight:560,show:false,
    backgroundColor:'#17181A',
    ...(process.platform==='darwin'?{titleBarStyle:'hiddenInset',trafficLightPosition:{x:16,y:16}}:{}),
    webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,webSecurity:true}
  })
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
  win.webContents.on('will-navigate',e=>e.preventDefault())
  win.once('ready-to-show',()=>win.show())
  win.loadFile(path.join(__dirname,'dist','index.html'))
}
app.whenReady().then(()=>{
  const local=session.defaultSession
  local.setPermissionRequestHandler((_web,_permission,callback)=>callback(false))
  local.webRequest.onBeforeRequest(({url},callback)=>callback({cancel:!(/^(file|data|blob):/.test(url))}))
  local.webRequest.onHeadersReceived((details,callback)=>callback({responseHeaders:{
    ...details.responseHeaders,
    'Content-Security-Policy':["default-src 'self'; connect-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; object-src 'none'; base-uri 'none'"]
  }}))
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(process.platform==='darwin'?[{role:'appMenu'}]:[]),
    {role:'editMenu'},{label:'View',submenu:[{role:'reload'},{role:'resetZoom'},{role:'zoomIn'},{role:'zoomOut'},{role:'togglefullscreen'}]},{role:'windowMenu'}
  ]))
  createWindow()
  app.on('activate',()=>{if(!BrowserWindow.getAllWindows().length)createWindow()})
})
app.on('window-all-closed',()=>app.quit())
