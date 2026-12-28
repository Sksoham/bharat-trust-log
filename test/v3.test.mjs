import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {createApp} from '../server.mjs';
import {certificatePdf} from '../certificate.mjs';
import {runAttack,scenarios,latestObservation} from '../attack-lab.mjs';
import {captureOnce} from '../monitor-agent.mjs';
import {verifyBundle,verifyConflict} from '../crypto.mjs';
const fixture=()=>{const dir=mkdtempSync(join(tmpdir(),'btl-v3-'));const app=createApp({dataDir:dir,seed:true});return {...app,dir,cleanup(){app.log.close();rmSync(dir,{recursive:true,force:true});}}};
test('Seven real attack scenarios discriminate exact failure modes and leave log unchanged',()=>{
 const x=fixture();try{
 const before=x.log.checkpoint(),size=x.log.leaves().length,failures={original:[],document:['CHECK-02'],issuer:['CHECK-01','CHECK-04'],inclusion:['CHECK-04'],checkpoint:['CHECK-03','CHECK-04'],historical:[]};
 assert.equal(scenarios.length,7);
 for(const [id,expected] of Object.entries(failures)){const r=runAttack(x.log,id);assert.equal(r.baseline.verdict,'VERIFIED');assert.deepEqual(r.result.checks.filter(c=>!c.ok).map(c=>c.id),expected);if(id==='historical'){assert.equal(r.result.verdict,'VERIFIED');assert.equal(r.latest.action,'REVOKED');assert.equal(r.latest.isHistorical,true);}}
 const fork=runAttack(x.log,'fork',null,x.log.simulateFork());assert.equal(fork.comparison.conflict,true);assert.equal(fork.comparison.signedA,true);assert.equal(fork.comparison.signedB,true);assert.equal(x.log.leaves().length,size);assert.deepEqual(x.log.checkpoint(),before);
 }finally{x.cleanup();}
});
test('PDF xref offsets, QR hyperlink, attached original bundle and printed scope',()=>{
 const x=fixture();try{
 const r=x.log.records().find(r=>r.action==='CORRECTED'),b=x.log.bundle(r.id,1),url='https://example.org/citizen?record='+r.id+'&v=1',pdf=certificatePdf(b,url),txt=pdf.toString('latin1');
 assert.ok(txt.startsWith('%PDF-1.7'));assert.ok(txt.includes('/EmbeddedFiles'));assert.ok(txt.includes('btl-proof.json'));assert.ok(txt.includes(url));assert.ok(txt.includes('NOT AN OFFICIAL GOVERNMENT CERTIFICATE'));assert.ok(txt.includes('PDF display is not digitally signed'));
 const start=Number(txt.match(/startxref\n(\d+)/)[1]);assert.equal(txt.slice(start,start+4),'xref');
 const entries=txt.slice(start).split('\n').slice(3,13);entries.forEach((line,i)=>assert.equal(txt.slice(Number(line.slice(0,10)),Number(line.slice(0,10))+String(i+1).length+6),(i+1)+' 0 obj'));
 const embedded=txt.match(/9 0 obj\n<<[^\n]+\/Length (\d+) >>\nstream\n/);assert.ok(embedded);const pos=embedded.index+embedded[0].length;const extract=JSON.parse(pdf.subarray(pos,pos+Number(embedded[1])).toString('utf8'));assert.deepEqual(extract,b);assert.equal(verifyBundle(extract,x.log.trust).verdict,'VERIFIED');
 }finally{x.cleanup();}
});
test('Independent monitor agent persists retained checkpoint and exports fork evidence without overwriting trusted observation',async()=>{
 const x=fixture();try{
 const out=join(x.dir,'separate-monitor','view.json'),a=x.log.checkpoint();
 let served=a;
 const fetcher=async url=>({ok:true,json:async()=>url.pathname==='/api/public-log'?{checkpoint:served}:x.log.consistency(Number(url.searchParams.get('from')))});
 assert.equal((await captureOnce('https://example.org',x.log.trust,out,{fetcher})).accepted,true);
 assert.deepEqual(JSON.parse(readFileSync(out,'utf8')).checkpoint,a);
 x.log.issue({name:'Demo New',district:'Pune',income:1});served=x.log.checkpoint();assert.equal((await captureOnce('https://example.org',x.log.trust,out,{fetcher})).reason,'CONSISTENT_GROWTH');
 const fork=x.log.simulateFork();served=fork.B;assert.equal((await captureOnce('https://example.org',x.log.trust,out,{fetcher})).reason,'EQUIVOCATION');
 assert.ok(existsSync(out+'.conflict.json'));const retained=JSON.parse(readFileSync(out,'utf8')).checkpoint;assert.deepEqual(retained,fork.A);assert.equal(verifyConflict(retained,served,x.log.trust).conflict,true);
 }finally{x.cleanup();}
});
test('V3 HTTP endpoints expose PDF, attack scenarios and validated latest observation in public read-only mode',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'btl-v3-http-')),app=createApp({dataDir:dir,publicMode:true,publicUrl:'https://btl.example',token:'test-only-long-demo-token',seed:true});
 const request=(path,body)=>new Promise(resolve=>{const req=Readable.from(body===undefined?[]:[Buffer.from(JSON.stringify(body))]);req.url=path;req.method=body===undefined?'GET':'POST';req.headers={'content-type':'application/json',origin:'https://btl.example'};let status,headers;app.server.emit('request',req,{writeHead(s,h){status=s;headers=h;},end(bytes){resolve({status,headers,bytes});}});});
 try{
 const r=app.log.records().find(r=>r.action==='REVOKED'),bundle=app.log.bundle(r.id,1);const pdf=await request('/api/records/'+r.id+'/pdf?version=1');assert.equal(pdf.status,200);assert.equal(pdf.headers['Content-Type'],'application/pdf');assert.ok(pdf.headers['Content-Disposition'].includes('v1.pdf'));assert.equal(pdf.headers['X-Content-Type-Options'],'nosniff');
 const v=JSON.parse((await request('/api/verify',{bundle,record:bundle.record})).bytes);assert.equal(v.latest.action,'REVOKED');assert.equal(v.latest.isHistorical,true);
 assert.equal(JSON.parse((await request('/api/lab/scenarios')).bytes).length,7);assert.equal(JSON.parse((await request('/api/lab/run',{scenario:'fork'})).bytes).comparison.conflict,true);
 assert.equal((await request('/api/issue',{name:'Demo',district:'Pune',income:10})).status,403);
 const publicLog=String((await request('/api/public-log')).bytes);assert.ok(!publicLog.includes('Demo Citizen'));assert.ok(!publicLog.includes('income'));assert.ok(!publicLog.includes(bundle.nonce));
 }finally{app.log.close();rmSync(dir,{recursive:true,force:true});}
});

