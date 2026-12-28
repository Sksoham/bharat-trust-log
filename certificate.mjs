import {qrMatrix} from './qr.mjs';

// A one-page PDF presentation with the exact JSON evidence as an embedded attachment.
// The PDF artwork is not digitally signed; its embedded proof is independently verifiable.
const ascii=s=>{const str=String(s??'').normalize('NFC');if(/[^\x20-\x7e\xa0-\xff]/u.test(str))throw Error('PDF export currently supports Latin-script certificate fields. Download the UTF-8 JSON proof for other scripts.');return str;};
const literal=s=>'('+ascii(s).replace(/[\\()]/g,'\\$&')+')';
const rgb=(r,g,b)=>[r,g,b].map(x=>(x/255).toFixed(3)).join(' ');
const navy=rgb(16,40,59),teal=rgb(22,111,119),muted=rgb(88,105,121),border=rgb(211,225,230),white='1 1 1',light=rgb(237,247,247);
const num=n=>Number(n.toFixed(3));
export function certificatePdf(bundle,locator){
 const r=JSON.parse(bundle.record), e=bundle.event.body, matrix=qrMatrix(locator), commands=[];
 const text=(x,y,s,size=11,font='F1',color=navy)=>commands.push(`BT /${font} ${size} Tf ${color} rg 1 0 0 1 ${x} ${y} Tm ${literal(s)} Tj ET`);
 const rect=(x,y,w,h,c)=>commands.push(`${c} rg ${num(x)} ${num(y)} ${num(w)} ${num(h)} re f`);
 const line=(x1,y1,x2,y2)=>commands.push(`${border} RG 0.7 w ${x1} ${y1} m ${x2} ${y2} l S`);
 const wrap=(s,n)=>{const out=[];let line='';for(const word of ascii(s).split(/\s+/)){if(line&&(line+' '+word).length>n){out.push(line);line='';}line+=(line?' ':'')+word;}if(line)out.push(line);return out.flatMap(q=>q.match(new RegExp('.{1,'+n+'}','g'))||[]);};
 const field=(x,y,label,value,max=40)=>{text(x,y,label,9,'F2',muted);const compact=String(value).length>max*1.5, font=compact?9:13;const lines=wrap(value,compact?Math.floor(max*1.4):max);let yy=y-20;for(const v of lines){text(x,yy,v,font,'F2');yy-=compact?13:17;}return yy;};
 rect(0,0,595,842,white);rect(0,655,595,187,navy);rect(0,650,595,5,teal);
 rect(44,770,34,34,teal);text(54,781,'BT',13,'F2',white);text(92,790,'BHARATTRUST LOG',15,'F2',white);text(92,773,'SYNTHETIC PUBLIC RECORD / INCURSION 2027',9,'F1',white);
 text(44,716,'Income certificate',30,'F2',white);text(44,686,'Proof that stays with the citizen.',12,'F1',white);
 rect(44,605,507,27,light);text(56,614,'DEMONSTRATION ONLY - NOT AN OFFICIAL GOVERNMENT CERTIFICATE',9,'F2',teal);
 const status=r.status==='REVOKED'?'REVOKED':e.action==='CORRECTED'?'CORRECTED / ACTIVE':'ISSUED / ACTIVE';
 const y1=Math.min(field(44,580,'CITIZEN NAME',r.name,23),field(335,580,'DISTRICT',r.district,16));const y2=y1-22;line(44,y2+11,551,y2+11);
 const y3=Math.min(field(44,y2,'ANNUAL HOUSEHOLD INCOME','INR '+Number(r.income).toLocaleString('en-IN'),40),field(335,y2,'VERSION / STATUS','v'+e.version+' / '+status,20));const y4=y3-20;line(44,y4+10,551,y4+10);
 text(44,y4,'RECORD ID',9,'F2',muted);text(44,y4-18,e.recordId,11,'F2');text(44,y4-39,'Issued event: '+e.issuedAt.slice(0,10)+' UTC',10,'F1',muted);
 // QR occupies a 128-point square, including the four-module quiet zone.
 const box=130,x=421,y=219,scale=box/(matrix.length+8);rect(x,y,box,box,white);
 for(let row=0;row<matrix.length;row++)for(let col=0;col<matrix.length;col++)if(matrix[row][col])rect(x+(col+4)*scale,y+(matrix.length+3-row)*scale,scale,scale,navy);
 text(44,331,'Verify this record',17,'F2');text(44,309,'Scan the QR to open this exact version online.',11);text(44,292,'Compare the displayed fields with verified evidence.',11);
 text(44,275,'QR identifies a record; it is not proof by itself.',10,'F1',muted);
 text(44,248,'Portable proof attached: btl-proof.json',11,'F2',teal);text(44,231,'Use the independent offline verifier and trusted public keys.',9,'F1',muted);
 text(421,207,'SCAN TO VERIFY',9,'F2',teal);line(44,193,551,193);
 text(44,171,'SIGNED LOG CHECKPOINT',9,'F2',muted);text(44,153,'Tree size: '+bundle.checkpoint.body.size+' events',11);
 text(44,135,bundle.checkpoint.body.root,9,'F3');text(44,112,'Integrity is verified against the saved checkpoint, not legal validity.',10,'F1',muted);
 text(44,76,'The PDF display is not digitally signed. Validate the attached JSON proof.',10,'F2',navy);
 text(44,54,'BharatTrust Log  /  GW-4 Glass Wall  /  Synthetic prototype',9,'F1',muted);
 const stream=Buffer.from(commands.join('\n'),'latin1'),proof=Buffer.from(JSON.stringify(bundle,null,2),'utf8');
 const objectStream=(dict,buf)=>Buffer.concat([Buffer.from(`<< ${dict} /Length ${buf.length} >>\nstream\n`),buf,Buffer.from('\nendstream')]);
 const objects=[
 '<< /Type /Catalog /Pages 2 0 R /Names << /EmbeddedFiles << /Names [(btl-proof.json) 8 0 R] >> >> >>',
 '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
 '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R /F3 6 0 R >> >> /Contents 7 0 R /Annots [10 0 R] >>',
 '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
 '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
 '<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>',
 objectStream('',stream),
 '<< /Type /Filespec /F (btl-proof.json) /UF (btl-proof.json) /Desc (Independent verification bundle) /EF << /F 9 0 R >> >>',
 objectStream('/Type /EmbeddedFile /Subtype /application#2Fjson',proof),
 `<< /Type /Annot /Subtype /Link /Rect [421 219 551 349] /Border [0 0 0] /A << /S /URI /URI ${literal(locator)} >> >>`
 ];
 const parts=[Buffer.from('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n','latin1')],offsets=[0];let length=parts[0].length;
 for(let i=0;i<objects.length;i++){offsets.push(length);const obj=Buffer.concat([Buffer.from(`${i+1} 0 obj\n`),Buffer.isBuffer(objects[i])?objects[i]:Buffer.from(objects[i],'latin1'),Buffer.from('\nendobj\n')]);parts.push(obj);length+=obj.length;}
 parts.push(Buffer.from(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`+offsets.slice(1).map(o=>String(o).padStart(10,'0')+' 00000 n \n').join('')+`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${length}\n%%EOF\n`));
 return Buffer.concat(parts);
}
