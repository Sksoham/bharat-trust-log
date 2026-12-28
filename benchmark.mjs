import { performance } from 'node:perf_hooks';
import {sha,root,inclusion,verifyInclusion,consistency,verifyConsistency} from './crypto.mjs';
const rows=[];
for(const n of [1000,10000,100000]){const leaves=Array.from({length:n},(_,i)=>sha('synthetic-leaf:'+i)),i=Math.floor(n*0.61),m=Math.floor(n/2);let t=performance.now();const r=root(leaves);const rootMs=performance.now()-t;t=performance.now();const p=inclusion(leaves,i);const proofMs=performance.now()-t;t=performance.now();const passed=verifyInclusion(leaves[i],i,n,p,r);const verifyMs=performance.now()-t;const cp=consistency(leaves,m);const consistencyPassed=verifyConsistency(m,n,root(leaves.slice(0,m)),r,cp);rows.push({leaves:n,rootMs:+rootMs.toFixed(2),proofBuildMs:+proofMs.toFixed(2),verificationMs:+verifyMs.toFixed(3),inclusionHashes:p.length,proofBytes:p.length*32,consistencyHashes:cp.length,passed,consistencyPassed});}
console.table(rows);if(rows.some(r=>!r.passed||!r.consistencyPassed))process.exitCode=1;
