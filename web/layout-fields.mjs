import {extractCaseFields} from './intake.mjs';
import {isAddressContinuation} from './party-fields.mjs';

const canonical={party:'Respondent',address:'Service Address',plaintiff:'Plaintiff',caseNumber:'Case Number',court:'Court',county:'County',state:'State',courtDate:'Court Date',deadline:'Service Deadline',assignedOn:'Assignment Date',documentType:'Document Type',servedUpon:'To be served upon'};
const compact=value=>String(value||'').replace(/\s+/g,' ').trim();
const normalized=value=>compact(value).toLowerCase().replace(/[.,]/g,'');
const street=/^(?:\d+[A-Z]?(?:[-/]\d+)?\s+\S|P\.?\s*O\.?\s+Box\b|Post Office Box\b|(?:RR|HC|Rural Route)\s+\w)/i;

function label(raw){
  const text=compact(raw).replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase().replace(/['’]s\b/g,'').replace(/\(s\)/g,'s').replace(/[_/()[\]:：#.,&-]+/g,' ').replace(/\s+/g,' ').trim().replace(/\bresp0ndent\b/g,'respondent').replace(/\bdefen dant\b/g,'defendant');
  const role=/\b(?:defendants?|respondents?|recipients?)\b/.test(text);
  if(role){
    const rest=text.replace(/\b(?:defendants?|respondents?|recipients?|name|full|and|address|of|the|information|details|service|mailing|residential|physical)\b/g,'').trim();
    if(!rest)return {key:/\baddress\b/.test(text)&&!(/\bname\b/.test(text))?'address':'party',role:'party',combined:/\bname\b.*\baddress\b/.test(text)};
  }
  if(/\b(?:plaintiffs?|petitioners?)\b/.test(text)&&!text.replace(/\b(?:plaintiffs?|petitioners?|name|and|address|of|the|information|details)\b/g,'').trim())return {key:'plaintiff',role:'other'};
  if(/^(?:attorney|counsel|clerk|sheriff|process server)(?:\s|$)/.test(text))return {key:'other',role:'other'};
  if(/^(?:service address|physical address|residential address|last known address|address for service)$/.test(text))return {key:'address'};
  if(/^(?:street |mailing )?address(?: line 1)?$/.test(text))return {key:'generic-address'};
  if(/^(?:full )?name$/.test(text))return {key:'generic-name'};
  if(/^name (?:and )?address$/.test(text))return {key:'generic-combined'};
  if(/^(?:city|state|zip|zip code|postal code)$/.test(text))return {key:text==='state'?'state':'address-component'};
  if(/^(?:court state|jurisdiction state)$/.test(text))return {key:'state',jurisdiction:true};
  if(/^(?:case|docket|file|civil action)(?: (?:number|no|n0))?$/.test(text))return {key:'caseNumber'};
  if(/^(?:court date|hearing date|trial date|hearing on)$/.test(text))return {key:'courtDate'};
  if(/^(?:service deadline|serve by|service due|deadline)$/.test(text))return {key:'deadline'};
  if(/^(?:assignment date|assigned on|date assigned)$/.test(text))return {key:'assignedOn'};
  if(/^(?:court|court name|county|document type|documents|to be served upon)$/.test(text))return {key:({'court name':'court','document type':'documentType',documents:'documentType','to be served upon':'servedUpon'})[text]||text};
  return null;
}
function classified(node){
  const split=node.text.match(/^([^:：]{2,100})[:：]\s*(.*)$/);
  if(split){const found=label(split[1]);if(found)return {...found,inline:split[2]};}
  return label(node.text);
}
function valid(key,value){
  value=String(value||'').trim();
  if(!value||value.length>1000||/\b(?:defendant|respondent|plaintiff|petitioner)\s*[:：]/i.test(value))return '';
  if(['party','plaintiff'].includes(key)&&/\b(?:court|warrant|summons|attorney|address|hearing)\b/i.test(value))return '';
  if(key==='caseNumber'&&!/\d/.test(value))return '';
  return extractCaseFields(`${canonical[key]}: ${value}`).suggested[key]||'';
}
function nodesFor(page){
  const nodes=[];
  for(const line of [...(page.embeddedLines||[]),...(page.lines||[])].slice(0,3000)){
    const b=line.box;if(!Array.isArray(b)||b.length!==4||!b.every(Number.isFinite)||b[2]<=b[0]||b[3]<=b[1])continue;
    const words=(line.words||[]).filter(word=>Array.isArray(word.box)&&word.box.length===4&&word.box.every(Number.isFinite)).sort((a,b)=>a.box[0]-b.box[0]);
    let groups=[];
    if(words.length>1){
      let group=[];
      for(const word of words){const last=group.at(-1),height=Math.max(1,word.box[3]-word.box[1]);if(last&&word.box[0]-last.box[2]>Math.max(14,height*1.7)){groups.push(group);group=[];}group.push(word);}if(group.length)groups.push(group);
    }
    if(groups.length>1)for(const group of groups)nodes.push({...line,text:group.map(w=>w.text).join(' '),box:[Math.min(...group.map(w=>w.box[0])),Math.min(...group.map(w=>w.box[1])),Math.max(...group.map(w=>w.box[2])),Math.max(...group.map(w=>w.box[3]))]});
    else nodes.push({...line,text:compact(line.text)});
  }
  const seen=new Set();return nodes.filter(node=>{const key=normalized(node.text)+'|'+node.box.map(n=>Math.round(n/3)).join(',');if(seen.has(key))return false;seen.add(key);return !!node.text;}).sort((a,b)=>a.box[1]-b.box[1]||a.box[0]-b.box[0]);
}

export function extractScannedFields(page){
  const text=[page.embeddedText||'',page.text||''].filter(Boolean).join('\n');
  const baseline=extractCaseFields(text),nodes=nodesFor(page),entries=nodes.map(node=>({node,field:classified(node)})),roles=entries.filter(entry=>entry.field?.role);
  const candidates=new Map();
  function add(key,value,node,method,priority){
    value=valid(key,value);if(!value)return;
    if(!candidates.has(key))candidates.set(key,[]);
    candidates.get(key).push({value,priority,evidence:{page:page.page,method,text:value,...(node?.box?{box:node.box}:{}),...(node?.source?{source:node.source}:{})}});
  }
  const priority=node=>node?.source==='pdf-form'?4:node?.source==='pdf-text'?3:2;
  function column(anchor){
    const same=roles.filter(entry=>entry.node!==anchor&&Math.abs(entry.node.box[1]-anchor.box[1])<Math.max(25,anchor.box[3]-anchor.box[1]));
    const right=Math.min(1000,...same.filter(entry=>entry.node.box[0]>anchor.box[0]+30).map(entry=>entry.node.box[0]-8));
    return {left:Math.max(0,anchor.box[0]-25),right};
  }
  function scope(node){
    return roles.filter(entry=>{const c=column(entry.node);return node.box[1]>=entry.node.box[1]-3&&node.box[1]-entry.node.box[1]<240&&node.box[0]>=c.left-5&&node.box[0]<c.right&&!entries.some(boundary=>['court','county'].includes(boundary.field?.key)&&boundary.node.box[1]>entry.node.box[3]&&boundary.node.box[1]<node.box[1]&&boundary.node.box[0]>=c.left&&boundary.node.box[0]<c.right);}).sort((a,b)=>b.node.box[1]-a.node.box[1])[0];
  }
  function nearby(anchor,key){
    const h=Math.max(8,anchor.box[3]-anchor.box[1]);
    const nextLabel=entries.filter(entry=>entry.field&&entry.node!==anchor&&Math.abs(entry.node.box[1]-anchor.box[1])<h&&entry.node.box[0]>anchor.box[2]).sort((a,b)=>a.node.box[0]-b.node.box[0])[0]?.node.box[0]??1000;
    const c=column(anchor),matches=[];
    for(const entry of entries){
      const node=entry.node;if(node===anchor||entry.field)continue;
      const right=node.box[0]>=anchor.box[2]-3&&node.box[0]<nextLabel&&Math.abs((node.box[1]+node.box[3]-anchor.box[1]-anchor.box[3])/2)<h*.65;
      const below=node.box[1]>=anchor.box[3]-3&&node.box[1]-anchor.box[3]<h*4&&node.box[0]>=c.left&&node.box[0]<c.right;
      const above=key==='party'&&node.box[3]<=anchor.box[1]+3&&anchor.box[1]-node.box[3]<h*2.2&&node.box[0]>=c.left-15&&node.box[0]<c.right;
      if(!right&&!below&&!above)continue;
      if(!valid(key,node.text))continue;
      const score=right?Math.max(0,node.box[0]-anchor.box[2]):Math.abs(node.box[1]-anchor.box[1])*2+Math.abs(node.box[0]-anchor.box[0])*.3;
      matches.push({node,score});
    }
    matches.sort((a,b)=>a.score-b.score);return matches[0]?.node;
  }
  function addressAt(start,local){
    if(!street.test(start.text))return '';
    const parts=[start.text];let bottom=start.box[3];
    for(const node of local.filter(node=>node!==start&&node.box[1]>=start.box[3]-3).sort((a,b)=>a.box[1]-b.box[1])){
      const h=Math.max(8,node.box[3]-node.box[1]);if(node.box[1]-bottom>h*2.5)break;
      if(Math.abs(node.box[0]-start.box[0])>55)continue;
      if(isAddressContinuation(node.text)){parts.push(node.text);bottom=node.box[3];}
      else if(node.box[1]>bottom+3)break;
      if(parts.length>=7)break;
    }
    return parts.join('\n');
  }
  for(const field of page.formFields||[]){const found=label(field.label);if(found&&canonical[found.key]){if(found.key==='state'&&!found.jurisdiction&&field.box&&scope(field)?.field.role)continue;add(found.key,field.value,field,'PDF form field',5);}}
  for(const match of text.matchAll(/^\s*STATE OF ([\p{L} ]{2,40})\s*$/gimu))if(/\bcourt\b/i.test(text))add('state',match[1].trim(),null,'Court caption',3);
  for(const {node,field}of entries){
    if(!field)continue;
    const parent=scope(node);
    let key=field.key;
    if(key.startsWith('generic-')){
      if(parent?.field.role!=='party')continue;
      key=key==='generic-address'?'address':'party';
    }
    if(key==='state'&&!field.jurisdiction&&parent?.field.role)continue; // A party's address state is not court jurisdiction.
    if(key==='address'&&parent?.field.role==='other')continue;
    if(!canonical[key])continue;
    if(field.inline)add(key,key==='address'?addressAt({...node,text:field.inline},nodes):field.inline,node,'Labeled value',priority(node));
    const value=field.inline&&valid(key,field.inline)?null:nearby(node,key);
    if(value)add(key,key==='address'?addressAt(value,nodes):value.text,value,'Label position',priority(value));
    if(field.role==='party'&&field.key==='party'){
      const c=column(node),h=Math.max(8,node.box[3]-node.box[1]);
      const end=Math.min(node.box[3]+Math.max(150,h*14),...roles.filter(entry=>entry.node!==node&&entry.node.box[1]>node.box[3]&&entry.node.box[0]>=c.left&&entry.node.box[0]<c.right).map(entry=>entry.node.box[1]));
      const local=nodes.filter(item=>item.box[1]>=node.box[1]-3&&item.box[1]<end&&item.box[0]>=c.left&&item.box[0]<c.right);
      const first=local.find(item=>street.test(item.text));if(first)add('address',addressAt(first,local),first,'Respondent address block',priority(first));
    }
  }
  const suggested={},conflicts=[],evidence={};
  for(const key of new Set([...Object.keys(baseline.suggested),...baseline.conflicts,...candidates.keys()])){
    const found=candidates.get(key)||[];
    if(!found.length){
      // Flattened block order can put a plaintiff's name after a defendant label.
      // Once positioned role labels exist, do not fall back to that unsafe order.
      if(['party','address'].includes(key)&&roles.some(entry=>entry.field.role==='party'))continue;
      if(key==='state'&&entries.some(entry=>entry.field?.key==='state'&&scope(entry.node)?.field.role)&&!entries.some(entry=>entry.field?.key==='state'&&!scope(entry.node)?.field.role)&&!/^\s*IN THE .*COURT.*COUNTY,/imu.test(text))continue;
      if(baseline.conflicts.includes(key))conflicts.push(key);else if(baseline.suggested[key]){suggested[key]=baseline.suggested[key];evidence[key]={page:page.page,method:'Labeled text',text:suggested[key]};}continue;
    }
    const best=Math.max(...found.map(item=>item.priority)),values=new Map();
    for(const item of found.filter(item=>item.priority===best))values.set(normalized(item.value),item);
    if(values.size!==1){conflicts.push(key);continue;}
    const item=values.values().next().value;suggested[key]=item.value;evidence[key]=item.evidence;
  }
  if(baseline.suggested.type)suggested.type=baseline.suggested.type;
  return {suggested,conflicts,evidence};
}
