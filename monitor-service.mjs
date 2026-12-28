import { createServer } from 'node:http';
import { readFileSync,existsSync,mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { captureOnce } from './monitor-agent.mjs';
import { fileURLToPath } from 'node:url';

const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function createMonitorService({name,logUrl,keys,dataDir,fetcher=fetch,interval=15000}){
 if(!['A','B'].includes(name)||!(new URL(logUrl).protocol==='https:'||/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(new URL(logUrl).origin))||keys?.schema!=='btl.keys.v1'||!keys.logId||!keys.log)throw Error('Configure a fixed log URL and pinned trusted public keys.');
 mkdirSync(dataDir,{recursive:true});const out=join(dataDir,'observation.json');let inflight=null,lastAttempt=0,status={reason:'AWAITING_OBSERVATION',accepted:false};
 const read=f=>existsSync(f)?JSON.parse(readFileSync(f,'utf8')):null;
 async function poll(){if(inflight)return inflight;if(Date.now()-lastAttempt<interval)return status;lastAttempt=Date.now();inflight=(async()=>{try{const r=await captureOnce(logUrl,keys,out,{fetcher});status={accepted:r.accepted,reason:r.reason,size:r.checkpoint?.body?.size,observedAt:new Date().toISOString()};}catch{status={accepted:false,reason:'LOG_UNAVAILABLE_OR_INCONSISTENT',observedAt:new Date().toISOString()};}return status;})();try{return await inflight;}finally{inflight=null;}}
 const send=(res,body,statusCode=200,type='application/json; charset=utf-8',download)=>{res.writeHead(statusCode,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',...(download?{'Content-Disposition':`attachment; filename="${download}"`}:{})});res.end(typeof body==='string'?body:JSON.stringify(body));};
 const server=createServer(async(req,res)=>{try{const path=new URL(req.url,'http://localhost').pathname;if(req.method!=='GET')return send(res,{error:'Read-only observer'},405);
  if(path==='/api/health')return send(res,{status:'ok',monitor:name,mode:'separate-process-observer',pinnedLogId:keys.logId});
  if(path==='/api/observation'){await poll();const r=read(out);return r?send(res,r):send(res,{error:'No accepted checkpoint yet',status},503);}
  if(path==='/api/status'){await poll();return send(res,status);}
  if(path==='/download'){await poll();const r=read(out);return r?send(res,r,200,'application/json; charset=utf-8','monitor-'+name+'.json'):send(res,{error:'No accepted observation'},503);}
  if(path==='/conflict'){const r=read(out+'.conflict.json');return r?send(res,r,200,'application/json; charset=utf-8','monitor-'+name+'-conflict.json'):send(res,{error:'No observed conflict'},404);}
  if(path!=='/')return send(res,{error:'Not found'},404);
  await poll();const r=read(out),b=r?.checkpoint?.body;
  return send(res,`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>BharatTrust | Independent Monitor ${name}</title><style>body{margin:0;background:#eef4f7;color:#153047;font:16px system-ui}main{margin:50px auto;max-width:820px;padding:24px}header{background:#102c40;color:#e5fff7;padding:32px;border-radius:18px}header p{color:#b5d5d7}section{background:white;padding:24px;margin-top:18px;border:1px solid #dce7e9;border-radius:12px}a{color:#087879}code{overflow-wrap:anywhere;display:block;color:#567080}small{color:#a1ddd2}h1{margin:8px 0}button,.btn{display:inline-block;background:#116f86;color:white;padding:9px 13px;border-radius:7px;text-decoration:none;margin-top:10px}.notice{color:#8b5818}</style><main><header><small>BHARATTRUST LOG • REMOTE OBSERVER</small><h1>Independent Monitor ${name}</h1><p>Reads only the public log and verifies observations against separately pinned public keys.</p></header><section><b>Observation status: ${escape(status.reason)}</b><p>Log identity</p><code>${escape(keys.logId)}</code><p>Source: ${escape(logUrl)}</p>${b?`<p><b>${b.size} events</b> • observed at ${escape(r.observedAt)}</p><p>Retained Merkle root:</p><code>${escape(b.root)}</code><a class="btn" href="/download">Download signed observation</a>`:'<p>No accepted observation yet. Reload after the log wakes up.</p>'} <a href="/api/status">Status JSON</a>${read(out+'.conflict.json')?'<p><a href="/conflict">Download conflict evidence</a></p>':''}</section><section><p>This observer is a separate service process. Free hosts may sleep or lose local retained observations on restart; operate continuously with durable storage for long-term monitoring. Upload the signed JSON files from Monitor A and B to BharatTrust’s Monitor Console.</p><p class="notice">Synthetic prototype; integrity, not legal validity.</p></section></main></html>`,200,'text/html; charset=utf-8');
 }catch{return send(res,{error:'Monitor unavailable'},503);}});
 const timer=setInterval(()=>poll().catch(()=>{}),interval);timer.unref?.();
 return {server,poll,close(){clearInterval(timer);server.close();}};
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]){
 const keys=JSON.parse(process.env.BTL_MONITOR_KEYS_JSON||'null'),name=process.env.BTL_MONITOR_NAME||'A';
 const app=createMonitorService({name,logUrl:process.env.BTL_LOG_URL,keys,dataDir:process.env.BTL_DATA_DIR||'./monitor-data'});
 app.server.listen(Number(process.env.PORT||3005),'0.0.0.0',()=>console.log('Independent demo monitor '+name+' listening'));
}
