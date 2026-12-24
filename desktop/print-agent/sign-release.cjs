const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { VERSION } = require('./service.cjs');
const { canonical, ROOT, verifyManifest } = require('./updates.cjs');

function initKeys(dir) {
  const target = path.resolve(dir);
  const repo = path.resolve(__dirname, '../..');
  if (target === repo || target.startsWith(repo + path.sep)) throw Error('Keep publisher keys outside the repository.');
  fs.mkdirSync(target, { mode: 0o700 });
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  fs.writeFileSync(path.join(target, 'private.pem'), privateKey.export({ format: 'pem', type: 'pkcs8' }), { flag: 'wx', mode: 0o600 });
  fs.writeFileSync(path.join(target, 'public.pem'), publicKey.export({ format: 'pem', type: 'spki' }), { flag: 'wx' });
}
function sign(bytes, privateKey, publicKey) {
  const manifest = { version: VERSION, url: ROOT + 'HMD-Print-Agent-' + VERSION + '.exe',
    sha256: crypto.createHash('sha256').update(bytes).digest('hex') };
  manifest.signature = crypto.sign(null, Buffer.from(canonical(manifest)), privateKey).toString('base64');
  return verifyManifest(manifest, publicKey, '0.0.0');
}
async function release(dir) {
  const keyDir = path.resolve(dir);
  process.chdir(path.resolve(__dirname, '..'));
  process.env.HMD_RELEASE = '1';
  process.env.HMD_PUBLIC_KEY = path.join(keyDir, 'public.pem');
  const config = require('./electron-builder.config.cjs');
  const key = crypto.createPrivateKey(fs.readFileSync(path.join(keyDir, 'private.pem')));
  if (crypto.createPublicKey(key).export({ format: 'pem', type: 'spki' }) !== config.extraMetadata.publisherKey)
    throw Error('Publisher keys do not match.');
  const { build, Platform, Arch } = require('electron-builder');
  const files = await build({ targets: Platform.WINDOWS.createTarget('nsis', Arch.x64), config, publish: 'never' });
  const installer = path.resolve(config.directories.output, config.win.artifactName);
  if (!files.includes(installer)) throw Error('Expected installer missing from build output.');
  const bytes = fs.readFileSync(installer);
  if (bytes.length > 200 * 1024 * 1024 || bytes.toString('ascii', 0, 2) !== 'MZ') throw Error('Invalid installer.');
  const manifest = sign(bytes, key, config.extraMetadata.publisherKey);
  const dest = path.join(config.directories.output, 'manifest.json');
  fs.writeFileSync(dest + '.tmp', JSON.stringify(manifest, null, 2) + '\n');
  fs.renameSync(dest + '.tmp', dest);
  console.log('Verified locally. Publish the versioned EXE before manifest.json:', installer, dest);
}
if (require.main === module) {
  const [command, dir] = process.argv.slice(2);
  if (!dir || !['init', 'release'].includes(command)) throw Error('Expected init|release KEY_DIRECTORY');
  if (command === 'init') initKeys(dir);
  else release(dir).catch(e => { console.error(e.message); process.exitCode = 1; });
}
module.exports = { initKeys, sign };
