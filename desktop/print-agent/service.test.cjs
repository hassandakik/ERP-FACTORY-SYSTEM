const {test}=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {createService,MM,validatePages}=require('./service.cjs');
const ORIGIN='https://hmdinternationalgroup.com';
function png(format='A4'){
  const b=Buffer.alloc(33);Buffer.from('89504e470d0a1a0a','hex').copy(b);b.writeUInt32BE(13,8);b.write('IHDR',12);const [w,h]=MM[format].map(v=>Math.round(v*300/25.4));b.writeUInt32BE(w,16);b.writeUInt32BE(h,20);return b.toString('base64');
}
async function fixture(t){
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'hmd-agent-test-'));const file=path.join(dir,'state.json');
  let clock=Date.now(),calls=[],behavior=async(job,start)=>{start();calls.push(job.printer);};
  const backend={printers:async()=>[{name:'HP',status:0},{name:'Zebra',status:0}],print:(...args)=>behavior(...args)};
  let service=createService({file,backend,port:0,now:()=>clock});let port=await service.listen();
  t.after(async()=>{await service.close();await fs.rm(dir,{recursive:true,force:true});});
  let token;
  const local=()=> 'http://127.0.0.1:'+port;
  async function req(route,method='GET',data,origin=ORIGIN,auth=token){
    const r=await fetch(local()+route,{method,headers:{Origin:origin,...(data?{'Content-Type':'application/json'}:{}),...(auth?{Authorization:'Bearer '+auth}:{})},...(data?{body:JSON.stringify(data)}:{})});return {status:r.status,body:await r.json()};
  }
  async function code(){const page=await (await fetch(local()+'/setup')).text();const csrf=/csrf:\s*"([a-f0-9]+)"/.exec(page)[1];return (await req('/setup','POST',{action:'code',csrf},local())).body.code;}
  async function pair(){token=(await req('/v1/pair','POST',{code:await code()})).body.token;assert.match(token,/^[a-f0-9]{64}$/);return token;}
  async function configure(){await pair();assert.equal((await req('/v1/settings','PUT',{paper:'HP',sticker:'Zebra'})).status,200);}
  async function restart(){await service.close();service=createService({file,backend,port:0,now:()=>clock});port=await service.listen();}
  const job=(format='A4',printer='HP')=>({id:crypto.randomUUID(),format,printer,pages:[png(format)]});
  return {req,code,pair,configure,restart,job,file,calls,advance:n=>clock+=n,behavior:fn=>behavior=fn};
}
test('origin, token, code expiry, replay and attempt limits',async t=>{
  const f=await fixture(t);
  assert.equal((await f.req('/v1/status')).status,401);
  assert.equal((await f.req('/v1/status','GET',undefined,'https://evil.example')).status,403);
  const expired=await f.code();f.advance(180001);assert.equal((await f.req('/v1/pair','POST',{code:expired})).status,403);
  const old=await f.code();
  for(let i=0;i<5;i++)assert.equal((await f.req('/v1/pair','POST',{code:'00000000'})).status,403);
  assert.equal((await f.req('/v1/pair','POST',{code:old})).status,403);
  const code=await f.code();const p=await f.req('/v1/pair','POST',{code});assert.equal(p.status,200);
  assert.equal((await f.req('/v1/pair','POST',{code})).status,403);
  assert.equal((await f.req('/v1/status','GET',undefined,'https://www.hmdinternationalgroup.com',p.body.token)).status,401);
  const file=await fs.readFile(f.file,'utf8');assert.ok(!file.includes(p.body.token));
});
test('distinct installed printer assignments and strict label dimensions',async t=>{
  const f=await fixture(t);await f.pair();
  assert.equal((await f.req('/v1/settings','PUT',{paper:'HP',sticker:'HP'})).status,400);
  assert.equal((await f.req('/v1/settings','PUT',{paper:'HP',sticker:'Missing'})).status,400);
  await f.configure();
  assert.equal((await f.req('/v1/jobs','POST',f.job('sticker','HP'))).status,409);
  assert.equal((await f.req('/v1/jobs','POST',{...f.job(),pages:[png('sticker')]})).status,400);
  assert.throws(()=>validatePages('toString',[png()]));assert.throws(()=>validatePages('A4',['AA==']));
  assert.equal((await f.req('/v1/status')).body.sticker,'Zebra');
});
test('paper, A5 and sticker route exactly once; duplicate persists across restart',async t=>{
  const f=await fixture(t);await f.configure();
  const paper=f.job();const sticker=f.job('sticker','Zebra');const a5=f.job('A5');
  for(const job of [paper,sticker,a5])assert.equal((await f.req('/v1/jobs','POST',job)).body.state,'submitted');
  assert.deepEqual(f.calls,['HP','Zebra','HP']);await f.restart();
  assert.equal((await f.req('/v1/jobs','POST',paper)).body.state,'submitted');
  assert.equal((await f.req('/v1/jobs','POST',{...paper,pages:[png(),png()]})).status,409);
  assert.deepEqual(f.calls,['HP','Zebra','HP']);
  assert.ok(!(await fs.readFile(f.file,'utf8')).includes(paper.pages[0]));
});
test('reject before invocation, uncertain after invocation, no replay',async t=>{
  const f=await fixture(t);await f.configure();
  const a=f.job(),b=f.job('sticker','Zebra');
  f.behavior(async()=>{throw Error('offline');});
  assert.equal((await f.req('/v1/jobs','POST',a)).body.state,'rejected');
  f.behavior(async(_job,start)=>{start();throw Error('spooler disconnected');});
  assert.equal((await f.req('/v1/jobs','POST',b)).body.state,'uncertain');
  await f.restart();
  assert.equal((await f.req('/v1/jobs/'+b.id)).body.state,'uncertain');
  f.behavior(async()=>{throw Error('must not run');});
  assert.equal((await f.req('/v1/jobs','POST',b)).body.state,'uncertain');
});
test('concurrent duplicate does not cause duplicate print',async t=>{
  const f=await fixture(t);await f.configure();
  let calls=0;f.behavior(async(_job,start)=>{start();calls++;await new Promise(r=>setTimeout(r,100));});
  const job=f.job();const result=await Promise.all([f.req('/v1/jobs','POST',job),f.req('/v1/jobs','POST',job)]);
  assert.equal(calls,1);assert.ok(result.every(r=>['queued','submitting','submitted'].includes(r.body.state)));
  assert.equal((await f.req('/v1/jobs/'+job.id)).body.state,'submitted');
});
test('startup recovery never replays queued or in-flight jobs',async t=>{
  const f=await fixture(t);await f.configure();const j1=f.job(),j2=f.job();
  await f.req('/v1/jobs','POST',j1);await f.req('/v1/jobs','POST',j2);
  const state=JSON.parse(await fs.readFile(f.file,'utf8'));state.jobs[j1.id].state='queued';state.jobs[j2.id].state='submitting';await fs.writeFile(f.file,JSON.stringify(state));
  await f.restart();assert.equal((await f.req('/v1/jobs/'+j1.id)).body.state,'rejected');assert.equal((await f.req('/v1/jobs/'+j2.id)).body.state,'uncertain');
});

