import {verifyBundle,verifyConflict} from './crypto.mjs';
const flip=s=>{const b=Buffer.from(s,'base64');b[0]^=1;return b.toString('base64');};
export const scenarios=[
 {id:'original',title:'Original evidence',category:'Baseline',description:'Validate the unchanged receipt using the trusted issuer and log keys.'},
 {id:'document',title:'Altered income',category:'Document attack',description:'Change the income in a local copy while retaining the genuine signed commitment.'},
 {id:'issuer',title:'Forged issuer signature',category:'Signature attack',description:'Flip a byte in the issuer signature without access to the issuer key.'},
 {id:'inclusion',title:'Corrupted Merkle proof',category:'Proof attack',description:'Substitute an invalid inclusion path for a genuine signed event.'},
 {id:'checkpoint',title:'Modified checkpoint',category:'Log attack',description:'Change the signed Merkle root without producing a valid log signature.'},
 {id:'historical',title:'Historical / revoked version',category:'Lifecycle',description:'Verify the old evidence and independently show the latest signed version in the server view.'},
 {id:'fork',title:'Dishonest log fork',category:'Equivocation',description:'Compare two different signed roots for the same log and event count.'}
];
export function latestObservation(log,verification){
 if(verification.verdict!=='VERIFIED'||!verification.recordId)return null;
 const row=log.latest(verification.recordId);if(!row)return null;
 const latest=log.bundle(verification.recordId),check=verifyBundle(latest,log.trust);
 if(check.verdict!=='VERIFIED')return null;
 return {version:row.version,action:row.action,observedAt:new Date().toISOString(),checkpointSize:check.checkpointSize,proofVerified:true,isHistorical:verification.version!==row.version,scope:'Latest signed event in this server view, not a global guarantee of freshness.'};
}
export function runAttack(log,id,recordId,savedFork){
 const scenario=scenarios.find(s=>s.id===id);if(!scenario)throw Error('Unknown demo scenario');
 if(id==='fork'){if(!savedFork)throw Error('No controlled fork available');return {scenario,kind:'conflict',evidence:savedFork,comparison:verifyConflict(savedFork.A,savedFork.B,log.trust)};}
 let original=recordId?log.bundle(recordId):log.records().length?log.bundle((log.records().find(x=>x.action!=='REVOKED')||log.records()[0]).id):null;
 if(id==='historical'){
   const historical=log.records().find(x=>x.action==='REVOKED'&&x.version>1)||log.records().find(x=>x.version>1);
   if(!historical)throw Error('Append a correction or revocation before running this scenario.');
   original=log.bundle(historical.id,1);
 }
 if(!original)throw Error('Issue a synthetic record first');
 const test=structuredClone(original);let record=test.record,description='Identical evidence retained.';
 if(id==='document'){const r=JSON.parse(record),old=r.income;r.income=old+250000;record=JSON.stringify(r);description='Annual income changed from INR '+old.toLocaleString('en-IN')+' to INR '+r.income.toLocaleString('en-IN')+'.';}
 if(id==='issuer'){test.event.signature=flip(test.event.signature);description='One signature byte changed; signed event hash also changes.';}
 if(id==='inclusion'){test.proof=[...test.proof,'0'.repeat(64)];description='An additional counterfeit sibling hash was inserted.';}
 if(id==='checkpoint'){test.checkpoint.body.root=(test.checkpoint.body.root[0]==='0'?'1':'0')+test.checkpoint.body.root.slice(1);description='One root nibble changed while the original signature was retained.';}
 if(id==='historical')description='An authentic historical receipt is not proof of the current record status.';
 const baseline=verifyBundle(original,log.trust),result=verifyBundle(test,log.trust,record);
 return {scenario,kind:'bundle',baseline,result,description,latest:latestObservation(log,result),recordId:original.event.body.recordId,version:original.event.body.version,originalBundle:original,testBundle:test,submittedRecord:record};
}

