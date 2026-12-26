// Accept an owner-signed manifest and a separately trusted public key.
// Work in a new directory so validation failures cannot replace a live feed.
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {verifyManifest}=require('./updates.cjs');

function stage(installer, manifestPath, publicPath, dest, currentVersion) {
  const pem=fs.readFileSync(publicPath,'utf8').trim();
  if(!/^-----BEGIN PUBLIC KEY-----\s+[A-Za-z0-9+/=]+\s+-----END PUBLIC KEY-----$/.test(pem))throw Error('Public PEM only');
  const pub=crypto.createPublicKey(pem);
  if(pub.asymmetricKeyType!=='ed25519')throw Error('Expected Ed25519');
  const {version,url,sha256,signature}=verifyManifest(JSON.parse(fs.readFileSync(manifestPath,'utf8')),pub,currentVersion);
  if(path.basename(installer)!==path.basename(url)||fs.statSync(installer).size>200*1024*1024)throw Error('Unexpected installer');
  const bytes=fs.readFileSync(installer);
  if(bytes.toString('ascii',0,2)!=='MZ'||crypto.createHash('sha256').update(bytes).digest('hex')!==sha256)throw Error('Installer mismatch');
  fs.mkdirSync(dest);
  const dir=path.join(dest,'installer');
  fs.mkdirSync(dir);
  const size=2*1024*1024;
  for(let i=0;i<bytes.length;i+=size)
    fs.writeFileSync(path.join(dir,'part-'+String(i/size).padStart(4,'0')),bytes.subarray(i,i+size));
  fs.writeFileSync(path.join(dest,'publisher-public.pem'),pem+'\n');
  fs.writeFileSync(path.join(dest,'manifest.json'),JSON.stringify({version,url,sha256,signature})+'\n');
  return version;
}
if(require.main===module){
  const args=process.argv.slice(2);
  if(args.length!==5)throw Error('Expected EXE MANIFEST PUBLIC_PEM NEW_FOLDER CURRENT_VERSION');
  console.log('Verified and staged',stage(...args));
}
module.exports={stage};
