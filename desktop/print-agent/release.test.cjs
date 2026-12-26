const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { initKeys, sign } = require('./sign-release.cjs');
const { VERSION } = require('./service.cjs');
const { verifyManifest } = require('./updates.cjs');

test('release and agent agree on the installer, version and dedicated signing key', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hmd-publisher-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const keys = path.join(dir, 'keys');
  initKeys(keys);
  assert.throws(() => initKeys(keys), /EEXIST/);
  const pub = fs.readFileSync(path.join(keys, 'public.pem'));
  const priv = fs.readFileSync(path.join(keys, 'private.pem'));
  const bytes = Buffer.from('test fixture');
  const m = sign(bytes, priv, pub);
  assert.equal(verifyManifest(m, pub, '0.0.0').version, VERSION);
  assert.equal(m.sha256, crypto.createHash('sha256').update(bytes).digest('hex'));
  assert.throws(() => sign(bytes, priv, crypto.generateKeyPairSync('ed25519').publicKey));
  assert.throws(() => verifyManifest(m, pub, VERSION));
});

test('test install and signed channel use separate names and no private material', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hmd-config-'));
  const config = require.resolve('./electron-builder.config.cjs');
  const previous = { ...process.env };
  t.after(() => {
    process.env = previous;
    delete require.cache[config];
    fs.rmSync(dir, { recursive: true, force: true });
  });
  delete process.env.HMD_RELEASE;
  const testConfig = require(config);
  assert.match(testConfig.win.artifactName, /-TEST-/);
  assert.equal(testConfig.extraMetadata.publisherKey, undefined);
  delete require.cache[config];
  initKeys(path.join(dir, 'keys'));
  process.env.HMD_RELEASE = '1';
  process.env.HMD_PUBLIC_KEY = path.join(dir, 'keys', 'public.pem');
  const release = require(config);
  assert.equal(release.win.artifactName, 'HMD-Print-Agent-' + VERSION + '.exe');
  assert.equal(release.extraMetadata.publisherKey, fs.readFileSync(process.env.HMD_PUBLIC_KEY, 'utf8'));
  assert.doesNotMatch(JSON.stringify(release), /PRIVATE KEY|private.pem|sign-release/);
});

test('publishing checks trust, immutable installer bytes and manifest order', t => {
  const {publish} = require('./publish.cjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hmd-channel-'));
  t.after(() => fs.rmSync(dir, {recursive:true,force:true}));
  const live = path.join(dir,'served'), keys = path.join(dir,'keys');
  fs.mkdirSync(live);
  initKeys(keys);
  const key = path.join(keys,'public.pem');
  const bytes = Buffer.from('MZfixture');
  const m = sign(bytes,fs.readFileSync(path.join(keys,'private.pem')),fs.readFileSync(key));
  const file = path.join(dir,path.basename(m.url));
  fs.writeFileSync(path.join(dir,'manifest.json'),JSON.stringify(m));
  fs.writeFileSync(file,'changed');
  assert.throws(()=>publish(dir,live,key),/mismatch/);
  assert.deepEqual(fs.readdirSync(live),[]);
  fs.writeFileSync(file,bytes);
  assert.equal(publish(dir,live,key),VERSION);
  assert.equal(fs.readdirSync(live).length,2);
  assert.throws(()=>publish(dir,live,key),/newer/);
});

test('the installer contains every module the agent loads', () => {
  const files = require('./electron-builder.config.cjs').files;
  const seen = new Set();
  const visit = name => {
    if (seen.has(name)) return;
    seen.add(name);
    assert.ok(files.includes('print-agent/' + name), name + ' is missing from the installer');
    const source = fs.readFileSync(path.join(__dirname, name), 'utf8');
    for (const [, next] of source.matchAll(/require\(['"]\.\/([\w-]+\.cjs)['"]\)/g)) visit(next);
  };
  visit('main.cjs');
  assert.ok(seen.size > 4);
});
