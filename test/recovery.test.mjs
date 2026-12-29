import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {webcrypto} from 'node:crypto';
import {runInNewContext} from 'node:vm';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {TrustLog} from '../store.mjs';
import {verifyBundle} from '../crypto.mjs';
const element=()=>({style:{},children:[],files:[],append(...x){this.children.push(...x)},replaceChildren(){this.children=[]},click(){}});
const template=readFileSync(new URL('../public/offline.html',import.meta.url),'utf8');
const app=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
const handler=app.split("case 'save-recovery':{")[1].split('break;')[0];
async function openKit(b,trust,copy){
 let blob;
 const els={},document={createElement:element,querySelector:s=>els[s]??=element()};
 const context={document,crypto:webcrypto,TextEncoder,TextDecoder,atob,Uint8Array,Blob,URL:{createObjectURL:x=>{blob=x;return 'blob:test'}},setTimeout(){}};
 await runInNewContext('(async()=>{'+handler+'})()', {...context,bundle:b,result:{verdict:'VERIFIED'},$:()=>({value:b.record}),toast(){},fetch:async path=>{
 assert.equal(path,'/offline.html');return {ok:true,text:async()=>template.replace('__PINNED_KEYS__',JSON.stringify(trust))}}});
 const html=await blob.text();
 assert.equal(html.match(/<\/script>/g).length,1);
 assert.ok(!html.includes('PRIVATE KEY'));
 runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1],context);
 if(copy)els['#record'].files=[{arrayBuffer:async()=>new TextEncoder().encode(copy).buffer}];
 await els['#verify'].onclick();
 const flattened=x=>[x,...x.children.flatMap(flattened)];
 const rows=flattened(els['#result']);
 return {text:rows.map(x=>x.textContent).join(' '),exportProof:async()=>{rows.find(x=>x.textContent==='Export original proof').onclick();return JSON.parse(await blob.text())}};
}
test('Single-file recovery verifies offline, isolates a disputed copy and re-exports the original signed proof',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'btl-kit-')),log=new TrustLog(dir);
 try{
 const b=log.issue({name:'Demo Citizen',district:'Pune',income:240000});
 b.note='</script><script> invalid markup';
 const ok=await openKit(b,log.trust);
 assert.match(ok.text,/Evidence verified/);
 const diff=await openKit(b,log.trust,b.record.replace('240000','900000'));
 assert.match(diff.text,/income \| Saved: 240000 \| Compared: 900000/);
 const recovered=await diff.exportProof();
 assert.deepEqual(recovered,b);
 assert.equal(verifyBundle(recovered,log.trust).verdict,'VERIFIED');
 const rev=log.issue({reason:'Demo revocation'},'REVOKED',b.event.body.recordId);
 assert.match((await openKit(rev,log.trust)).text,/records a revocation/);
 b.record+=' ';
 const bad=await openKit(b,log.trust);
 assert.match(bad.text,/Verification failed/);
 assert.doesNotMatch(bad.text,/Export original proof/);
 }finally{log.close();rmSync(dir,{recursive:true,force:true})}
});
