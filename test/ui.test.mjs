import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {Readable} from 'node:stream';
import {setImmediate} from 'node:timers/promises';
import {createApp} from '../server.mjs';

test('Frontend module renders independent workspaces, tree, QR lookup and verified evidence',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'btl-ui-')),{server,log}=createApp({dataDir:dir,seed:true});
 const handlers={},elements=new Map(),element=()=>({innerHTML:'',textContent:'',className:'',classList:{toggle(){}},querySelectorAll(){return [];}});
 const get=s=>{if(s==='#record-bytes')return null;if(!elements.has(s))elements.set(s,element());return elements.get(s);};
 Object.assign(globalThis,{document:{querySelector:get,querySelectorAll:()=>[],addEventListener:(name,fn)=>{handlers[name]=fn;}},sessionStorage:{getItem:()=>null,setItem(){},removeItem(){}},location:{pathname:'/issuer',hash:'',search:''},window:{history:{pushState(_a,_b,url){const u=new URL(url,'http://localhost:3001');Object.assign(location,{pathname:u.pathname,hash:u.hash,search:u.search})}},addEventListener(){},scrollTo(){}}});
 const originalFetch=globalThis.fetch;
 globalThis.fetch=(path,options={})=>new Promise(resolve=>{const req=Readable.from(options.body?[Buffer.from(options.body)]:[]);req.url=path;req.method=options.method||'GET';req.headers={'content-type':'application/json',host:'localhost:3001',origin:'http://localhost:3001'};let status;const res={writeHead:s=>{status=s},end:v=>resolve({ok:status>=200&&status<300,json:async()=>JSON.parse(v)})};server.emit('request',req,res);});
 const click=async dataset=>handlers.click({target:{closest:()=>({dataset})},preventDefault(){}});
 try{await import('../public/app.js');assert.match(get('#content').innerHTML,/Issuer command centre/);assert.match(get('#content').innerHTML,/workflow-strip/); assert.match(get('#content').innerHTML,/trust-cube/); assert.match(get('#content').innerHTML,/hero-checkpoint/); await click({action:'open-lab'}); await setImmediate(); await setImmediate(); assert.match(get('#content').innerHTML,/Security attack lab/); assert.match(get('#content').innerHTML,/Altered income/); await click({action:'lab-run'}); assert.match(get('#content').innerHTML,/Tampering detected/); await click({action:'lab-select',scenario:'fork'}); await click({action:'lab-run'}); assert.match(get('#content').innerHTML,/Signed split view detected/); assert.match(get('#content').innerHTML,/fork-stage/);
 await click({action:'open-demo'});
 await click({action:'demo-run'});
 assert.match(get('#content').innerHTML,/4\/4/);
 for(const [step,label] of ['Receipt verified','Changed income detected','Earlier version verified','Conflicting roots detected'].entries()){
  await click({action:'demo-scene',step});
  assert.ok(get('#content').innerHTML.includes(label),label);
 }
 const working=globalThis.fetch;
 globalThis.fetch=(path,opts)=>JSON.parse(opts.body).scenario==='original'?Promise.reject(Error('Offline')):working(path,opts);
 await click({action:'demo-run'});
 assert.match(get('#content').innerHTML,/Offline/);
 await click({action:'demo-scene',step:1});
 assert.match(get('#content').innerHTML,/original changed or was unavailable/);
 globalThis.fetch=working;
 await click({role:'monitor'});assert.match(get('#content').innerHTML,/Independent log monitors/);
 await click({page:'tree'});await setImmediate();await setImmediate();assert.match(get('#content').innerHTML,/Interactive commitment tree/);assert.match(get('#content').innerHTML,/PROOF VERIFIED/); assert.match(get('#content').innerHTML,/merkle-space/); await click({action:'tree-mode',mode:'2d'}); assert.match(get('#content').innerHTML,/tree-node/); await click({action:'tree-mode',mode:'3d'}); assert.match(get('#content').innerHTML,/merkle-space/);
 await click({role:'citizen'});assert.match(get('#content').innerHTML,/Find by QR or record ID/);await click({action:'lookup'});assert.match(get('#content').innerHTML,/Available synthetic records/);
 const id=log.records()[0].id;await handlers.change({target:{id:'record-select',value:id}});assert.match(get('#content').innerHTML,/Evidence verified/);assert.match(get('#content').innerHTML,/Scan to identify this record/);assert.ok(get('#content').innerHTML.includes(`/api/records/${id}/qr`)); assert.match(get('#content').innerHTML,/Download certificate PDF/);
 }finally{globalThis.fetch=originalFetch;for(const k of ['document','sessionStorage','location','window'])delete globalThis[k];log.close();rmSync(dir,{recursive:true,force:true});}
});

