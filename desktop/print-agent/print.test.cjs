const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {createBackend}=require('./print.cjs');
test('silent native printing passes exact driver name and physical dimensions',async()=>{
  let opts,html,windowOptions,started=false,destroyed=0;
  class W {
    constructor(o){windowOptions=o;this.webContents={getPrintersAsync:async()=>[{name:'Zebra',status:0}],print:(o,cb)=>{assert.ok(started);opts=o;cb(true);}};}
    async loadFile(file){html=await fs.readFile(file,'utf8');}
    destroy(){destroyed++;}
    isDestroyed(){return false;}
  }
  const backend=createBackend({BrowserWindow:W,nativeImage:{createFromBuffer:()=>({isEmpty:()=>false})}});
  for(const [format,width,height] of [['A4',210000,297000],['A5',148000,210000],['sticker',76200,50038]]){
    started=false;await backend.print({format,printer:'Zebra',pages:['AA==','AA==']},()=>started=true);
    assert.deepEqual(opts.pageSize,{width,height});assert.equal(opts.deviceName,'Zebra');assert.equal(opts.silent,true);assert.equal(opts.scaleFactor,100);
  }
  assert.equal(windowOptions.webPreferences.sandbox,true);assert.equal(windowOptions.webPreferences.javascript,false);assert.match(html,/break-after:page/);assert.equal(destroyed,3);
});
