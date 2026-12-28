import { readFileSync,writeFileSync,existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { validCheckpoint,verifyConflict,verifyConsistency } from './crypto.mjs';

export function validateObservation(previous,next,proof,keys){
 if(!validCheckpoint(next,keys))return {accepted:false,reason:'UNTRUSTED_CHECKPOINT'};
 if(!previous)return {accepted:true,reason:'FIRST_PINNED_OBSERVATION'};
 if(!validCheckpoint(previous,keys))return {accepted:false,reason:'INVALID_RETAINED_CHECKPOINT'};
 if(next.body.size<previous.body.size)return {accepted:false,reason:'ROLLBACK_REJECTED'};
 if(next.body.size===previous.body.size){const conflict=verifyConflict(previous,next,keys);return conflict.conflict?{accepted:false,reason:'EQUIVOCATION',evidence:{schema:'btl.conflict.v1',A:previous,B:next,comparison:conflict}}:{accepted:true,reason:'MATCHING_CHECKPOINT'};}
 const good=proof&&proof.oldSize===previous.body.size&&proof.newSize===next.body.size&&proof.oldRoot===previous.body.root&&proof.newRoot===next.body.root&&verifyConsistency(previous.body.size,next.body.size,previous.body.root,next.body.root,proof.proof);
 return {accepted:Boolean(good),reason:good?'CONSISTENT_GROWTH':'INCONSISTENT_OR_RACING_GROWTH'};
}
export async function observe(base,previous,keys,fetcher=fetch){
 const endpoint=new URL(base);if(!['http:','https:'].includes(endpoint.protocol))throw Error('Use an HTTP(S) log URL');
 const read=async p=>{const r=await fetcher(new URL(p,endpoint.origin),{signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error('Log endpoint unavailable');return r.json();};
 const {checkpoint}=await read('/api/public-log');let proof=null;if(previous&&checkpoint?.body?.size>previous.body.size)proof=await read('/api/consistency?from='+previous.body.size);
 return {...validateObservation(previous,checkpoint,proof,keys),checkpoint};
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]){
 const [cmd,...args]=process.argv.slice(2),read=p=>JSON.parse(readFileSync(p,'utf8'));
 try{if(cmd==='capture'&&args.length===3){const [url,keyPath,out]=args,keys=read(keyPath),old=existsSync(out)?read(out).checkpoint:null,result=await observe(url,old,keys);if(result.accepted)writeFileSync(out,JSON.stringify({schema:'btl.monitor.v1',observedAt:new Date().toISOString(),checkpoint:result.checkpoint},null,2));else if(result.evidence)writeFileSync(out+'.conflict.json',JSON.stringify(result.evidence,null,2));console.log(JSON.stringify({accepted:result.accepted,reason:result.reason,checkpoint:result.checkpoint},null,2));process.exitCode=result.accepted?0:1;}
 else if(cmd==='compare'&&args.length===4){const [left,right,keyPath,out]=args,a=read(left),b=read(right),A=a.checkpoint||a,B=b.checkpoint||b,comparison=verifyConflict(A,B,read(keyPath));if(comparison.conflict)writeFileSync(out,JSON.stringify({schema:'btl.conflict.v1',A,B,comparison},null,2));console.log(JSON.stringify(comparison,null,2));process.exitCode=comparison.conflict?0:1;}
 else throw Error('Usage: node monitor-cli.mjs capture <log-url> <trusted-keys.json> <monitor-view.json>\n       node monitor-cli.mjs compare <view-a.json> <view-b.json> <trusted-keys.json> <conflict.json>');}
 catch(e){console.error(e.message);process.exitCode=2;}
}
