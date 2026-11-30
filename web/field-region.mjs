const norm=value=>String(value||'').toLowerCase().replace(/[^\p{L}\d]/gu,'');
const usableBox=box=>Array.isArray(box)&&box.length===4&&box.every(Number.isFinite)&&box[0]>=0&&box[1]>=0&&box[2]<=1000&&box[3]<=1000&&box[2]>box[0]&&box[3]>box[1];
export function validRegion(box){return usableBox(box)&&box[2]-box[0]>=4&&box[3]-box[1]>=3;}
export function selectionBox(first,last){
 const clamp=value=>Math.max(0,Math.min(1000,Math.round(value)));
 const box=[clamp(Math.min(first[0],last[0])),clamp(Math.min(first[1],last[1])),clamp(Math.max(first[0],last[0])),clamp(Math.max(first[1],last[1]))];return validRegion(box)?box:null;
}
function originalBox(box,angle){
 if(angle===90)return [box[1],1000-box[2],box[3],1000-box[0]];
 if(angle===180)return [1000-box[2],1000-box[3],1000-box[0],1000-box[1]];
 if(angle===270)return [1000-box[3],box[0],1000-box[1],box[2]];
 return box;
}
const padded=(box,precise=true)=>[Math.max(0,box[0]-(precise?4:20)),Math.max(0,box[1]-(precise?4:6)),Math.min(1000,box[2]+(precise?4:20)),Math.min(1000,box[3]+(precise?4:6))];
function matchBox(line,value){
 const needle=norm(value),haystack=norm(line.text);if(!needle||!haystack.includes(needle))return null;
 const words=line.words||[];
 if(words.length){
  const joined=words.map(word=>norm(word.text)).join(''),start=joined.indexOf(needle);if(start>=0){let offset=0;const selected=[];for(const word of words){const end=offset+norm(word.text).length;if(end>start&&offset<start+needle.length&&usableBox(word.box))selected.push(word.box);offset=end;}if(selected.length)return {box:[Math.min(...selected.map(b=>b[0])),Math.min(...selected.map(b=>b[1])),Math.max(...selected.map(b=>b[2])),Math.max(...selected.map(b=>b[3]))],precise:true};}
 }
 // Without word boxes, use the substring's position in that line as a visible
 // starting selection; the owner can adjust it before any OCR request is made.
 const start=haystack.indexOf(needle),width=line.box[2]-line.box[0];
 return {box:[line.box[0]+width*start/haystack.length,line.box[1],line.box[0]+width*(start+needle.length)/haystack.length,line.box[3]],precise:false};
}
export function fieldRegion(job,row,key){
 const evidence=row.evidence?.[key],preferred=evidence?.page||row.page;
 if(validRegion(evidence?.cropBox))return {page:preferred,box:[...evidence.cropBox],rotation:evidence.rotation??job.pages.find(page=>page.page===preferred)?.rotation??0,method:'Selected area'};
 const value=row[key],found=[];
 for(const page of job.pages){
  const lines=[...(page.embeddedLines||[]),...(page.lines||[]).map(line=>({...line,rotation:page.rotation||0})),...(page.ocrAlternatives||[]).flatMap(read=>(read.lines||[]).map(line=>({...line,rotation:read.rotation||0}))),...(page.formFields||[]).map(field=>({...field,text:field.value,source:'pdf-form'}))].filter(line=>validRegion(line.box));
  for(const line of lines){
   const match=matchBox(line,value);if(!match)continue;const {box,precise}=match;
   let score=page.page===preferred?100:0;
   if(line.source==='pdf-text'||line.source==='pdf-form')score+=5;
   if(precise)score+=20;
   if(key==='county'&&/\bCOUNTY\b/i.test(line.text))score+=30;
   if(key==='state'&&/STATE OF|^STATE\s*[:：]|\bCOURT\b.*\bCOUNTY\b/i.test(line.text))score+=30;
   const caption=/\s(?:VS\.?|VERSUS|V\.)\s/i.test(line.text);
   if(['plaintiff','captionPlaintiff','captionDefendant'].includes(key)&&caption)score+=30;
   if(['party','servedUpon'].includes(key)){if(caption)score-=30;if(/NOTICE TO|RESPONDENT|DEFENDANT/i.test(line.text)||lines.some(other=>/NOTICE TO/i.test(other.text)&&Math.abs(other.box[1]-line.box[1])<25))score+=30;}
   if(validRegion(evidence?.box)&&page.page===preferred){const b=evidence.box;if(box[0]<b[2]&&box[2]>b[0]&&box[1]<b[3]&&box[3]>b[1])score+=50;}
   found.push({page:page.page,box:originalBox(padded(box,precise),line.source==='ocr'?line.rotation||0:0),rotation:line.source==='ocr'?line.rotation||0:page.rotation||0,score});
  }
 }
 found.sort((a,b)=>b.score-a.score);
 if(found.length){const best=found[0],ties=found.filter(item=>item.score===best.score);if(ties.every(item=>item.page===best.page&&item.box.every((n,i)=>Math.abs(n-best.box[i])<12)))return {page:best.page,box:best.box,rotation:best.rotation,method:'Matched field text'};}
 if(validRegion(evidence?.box)){
  const shared=Object.entries(row.evidence||{}).some(([other,item])=>other!==key&&item.box&&String(item.box)===String(evidence.box)&&norm(row[other])!==norm(value));
  if(!shared)return {page:preferred,box:padded(originalBox(evidence.box,evidence.source==='ocr'?evidence.rotation??job.pages.find(page=>page.page===preferred)?.rotation??0:0)),method:'Field position'};
 }
 // Unknown/ambiguous positions never fall back to a common page rectangle.
 return {page:preferred,box:null,method:'Select the field area'};
}
