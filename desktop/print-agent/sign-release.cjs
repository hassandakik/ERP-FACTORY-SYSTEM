const fs=require('node:fs');
const crypto=require('node:crypto');
const {canonical,ROOT,newer}=require('./updates.cjs');
const [version,installer,key,out]=process.argv.slice(2);
if(!version||!installer||!key||!out||!newer(version,'0.0.0'))throw Error('Usage: node sign-release.cjs VERSION INSTALLER PRIVATE_KEY MANIFEST_OUTPUT');
const m={version,url:ROOT+'HMD-Print-Agent-'+version+'.exe',sha256:crypto.createHash('sha256').update(fs.readFileSync(installer)).digest('hex')};
m.signature=crypto.sign(null,Buffer.from(canonical(m)),fs.readFileSync(key)).toString('base64');
fs.writeFileSync(out,JSON.stringify(m,null,2)+'\n');
