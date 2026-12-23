const {test}=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {verifyManifest,canonical,ROOT,createUpdater}=require('./updates.cjs');
test('signed manifests reject altered hash, unsafe URL, downgrade and wrong key',()=>{
  const {publicKey,privateKey}=crypto.generateKeyPairSync('ed25519');
  const m={version:'1.0.1',url:ROOT+'HMD-Print-Agent-1.0.1.exe',sha256:'a'.repeat(64)};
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
