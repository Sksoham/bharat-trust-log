import { readFileSync } from 'node:fs';
import { verifyBundle,verifyConflict } from './crypto.mjs';
const [kind,bundlePath,keyPath,recordPath]=process.argv.slice(2);
try{
 if(!['bundle','conflict'].includes(kind)||!bundlePath||!keyPath)throw Error('Usage: node cli.mjs bundle proof.json trusted-keys.json [record.json]\n       node cli.mjs conflict evidence.json trusted-keys.json');
 const b=JSON.parse(readFileSync(bundlePath,'utf8')),keys=JSON.parse(readFileSync(keyPath,'utf8'));
 const result=kind==='bundle'?verifyBundle(b,keys,recordPath?readFileSync(recordPath,'utf8'):undefined):verifyConflict(b.A,b.B,keys);
 console.log(JSON.stringify(result,null,2));process.exitCode=(kind==='bundle'?result.verdict==='VERIFIED':result.conflict)?0:1;
}catch(e){console.error(e.message);process.exitCode=2;}
