const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {MM}=require('./service.cjs');
function createBackend({BrowserWindow,nativeImage,workDir=os.tmpdir()}) {
  function window() {
    return new BrowserWindow({show:false,webPreferences:{sandbox:true,nodeIntegration:false,contextIsolation:true,webSecurity:true,javascript:false,partition:'hmd-print-agent-isolated'}});
  }
  async function printers(){
    const win=window();
    try{return (await win.webContents.getPrintersAsync()).map(p=>({name:p.name,status:p.status,displayName:p.displayName,isDefault:p.isDefault}));}
    finally{win.destroy();}
  }
  async function print({format,printer,pages},beforeSend){
    const [w,h]=MM[format];
    for(const png of pages){
      const image=nativeImage.createFromBuffer(Buffer.from(png,'base64'));
      if(image.isEmpty())throw Error('A label PNG could not be decoded.');
    }
    const dir=await fs.mkdtemp(path.join(workDir,'hmd-print-'));
    let win;
    try{
      const html='<!doctype html><meta charset=utf-8><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'"><style>@page{size:'+w+'mm '+h+'mm;margin:0}html,body{margin:0;padding:0}img{display:block;width:'+w+'mm;height:'+h+'mm;break-inside:avoid;break-after:page}img:last-child{break-after:auto}</style>'+pages.map(p=>'<img src="data:image/png;base64,'+p+'">').join('');
      const file=path.join(dir,'labels.html');await fs.writeFile(file,html,{mode:0o600});
      win=window();await win.loadFile(file);
      if(!(await win.webContents.getPrintersAsync()).some(p=>p.name===printer))throw Error('Assigned printer not found.');
      beforeSend();
      await new Promise((resolve,reject)=>{
        const timeout=setTimeout(()=>reject(Error('Printer acknowledgment timed out.')),90000);
        try{win.webContents.print({silent:true,deviceName:printer,printBackground:true,pageSize:{width:Math.round(w*1000),height:Math.round(h*1000)},margins:{marginType:'none'},scaleFactor:100,copies:1,duplexMode:'simplex',color:true},(success,reason)=>{clearTimeout(timeout);success?resolve():reject(Error(reason||'Printer did not acknowledge job.'));});}
        catch(e){clearTimeout(timeout);reject(e);}
      });
    }finally{if(win&&!win.isDestroyed())win.destroy();await fs.rm(dir,{recursive:true,force:true}).catch(()=>{});}
  }
  return {printers,print};
}
module.exports={createBackend};
