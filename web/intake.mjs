import { daysUntil } from './model.mjs';
import { extractPartyFields,STATES } from './party-fields.mjs';
import {pageContext} from './packet-context.mjs';

const LABELS = {
  caseNumber: '(?:(?:court[ \\t]+)?case|docket|file|index|cause|action|civil[ \\t]+action)(?:[ \\t]+(?:number|no\\.?|#))?',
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
const stateName=new RegExp('^(?:'+STATES+')$','i');
const mandatoryColon = Object.values(LABELS).map(label=>'('+label+')').join('|');
const fields = new RegExp('(?:^|[\\t\\n]| {2,})[ \\t]*('+mandatoryColon+')[ \\t]*:[ \\t]*','gim');
const byLabel = Object.entries(LABELS).map(([key,label])=>[key,new RegExp('^(?:'+label+')$','i')]);

function dateValue(value) {
  const us=value.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/);
  const iso=us ? us[3]+'-'+us[1].padStart(2,'0')+'-'+us[2].padStart(2,'0')
    : value.match(/^\d{4}-\d{2}-\d{2}\b/)?.[0];
  return iso && daysUntil(iso)!==null ? iso : '';
}

export function extractCaseFields(raw,includeAlternatives=false) {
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
    if(key==='caseNumber')value=value.replace(/\s+page\s+\d+\b.*$/i,'');
    if (key==='caseNumber' && !/^[\p{L}\d][\p{L}\d:./ -]{2,79}$/u.test(value)) value='';
    if (['courtDate','assignedOn','deadline'].includes(key)) value=dateValue(value);
    if (key==='address' && /^\s*[\p{L} .'-]+,\s*[A-Z]{2}\s+\d{5}(?:-\d{4})?\s*$/u.test(lines[1]||'')) value+=', '+lines[1].trim();
    if (key && !['party','address'].includes(key)) add(key,value.trim());
  }
  const textLines=text.split('\n').map(line=>line.trim()).filter(Boolean);
  // Form labels often have no colon, or the value is printed on the next line.
  for(let i=0;i<textLines.length;i++){
    if(textLines[i].includes(':'))continue; // Already bounded by the explicit-field parser above.
    const options=Object.entries(LABELS).map(([key,source])=>({key,match:textLines[i].match(new RegExp('^('+source+')(?:[ \\t]*[:#=][ \\t]*|[ \\t]+|$)(.*)$','i'))})).filter(item=>item.match).sort((a,b)=>b.match[1].length-a.match[1].length);
    const selected=options[0];if(!selected)continue;const {key,match}=selected;
    if(['party','address','receivedFor'].includes(key))continue;
    let value=match[2].trim()||textLines[i+1]||'';
    if(!value||/^[_ .—-]+$/.test(value)||byLabel.some(([,pattern])=>pattern.test(value.replace(/:$/,''))))continue;
    if(key==='caseNumber')value=value.match(/^[\p{L}\d][\p{L}\d:./-]{2,79}\b/u)?.[0]||'';
    if(['state','county'].includes(key))value=value.replace(/^of\s+/i,'');
    if(['courtDate','assignedOn','deadline'].includes(key))value=dateValue(value);
    if(value)add(key,value.slice(0,400));
  }
  for (const line of text.split('\n')) {
    // Captions vary by jurisdiction; use anchored court headers, not body prose.
    const courtHeader=line.trim().match(/^(?:IN (?:THE )?)?((?:(?:UNITED STATES|U\.?S\.?|SUPREME|SUPERIOR|DISTRICT|CIRCUIT|CHANCERY|GENERAL SESSIONS|COUNTY|MUNICIPAL|JUSTICE|MAGISTRATE|FAMILY|JUVENILE|PROBATE|SMALL CLAIMS|CIVIL|CRIMINAL|COURT OF COMMON PLEAS|COURT OF CLAIMS|COURT OF APPEALS)[\p{L} .’'-]*?\bCOURT|COURT OF (?:COMMON PLEAS|CLAIMS|APPEALS)))(?:\s+(?:OF|FOR|IN)\s+(?:THE\s+)?(.+?))?\s*$/iu);
    if(courtHeader&&!candidates.has('court'))add('court',courtHeader[1].trim());
    const stateHeader=line.trim().match(/^(?:(?:IN THE )?(?:SUPREME|SUPERIOR|DISTRICT|CIRCUIT|FAMILY|COUNTY) COURT OF (?:THE )?(?:STATE|COMMONWEALTH) OF|(?:SUPERIOR|DISTRICT) COURT OF)\s+([\p{L} ]+?)(?:,?\s+COUNTY OF\s+([\p{L} .'-]+))?\s*$/iu);
    if(stateHeader&&stateName.test(stateHeader[1].trim())){if(!candidates.has('state'))add('state',stateHeader[1].trim());if(stateHeader[2]&&!candidates.has('county'))add('county',stateHeader[2].trim());}
    const reverseCounty=line.trim().match(/^([\p{L} .'-]+?)\s+COUNTY(?:,\s*([\p{L} ]+))?\s*$/iu);
    if(reverseCounty&&!/^(?:IN|FOR|OF|COUNTY)\b/i.test(reverseCounty[1])){if(!candidates.has('county'))add('county',reverseCounty[1].trim());if(reverseCounty[2]&&!candidates.has('state'))add('state',reverseCounty[2].trim());}
    const state=line.match(/^\s*(?:THE )?(?:STATE|COMMONWEALTH) OF ([\p{L} ]{3,30})\s*$/iu);
    if (state && !candidates.has('state')) add('state',state[1].trim());
    const county=line.match(/^\s*COUNTY OF ([\p{L} .'-]{2,40})\s*$/iu);
    if (county && !candidates.has('county')) add('county',county[1].trim());
    const court=line.match(/^\s*IN THE ([\p{L} '-]{3,60}\bCOURT)\b(?: OF ([\p{L} .'-]{2,40}) COUNTY)?/iu);
    if (court && !candidates.has('court')) {
      add('court',court[1].trim());
      if(court[2] && !candidates.has('county')) add('county',court[2].trim());
    }
    const caption=line.match(/^\s*IN THE ([\p{L} .'-]+?\bCOURT)\s+(?:OF|FOR|IN)\s+(?:THE\s+)?([\p{L} .'-]+?)\s+COUNTY(?:,\s*([\p{L} ]+))?\s*$/iu);
    if(caption){if(!candidates.has('court'))add('court',caption[1].trim());if(!candidates.has('county'))add('county',caption[2].trim());if(caption[3]&&!candidates.has('state'))add('state',caption[3].trim());}
  }
  const suggested={}, conflicts=[];
  for (const [key,values] of candidates) {
    if (values.size===1) suggested[key]=values.values().next().value;
    else conflicts.push(key);
  }
  const context=pageContext(text),document=context.serviceInstrument||text.match(/\b(detainer|summons|subpoena|complaint|DCS)\b/i)?.[1];
  const partyFields=extractPartyFields(text,includeAlternatives);
  Object.assign(suggested,partyFields.suggested);
  conflicts.push(...partyFields.conflicts);
  if(document&&!suggested.documentType)suggested.documentType=document;
  if(document)suggested.type=/detainer/i.test(document)?'Detainer':/DCS/i.test(document)?'DCS':'Civil';
  return {suggested,conflicts,...(includeAlternatives?{alternatives:{...Object.fromEntries([...candidates].map(([key,values])=>[key,[...values.values()]])),...partyFields.alternatives}}:{})};
}
