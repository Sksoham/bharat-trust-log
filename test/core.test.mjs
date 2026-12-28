import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {webcrypto} from 'node:crypto';
import {runInNewContext} from 'node:vm';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {sha,root,inclusion,verifyInclusion,consistency,verifyConsistency,verifyBundle,verifyConflict} from '../crypto.mjs';
import {TrustLog} from '../store.mjs';
import {createApp} from '../server.mjs';
import {Readable} from 'node:stream';

const fixture={name:'Aarav Patil',district:'Pune',income:240000};
test('Merkle inclusion and consistency for all sizes and positions through 40 leaves',()=>{
 const leaves=Array.from({length:40},(_,i)=>sha('test:'+i));
 for(let n=1;n<=40;n++){const arr=leaves.slice(0,n),r=root(arr);for(let i=0;i<n;i++){const p=inclusion(arr,i);assert.equal(verifyInclusion(arr[i],i,n,p,r),true,`inclusion ${n}/${i}`);assert.equal(verifyInclusion(sha('tamper'),i,n,p,r),false);}for(let m=0;m<=n;m++){const p=consistency(arr,m);assert.equal(verifyConsistency(m,n,root(arr.slice(0,m)),r,p),true,`consistency ${m}/${n}`);if(m>0)assert.equal(verifyConsistency(m,n,sha('tamper'),r,p),false);}}
});
test('Issue, tamper, correct, revoke, retain prior proof, monitor growth and fork',()=>{
 const dir=mkdtempSync(join(tmpdir(),'btl-test-')),log=new TrustLog(dir);
 try{const b=log.issue(fixture);assert.equal(verifyBundle(b,log.trust).verdict,'VERIFIED');assert.equal(verifyBundle(b,log.trust,b.record+' ').verdict,'FAILED');
 const forged=structuredClone(b);forged.event.signature='AAAA';assert.equal(verifyBundle(forged,log.trust).verdict,'FAILED');
 const changed=structuredClone(b);changed.nonce='00'.repeat(32);assert.equal(verifyBundle(changed,log.trust).verdict,'FAILED');
 const alteredCheckpoint=structuredClone(b);alteredCheckpoint.checkpoint.body.root=sha('wrong');assert.equal(verifyBundle(alteredCheckpoint,log.trust).verdict,'FAILED');
 log.monitor('A',log.checkpoint());log.monitor('B',log.checkpoint());assert.equal(log.monitorState().comparison.conflict,false);
 const c=log.issue({...fixture,income:260000,reason:'Clerical correction'},'CORRECTED',b.event.body.recordId);assert.equal(c.event.body.version,2);assert.equal(verifyBundle(c,log.trust).verdict,'VERIFIED');assert.equal(verifyBundle(b,log.trust).verdict,'VERIFIED');
 const brokenProof=structuredClone(c);brokenProof.proof[0]=sha('wrong');assert.equal(verifyBundle(brokenProof,log.trust).checks.find(x=>x.id==='CHECK-04').ok,false);
 assert.equal(log.monitor('A',log.checkpoint()).consistencyVerified,true);assert.equal(log.consistency(1).verified,true);
 const revoked=log.issue({reason:'Invalid supporting document'},'REVOKED',b.event.body.recordId);assert.equal(revoked.event.body.action,'REVOKED');assert.equal(verifyBundle(revoked,log.trust).verdict,'VERIFIED');assert.equal(log.history(b.event.body.recordId).length,3);assert.throws(()=>log.issue({...fixture,reason:'Cannot'},'CORRECTED',b.event.body.recordId));
 const fork=log.simulateFork();assert.equal(verifyConflict(fork.A,fork.B,log.trust).conflict,true);assert.equal(verifyConflict(fork.A,fork.A,log.trust).conflict,false);assert.equal(log.checkpoint().body.root,fork.A.body.root);assert.equal(JSON.stringify(log.publicEvents()).includes('Aarav Patil'),false);
 }finally{log.close();rmSync(dir,{recursive:true,force:true});}
});
test('In-process HTTP handler: issue, verification, downloads, explanation and conflict',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'btl-api-'));const {server,log}=createApp({dataDir:dir});
 const request=(path,body)=>new Promise(resolve=>{const req=Readable.from(body===undefined?[]:[Buffer.from(JSON.stringify(body))]);req.url=path;req.method=body===undefined?'GET':'POST';let status;const res={writeHead:s=>status=s,end:value=>resolve({status,text:String(value??'')})};server.emit('request',req,res);});
 const call=async(path,body)=>{const r=await request(path,body);assert.ok(r.status>=200&&r.status<300,r.text);return JSON.parse(r.text);};
 try{let b=await call('/api/issue',fixture);assert.equal((await call('/api/verify',{bundle:b})).verdict,'VERIFIED');assert.equal((await call('/api/verify',{bundle:b,record:b.record+' '})).verdict,'FAILED');const explanation=await call('/api/explain',{bundle:b,record:b.record+' ',language:'mr'});assert.ok(explanation.text.includes('CHECK-02'));const publicLog=await call('/api/public-log');assert.equal(JSON.stringify(publicLog).includes('Aarav'),false);const f=await call('/api/monitors/simulate',{});assert.equal((await call('/api/monitors/verify-conflict',f)).conflict,true);const offline=(await request('/offline.html')).text;assert.ok(offline.includes(log.trust.logId));assert.ok(!offline.includes('PRIVATE KEY'));assert.ok(!offline.includes('__PINNED_KEYS__'));assert.ok((await request('/')).status===200);}
 finally{log.close();rmSync(dir,{recursive:true,force:true});}
});
test('Standalone browser verifier script: Web Crypto verifies genuine bytes and rejects edited bytes',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'btl-offline-')),log=new TrustLog(dir);
 try{log.issue(fixture);const b=log.issue({...fixture,name:'Meera Joshi'});const html=readFileSync(new URL('../public/offline.html',import.meta.url),'utf8').replace('__PINNED_KEYS__',JSON.stringify(log.trust));const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
 const element=()=>({textContent:'',children:[],files:[],append(...xs){this.children.push(...xs)},replaceChildren(){this.children=[]}});const elements=Object.fromEntries(['#bundle','#record','#verify','#result','#identity'].map(s=>[s,element()]));elements['#bundle'].files=[{text:async()=>JSON.stringify(b)}];const document={querySelector:s=>elements[s],createElement:element};runInNewContext(script,{document,crypto:webcrypto,TextEncoder,atob,Uint8Array,Array,JSON,Number,String,Math,Error});await elements['#verify'].onclick();assert.match(elements['#result'].children[0].textContent,/Evidence verified/);elements['#record'].files=[{text:async()=>b.record+' '}];await elements['#verify'].onclick();assert.match(elements['#result'].children[0].textContent,/Verification failed/);
 }finally{log.close();rmSync(dir,{recursive:true,force:true});}
});
