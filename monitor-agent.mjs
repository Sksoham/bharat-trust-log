import { readFileSync, writeFileSync, renameSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { observe } from './monitor-cli.mjs';
import { setTimeout as sleep } from 'node:timers/promises';

export const atomicJson=(path,data)=>{mkdirSync(dirname(resolve(path)),{recursive:true});const tmp=path+'.'+process.pid+'.tmp';writeFileSync(tmp,JSON.stringify(data,null,2));renameSync(tmp,path);};
export async function captureOnce(url,keys,out,{fetcher=fetch,clock=()=>new Date().toISOString()}={}){
 const retained=existsSync(out)?JSON.parse(readFileSync(out,'utf8')):null;
 const result=await observe(url,retained?.checkpoint||null,keys,fetcher);
 if(result.accepted)atomicJson(out,{schema:'btl.monitor.v1',observedAt:clock(),checkpoint:result.checkpoint,reason:result.reason});
 if(result.evidence)atomicJson(out+'.conflict.json',result.evidence);
 atomicJson(out+'.status.json',{observedAt:clock(),accepted:result.accepted,reason:result.reason,checkpointSize:result.checkpoint?.body?.size??null});
 return result;
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]){
 const [url,keyPath,out,...flags]=process.argv.slice(2);const once=flags.includes('--once'),rawInterval=flags.find(x=>x.startsWith('--interval='))?.split('=')[1]||'15',interval=Number(rawInterval);
 if(!url||!keyPath||!out||!Number.isFinite(interval)||interval<5||interval>3600){console.error('Usage: node monitor-agent.mjs <log-url> <trusted-keys.json> <observation.json> [--once] [--interval=15]');process.exit(2);}
 const keys=JSON.parse(readFileSync(keyPath,'utf8'));if(keys.schema!=='btl.keys.v1'||!keys.log||!keys.logId)throw Error('A trusted keys file is required.');
 do{
  try{const result=await captureOnce(url,keys,out);console.log(new Date().toISOString(),result.reason,'size',result.checkpoint?.body?.size??'?');if(once)process.exitCode=result.accepted?0:1;}
  catch(err){console.error(new Date().toISOString(),err.message);if(once)process.exitCode=2;}
  if(!once)await sleep(interval*1000);
 }while(!once);
}
