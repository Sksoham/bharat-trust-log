import {test} from 'node:test';
import assert from 'node:assert/strict';
import {graphLayout,projectPoint,newCamera,attachSpatial} from '../public/spatial.js';
import {merkleView} from '../merkle-view.mjs';
import {sha} from '../crypto.mjs';

test('Spatial tree renders exact committed nodes, edges, hashes and selected path',()=>{
 const leaves=Array.from({length:6},(_,i)=>sha('spatial-test-'+i)),data=merkleView(leaves,5),layout=graphLayout(data.tree);
 assert.equal(layout.nodes.length,11);
 assert.equal(layout.edges.length,10);
 assert.equal(layout.nodes[0].node.hash,data.root);
 const selected=layout.nodes.find(x=>x.node.start===5&&x.node.end===6);
 assert.equal(selected.node.hash,data.leaf);
 assert.ok(selected.node.contains);assert.equal(layout.edges.filter(e=>e.active).length,data.proof.length);
 for(const node of layout.nodes)for(const camera of [newCamera(),{yaw:1.03,pitch:-.46,zoom:1.5},{yaw:-1.03,pitch:.46,zoom:.7}]){const r=projectPoint(node,camera,920,470);for(const k of ['x','y','z','scale'])assert.ok(Number.isFinite(r[k]));assert.ok(r.scale>0);}
 const initial=projectPoint(selected,newCamera(),920,470),rotated=projectPoint(selected,{yaw:.8,pitch:.3,zoom:1},920,470);
 assert.notEqual(initial.x,rotated.x);assert.notEqual(initial.y,rotated.y);
 const mobile=projectPoint(selected,newCamera(),322,360);assert.ok(mobile.x>0&&mobile.x<322);
 const one=graphLayout(merkleView([leaves[0]],0).tree);assert.equal(one.nodes[0].y,0);assert.equal(one.edges.length,0);
});
test('Spatial renderer paints selected live data, responds to rotation and zoom, and disposes listeners',()=>{
 const d=merkleView([sha('a'),sha('b'),sha('c')],1),listeners={},labels=[],camera=newCamera();
 const ctx=new Proxy({fillText:(...args)=>labels.push(args[0])},{get:(obj,key)=>key in obj?obj[key]:(()=>{}),set:(obj,key,value)=>(obj[key]=value,true)});
 const canvas={isConnected:true,width:0,height:0,getContext:()=>ctx,getBoundingClientRect:()=>({width:850,height:425,left:0,top:0}),classList:{add(){},remove(){}},addEventListener:(k,v)=>listeners[k]=v,removeEventListener:k=>delete listeners[k],setPointerCapture(){},releasePointerCapture(){}};
 const controlListeners={},zoom={value:1,addEventListener:(k,v)=>controlListeners.zoom=v,removeEventListener:()=>delete controlListeners.zoom},reset={addEventListener:(k,v)=>controlListeners.reset=v,removeEventListener:()=>delete controlListeners.reset},zoomLabel={textContent:'100%'};
 let chosen=null;const cleanup=attachSpatial(canvas,d.tree,camera,d.tree.id,n=>chosen=n,{zoom,reset,zoomLabel});
 assert.ok(labels.includes('ROOT'));assert.ok(labels.includes('LEAF 2'));
 const selected=graphLayout(d.tree).nodes.find(x=>x.node.id===d.tree.id),p=projectPoint(selected,camera,850,425);
 listeners.pointerdown({button:0,clientX:p.x,clientY:p.y,pointerId:1});listeners.pointerup({clientX:p.x,clientY:p.y,pointerId:1});assert.equal(chosen.id,d.tree.id);
 const yaw=camera.yaw;listeners.keydown({key:'ArrowRight',preventDefault(){}});assert.notEqual(camera.yaw,yaw);controlListeners.zoom({target:{value:'1.2'}});assert.equal(camera.zoom,1.2);assert.equal(zoomLabel.textContent,'120%');controlListeners.reset();assert.deepEqual(camera,newCamera());cleanup();assert.equal(Object.keys(listeners).length,0);
});
