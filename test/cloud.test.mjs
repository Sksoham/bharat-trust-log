import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {createCloudApp,exportSnapshot,restoreSnapshot,DurableState} from '../cloud-state.mjs';
import {createApp} from '../server.mjs';
import {createMonitorService} from '../monitor-service.mjs';
import {verifyBundle,verifyConflict} from '../crypto.mjs';
class FakePostgres{
 row=null;offline=false;
 async query(sql,p=[]){
  if(this.offline)throw Error('DB unavailable');
  if(sql.startsWith('CREATE'))return {rows:[],rowCount:0};
  if(sql.startsWith('SELECT'))return {rows:this.row?[structuredClone(this.row)]:[],rowCount:this.row?1:0};
  if(sql.startsWith('INSERT')){if(this.row)return {rows:[],rowCount:0};this.row={revision:1,payload:JSON.parse(p[1])};return {rows:[{revision:1}],rowCount:1};}
  if(sql.startsWith('UPDATE')){if(!this.row||this.row.revision!==p[1])return {rows:[],rowCount:0};this.row={revision:p[1]+1,payload:JSON.parse(p[2])};return {rows:[{revision:this.row.revision}],rowCount:1};}
  throw Error('Unexpected SQL');
 }
}
const request=(app,path,data,headers={})=>new Promise(resolve=>{const req=Readable.from(data===undefined?[]:[Buffer.from(JSON.stringify(data))]);req.url=path;req.method=data===undefined?'GET':'POST';req.headers={'content-type':'application/json',origin:'https://demo.example',...headers};let status;app.server.emit('request',req,{writeHead(s){status=s;},end(v){let body;try{body=JSON.parse(v);}catch{body=v;}resolve({status,body});}});});
const options={seed:true,publicMode:true,publicUrl:'https://demo.example',token:'presenter-secret-test-only'};
const auth={'x-demo-token':options.token};
const close=a=>{const dir=a.log.dir;a.log.close();rmSync(dir,{recursive:true,force:true});};
test('Durable cloud snapshot rehydrates the exact signed log identity, certificate IDs and proof after restart',async()=>{
 const db=new FakePostgres(),a=await createCloudApp(createApp,db,options);let b;
 try{
  const original=await request(a,'/api/issue',{name:'Synthetic Test',district:'Pune',income:123456},auth);assert.equal(original.status,201);
  const id=original.body.event.body.recordId,keys=a.log.trust,cp=a.log.checkpoint();
  b=await createCloudApp(createApp,db,options);
  assert.deepEqual(b.log.trust,keys);assert.deepEqual(b.log.checkpoint(),cp);
  assert.equal(verifyBundle(original.body,b.log.trust).verdict,'VERIFIED');
  const row=await request(b,`/api/records/${id}/locator?version=1`);assert.equal(row.status,200);assert.equal(row.body.recordId,id);
  assert.equal((await request(b,'/api/health')).body.storage,'postgres-snapshot');
 }finally{close(a);if(b)close(b);}
});
test('Durable commit failure or competing instance fails closed without acknowledging unpersisted events',async()=>{
 const db=new FakePostgres(),a=await createCloudApp(createApp,db,options),b=await createCloudApp(createApp,db,options);
 try{
  const payload={name:'Synthetic',district:'Pune',income:10000};assert.equal((await request(a,'/api/issue',payload,auth)).status,201);const revision=db.row.revision;
  assert.equal((await request(b,'/api/issue',payload,auth)).status,503);assert.equal((await request(b,'/api/public-log')).status,503);assert.equal(db.row.revision,revision);
  db.offline=true;assert.equal((await request(a,'/api/issue',payload,auth)).status,503);assert.equal((await request(a,'/api/state')).status,503);db.offline=false;
  const c=await createCloudApp(createApp,db,options);try{assert.equal(c.log.leaves().length,6);}finally{close(c);}
 }finally{close(a);close(b);}
});
test('Cloud snapshot rejects changed signed event commitment instead of creating replacement keys',async()=>{
 const db=new FakePostgres(),a=await createCloudApp(createApp,db,options);let dir;
 try{const s=JSON.parse(JSON.stringify(exportSnapshot(a.log)));s.records[0].record=s.records[0].record.replace('240000','240001');dir=mkdtempSync(join(tmpdir(),'btl-bad-snapshot-'));assert.throws(()=>restoreSnapshot(dir,s),/commitment mismatch/);}
 finally{close(a);if(dir)rmSync(dir,{recursive:true,force:true});}
});
test('Two individually configured web observers retain and export separate pinned observations and identify equivocation',async()=>{
 const db=new FakePostgres(),a=await createCloudApp(createApp,db,options),dir=mkdtempSync(join(tmpdir(),'btl-remote-monitor-'));
 const fork=a.log.simulateFork();
 const observer=(name,cp)=>createMonitorService({name,logUrl:'https://demo.example',keys:a.log.trust,dataDir:join(dir,name),fetcher:async()=>({ok:true,json:async()=>({checkpoint:cp})})});
 const A=observer('A',fork.A),B=observer('B',fork.B);
 try{
  assert.equal((await request(A,'/api/health')).body.monitor,'A');
  const va=(await request(A,'/api/observation')).body,vb=(await request(B,'/api/observation')).body;
  assert.equal(verifyConflict(va.checkpoint,vb.checkpoint,a.log.trust).conflict,true);assert.equal((await request(A,'/download')).status,200);
  assert.equal((await request(B,'/api/status')).body.reason,'FIRST_PINNED_OBSERVATION');
 }finally{A.close();B.close();close(a);rmSync(dir,{recursive:true,force:true});}
});
