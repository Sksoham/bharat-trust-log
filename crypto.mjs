import { createHash, randomBytes, sign, verify, createPublicKey } from 'node:crypto';

export const canonical = value => {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '['+value.map(canonical).join(',')+']';
  return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';
};
export const sha = (...bytes) => createHash('sha256').update(Buffer.concat(bytes.map(b=>Buffer.from(b)))).digest('hex');
const hex = s => Buffer.from(s,'hex');
export const isHash = s => typeof s==='string' && /^[a-f0-9]{64}$/.test(s);
export const nonce = () => randomBytes(32).toString('hex');
export const commit = (record, salt) => sha('BTL:record:v1\0',hex(salt),record);
export const leaf = event => sha(Buffer.from([0]),canonical(event));
export const node = (left,right) => sha(Buffer.from([1]),hex(left),hex(right));
export const empty = sha('');
export const signObject = (key, domain, object) => sign(null, Buffer.from(domain+'\0'+canonical(object)), key).toString('base64');
export const verifyObject = (key,domain,object,signature) => {
  try { return typeof signature==='string' && verify(null,Buffer.from(domain+'\0'+canonical(object)),createPublicKey(key),Buffer.from(signature,'base64')); } catch { return false; }
};
const split = n => 2**Math.floor(Math.log2(n-1));
export function root(leaves) {
  if (!leaves.length) return empty;
  if (leaves.length===1) return leaves[0];
  const k=split(leaves.length); return node(root(leaves.slice(0,k)),root(leaves.slice(k)));
}
export function inclusion(leaves,i) {
  if (!Number.isInteger(i)||i<0||i>=leaves.length) throw Error('Invalid leaf index');
  if(leaves.length===1) return [];
  const k=split(leaves.length);
  return i<k ? [...inclusion(leaves.slice(0,k),i),root(leaves.slice(k))] : [...inclusion(leaves.slice(k),i-k),root(leaves.slice(0,k))];
}
export function verifyInclusion(hash,index,size,proof,expected) {
  if (![index,size].every(Number.isSafeInteger)||size<1||index<0||index>=size||!Array.isArray(proof)||!proof.every(isHash)||!isHash(hash)||!isHash(expected)) return false;
  let p=0;
  const walk=(i,n)=>{ if(n===1)return hash; const k=split(n); if(i<k){const l=walk(i,k);return node(l,proof[p++]);} const r=walk(i-k,n-k);return node(proof[p++],r); };
  try{return walk(index,size)===expected&&p===proof.length;}catch{return false;}
}
export function consistency(leaves,m) {
  if(!Number.isSafeInteger(m)||m<0||m>leaves.length) throw Error('Invalid old size');
  if(m===0||m===leaves.length)return [];
  const sub=(a,l,b)=>{if(a===l.length)return b?[]:[root(l)];const k=split(l.length);return a<=k?[...sub(a,l.slice(0,k),b),root(l.slice(k))]:[...sub(a-k,l.slice(k),false),root(l.slice(0,k))];};
  return sub(m,leaves,true);
}
export function verifyConsistency(m,n,oldRoot,newRoot,proof) {
  if(![m,n].every(Number.isSafeInteger)||m<0||n<m||!isHash(oldRoot)||!isHash(newRoot)||!Array.isArray(proof)||!proof.every(isHash))return false;
  if(m===0)return oldRoot===empty&&proof.length===0;
  if(m===n)return oldRoot===newRoot&&proof.length===0;
  let fn=m-1,sn=n-1,p=0;
  while(fn%2===1){fn=Math.floor(fn/2);sn=Math.floor(sn/2);}
  let fr,sr;if(fn===0)fr=sr=oldRoot;else fr=sr=proof[p++];
  if(!fr)return false;
  for(;p<proof.length;p++){
    if(sn===0)return false;const c=proof[p];
    if(fn%2===1||fn===sn){fr=node(c,fr);sr=node(c,sr);while(fn!==0&&fn%2===0){fn=Math.floor(fn/2);sn=Math.floor(sn/2);}}
    else sr=node(sr,c);
    fn=Math.floor(fn/2);sn=Math.floor(sn/2);
  }
  return sn===0&&fr===oldRoot&&sr===newRoot;
}
export function validCheckpoint(cp,keys) {
  if(!cp||!keys||!cp.body)return false;const b=cp.body;
  return b.logId===keys.logId&&Number.isSafeInteger(b.size)&&b.size>=0&&isHash(b.root)&&typeof b.issuedAt==='string'&&verifyObject(keys.log,'BTL:checkpoint:v1',b,cp.signature);
}
export function verifyBundle(bundle,keys,overrideRecord) {
  const b=bundle||{},e=b.event||{},cp=b.checkpoint||{},r=overrideRecord===undefined?b.record:overrideRecord;
  const validEvent=e.body?.schema==='btl.event.v1'&&typeof e.body.recordId==='string'&&Number.isSafeInteger(e.body.version)&&e.body.version>0&&['ISSUED','CORRECTED','REVOKED'].includes(e.body.action)&&isHash(e.body.commitment);
  let match=false;try{match=typeof r==='string'&&isHash(b.nonce)&&validEvent&&commit(r,b.nonce)===e.body.commitment;}catch{}
  const checks=[
    {id:'CHECK-01',name:'Issuer signature',ok:Boolean(validEvent&&verifyObject(keys?.issuer,'BTL:event:v1',e.body,e.signature)),detail:'Event signed by the pinned issuer key'},
    {id:'CHECK-02',name:'Document match',ok:match,detail:'Exact submitted bytes and nonce match the signed commitment'},
    {id:'CHECK-03',name:'Log checkpoint',ok:validCheckpoint(cp,keys),detail:'Checkpoint signature verified against the pinned log key'},
    {id:'CHECK-04',name:'Log inclusion',ok:Boolean(validEvent&&cp.body&&verifyInclusion(leaf(e),b.index,cp.body.size,b.proof,cp.body.root)),detail:'Signed event is included in the saved Merkle root'}
  ];
  const ok=checks.every(c=>c.ok);
  return {verdict:ok?'VERIFIED':'FAILED',checks,recordId:e.body?.recordId||null,version:e.body?.version||null,action:e.body?.action||null,checkpointSize:cp.body?.size??null,scope:'Verifies integrity against the saved checkpoint only. Later updates and truth of the original data are not checked.'};
}
export function verifyConflict(a,b,keys){
  const signedA=validCheckpoint(a,keys),signedB=validCheckpoint(b,keys);
  const sameLogAndSize=Boolean(signedA&&signedB&&a.body.logId===b.body.logId&&a.body.size===b.body.size);
  return {signedA,signedB,sameLogAndSize,conflict:sameLogAndSize&&a.body.root!==b.body.root};
}
