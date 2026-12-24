const fs = require('node:fs');
const crypto = require('node:crypto');
const path = require('node:path');
const out = path.resolve('public');
fs.rmSync(out, {recursive:true,force:true});
fs.mkdirSync(out);
const write=(name,data)=>fs.writeFileSync(path.join(out,name),data);
write('index.html','<!doctype html><meta charset="utf-8"><title>HMD Print Agent</title><h1>HMD Print Agent</h1><p>Workstation update service</p>');
write('robots.txt','User-agent: *\nDisallow: /\n');
if (!fs.existsSync('manifest.json')) {
  write('status.json',JSON.stringify({product:'HMD Print Agent',channel:'inactive'}));
} else {
  const manifest=JSON.parse(fs.readFileSync('manifest.json','utf8'));
  const pem=fs.readFileSync('publisher-public.pem','utf8').trim();
  if(!/^-----BEGIN PUBLIC KEY-----\s+[A-Za-z0-9+/=]+\s+-----END PUBLIC KEY-----$/.test(pem)) throw Error('Expected a public key only');
  const key=crypto.createPublicKey(pem);
  const {version,url,sha256,signature}=manifest;
  if (key.asymmetricKeyType!=='ed25519'||!/^\d+\.\d+\.\d+$/.test(version)||!/^[a-f0-9]{64}$/.test(sha256)) throw Error('Invalid release metadata');
  const name='HMD-Print-Agent-'+version+'.exe';
  if (url!=='https://hmd-print-agent-updates.onrender.com/'+name) throw Error('Different publication origin');
  if (!crypto.verify(null,Buffer.from([version,url,sha256,''].join('\n')),key,Buffer.from(signature,'base64'))) throw Error('Invalid publisher signature');
  const chunks=fs.readdirSync('installer').filter(n=>/^part-\d{4}$/.test(n)).sort();
  const data=Buffer.concat(chunks.map(n=>fs.readFileSync(path.join('installer',n))));
  if (data.length>200*1024*1024 || data.toString('ascii',0,2)!=='MZ'||crypto.createHash('sha256').update(data).digest('hex')!==sha256) throw Error('Invalid installer');
  write(name,data);
  write('manifest.json',JSON.stringify({version,url,sha256,signature}));
  write('status.json',JSON.stringify({product:'HMD Print Agent',channel:'active',version}));
}
