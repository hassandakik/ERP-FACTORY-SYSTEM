const {app,Tray,Menu,shell,nativeImage,BrowserWindow,dialog}=require('electron');
const path=require('node:path');
const fs=require('node:fs');
const {createService,VERSION}=require('./service.cjs');
const {createBackend}=require('./print.cjs');
const {createUpdater}=require('./updates.cjs');
app.setName('HMD Print Agent');
const userData=path.join(app.getPath('appData'),'HMD Print Agent');
fs.mkdirSync(userData,{recursive:true});
app.setPath('userData',userData);
app.setAppUserModelId('com.hmdinternationalgroup.printagent');
const setup=()=>shell.openExternal('http://127.0.0.1:17843/setup');
let tray,service,updater,updateTimer,applyTimer,quitting=false;
const locked=app.requestSingleInstanceLock();
if(!locked)app.quit();
else {
  app.on('second-instance',()=>setup().catch(()=>{}));
  app.on('window-all-closed',()=>{});
  app.on('before-quit',event=>{if(!quitting&&service&&!service.isIdle()){event.preventDefault();dialog.showMessageBox({type:'info',message:'Printing is in progress. Please wait before quitting.'});}else{clearInterval(updateTimer);clearInterval(applyTimer);}});
  app.whenReady().then(async()=>{
    const dir=app.getPath('userData');fs.mkdirSync(dir,{recursive:true});
    const workDir=path.join(dir,'print-temp');
    // Single-instance lock: stale images from an interrupted render can be purged.
    fs.rmSync(workDir,{recursive:true,force:true});fs.mkdirSync(workDir,{recursive:true});
    service=createService({file:path.join(dir,'state.json'),backend:createBackend({BrowserWindow,nativeImage,workDir}),dev:!app.isPackaged&&process.argv.includes('--dev')});
    await service.listen();
    const pref=path.join(dir,'startup-initialized');
    const first=!fs.existsSync(pref);
    if(first){if(app.isPackaged&&process.platform==='win32')app.setLoginItemSettings({openAtLogin:true,path:process.execPath,args:['--background']});fs.writeFileSync(pref,'1');}
    let publicKey;try{publicKey=fs.readFileSync(path.join(__dirname,'publisher-public.pem'),'utf8');}catch{}
    updater=createUpdater({publicKey,dir:path.join(dir,'updates'),isIdle:service.isIdle,beginUpdate:service.beginUpdate,cancelUpdate:service.cancelUpdate,isPackaged:app.isPackaged,quit:()=>{quitting=true;app.quit();}});
    const check=()=>updater.check().catch(e=>console.warn('HMD update check:',e.message));
    updateTimer=setInterval(check,6*3600000);applyTimer=setInterval(()=>updater.apply().catch(e=>console.warn('HMD update apply:',e.message)),60000);
    check();
    const icon=nativeImage.createFromBuffer(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAR0lEQVR4nO3VywkAIAwE0bRiXfZpe1qBgXzQBGZgr+HdIkKVmmPtFwNgBngDAABACJAdAAAAAAAI/QIPSLsFoCcgc1cA/egA4OFaFw0/KYcAAAAASUVORK5CYII=','base64'));
    tray=new Tray(icon);tray.setToolTip('HMD Print Agent '+VERSION);
    const menu=()=>tray.setContextMenu(Menu.buildFromTemplate([
      {label:'HMD Print Agent '+VERSION,enabled:false},
      {label:'Pair / manage browsers',click:()=>setup().catch(()=>{})},
      {label:'Start with Windows',type:'checkbox',enabled:app.isPackaged&&process.platform==='win32',checked:process.platform==='win32'&&app.getLoginItemSettings({path:process.execPath,args:['--background']}).openAtLogin,click:item=>{app.setLoginItemSettings({openAtLogin:item.checked,path:process.execPath,args:['--background']});menu();}},
      {label:'Check for updates',enabled:!!publicKey,click:async()=>{try{const pending=await updater.check();dialog.showMessageBox({message:pending?'Verified update downloaded; it will install when printing is idle.':'No update available.'});}catch(e){dialog.showMessageBox({message:e.message});}}},
      {type:'separator'},{label:'Quit',click:()=>app.quit()}
    ]));
    menu();tray.on('double-click',()=>setup().catch(()=>{}));
    if(first&&!process.argv.includes('--background'))await setup();
  }).catch(e=>{dialog.showErrorBox('HMD Print Agent',e.message);quitting=true;app.quit();});
}
