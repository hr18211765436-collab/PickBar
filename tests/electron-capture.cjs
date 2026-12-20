// Optional host for native-capture.cjs. Electron is not an app dependency.
const {app,BrowserWindow}=require('electron')
const profile=app.commandLine.getSwitchValue('user-data-dir')
if(!profile)throw new Error('Launch from native-capture.cjs with a temporary browser profile')
app.setPath('userData',profile)
let window
app.whenReady().then(()=>{
 window=new BrowserWindow({x:-3000,y:-2000,width:960,height:700,show:false,
  webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,backgroundThrottling:false}})
 window.setMenu(null)
 window.setPosition(-3000,-2000)
 window.showInactive()
 window.loadURL('about:blank')
})
