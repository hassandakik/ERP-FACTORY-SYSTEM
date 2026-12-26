const crypto=require('node:crypto');
const fs=require('node:fs/promises');
const path=require('node:path');
const {spawn}=require('node:child_process');
const {VERSION}=require('./service.cjs');
const ROOT='https://hmd-print-agent-updates.onrender.com/';
const semver=/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const newer=(a,b)=>{if(!semver.test(a)||!semver.test(b)||![...a.split('.'),...b.split('.')].every(n=>Number.isSafeInteger(Number(n))))return false;const aa=a.split('.').map(Number),bb=b.split('.').map(Number);for(let i=0;i<3;i++)if(aa[i]!==bb[i])return aa[i]>bb[i];return false;};
const canonical=m=>[m.version,m.url,m.sha256].join('\n')+'\n';
function verifyManifest(m,key,version=VERSION){
  if(!m||typeof m.version!=='string'||!newer(m.version,version)||m.url!==ROOT+'HMD-Print-Agent-'+m.version+'.exe'||typeof m.sha256!=='string'||!/^[a-f0-9]{64}$/.test(m.sha256)||typeof m.signature!=='string')throw Error('Invalid update manifest.');
  if(!crypto.verify(null,Buffer.from(canonical(m)),key,Buffer.from(m.signature,'base64')))throw Error('Invalid update signature.');
  return m;
}
async function boundedDownload(url,max,fetcher=fetch){
  const r=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(120000)});
  if(!r.ok||Number(r.headers.get('content-length'))>max||!r.body)throw Error('Update download rejected.');
  let size=0;const chunks=[];
  for await(const c of r.body){size+=c.length;if(size>max)throw Error('Update exceeds size limit.');chunks.push(Buffer.from(c));}
  return Buffer.concat(chunks);
}
// One fixed name: nothing downloaded may influence which file is launched.
const STAGED_INSTALLER='HMD-Print-Agent-Update.exe';
const sha256=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
async function refuseRepeatedHandoff(dir,m){
  let last;
  try { last=JSON.parse(await fs.readFile(path.join(dir,'handoff.json'),'utf8')); }
  catch(e) { if(e.code!=='ENOENT')throw e; }
  if(last && last.to===m.version && last.from===VERSION)
    throw Error('The previous update did not finish. Check Windows installation before retrying manually.');
}
async function alreadyStaged(dir,staged,m){
  if(!staged || staged.sha256!==m.sha256 || staged.version!==m.version)return false;
  const previous=await fs.readFile(path.join(dir,STAGED_INSTALLER)).catch(()=>null);
  return !!previous && sha256(previous)===m.sha256;
}
async function storeInstaller(dir,m,bytes){
  if(sha256(bytes)!==m.sha256)throw Error('Update content hash mismatch.');
  await fs.mkdir(dir,{recursive:true});
  const file=path.join(dir,STAGED_INSTALLER);
  const temp=file+'.'+crypto.randomUUID()+'.tmp';
  try {
    await fs.writeFile(temp,bytes,{mode:0o600,flag:'wx'});
    await fs.rename(temp,file);
  } finally { await fs.rm(temp,{force:true}); }
}
function createUpdater({publicKey,dir,isIdle,beginUpdate=()=>isIdle(),cancelUpdate=()=>{},quit,isPackaged,platform=process.platform,fetcher=fetch,launch=spawn}){
  let checking=false,applying=false,staged=null;
  async function check(){
    if(!publicKey||!isPackaged||platform!=='win32'||checking||applying)return false;
    checking=true;
    try{
      const manifest=JSON.parse((await boundedDownload(ROOT+'manifest.json',16000,fetcher)).toString());
      if(typeof manifest?.version==='string'&&semver.test(manifest.version)&&!newer(manifest.version,VERSION)){
        verifyManifest(manifest,publicKey,'0.0.0');
        staged=null;
        return false;
      }
      const m=verifyManifest(manifest,publicKey);
      await refuseRepeatedHandoff(dir,m);
      if(await alreadyStaged(dir,staged,m))return true;
      await storeInstaller(dir,m,await boundedDownload(m.url,200*1024*1024,fetcher));
      staged=m;
      return true;
    }finally{checking=false;}
  }
  async function apply(){
    if(!staged||checking||applying||!isIdle())return false;
    applying=true;
    try {
    const m=verifyManifest(staged,publicKey);
    const file=path.join(dir,STAGED_INSTALLER);
    const bytes=await fs.readFile(file);
    if(sha256(bytes)!==m.sha256)throw Error('Staged update was modified.');
    const receipt=path.join(dir,'handoff.json');
    if(!beginUpdate())return false;
    try {
    await fs.writeFile(receipt,JSON.stringify({from:VERSION,to:m.version,at:new Date().toISOString()}),{mode:0o600});
    const child=launch(file,['/S','--updated','--force-run'],{detached:true,stdio:'ignore',windowsHide:true});
    await new Promise((resolve,reject)=>{child.once('spawn',resolve);child.once('error',reject);});
    child.unref();staged=null;quit();return true;
    } catch(e) { cancelUpdate(); await fs.rm(receipt,{force:true}); throw e; }
    } finally { applying=false; }
  }
  return {check,apply};
}
module.exports={createUpdater,verifyManifest,canonical,ROOT,newer};
