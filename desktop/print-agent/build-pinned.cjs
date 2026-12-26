const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const {VERSION} = require('./service.cjs');

async function buildPinned(publicFile) {
  if (!publicFile) throw Error('Expected HMD-PUBLIC.pem');
  process.env.HMD_PUBLIC_KEY = path.resolve(publicFile);
  process.env.HMD_RELEASE = '1';
  process.chdir(path.join(__dirname,'..'));
  const config = require('./electron-builder.config.cjs');
  const {build, Platform, Arch} = require('electron-builder');
  const files = await build({targets:Platform.WINDOWS.createTarget('nsis',Arch.x64),config,publish:'never'});
  const installer = path.resolve(config.directories.output,config.win.artifactName);
  if (!files.includes(installer)) throw Error('Installer missing');
  const bytes=fs.readFileSync(installer);
  if (bytes.length>200*1024*1024 || bytes.toString('ascii',0,2)!=='MZ') throw Error('Invalid installer');
  const fingerprint=crypto.createHash('sha256').update(crypto.createPublicKey(config.extraMetadata.publisherKey).export({format:'der',type:'spki'})).digest('hex');
  console.log({VERSION,installer,fingerprint,sha256:crypto.createHash('sha256').update(bytes).digest('hex')});
}
buildPinned(process.argv[2]).catch(error=>{console.error(error.message);process.exitCode=1});
