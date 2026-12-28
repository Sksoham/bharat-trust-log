import { mkdirSync,writeFileSync,mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createPublicKey } from 'node:crypto';
import { TrustLog } from './store.mjs';
import { leaf,commit,root,validCheckpoint,verifyBundle } from './crypto.mjs';

export function exportSnapshot(log){
 return {schema:'btl.cloud-snapshot.v1',keys:log.keys,events:log.db.prepare('SELECT * FROM public_events ORDER BY seq').all(),records:log.db.prepare('SELECT * FROM private_records ORDER BY seq').all(),checkpoints:log.db.prepare('SELECT * FROM checkpoints ORDER BY size').all(),monitors:Object.fromEntries(['A','B'].map(n=>[n,log.monitorDbs[n].prepare('SELECT * FROM views ORDER BY size').all()]))};
}
export function restoreSnapshot(dir,s){
 if(s?.schema!=='btl.cloud-snapshot.v1'||!Array.isArray(s.events)||!Array.isArray(s.records)||!Array.isArray(s.checkpoints)||s.events.length!==s.records.length)throw Error('Invalid cloud state');
 for(const type of ['issuer','log']){const pair=s.keys?.[type];if(!pair||createPublicKey(pair.private).export({format:'pem',type:'spki'})!==pair.public)throw Error('Cloud state contains mismatched signing keys');}
 mkdirSync(dir,{recursive:true});writeFileSync(join(dir,'keys.private.json'),JSON.stringify(s.keys),{mode:0o600,flag:'wx'});const log=new TrustLog(dir);
 try{
  if(log.leaves().length)throw Error('Restore target is not empty');
  log.db.exec('BEGIN IMMEDIATE');
  const pe=log.db.prepare('INSERT INTO public_events VALUES (?,?,?,?,?,?)'),pr=log.db.prepare('INSERT INTO private_records VALUES (?,?,?)'),pc=log.db.prepare('INSERT INTO checkpoints VALUES (?,?)');
  for(let i=0;i<s.events.length;i++){const e=s.events[i],r=s.records[i],event=JSON.parse(e.event);if(e.seq!==i+1||r.seq!==e.seq||leaf(event)!==e.leaf||commit(r.record,r.nonce)!==event.body.commitment||event.body.recordId!==e.record_id||event.body.version!==e.version||event.body.action!==e.action)throw Error('Cloud event commitment mismatch');pe.run(e.seq,e.record_id,e.version,e.action,e.event,e.leaf);pr.run(r.seq,r.record,r.nonce);}
  const leaves=log.leaves();if(s.checkpoints.length!==leaves.length)throw Error('Missing signed checkpoints in cloud state');
  for(const cp of s.checkpoints){const signed=JSON.parse(cp.checkpoint);if(!validCheckpoint(signed,log.trust)||signed.body.size!==cp.size||cp.size<1||cp.size>leaves.length||signed.body.root!==root(leaves.slice(0,cp.size)))throw Error('Cloud checkpoint mismatch');pc.run(cp.size,cp.checkpoint);}
  for(const e of s.events)if(verifyBundle(log.bundle(e.record_id,e.version),log.trust).verdict!=='VERIFIED')throw Error('Invalid restored receipt');
  for(const n of ['A','B'])for(const v of s.monitors[n]||[]){const cp=JSON.parse(v.checkpoint);if(!validCheckpoint(cp,log.trust)||cp.body.size!==v.size||cp.body.root!==root(leaves.slice(0,v.size)))throw Error('Invalid restored monitor observation');log.monitorDbs[n].prepare('INSERT INTO views VALUES (?,?,?)').run(v.size,v.checkpoint,v.observed_at);}
  log.db.exec('COMMIT');return log;
 }catch(err){try{log.db.exec('ROLLBACK');}catch{}log.close();throw err;}
}
export class DurableState{
 constructor(db,id='demo-v5'){this.db=db;this.id=id;this.revision=null;this.failed=false;}
 async load(){
  await this.db.query('CREATE TABLE IF NOT EXISTS btl_demo_state (id text PRIMARY KEY, revision integer NOT NULL, payload jsonb NOT NULL)');
  const r=await this.db.query('SELECT revision,payload FROM btl_demo_state WHERE id=$1',[this.id]);
  if(!r.rows.length)return null;this.revision=r.rows[0].revision;return r.rows[0].payload;
 }
 async save(log){
  if(this.failed)throw Error('Durable state unavailable');
  const data=JSON.stringify(exportSnapshot(log));
  try{
   let r;if(this.revision===null)r=await this.db.query('INSERT INTO btl_demo_state (id,revision,payload) VALUES ($1,1,$2::jsonb) ON CONFLICT DO NOTHING RETURNING revision',[this.id,data]);
   else r=await this.db.query('UPDATE btl_demo_state SET revision=revision+1,payload=$3::jsonb WHERE id=$1 AND revision=$2 RETURNING revision',[this.id,this.revision,data]);
   if(r.rowCount!==1)throw Error('Concurrent cloud state change');
   this.revision=r.rows[0].revision;
  }catch{this.failed=true;throw Error('Durable state commit failed; service must restart safely');}
 }
}
export async function createCloudApp(createApp,db,{id='demo-v5',...options}={}){
 const durable=new DurableState(db,id),snapshot=await durable.load();
 const dir=mkdtempSync(join(tmpdir(),'btl-cloud-state-'));
 if(snapshot){const restored=restoreSnapshot(dir,snapshot);restored.close();}
 const app=createApp({...options,dataDir:dir,durable});
 // First boot persists the keys and the seed before a request can be served.
 if(!snapshot)await durable.save(app.log);
 return {...app,durable};
}
