import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {qrMatrix,qrCodewords,qrSvg} from '../qr.mjs';
import {merkleView} from '../merkle-view.mjs';
import {sha,root,verifyBundle} from '../crypto.mjs';
import {createApp,explain} from '../server.mjs';
import {validateObservation,observe} from '../monitor-cli.mjs';
import {TrustLog} from '../store.mjs';

test('QR byte mode independently reconstructs locator data and validates all Reed-Solomon syndromes',()=>{
 const locator='https://btl.example/citizen?record=41f20d32-94c9-4e5f-ad3f-f5e34a9af5ae&v=2',matrix=qrMatrix(locator),words=qrCodewords(locator);
 assert.equal(matrix.length,41);assert.equal(words.length,172);assert.match(qrSvg(locator),/viewBox="0 0 49 49"/);
 const isReserved=(x,y)=>(x<9&&y<9)||(x>=33&&y<9)||(x<9&&y>=33)||(x===6||y===6)||(x>=32&&x<=36&&y>=32&&y<=36);
 const bits=[];for(let right=40;right>0;right-=2){if(right===6)right=5;const up=((right+1)&2)===0;for(let row=0;row<41;row++){const y=up?40-row:row;for(const x of [right,right-1])if(!isReserved(x,y))bits.push(Number(matrix[y][x]!==((x+y)%2===0)));}}
 assert.equal(bits.length,1383);const decoded=Array.from({length:172},(_,i)=>bits.slice(i*8,i*8+8).reduce((a,b)=>(a<<1)|b,0));assert.deepEqual(decoded,words);
 const blocks=[[],[]];for(let i=0;i<172;i++)blocks[i%2].push(decoded[i]);const data=[...blocks[0].slice(0,68),...blocks[1].slice(0,68)];const d=data.flatMap(b=>Array.from({length:8},(_,k)=>(b>>>(7-k))&1));const n=(i,k)=>d.slice(i,i+k).reduce((a,b)=>(a<<1)|b,0);assert.equal(n(0,4),4);assert.equal(n(4,8),Buffer.byteLength(locator));assert.equal(Buffer.from(Array.from({length:n(4,8)},(_,i)=>n(12+i*8,8))).toString(),locator);
 const mult=(a,b)=>{let c=0;while(b){if(b&1)c^=a;b>>=1;a<<=1;if(a&256)a^=0x11d;}return c;};for(const block of blocks){let x=1;for(let k=0;k<18;k++){let y=0;for(const b of block)y=mult(y,x)^b;assert.equal(y,0);x=mult(x,2);}}
 assert.throws(()=>qrMatrix('X'.repeat(135)));
});
test('Interactive Merkle tree uses genuine root and full proof even when collapsed',()=>{
 const leaves=Array.from({length:67},(_,i)=>sha('test-v2:'+i));const r=merkleView(leaves,38);assert.equal(r.root,root(leaves));assert.equal(r.index,38);assert.equal(r.verified,true);assert.equal(r.tree.contains,true);assert.ok(r.proof.length>0);assert.equal(merkleView([]).tree,null);assert.throws(()=>merkleView(leaves,67));
});
test('Public endpoints: route separation, seeded records, protected signing and QR locator',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'btl-v2-')),token='test-only-demo-access-code';const {server,log}=createApp({dataDir:dir,publicMode:true,publicUrl:'https://btl.example',token,seed:true});
 const request=(path,body,headers={})=>new Promise(resolve=>{const req=Readable.from(body===undefined?[]:[Buffer.from(JSON.stringify(body))]);req.url=path;req.method=body===undefined?'GET':'POST';req.headers={'content-type':'application/json',origin:'https://btl.example',...headers};let status,returnedHeaders;const res={writeHead:(s,h)=>{status=s;returnedHeaders=h;},end:v=>resolve({status,headers:returnedHeaders,text:String(v??'')})};server.emit('request',req,res);});
 try{for(const route of ['/issuer','/citizen','/monitor'])assert.equal((await request(route)).status,200);const state=JSON.parse((await request('/api/state')).text);assert.equal(state.authorized,false);assert.equal(state.records.length,3);assert.equal(state.events.length,5);const id=state.records[0].id;const target=JSON.parse((await request(`/api/records/${id}/locator?version=1`)).text);assert.equal(target.locator,`https://btl.example/citizen?record=${id}&v=1`);assert.equal((await request(`/api/records/${id}/qr?version=1`)).headers['Content-Type'],'image/svg+xml; charset=utf-8');assert.equal((await request(`/api/records/${id}/bundle?version=0`)).status,400);
 const input={name:'Demo Citizen C',district:'Pune',income:180000};assert.equal((await request('/api/issue',input)).status,403);assert.equal((await request('/api/issue',input,{'x-demo-token':token,origin:'https://other.example'})).status,403);const issued=await request('/api/issue',input,{'x-demo-token':token});assert.equal(issued.status,201);assert.equal(verifyBundle(JSON.parse(issued.text),log.trust).verdict,'VERIFIED');assert.equal(JSON.parse((await request('/api/merkle?index=2')).text).verified,true);assert.equal(JSON.parse((await request('/api/health')).text).version,'5.0.0');
 }finally{log.close();rmSync(dir,{recursive:true,force:true});}
});
test('Gemini integration sends only sanitized evidence, supports fallback and never changes verdict',async()=>{
 const prior=process.env.GEMINI_API_KEY;process.env.GEMINI_API_KEY='mock-key-not-valid';const verdict={verdict:'FAILED',checks:[{id:'CHECK-02',name:'Document match',ok:false,detail:'PRIVATE DEMO NAME'}],scope:'Saved checkpoint only',record:'PRIVATE DEMO DATA'};
 try{const r=await explain(verdict,'mr',{fetcher:async(url,options)=>{assert.match(url,/generativelanguage.googleapis.com/);assert.equal(options.headers['x-goog-api-key'],'mock-key-not-valid');assert.ok(options.body.includes('CHECK-02'));assert.ok(!options.body.includes('PRIVATE DEMO'));return {ok:true,json:async()=>({candidates:[{content:{parts:[{text:'CHECK-02 mismatch.'}]}}]})};}});assert.match(r.source,/Gemini/);assert.equal(verdict.verdict,'FAILED');const f=await explain(verdict,'en',{fetcher:async()=>{throw Error('network unavailable')}});assert.match(f.source,/unavailable/);assert.match(f.text,/CHECK-02/);assert.match((await explain(verdict,'en',{allowGemini:false})).source,/Local/);}finally{if(prior===undefined)delete process.env.GEMINI_API_KEY;else process.env.GEMINI_API_KEY=prior;}
});
test('Standalone monitor verifies pinned observations, growth, rollback and conflicting roots',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'btl-standalone-monitor-')),log=new TrustLog(dir);
 try{const fixture={name:'Demo Citizen X',district:'Pune',income:100000};log.issue(fixture);const a=log.checkpoint();assert.equal(validateObservation(null,a,null,log.trust).accepted,true);log.issue({...fixture,name:'Demo Citizen Y'});const b=log.checkpoint(),proof=log.consistency(1);assert.equal(validateObservation(a,b,proof,log.trust).reason,'CONSISTENT_GROWTH');assert.equal(validateObservation(b,a,null,log.trust).reason,'ROLLBACK_REJECTED');const fork=log.simulateFork();assert.equal(validateObservation(fork.A,fork.B,null,log.trust).reason,'EQUIVOCATION');const check=await observe('https://btl.example',a,log.trust,async url=>({ok:true,json:async()=>url.pathname==='/api/public-log'?{checkpoint:b}:proof}));assert.equal(check.accepted,true);}
 finally{log.close();rmSync(dir,{recursive:true,force:true});}
});
