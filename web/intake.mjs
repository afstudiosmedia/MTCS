import { daysUntil } from './model.mjs';
import { extractPartyFields } from './party-fields.mjs';

const LABELS = {
  caseNumber: 'case(?:[ \\t]+(?:number|no\\.?|#))?|docket(?:[ \\t]+(?:number|no\\.?|#))?',
  assignedOn: 'assignment[ \\t]+date|assigned[ \\t]+on|date[ \\t]+assigned',
  deadline: 'service[ \\t]+deadline|serve[ \\t]+by|service[ \\t]+due|deadline',
  documentType: 'document[ \\t]+type|documents',
  clientName: 'client(?:[ \\t]+account)?',
  courtDate: 'court[ \\t]+date|hearing[ \\t]+date',
  court: 'court(?:[ \\t]+name)?',
  county: 'county',
  state: 'state',
  plaintiff: 'plaintiff(?:[ \\t]*/[ \\t]*petitioner)?|petitioner',
  party: 'defendant(?:[ \\t]*/[ \\t]*respondent)?|respondent|party[ \\t]+to[ \\t]+serve|recipient(?:[ \\t]+name)?',
  address: '(?:service|respondent|defendant)[ \\t]+address|address[ \\t]+for[ \\t]+service',
  servedUpon: 'to[ \\t]+be[ \\t]+served[ \\t]+upon',
  receivedBy: 'received[ \\t]+by',
  receivedFor: 'received[ \\t]+for|for',
};
const mandatoryColon = Object.values(LABELS).map(label=>'('+label+')').join('|');
const fields = new RegExp('(?:^|[\\t\\n]| {2,})[ \\t]*('+mandatoryColon+')[ \\t]*:[ \\t]*','gim');
const byLabel = Object.entries(LABELS).map(([key,label])=>[key,new RegExp('^(?:'+label+')$','i')]);

function dateValue(value) {
  const us=value.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/);
  const iso=us ? us[3]+'-'+us[1].padStart(2,'0')+'-'+us[2].padStart(2,'0')
    : value.match(/^\d{4}-\d{2}-\d{2}\b/)?.[0];
  return iso && daysUntil(iso)!==null ? iso : '';
}

export function extractCaseFields(raw) {
  const text=String(raw||'').slice(0,120000).replace(/\r\n?/g,'\n').replace(/\u00a0/g,' ');
  const matches=[...text.matchAll(fields)];
  const candidates=new Map();
  function add(key,value) {
    if (!value) return;
    if (!candidates.has(key)) candidates.set(key,new Map());
    candidates.get(key).set(value.toLowerCase(),value);
  }
  for (const [index,label] of matches.entries()) {
    const key=byLabel.find(([,pattern])=>pattern.test(label[1]))?.[0];
    const next=matches[index+1]?.index??text.length;
    const lines=text.slice(label.index+label[0].length,next).trimStart().split('\n');
    let value=lines[0]?.trim().slice(0,400)||'';
    if (/^[_ .—-]+$/.test(value)) value='';
    if (key==='caseNumber' && !/^[\p{L}\d][\p{L}\d./ -]{2,79}$/u.test(value)) value='';
    if (['courtDate','assignedOn','deadline'].includes(key)) value=dateValue(value);
    if (key==='address' && /^\s*[\p{L} .'-]+,\s*[A-Z]{2}\s+\d{5}(?:-\d{4})?\s*$/u.test(lines[1]||'')) value+=', '+lines[1].trim();
    if (key && !['party','address'].includes(key)) add(key,value.trim());
  }
  for (const line of text.split('\n')) {
    const state=line.match(/^\s*STATE OF ([\p{L} ]{3,30})\s*$/iu);
    if (state && !candidates.has('state')) add('state',state[1].trim());
    const county=line.match(/^\s*COUNTY OF ([\p{L} .'-]{2,40})\s*$/iu);
    if (county && !candidates.has('county')) add('county',county[1].trim());
    const court=line.match(/^\s*IN THE ([\p{L} '-]{3,60}\bCOURT)\b(?: OF ([\p{L} .'-]{2,40}) COUNTY)?/iu);
    if (court && !candidates.has('court')) {
      add('court',court[1].trim());
      if(court[2] && !candidates.has('county')) add('county',court[2].trim());
    }
  }
  const suggested={}, conflicts=[];
  for (const [key,values] of candidates) {
    if (values.size===1) suggested[key]=values.values().next().value;
    else conflicts.push(key);
  }
  const document=text.match(/\b(detainer|summons|subpoena|complaint|DCS)\b/i)?.[1];
  const partyFields=extractPartyFields(text);
  Object.assign(suggested,partyFields.suggested);
  conflicts.push(...partyFields.conflicts);
  if(document&&!suggested.documentType)suggested.documentType=document;
  if(document)suggested.type=/detainer/i.test(document)?'Detainer':/DCS/i.test(document)?'DCS':'Civil';
  return {suggested,conflicts};
}
