import { root,inclusion,verifyInclusion } from './crypto.mjs';
export function merkleView(leaves,index=0){
  const n=leaves.length;
  if(!n)return {size:0,root:root([]),tree:null,proof:[],verified:false,index:null};
  if(!Number.isSafeInteger(index)||index<0||index>=n)throw Error('Invalid leaf index');
  // Show at most four levels. The selected leaf's inclusion path is still complete.
  const build=(start,end,depth)=>{
    const count=end-start,hash=root(leaves.slice(start,end)),contains=index>=start&&index<end;
    const obj={id:`${start}-${end}`,start,end,count,hash,contains,children:[]};
    if(count>1&&depth<4){const split=2**Math.floor(Math.log2(count-1));obj.children=[build(start,start+split,depth+1),build(start+split,end,depth+1)];}
    return obj;
  };
  const tree=build(0,n,0),proof=inclusion(leaves,index),r=tree.hash;
  return {size:n,index,leaf:leaves[index],root:r,tree,proof,verified:verifyInclusion(leaves[index],index,n,proof,r)};
}
