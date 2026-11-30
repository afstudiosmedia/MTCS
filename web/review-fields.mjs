import {daysUntil} from './model.mjs';
export const FIELD_DEFINITIONS=[['Case number','caseNumber'],['Recipient / respondent','party'],['Service address','address'],['Court','court'],['County','county'],['State','state'],['Plaintiff / petitioner','plaintiff'],['Document type','documentType'],['Assignment date','assignedOn'],['Court date','courtDate'],['Service deadline','deadline'],['Received by','receivedBy'],['Received for','receivedFor'],['Different caption respondent (optional)','captionDefendant']];
export const DATE_FIELDS=['assignedOn','courtDate','deadline'];
export const sameParty=(a,b)=>String(a||'').trim().replace(/\s+/g,' ').toLowerCase()===String(b||'').trim().replace(/\s+/g,' ').toLowerCase();
export function recipientNames(item){const names=[];for(const value of [item.party,item.servedUpon,...(item.recipientAliases||[])])if(value&&!names.some(name=>sameParty(name,value)))names.push(value);return names;}
export function normalizeReviewValue(key,raw){
 const value=String(raw??'').trim();if(!value)return '';
 if(key==='side'){if(/\bfront\b|page\s*1\s*(?:of|\/)\s*2|detainer warrant/i.test(value))return 'front';if(/\bback\b|page\s*2\s*(?:of|\/)\s*2|return of service/i.test(value))return 'back';return null;}
 if(DATE_FIELDS.includes(key)){
  const found=new Set([...value.matchAll(/\b\d{4}-\d{2}-\d{2}\b/g)].map(match=>match[0]));
  for(const us of value.matchAll(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/g))found.add(us[3]+'-'+us[1].padStart(2,'0')+'-'+us[2].padStart(2,'0'));
  for(const month of value.matchAll(/\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})\b/gi))found.add(month[3]+'-'+String(['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'].indexOf(month[1].slice(0,3).toLowerCase())+1).padStart(2,'0')+'-'+month[2].padStart(2,'0'));
  return found.size===1&&daysUntil([...found][0])!==null?[...found][0]:null;
 }
 return value.replace(/\s*\n\s*/g,key==='address'?', ':' ');
}
export function unifiedPartyFields(item,values={}){
 const party=String(values.party??item.party??item.servedUpon??'').trim(),plaintiff=String(values.plaintiff??item.plaintiff??item.captionPlaintiff??'').trim();
 const aliases=recipientNames(item).filter(value=>!sameParty(value,party));
 return {...values,party,servedUpon:party,plaintiff,captionPlaintiff:plaintiff,captionDefendant:String(values.captionDefendant??item.captionDefendant??'').trim()||party,...(aliases.length?{recipientAliases:aliases}:{})};
}