test('local diagnostic actions require same-origin setup and cannot inject pages or replay a job',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'hmd-pilot-'));
  const calls=[];
  const service=createService({file:path.join(dir,'state.json'),port:0,backend:{
    printers:async()=>[{name:'HP'},{name:'Zebra'}],
    print:async(job,start)=>{start();calls.push(job);}
  }});
  const local='http://127.0.0.1:'+await service.listen();
  t.after(async()=>{await service.close();await fs.rm(dir,{recursive:true,force:true});});
  const url=local+'/setup';
  const html=await (await fetch(url)).text();
  const csrf=/csrf:\s*"([a-f0-9]+)"/.exec(html)[1];
  const post=(data,origin=local)=>fetch(url,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({csrf,...data})});
  const job={action:'sample',paper:'HP',sticker:'Zebra',format:'A4',id:crypto.randomUUID(),pages:['invalid']};
  assert.equal((await post(job,ORIGIN)).status,403);
  assert.equal((await post({...job,csrf:'invalid'})).status,403);
  assert.equal((await post({...job,format:'../A4'})).status,400);
  assert.equal((await post({...job,paper:'Zebra'})).status,400);
  assert.equal((await post(job)).status,200);
  assert.equal((await post(job)).status,200);
  for(const format of ['A5','sticker'])assert.equal((await post({...job,format,id:crypto.randomUUID()})).status,200);
  assert.deepEqual(calls.map(j=>[j.printer,j.pages.length]),[['HP',1],['HP',2],['Zebra',1]]);
  for(const j of calls)validatePages(j.format,j.pages);
  assert.equal(service.beginUpdate(),true);
  assert.equal((await post({...job,id:crypto.randomUUID()})).status,503);
  assert.equal(calls.length,3);
});
