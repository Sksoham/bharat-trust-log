// Pure perspective math and a dependency-free interactive graph renderer.
// Every spatial node is backed by the actual server-side Merkle tree.
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
export function graphLayout(tree){
 if(!tree)return {nodes:[],edges:[],depth:0};
 const entries=[],edges=[];let maxDepth=0;
 const n=tree.count;
 function walk(node,parent,depth){
  maxDepth=Math.max(maxDepth,depth);
  const center=(node.start+node.end)/2;
  const entry={node,depth,x:2*center/n-1,z:depth===0?0:(center/n-.5)*.75+(depth%2?.16:-.12)};
  entries.push(entry);if(parent)edges.push({from:parent.node.id,to:node.id,active:parent.node.contains&&node.contains});
  for(const child of node.children)walk(child,entry,depth+1);
 }
 walk(tree,null,0);
 return {nodes:entries.map(v=>({...v,y:maxDepth?2*v.depth/maxDepth-1:0})),edges,depth:maxDepth};
}
export function projectPoint(point,{yaw=-.16,pitch=.08,zoom=1}={},width=900,height=420){
 const cy=Math.cos(yaw),sy=Math.sin(yaw),cx=Math.cos(pitch),sx=Math.sin(pitch);
 const x=point.x*cy+point.z*sy, z0=-point.x*sy+point.z*cy;
 const y=point.y*cx-z0*sx,z=point.y*sx+z0*cx,p=3.6/(3.6-z);
 return {x:width/2+x*width*.425*p*zoom,y:height/2+y*height*.34*p*zoom,z,scale:p*zoom};
}
export const newCamera=()=>({yaw:-.16,pitch:.08,zoom:1});
function rounded(ctx,x,y,w,h,r){ctx.beginPath();ctx.roundRect(x,y,w,h,r);}
export function attachSpatial(canvas,tree,camera,selected,onSelect,controls={}){
 if(typeof canvas?.getContext!=='function'||!canvas.isConnected)return ()=>{};
 const ctx=canvas.getContext('2d');if(!ctx)return ()=>{};
 const layout=graphLayout(tree);let hits=[],width=0,height=0,drag=null;
 function draw(){
  if(!canvas.isConnected)return;
  const rect=canvas.getBoundingClientRect();width=Math.max(1,rect.width);height=Math.max(1,rect.height);const dpr=Math.min(2,globalThis.devicePixelRatio||1);
  if(canvas.width!==Math.round(width*dpr)||canvas.height!==Math.round(height*dpr)){canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);}
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);
  const pos=Object.fromEntries(layout.nodes.map(v=>[v.node.id,projectPoint(v,camera,width,height)]));
  // Ground-plane grid is perspective-projected, not a second data structure.
  ctx.lineWidth=.7;ctx.strokeStyle='rgba(108,169,201,.11)';
  for(let i=-1;i<=1.01;i+=.25){const a=projectPoint({x:i,y:1.18,z:-.8},camera,width,height),b=projectPoint({x:i,y:1.18,z:.8},camera,width,height);ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();}
  for(let z=-.8;z<=.81;z+=.25){const a=projectPoint({x:-1,y:1.18,z},camera,width,height),b=projectPoint({x:1,y:1.18,z},camera,width,height);ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();}
  for(const edge of layout.edges.filter(e=>!e.active).concat(layout.edges.filter(e=>e.active))){
   const a=pos[edge.from],b=pos[edge.to];ctx.strokeStyle=edge.active?'#61ead2':'#426680';ctx.lineWidth=edge.active?2.5:1.2;
   ctx.shadowColor=edge.active?'#55d9be':'transparent';ctx.shadowBlur=edge.active?9:0;
   ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();ctx.shadowBlur=0;
  }
  const nodeWidth=clamp(width/Math.max(5,Math.min(tree.count,16)+1),42,108),ordered=layout.nodes.slice().sort((a,b)=>pos[a.node.id].z-pos[b.node.id].z);
  hits=[];
  for(const entry of ordered){
   const v=entry.node,p=pos[v.id],active=v.contains,chosen=selected===v.id,isRoot=v.id===tree.id;
   let w=nodeWidth*clamp(p.scale,.65,1.38),h=(width<500?34:46)*clamp(p.scale,.65,1.25);
   const x=p.x-w/2,y=p.y-h/2,dx=6*clamp(p.scale,.6,1.4),dy=-5*clamp(p.scale,.6,1.4);
   // Extruded top and side planes give each data node a tangible 3D silhouette.
   ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+dx,y+dy);ctx.lineTo(x+w+dx,y+dy);ctx.lineTo(x+w,y);ctx.closePath();ctx.fillStyle=active?'#327b79':'#315166';ctx.fill();
   ctx.beginPath();ctx.moveTo(x+w,y);ctx.lineTo(x+w+dx,y+dy);ctx.lineTo(x+w+dx,y+h+dy);ctx.lineTo(x+w,y+h);ctx.closePath();ctx.fillStyle=active?'#215456':'#1d3b50';ctx.fill();
   rounded(ctx,x,y,w,h,6);ctx.fillStyle=active?'#164c4c':'#142c42';ctx.fill();ctx.strokeStyle=chosen?'#e9fffa':active?'#62dcc7':'#53778c';ctx.lineWidth=chosen?2:1;ctx.shadowColor=active?'#45d2bb':'transparent';ctx.shadowBlur=chosen?14:active?6:0;ctx.stroke();ctx.shadowBlur=0;
   const label=isRoot?'ROOT':v.count===1?'LEAF '+(v.start+1):v.children.length?'NODE':'SUBTREE';
   ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='600 '+(width<500?9:10)+'px system-ui';ctx.fillStyle=active?'#d8fff7':'#b8ccd9';ctx.fillText(label,p.x,p.y-(width<500?0:7),w-5);
   if(w>=58&&width>=500){ctx.font='10px ui-monospace,Consolas,monospace';ctx.fillStyle=active?'#83f1db':'#90a9bf';ctx.fillText(v.hash.slice(0,w>87?10:6)+'…',p.x,p.y+10,w-5);}
   hits.push({node:v,x,y,w,h});
  }
 }
 const point=e=>{const r=canvas.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};};
 const down=e=>{if(e.button!==0)return;drag={x:e.clientX,y:e.clientY,yaw:camera.yaw,pitch:camera.pitch,moved:false};canvas.setPointerCapture?.(e.pointerId);canvas.classList.add('dragging');};
 const move=e=>{if(!drag)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.hypot(dx,dy)>5)drag.moved=true;if(drag.moved){camera.yaw=clamp(drag.yaw+dx*.008,-1.03,1.03);camera.pitch=clamp(drag.pitch-dy*.006,-.46,.46);draw();}};
 const release=e=>{if(!drag)return;const clicked=!drag.moved;drag=null;canvas.classList.remove('dragging');if(clicked){const p=point(e),node=hits.slice().reverse().find(h=>p.x>=h.x&&p.x<=h.x+h.w&&p.y>=h.y&&p.y<=h.y+h.h);if(node)onSelect(node.node);}canvas.releasePointerCapture?.(e.pointerId);};
 const cancel=()=>{drag=null;canvas.classList.remove('dragging');};
 const keys=e=>{const dirs={ArrowLeft:[-.14,0],ArrowRight:[.14,0],ArrowUp:[0,.07],ArrowDown:[0,-.07]};if(!dirs[e.key])return;e.preventDefault();camera.yaw=clamp(camera.yaw+dirs[e.key][0],-1.03,1.03);camera.pitch=clamp(camera.pitch+dirs[e.key][1],-.46,.46);draw();};
 const zoom=e=>{camera.zoom=Number(e.target.value);controls.zoomLabel&&(controls.zoomLabel.textContent=Math.round(camera.zoom*100)+'%');draw();};
 const reset=()=>{Object.assign(camera,newCamera());if(controls.zoom)controls.zoom.value=camera.zoom;if(controls.zoomLabel)controls.zoomLabel.textContent='100%';draw();};
 canvas.addEventListener('pointerdown',down);canvas.addEventListener('pointermove',move);canvas.addEventListener('pointerup',release);canvas.addEventListener('pointercancel',cancel);canvas.addEventListener('keydown',keys);
 controls.zoom?.addEventListener('input',zoom);controls.reset?.addEventListener('click',reset);
 const observer=typeof ResizeObserver==='function'?new ResizeObserver(draw):null;observer?.observe(canvas);draw();
 return ()=>{observer?.disconnect();canvas.removeEventListener('pointerdown',down);canvas.removeEventListener('pointermove',move);canvas.removeEventListener('pointerup',release);canvas.removeEventListener('pointercancel',cancel);canvas.removeEventListener('keydown',keys);controls.zoom?.removeEventListener('input',zoom);controls.reset?.removeEventListener('click',reset);};
}
