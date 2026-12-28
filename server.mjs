import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join,dirname } from 'node:path';
import { TrustLog } from './store.mjs';
import { verifyBundle,verifyConflict } from './crypto.mjs';
import { qrSvg } from './qr.mjs';
import { certificatePdf } from './certificate.mjs';
import { runAttack,scenarios,latestObservation } from './attack-lab.mjs';
import { createCloudApp } from './cloud-state.mjs';
import { merkleView } from './merkle-view.mjs';
import { timingSafeEqual,createHash } from 'node:crypto';

const here=dirname(fileURLToPath(import.meta.url));
export const localExplain=(v,lang='en')=>{
  const ok=v.verdict==='VERIFIED',ids=v.checks.filter(c=>!c.ok).map(c=>c.id).join(', ');
  if(lang==='hi')return `${ok?'रिकॉर्ड की अखंडता सत्यापित है।':'रिकॉर्ड सत्यापन विफल रहा। विफल जाँच: '+ids+'.'} यह परिणाम केवल सहेजे गए चेकपॉइंट के लिए है। बाद के बदलाव या मूल जानकारी की सत्यता की जाँच नहीं हुई है।`;
  if(lang==='mr')return `${ok?'नोंदीची अखंडता पडताळली आहे.':'नोंद पडताळणी अयशस्वी झाली. अयशस्वी तपासण्या: '+ids+'.'} हा निकाल फक्त जतन केलेल्या चेकपॉइंटसाठी आहे. नंतरचे बदल किंवा मूळ माहितीची सत्यता तपासलेली नाही.`;
  return `${ok?'The record passed all four integrity checks.':'The record failed verification. Failed checks: '+ids+'.'} This result applies only to the saved checkpoint. Later updates and the truth of the original information are not checked.`;
};
export async function explain(v,lang,{allowGemini=true,fetcher=fetch}={}){
  const fallback={source:'Local evidence explanation',text:localExplain(v,lang)};
  if(!allowGemini||!process.env.GEMINI_API_KEY)return fallback;
  const evidence={verdict:v.verdict,checks:v.checks.map(({id,name,ok})=>({id,name,ok})),scope:v.scope};
  try{const model=process.env.GEMINI_MODEL||'gemini-3.8-flash';if(!/^[a-z0-9.-]+$/i.test(model))throw Error('Bad model');
    const response=await fetcher(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,{method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':process.env.GEMINI_API_KEY},signal:AbortSignal.timeout(12000),body:JSON.stringify({systemInstruction:{parts:[{text:'Explain the supplied deterministic evidence in simple language. Never revise the verdict, infer authenticity of original information, or claim current validity. Cite failed check IDs exactly. No personal data. Keep under 90 words.'}]},contents:[{parts:[{text:JSON.stringify({language:{en:'English',hi:'Hindi',mr:'Marathi'}[lang]||'English',evidence})}]}],generationConfig:{maxOutputTokens:300}})});
    if(!response.ok)throw Error('Gemini unavailable');const data=await response.json(),text=data.candidates?.[0]?.content?.parts?.filter(p=>p.text&&!p.thought).map(p=>p.text).join('\n');if(!text)throw Error('Empty response');return {source:'Gemini explanation · AI generated',text};
  }catch{return {...fallback,source:'Local evidence explanation · Gemini unavailable'};}
}
const security={'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"};
const json=(res,data,status=200)=>{res.writeHead(status,{...security,'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));};
const send=(res,bytes,type,filename)=>{res.writeHead(200,{...security,'Content-Type':type,'Cache-Control':'no-store',...(filename?{'Content-Disposition':`attachment; filename="${filename}"`}:{})});res.end(bytes);};
async function body(req){let n=0,chunks=[];for await(const c of req){n+=c.length;if(n>2_000_000)throw Error('Request too large');chunks.push(c);}return JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}');}
export function createApp({dataDir=process.env.BTL_DATA_DIR||join(here,'data'),publicMode=process.env.BTL_PUBLIC==='1',publicUrl=process.env.BTL_PUBLIC_URL||process.env.RENDER_EXTERNAL_URL||'',token=process.env.BTL_DEMO_TOKEN||'',seed=process.env.BTL_SEED==='1',durable=null}={}){
 const log=new TrustLog(dataDir);
 const origin=publicUrl?new URL(publicUrl).origin:'';
 if(publicMode&&(!origin.startsWith('https://')||token.length<16))throw Error('Public mode requires BTL_PUBLIC_URL (HTTPS) and a BTL_DEMO_TOKEN of at least 16 characters.');
 if(seed&&log.records().length===0){const a=log.issue({name:'Demo Citizen A',district:'Pune',income:240000});log.issue({name:'Demo Citizen B',district:'Kolhapur',income:300000});log.issue({name:'Demo Citizen A',district:'Pune',income:260000,reason:'Synthetic clerical correction'},'CORRECTED',a.event.body.recordId);const c=log.issue({name:'Demo Citizen C',district:'Satara',income:180000});log.issue({reason:'Synthetic revocation for lifecycle demonstration'},'REVOKED',c.event.body.recordId);log.monitor('A',log.checkpoint());log.monitor('B',log.checkpoint());}
 // A saved controlled simulation is available to public viewers. Only the presenter can generate a new signed fork.
 const demoFork=publicMode&&seed&&log.leaves().length?log.simulateFork():null;
 const authorized=req=>!publicMode||Boolean(token&&timingSafeEqual(createHash('sha256').update(String(req.headers?.['x-demo-token']||'')).digest(),createHash('sha256').update(token).digest()));
 const currentOrigin=req=>origin||(req.headers?.host&&/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host)?'http://'+req.headers.host:`http://localhost:${process.env.PORT||3004}`);
 const writeProtected=p=>p==='/api/issue'||/\/api\/records\/[^/]+\/(correct|revoke)$/.test(p)||p==='/api/monitors/capture'||p==='/api/monitors/simulate';
 let geminiWindow=0,geminiCount=0;
 const mutate=async fn=>{const result=fn();if(durable)await durable.save(log);return result;};
 const handler=async(req,res)=>{try{
  if(durable?.failed)return json(res,{error:'Durable cloud state unavailable. Restart required.'},503);
  const url=new URL(req.url,'http://localhost'),p=url.pathname,m=req.method;
  if(m==='POST'&&req.headers){const reqOrigin=req.headers.origin;if(reqOrigin&&(publicMode?reqOrigin!==origin:!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(reqOrigin)))return json(res,{error:'Cross-origin writes are disabled'},403);if(!String(req.headers['content-type']||'').startsWith('application/json'))return json(res,{error:'JSON request required'},415);}
  if(m==='POST'&&writeProtected(p)&&!authorized(req))return json(res,{error:'Public demo is read-only without the presenter access code.'},403);
  if(m==='GET'&&['/','/issuer','/citizen','/monitor'].includes(p))return send(res,readFileSync(join(here,'public','index.html')),'text/html; charset=utf-8');
  if(m==='GET'&&['/app.js','/style.css','/spatial.js'].includes(p))return send(res,readFileSync(join(here,'public',p.slice(1))),p.endsWith('.js')?'text/javascript; charset=utf-8':'text/css; charset=utf-8');
  if(m==='GET'&&p==='/offline.html'){const template=readFileSync(join(here,'public','offline.html'),'utf8');return send(res,template.replace('__PINNED_KEYS__',JSON.stringify(log.trust)),'text/html; charset=utf-8','btl-offline-verifier.html');}
  if(m==='GET'&&p==='/api/keys')return json(res,log.trust);
  if(m==='GET'&&p==='/api/health')return json(res,{status:'ok',version:'5.0.0',storage:durable?'postgres-snapshot':'sqlite-local',mode:publicMode?'synthetic-public-demo':'local-demo',geminiConfigured:Boolean(process.env.GEMINI_API_KEY)});
  if(m==='GET'&&p==='/api/state')return json(res,{records:log.records(),events:log.publicEvents(),checkpoint:log.checkpoint(),monitors:log.monitorState(),demoFork,gemini:Boolean(process.env.GEMINI_API_KEY),publicMode,authorized:authorized(req),origin:currentOrigin(req)});
  if(m==='GET'&&p==='/api/merkle')return json(res,merkleView(log.leaves(),Number(url.searchParams.get('index')||0)));
  if(m==='GET'&&p==='/api/public-log')return json(res,{events:log.publicEvents(),checkpoint:log.checkpoint()});
  if(m==='GET'&&p==='/api/consistency')return json(res,log.consistency(Number(url.searchParams.get('from'))));
  if(m==='GET'&&p==='/api/lab/scenarios')return json(res,scenarios);
  if(m==='POST'&&p==='/api/lab/run'){const x=await body(req);const demo=x.scenario==='fork'?(authorized(req)?log.simulateFork():demoFork):null;return json(res,runAttack(log,x.scenario,x.recordId,demo));}
  if(m==='GET'&&p==='/api/monitors')return json(res,log.monitorState());
  const recordPath=p.match(/^\/api\/records\/([a-f0-9-]+)(?:\/(bundle|history|correct|revoke|qr|locator|pdf))?$/);
  if(recordPath){const [,id,action]=recordPath;const version=url.searchParams.has('version')?Number(url.searchParams.get('version')):undefined;if(version!==undefined&&(!Number.isSafeInteger(version)||version<1))throw Error('Invalid version');
    if(m==='GET'&&action==='history')return json(res,log.history(id));
    if(m==='GET'&&action==='bundle')return json(res,log.bundle(id,version));
    if(m==='GET'&&action==='pdf'){const b=log.bundle(id,version),locator=`${currentOrigin(req)}/citizen?record=${encodeURIComponent(id)}&v=${b.event.body.version}`;return send(res,certificatePdf(b,locator),'application/pdf',`btl-certificate-${id}-v${b.event.body.version}.pdf`);}
    if(m==='GET'&&(action==='qr'||action==='locator')){const b=log.bundle(id,version);const locator=`${currentOrigin(req)}/citizen?record=${encodeURIComponent(id)}&v=${b.event.body.version}`;return action==='qr'?send(res,qrSvg(locator),'image/svg+xml; charset=utf-8'):json(res,{locator,recordId:id,version:b.event.body.version,action:b.event.body.action,latestAction:log.latest(id)?.action,latestVersion:log.latest(id)?.version,scope:'QR locates a synthetic record version online; it is not a portable offline proof. Download the proof bundle for independent verification.'});}
    if(m==='POST'&&action==='correct'){const x=await body(req);return json(res,await mutate(()=>log.issue(x,'CORRECTED',id)),201);}
    if(m==='POST'&&action==='revoke'){const x=await body(req);return json(res,await mutate(()=>log.issue(x,'REVOKED',id)),201);}
  }
  if(m==='POST'&&p==='/api/issue'){const x=await body(req);return json(res,await mutate(()=>log.issue(x)),201);}
  if(m==='POST'&&p==='/api/verify'){const x=await body(req);const verification=verifyBundle(x.bundle,log.trust,x.record);return json(res,{...verification,latest:latestObservation(log,verification)});}
  if(m==='POST'&&p==='/api/explain'){const x=await body(req);const result=verifyBundle(x.bundle,log.trust,x.record);const now=Date.now();if(now-geminiWindow>60000){geminiWindow=now;geminiCount=0;}const allowGemini=authorized(req)&&geminiCount<12;if(allowGemini&&process.env.GEMINI_API_KEY)geminiCount++;return json(res,await explain(result,x.language,{allowGemini}));}
  if(m==='POST'&&p==='/api/monitors/capture'){const x=await body(req);return json(res,await mutate(()=>log.monitor(x.monitor,log.checkpoint())));}
  if(m==='POST'&&p==='/api/monitors/simulate')return json(res,log.simulateFork());
  if(m==='POST'&&p==='/api/monitors/verify-conflict'){const x=await body(req);return json(res,verifyConflict(x.A,x.B,log.trust));}
  return json(res,{error:'Not found'},404);
 }catch(e){return json(res,{error:durable?.failed?'Durable state is unavailable. Restart safely before serving another signed view.':e.message||'Request failed'},durable?.failed?503:400);}};
 // Cloud requests are serialized so no reader sees an unacknowledged durable update.
 let queue=Promise.resolve();const server=createServer((req,res)=>{if(!durable)return handler(req,res);queue=queue.then(()=>handler(req,res)).catch(()=>{if(!res.headersSent)json(res,{error:'Request unavailable'},503);});});
 return {server,log};
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]){
 const port=Number(process.env.PORT||3004),publicMode=process.env.BTL_PUBLIC==='1';let pool=null,app;
 if(process.env.DATABASE_URL){const {Pool}=await import('pg');pool=new Pool({connectionString:process.env.DATABASE_URL,max:2,connectionTimeoutMillis:10000});app=await createCloudApp(createApp,pool,{id:process.env.BTL_STATE_ID||'demo-v5'});}else app=createApp();const {server,log}=app;server.listen(port,publicMode?'0.0.0.0':'127.0.0.1',()=>console.log(`Bharat Trust Log Final running: http://localhost:${port}\nDemo data only. Press Ctrl+C to stop.`));
 const shutdown=()=>{server.close(async()=>{log.close();if(pool)await pool.end();process.exit(0);});};process.on('SIGINT',shutdown);process.on('SIGTERM',shutdown);
}

