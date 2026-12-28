import { DatabaseSync } from 'node:sqlite';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { canonical,nonce,commit,leaf,root,inclusion,consistency,verifyConsistency,signObject,validCheckpoint,verifyConflict,sha } from './crypto.mjs';

export class TrustLog {
  constructor(dir){
    this.dir=dir;mkdirSync(dir,{recursive:true});
    const file=join(dir,'keys.private.json');
    if(existsSync(file))this.keys=JSON.parse(readFileSync(file,'utf8'));
    else {const pair=()=>{const {publicKey,privateKey}=generateKeyPairSync('ed25519');return {public:publicKey.export({type:'spki',format:'pem'}),private:privateKey.export({type:'pkcs8',format:'pem'})};};this.keys={issuer:pair(),log:pair(),logId:'BTL-'+randomUUID()};writeFileSync(file,JSON.stringify(this.keys,null,2),{mode:0o600,flag:'wx'});}
    this.trust={schema:'btl.keys.v1',logId:this.keys.logId,issuer:this.keys.issuer.public,log:this.keys.log.public};
    writeFileSync(join(dir,'trusted-keys.json'),JSON.stringify(this.trust,null,2));
    this.db=new DatabaseSync(join(dir,'trustlog.sqlite'));
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS public_events (seq INTEGER PRIMARY KEY, record_id TEXT NOT NULL, version INTEGER NOT NULL, action TEXT NOT NULL, event TEXT NOT NULL, leaf TEXT NOT NULL, UNIQUE(record_id,version));
      CREATE TABLE IF NOT EXISTS private_records (seq INTEGER PRIMARY KEY REFERENCES public_events(seq), record TEXT NOT NULL, nonce TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS checkpoints (size INTEGER PRIMARY KEY, checkpoint TEXT NOT NULL);`);
    this.monitorDbs=Object.fromEntries(['A','B'].map(name=>{const db=new DatabaseSync(join(dir,`monitor-${name}.sqlite`));db.exec('CREATE TABLE IF NOT EXISTS views (size INTEGER PRIMARY KEY,checkpoint TEXT NOT NULL,observed_at TEXT NOT NULL)');return [name,db];}));
  }
  leaves(){return this.db.prepare('SELECT leaf FROM public_events ORDER BY seq').all().map(e=>e.leaf);}
  signCheckpoint(leaves){const body={schema:'btl.checkpoint.v1',logId:this.trust.logId,size:leaves.length,root:root(leaves),issuedAt:new Date().toISOString()};return {body,signature:signObject(this.keys.log.private,'BTL:checkpoint:v1',body)};}
  checkpoint(){const leaves=this.leaves();const saved=this.db.prepare('SELECT checkpoint FROM checkpoints WHERE size=?').get(leaves.length);return saved?JSON.parse(saved.checkpoint):this.signCheckpoint(leaves);}
  latest(id){return this.db.prepare('SELECT e.*,p.record,p.nonce FROM public_events e JOIN private_records p USING(seq) WHERE record_id=? ORDER BY version DESC LIMIT 1').get(id);}
  issue(input,action='ISSUED',id=null){
    if(!['ISSUED','CORRECTED','REVOKED'].includes(action))throw Error('Unsupported action');
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const prior=id?this.latest(id):null;
      if(action==='ISSUED'){if(id)throw Error('Cannot reissue an existing record');id=randomUUID();}
      else if(!prior)throw Error('Record not found');
      else if(prior.action==='REVOKED')throw Error('Revoked records cannot be modified');
      const version=prior?prior.version+1:1;
      let record;
      if(action==='REVOKED'){
        const reason=String(input.reason||'').trim();if(!reason||reason.length>240)throw Error('Revocation reason is required (max 240 characters)');
        record={...JSON.parse(prior.record),status:'REVOKED',reason,version};
      } else {
        const name=String(input.name||'').trim(),district=String(input.district||'').trim(),income=Number(input.income);
        if(!name||name.length>100||!district||district.length>80||input.income===''||input.income==null||!Number.isSafeInteger(income)||income<0||income>100000000)throw Error('Enter a name, district and valid whole annual income (INR)');
        const reason=action==='CORRECTED'?String(input.reason||'').trim():'';
        if(action==='CORRECTED'&&(!reason||reason.length>240))throw Error('Correction reason is required (max 240 characters)');
        record={schema:'btl.income-certificate.v1',recordId:id,version,name,district,income,currency:'INR',status:'ACTIVE',purpose:'Synthetic demonstration — not an official certificate',...(reason?{reason}:{})};
      }
      const bytes=canonical(record),salt=nonce();
      const body={schema:'btl.event.v1',recordId:id,version,action,commitment:commit(bytes,salt),previous:prior?prior.leaf:null,issuedAt:new Date().toISOString()};
      const event={body,signature:signObject(this.keys.issuer.private,'BTL:event:v1',body)},hash=leaf(event);
      const seq=this.leaves().length+1;
      this.db.prepare('INSERT INTO public_events VALUES (?,?,?,?,?,?)').run(seq,id,version,action,canonical(event),hash);
      this.db.prepare('INSERT INTO private_records VALUES (?,?,?)').run(seq,bytes,salt);
      const cp=this.signCheckpoint(this.leaves());
      this.db.prepare('INSERT INTO checkpoints VALUES (?,?)').run(cp.body.size,canonical(cp));
      this.db.exec('COMMIT');return this.bundle(id,version);
    } catch(e){this.db.exec('ROLLBACK');throw e;}
  }
  bundle(id,version){
    const row=version?this.db.prepare('SELECT e.*,p.record,p.nonce FROM public_events e JOIN private_records p USING(seq) WHERE record_id=? AND version=?').get(id,version):this.latest(id);
    if(!row)throw Error('Record not found');
    const cp=this.checkpoint();return {schema:'btl.bundle.v1',record:row.record,nonce:row.nonce,event:JSON.parse(row.event),checkpoint:cp,index:row.seq-1,proof:inclusion(this.leaves(),row.seq-1)};
  }
  publicEvents(){return this.db.prepare('SELECT seq,event,leaf FROM public_events ORDER BY seq DESC').all().map(r=>({seq:r.seq,event:JSON.parse(r.event),leaf:r.leaf}));}
  records(){return this.db.prepare('SELECT e.*,p.record FROM public_events e JOIN private_records p USING(seq) WHERE e.version=(SELECT max(x.version) FROM public_events x WHERE x.record_id=e.record_id) ORDER BY seq DESC').all().map(r=>({id:r.record_id,version:r.version,action:r.action,record:JSON.parse(r.record),issuedAt:JSON.parse(r.event).body.issuedAt}));}
  history(id){return this.db.prepare('SELECT e.*,p.record FROM public_events e JOIN private_records p USING(seq) WHERE record_id=? ORDER BY version').all(id).map(r=>({version:r.version,action:r.action,event:JSON.parse(r.event),leaf:r.leaf,record:JSON.parse(r.record)}));}
  consistency(m){const leaves=this.leaves(),n=leaves.length;if(!Number.isSafeInteger(m)||m<0||m>n)throw Error('Invalid old size');const p=consistency(leaves,m),oldRoot=root(leaves.slice(0,m)),newRoot=root(leaves);return {oldSize:m,newSize:n,oldRoot,newRoot,proof:p,verified:verifyConsistency(m,n,oldRoot,newRoot,p)};}
  getMonitor(name){return this.monitorDbs[name].prepare('SELECT checkpoint,observed_at FROM views ORDER BY size DESC LIMIT 1').get();}
  monitor(name,cp){
    if(!['A','B'].includes(name)||!validCheckpoint(cp,this.trust))throw Error('Untrusted monitor checkpoint');
    const previous=this.getMonitor(name);let consistencyVerified=null;
    if(previous){const prev=JSON.parse(previous.checkpoint);if(cp.body.size<prev.body.size)throw Error('Checkpoint rollback rejected');if(cp.body.size===prev.body.size){const conflict=verifyConflict(prev,cp,this.trust);return {checkpoint:prev,conflict:conflict.conflict,consistencyVerified:!conflict.conflict};}
      const p=this.consistency(prev.body.size);consistencyVerified=p.oldRoot===prev.body.root&&p.newRoot===cp.body.root&&verifyConsistency(prev.body.size,cp.body.size,prev.body.root,cp.body.root,p.proof);if(!consistencyVerified)throw Error('Monitor rejected inconsistent log growth');}
    this.monitorDbs[name].prepare('INSERT INTO views VALUES (?,?,?)').run(cp.body.size,canonical(cp),new Date().toISOString());return {checkpoint:cp,consistencyVerified};
  }
  monitorState(){const read=n=>{const x=this.getMonitor(n);return x?{checkpoint:JSON.parse(x.checkpoint),observedAt:x.observed_at}:null;};const A=read('A'),B=read('B');return {A,B,comparison:A&&B?verifyConflict(A.checkpoint,B.checkpoint,this.trust):null};}
  simulateFork(){const leaves=this.leaves();if(!leaves.length)throw Error('Issue at least one record first');const A=this.checkpoint(),alt=leaves.slice();alt[alt.length-1]=sha('BTL:simulated-fork:v1',alt.at(-1));const B=this.signCheckpoint(alt);return {schema:'btl.conflict.v1',simulation:true,A,B,comparison:verifyConflict(A,B,this.trust),note:'Controlled simulation: alternative root is signed by the demo log key. Real log state remains unchanged.'};}
  close(){this.db.close();for(const db of Object.values(this.monitorDbs))db.close();}
}
