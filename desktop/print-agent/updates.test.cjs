const {test}=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {verifyManifest,canonical,ROOT,createUpdater}=require('./updates.cjs');
test('signed manifests reject altered hash, unsafe URL, downgrade and wrong key',()=>{
  const {publicKey,privateKey}=crypto.generateKeyPairSync('ed25519');
  const m={version:'1.0.4',url:ROOT+'HMD-Print-Agent-1.0.4.exe',sha256:'a'.repeat(64)};
  m.signature=crypto.sign(null,Buffer.from(canonical(m)),privateKey).toString('base64');
  assert.equal(verifyManifest(m,publicKey),m);
  for(const altered of [{...m,sha256:'b'.repeat(64)},{...m,url:'https://evil.example/agent.exe'},{...m,version:'1.0.0'}])assert.throws(()=>verifyManifest(altered,publicKey));
  assert.throws(()=>verifyManifest(m,crypto.generateKeyPairSync('ed25519').publicKey));
});
test('updates disabled without publisher key and outside packaged Windows',async()=>{
  const mock=()=>{throw Error('must not download');};
  for(const opts of [{publicKey:null,isPackaged:true,platform:'win32'},{publicKey:'key',isPackaged:false,platform:'win32'},{publicKey:'key',isPackaged:true,platform:'linux'}]){
    const u=createUpdater({...opts,fetcher:mock,isIdle:()=>true});assert.equal(await u.check(),false);assert.equal(await u.apply(),false);
  }
});
test('verified installer stages, waits until idle, and refuses changed files',async t=>{
  const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),{EventEmitter}=require('node:events');
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'hmd-update-test-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const {publicKey,privateKey}=crypto.generateKeyPairSync('ed25519');
  const bytes=Buffer.from('test installer'),m={version:'1.0.4',url:ROOT+'HMD-Print-Agent-1.0.4.exe',sha256:crypto.createHash('sha256').update(bytes).digest('hex')};
  m.signature=crypto.sign(null,Buffer.from(canonical(m)),privateKey).toString('base64');
  let idle=false,launched=0,quit=0,maintenance=false;
  const u=createUpdater({publicKey,dir,isIdle:()=>idle,beginUpdate:()=>{maintenance=true;return idle;},cancelUpdate:()=>{maintenance=false;},quit:()=>quit++,isPackaged:true,platform:'win32',
    fetcher:async url=>new Response(url.endsWith('manifest.json')?JSON.stringify(m):bytes),
    launch:(file,args)=>{assert.equal(file,path.join(dir,'HMD-Print-Agent-Update.exe'));assert.deepEqual(args,['/S','--updated','--force-run']);assert.equal(maintenance,true);launched++;const child=new EventEmitter();child.unref=()=>{};queueMicrotask(()=>child.emit('spawn'));return child;}
  });
  assert.equal(await u.check(),true);assert.equal(await u.apply(),false);assert.equal(launched,0);
  idle=true;await fs.writeFile(path.join(dir,'HMD-Print-Agent-Update.exe'),'tampered');await assert.rejects(u.apply(),/modified/);
  assert.equal(launched,0);assert.equal(await u.check(),true);assert.equal(await u.apply(),true);assert.equal(launched,1);assert.equal(quit,1);
});
test('a handed-off update cannot relaunch endlessly on the old version',async t=>{
  const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
  const {VERSION}=require('./service.cjs');
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'hmd-restart-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const {publicKey,privateKey}=crypto.generateKeyPairSync('ed25519');
  const version='1.0.4';
  const m={version,url:ROOT+'HMD-Print-Agent-'+version+'.exe',sha256:'b'.repeat(64)};
  m.signature=crypto.sign(null,Buffer.from(canonical(m)),privateKey).toString('base64');
  await fs.writeFile(path.join(dir,'handoff.json'),JSON.stringify({from:VERSION,to:version}));
  let downloads=0;
  const updater=createUpdater({publicKey,dir,platform:'win32',isPackaged:true,isIdle:()=>true,fetcher:async url=>{
    if(url!==ROOT+'manifest.json')downloads++;
    return new Response(JSON.stringify(m));
  }});
  await assert.rejects(updater.check(),/previous update/);
  assert.equal(await updater.apply(),false);
  assert.equal(downloads,0);
});
