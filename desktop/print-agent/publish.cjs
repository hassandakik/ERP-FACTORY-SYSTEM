// Install a verified release into a dedicated mounted directory. No network credentials.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { verifyManifest, newer } = require('./updates.cjs');

function publish(source, destination, trustedKey) {
  const root = fs.realpathSync(destination);
  const key = crypto.createPublicKey(fs.readFileSync(trustedKey));
  if (key.asymmetricKeyType !== 'ed25519') throw Error('Wrong publisher key type.');
  const read = file => verifyManifest(JSON.parse(fs.readFileSync(file,'utf8')), key, '0.0.0');
  const name = 'manifest.json';
  const manifest = read(path.join(source,name));
  const installer = path.basename(manifest.url);
  const input = path.join(source,installer);
  const output = path.join(root,installer);
  const live = path.join(root,name);
  if (fs.realpathSync(source) === root) throw Error('Use a separate release staging directory.');
  const lock = path.join(root,'.publishing');
  fs.mkdirSync(lock);
  try {
    if (fs.existsSync(live)) {
      const old = read(live);
      if (!newer(manifest.version,old.version)) throw Error('Release must be newer.');
    }
    const temp = path.join(lock,installer);
    if (fs.statSync(input).size > 200 * 1024 * 1024) throw Error('Installer too large.');
    fs.copyFileSync(input,temp,fs.constants.COPYFILE_EXCL);
    function check(file) {
      const data = fs.readFileSync(file);
      if (data.toString('ascii',0,2) !== 'MZ' || crypto.createHash('sha256').update(data).digest('hex') !== manifest.sha256)
        throw Error('Installer hash or format mismatch.');
    }
    check(temp);
    if (fs.existsSync(output)) check(output);
    else fs.renameSync(temp,output);
    const next = path.join(lock,name);
    fs.writeFileSync(next,JSON.stringify(manifest)+'\n',{flag:'wx'});
    fs.renameSync(next,live);
    return manifest.version;
  } finally {
    fs.rmSync(lock,{recursive:true,force:true});
  }
}
if (require.main === module) {
  const [source, destination, key] = process.argv.slice(2);
  if (!key) throw Error('Expected staging folder, mounted release folder and trusted public key.');
  console.log('Published version',publish(source,destination,key));
}
module.exports = {publish};
