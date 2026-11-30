import {extractScannedFields} from './layout-fields.mjs';
import {extractCaseFields} from './intake.mjs';
import {FIELD_DEFINITIONS,normalizeReviewValue} from './review-fields.mjs';
const norm=value=>String(value||'').replace(/\s+/g,' ').trim().toLowerCase();
export function fieldReadChoices(page,base){
 const pool={},add=(key,value,rank,evidence,method,pass)=>{
  if(!FIELD_DEFINITIONS.some(([,field])=>field===key))return;
  value=normalizeReviewValue(key,value);if(!value)return;
  const map=pool[key]??=new Map(),id=norm(value);let item=map.get(id);
  if(!item){item={value,rank,evidence,methods:[],passes:new Set(),page:page.page};map.set(id,item);}
  if(rank>item.rank){item.rank=rank;item.evidence=evidence;}
  if(!item.methods.includes(method))item.methods.push(method);item.passes.add(pass);
 };
 const collect=(parsed,method,pass,rotation=0)=>{
  const offer=(key,value,rank,evidence)=>{
   const form=evidence?.source==='pdf-form'||evidence?.method==='PDF form field',pdf=form||evidence?.source==='pdf-text'||!evidence?.source&&pass==='original'&&page.embeddedText&&norm(page.embeddedText).includes(norm(value));
   add(key,value,rank,{...evidence,rotation:pdf?0:rotation},form?'PDF form':pdf?'PDF text':method,pdf?'pdf':pass);
  };
  for(const [key,items]of Object.entries(parsed.alternatives||{}))for(const item of items)offer(key,item.value,item.priority,item.evidence);
  for(const [key,value]of Object.entries(parsed.suggested))offer(key,value,parsed.alternatives?.[key]?.length?Math.max(...parsed.alternatives[key].filter(item=>norm(item.value)===norm(value)).map(item=>item.priority),1):1,parsed.evidence?.[key]);
 };
 collect(base,'Original read','original',page.rotation||0);
 for(const [index,variant]of (page.ocrAlternatives||[]).slice(0,3).entries())collect(extractScannedFields({...variant,page:page.page,engine:variant.method||'ocr',embeddedText:'',embeddedLines:[],formFields:[]}),variant.method||'Additional OCR read','variant-'+index,variant.rotation||0);
 return Object.fromEntries(Object.entries(pool).map(([key,map])=>[key,[...map.values()].map(item=>({...item,agreement:item.passes.size,passes:[...item.passes],score:item.rank+Math.min(2,item.passes.size-1)})).sort((a,b)=>b.score-a.score||b.value.length-a.value.length).slice(0,8)]));
}
export function chooseAgreedRead(items,current){
 const top=items?.[0];if(!top||top.agreement<2||items[1]?.score===top.score)return null;
 // Repeated reads may repair a missing/misread field; explicit PDF/form
 // evidence still outranks variants from the same OCR engine.
 const old=items.find(item=>norm(item.value)===norm(current));if(old&&old.rank>top.rank)return null;
 return top;
}
export function cropReadChoices(key,result){
 const choices=new Map();
 for(const variant of [{text:result.text,method:'Original'},...(result.alternatives||[])]){
  const raw=String(variant.text||'').trim(),parsed=extractScannedFields({page:1,text:raw});
  const aliases={party:'Respondent',address:'Respondent',plaintiff:'Plaintiff',captionDefendant:'Respondent',receivedBy:'Received by',receivedFor:'Received for'};
  const labeled=aliases[key]?extractCaseFields(aliases[key]+': '+raw.replace(/^NOTICE TO\s*[:：]\s*/i,'')).suggested:{};
  const extracted=parsed.suggested[key]||labeled[key==='captionDefendant'?'party':key],values=[extracted||normalizeReviewValue(key,raw)].filter(Boolean);
  for(const value of values){const id=norm(value),item=choices.get(id)||{value,methods:[]};if(!item.methods.includes(variant.method))item.methods.push(variant.method);choices.set(id,item);}
 }
 return [...choices.values()].sort((a,b)=>b.methods.length-a.methods.length);
}
