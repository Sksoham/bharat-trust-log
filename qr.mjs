// QR Model 2, version 6, error correction L, UTF-8 byte mode, mask 0.
// Fixed-size encoder for short public record locator URLs (maximum 134 bytes).
const SIZE=41, DATA_CODEWORDS=136, BLOCK_DATA=68, ECC=18;
function gfMultiply(x,y){let z=0;for(let i=7;i>=0;i--){z=(z<<1)^((z>>>7)*0x11d);if((y>>>i)&1)z^=x;}return z;}
function generator(degree){const r=new Uint8Array(degree);r[degree-1]=1;let root=1;for(let i=0;i<degree;i++){for(let j=0;j<degree;j++){r[j]=gfMultiply(r[j],root);if(j+1<degree)r[j]^=r[j+1];}root=gfMultiply(root,2);}return r;}
function remainder(bytes,g){const r=new Uint8Array(g.length);for(const b of bytes){const f=b^r[0];r.copyWithin(0,1);r[r.length-1]=0;for(let i=0;i<r.length;i++)r[i]^=gfMultiply(g[i],f);}return r;}
export function qrCodewords(text){const bytes=Buffer.from(text,'utf8');if(bytes.length>134)throw Error('QR locator is too long (134 UTF-8 byte maximum)');const bits=[];const push=(n,k)=>{for(let i=k-1;i>=0;i--)bits.push((n>>>i)&1);};push(4,4);push(bytes.length,8);for(const b of bytes)push(b,8);push(0,Math.min(4,DATA_CODEWORDS*8-bits.length));while(bits.length%8)bits.push(0);const data=[];for(let i=0;i<bits.length;i+=8)data.push(bits.slice(i,i+8).reduce((a,b)=>(a<<1)|b,0));for(let i=0;data.length<DATA_CODEWORDS;i++)data.push(i%2?0x11:0xec);const blocks=[data.slice(0,BLOCK_DATA),data.slice(BLOCK_DATA)],g=generator(ECC),errors=blocks.map(b=>remainder(b,g)),out=[];for(let i=0;i<BLOCK_DATA;i++)for(const b of blocks)out.push(b[i]);for(let i=0;i<ECC;i++)for(const e of errors)out.push(e[i]);return out;}
export function qrMatrix(text){const code=qrCodewords(text),m=Array.from({length:SIZE},()=>Array(SIZE).fill(false)),fixed=Array.from({length:SIZE},()=>Array(SIZE).fill(false));const set=(x,y,d)=>{if(x>=0&&x<SIZE&&y>=0&&y<SIZE){m[y][x]=Boolean(d);fixed[y][x]=true;}};
  // Timing first; finder separators overwrite edges where required.
  for(let i=0;i<SIZE;i++){set(6,i,i%2===0);set(i,6,i%2===0);}
  for(const [cx,cy] of [[3,3],[SIZE-4,3],[3,SIZE-4]])for(let dy=-4;dy<=4;dy++)for(let dx=-4;dx<=4;dx++){const d=Math.max(Math.abs(dx),Math.abs(dy));set(cx+dx,cy+dy,d!==2&&d!==4);}
  // Version 6 alignment centers are 6 and 34; only bottom-right is not a finder.
  for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)set(34+dx,34+dy,Math.max(Math.abs(dx),Math.abs(dy))!==1);
  const format=0x77c4; // L / mask 0, BCH encoded and XORed with 0x5412.
  const bit=i=>(format>>>i)&1;
  for(let i=0;i<=5;i++)set(8,i,bit(i));set(8,7,bit(6));set(8,8,bit(7));set(7,8,bit(8));for(let i=9;i<15;i++)set(14-i,8,bit(i));
  for(let i=0;i<8;i++)set(SIZE-1-i,8,bit(i));for(let i=8;i<15;i++)set(8,SIZE-15+i,bit(i));set(8,SIZE-8,true);
  let k=0;for(let right=SIZE-1;right>=1;right-=2){if(right===6)right=5;const upward=((right+1)&2)===0;for(let v=0;v<SIZE;v++){const y=upward?SIZE-1-v:v;for(let j=0;j<2;j++){const x=right-j;if(fixed[y][x])continue;const data=k<code.length*8?Boolean((code[k>>>3]>>>(7-(k&7)))&1):false;m[y][x]=data!==((x+y)%2===0);k++;}}}
  if(k!==code.length*8+7)throw Error('QR data placement invariant failed');return m;}
export function qrSvg(text){const m=qrMatrix(text),quiet=4,n=SIZE+quiet*2;let path='';for(let y=0;y<SIZE;y++)for(let x=0;x<SIZE;x++)if(m[y][x])path+=`M${x+quiet} ${y+quiet}h1v1h-1z`;return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" role="img" aria-label="QR code for the record locator"><rect width="${n}" height="${n}" fill="#fff"/><path d="${path}" fill="#10283b"/></svg>`;}
