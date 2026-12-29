const { VERSION } = require('./service.cjs');
const release = process.env.HMD_RELEASE === '1';
let publisherKey;
if (release) {
  const pem = require('node:fs').readFileSync(process.env.HMD_PUBLIC_KEY,'utf8').trim();
  if (!/^-----BEGIN PUBLIC KEY-----\s+[A-Za-z0-9+/=]+\s+-----END PUBLIC KEY-----$/.test(pem))
    throw Error('Provide only the exported HMD-PUBLIC.pem file.');
  const key = require('node:crypto').createPublicKey(pem);
  if (key.asymmetricKeyType !== 'ed25519') throw Error('Expected an Ed25519 publisher key.');
  publisherKey = key.export({ type: 'spki', format: 'pem' });
}
module.exports = {
  appId: 'com.hmdinternationalgroup.printagent',
  productName: 'HMD Print Agent',
  directories: { output: release ? 'dist-print-agent' : 'dist-print-agent-test' },
  toolsets: { wine: '1.0.1', winCodeSign: '1.1.0' },
  files: ['main','service','labels','jobs','setupPage','erpApi','print','updates'].map(name => 'print-agent/' + name + '.cjs').concat(['print-agent/setup.html','print-agent/samples/*.png','!node_modules/**/*']),
  extraMetadata: { publisherKey, main: 'print-agent/main.cjs', name: 'hmd-print-agent', version: VERSION, description: 'HMD workstation print agent' },
  forceCodeSigning: release && process.env.HMD_REQUIRE_AUTHENTICODE === '1',
  win: {
    target: [{ target: 'nsis', arch: ['x64'] }],
    artifactName: (release ? 'HMD-Print-Agent-' : 'HMD-Print-Agent-TEST-') + VERSION + '.exe',
  },
  nsis: { oneClick: true, perMachine: false, runAfterFinish: true, createDesktopShortcut: true, createStartMenuShortcut: true },
};
