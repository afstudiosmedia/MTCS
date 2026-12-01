import {extractCaseFields} from './intake.mjs';
import {isAddressContinuation} from './party-fields.mjs';
import {pageContext} from './packet-context.mjs';

const canonical={party:'Respondent',address:'Service Address',plaintiff:'Plaintiff',caseNumber:'Case Number',court:'Court',county:'County',state:'State',courtDate:'Court Date',deadline:'Service Deadline',assignedOn:'Assignment Date',documentType:'Document Type',servedUpon:'To be served upon'};
const compact=value=>String(value||'').replace(/\s+/g,' ').trim();
const normalized=value=>compact(value).toLowerCase().replace(/[.,]/g,'');
const directedLabel=/^(?:NOTICE TO|TO)(?: THE)?(?: (?:ABOVE[- ]NAMED )?(?:DEFENDANT|RESPONDENT|PERSON TO BE SERVED)(?:\(S\)|S)?)?(?:\s*\((?:AVISO AL DEMANDADO|name(?: and address)? of (?:the )?defendant)\))?\s*[:：]\s*/i;
const street=/^(?:\d+[A-Z]?(?:[-/]\d+)?\s+\S|P\.?\s*O\.?\s+Box\b|Post Office Box\b|(?:RR|HC|Rural Route)\s+\w)/i;

function label(raw){
  const text=compact(raw).replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase().replace(/['’]s\b/g,'').replace(/\(s\)/g,'s').replace(/[_/()[\]:：#.,&-]+/g,' ').replace(/\s+/g,' ').trim().replace(/\bresp0ndent\b/g,'respondent').replace(/\bdefen dant\b/g,'defendant').replace(/\bc0unty\b/g,'county').replace(/\bc0urt\b/g,'court').replace(/\bpla[1i]nt[1i]ff\b/g,'plaintiff').replace(/\brec[1i]p[1i]ent\b/g,'recipient').replace(/\bpetiti0ner\b/g,'petitioner').replace(/\baddre[5s][5s]\b/g,'address').replace(/\bserv[1i]ce\b/g,'service');
  const role=/\b(?:defendants?|respondents?|recipients?)\b/.test(text);
  if(role){
    const rest=text.replace(/\b(?:defendants?|respondents?|recipients?|name|full|and|address|of|the|information|details|service|mailing|residential|physical)\b/g,'').trim();
    if(!rest)return {key:/\baddress\b/.test(text)&&!(/\bname\b/.test(text))?'address':'party',role:'party',combined:/\bname\b.*\baddress\b/.test(text)};
  }
  if(/\b(?:plaintiffs?|petitioners?)\b/.test(text)&&!text.replace(/\b(?:plaintiffs?|petitioners?|name|and|address|of|the|information|details)\b/g,'').trim())return {key:'plaintiff',role:'other'};
  if(/^(?:attorney|counsel|clerk|sheriff|process server)(?:\s|$)/.test(text))return {key:'other',role:'other'};
  if(/^(?:service address|physical address|residential address|last known address|address for service|address of person to be served)$/.test(text))return {key:'address'};
  if(/^(?:street |mailing )?address(?: line 1)?$/.test(text))return {key:'generic-address'};
  if(/^(?:full )?name$/.test(text))return {key:'generic-name'};
  if(/^name (?:and )?address$/.test(text))return {key:'generic-combined'};
  if(/^(?:city|state|zip|zip code|postal code)$/.test(text))return {key:text==='state'?'state':'address-component'};
  if(/^(?:court state|jurisdiction state)$/.test(text))return {key:'state',jurisdiction:true};
  if(/^(?:(?:court )?case|docket|file|index|cause|action|civil action)(?: (?:number|no|n0))?$/.test(text))return {key:'caseNumber'};
  if(/^(?:court date|hearing date|trial date|hearing on)$/.test(text))return {key:'courtDate'};
  if(/^(?:service deadline|serve by|service due|deadline)$/.test(text))return {key:'deadline'};
  if(/^(?:assignment date|assigned on|date assigned)$/.test(text))return {key:'assignedOn'};
  if(/^(?:court|court name|county|document type|documents|to be served upon)$/.test(text))return {key:({'court name':'court','document type':'documentType',documents:'documentType','to be served upon':'servedUpon'})[text]||text};
  return null;
}
function classified(node){
  const split=node.text.match(/^([^:：]{2,100})[:：]\s*(.*)$/);
  if(split){const found=label(split[1]);if(found)return {...found,inline:split[2]};}
  const exact=label(node.text);if(exact)return exact;
  const unpunctuated=node.text.match(/^((?:defendant\s*\/\s*respondent|plaintiff\s*\/\s*petitioner|respondent|defendant|plaintiff|petitioner|recipient|county|service address)(?:\s+name)?)\s+(.+)$/i);
  if(unpunctuated){const found=label(unpunctuated[1]);if(found&&canonical[found.key]&&valid(found.key,unpunctuated[2]))return {...found,inline:unpunctuated[2]};}
  return null;
}
function valid(key,value){
  value=String(value||'').trim();
  if(!value||value.length>1000||/\b(?:defendant|respondent|plaintiff|petitioner)\s*[:：]/i.test(value))return '';
  if(['party','plaintiff'].includes(key)&&(!/\p{L}/u.test(value)||/\b(?:court|warrant|summons|attorney|address|hearing|petition|complaint|verified|versus|vs)\b|\s+v\.?\s+/i.test(value)))return '';
  if(['party','plaintiff'].includes(key)&&/^(?:(?:this|that|your|you|i|pursuant|personally|delivered|within)\b|at least\b)/i.test(value))return '';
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
  const seen=new Set(),unique=nodes.filter(node=>{const key=(node.source||'')+'|'+normalized(node.text)+'|'+node.box.map(n=>Math.round(n/3)).join(',');if(seen.has(key))return false;seen.add(key);return !!node.text;}).sort((a,b)=>a.box[1]-b.box[1]||a.box[0]-b.box[0]);
  // PdfRenderer may return individual words or short runs rather than full lines.
  // Rejoin only aligned runs with ordinary word spacing, keeping columns apart.
  const rows=[];
  for(const node of unique){
    const middle=(node.box[1]+node.box[3])/2,h=node.box[3]-node.box[1];
    const row=rows.find(row=>row.source===node.source&&Math.abs(row.middle-middle)<=Math.max(2,Math.min(row.height,h)*.4));
    if(row)row.nodes.push(node);else rows.push({middle,height:h,source:node.source,nodes:[node]});
  }
  const joined=[];
  for(const row of rows){let current=null;
    for(const node of row.nodes.sort((a,b)=>a.box[0]-b.box[0])){
      const gap=current?node.box[0]-current.box[2]:Infinity;
      if(current&&gap>=0&&gap<=Math.max(14,(node.box[3]-node.box[1])*1.7)){
        current={...current,text:current.text+' '+node.text,box:[current.box[0],Math.min(current.box[1],node.box[1]),node.box[2],Math.max(current.box[3],node.box[3])]};joined[joined.length-1]=current;
      }else{current={...node};joined.push(current);}
    }
  }
  return joined.sort((a,b)=>a.box[1]-b.box[1]||a.box[0]-b.box[0]);
}

export function extractScannedFields(page){
  const text=[page.embeddedText||'',page.text||''].filter(Boolean).join('\n');
  const baseline=extractCaseFields(text,true),nodes=nodesFor(page),entries=nodes.map(node=>({node,field:classified(node)})),roles=entries.filter(entry=>entry.field?.role);
  // OCR can put the title and neighboring header cells in one text line.
  const context=pageContext([...nodes.filter(node=>node.box[1]<350).map(node=>node.text),text].join('\n'));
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
  function completeLine(start,right=1000){
    const h=Math.max(8,start.box[3]-start.box[1]),middle=(start.box[1]+start.box[3])/2;
    let text=start.text,box=[...start.box];
    for(const node of nodes.filter(node=>node!==start&&node.source===start.source&&node.box[0]>=start.box[2]-2&&node.box[0]<right&&Math.abs((node.box[1]+node.box[3])/2-middle)<h*.55).sort((a,b)=>a.box[0]-b.box[0])){
      if(classified(node)||node.box[0]-box[2]>Math.max(90,h*6))break;
      if(node.box[0]<box[2]-2)continue;
      text+=' '+node.text;box=[box[0],Math.min(box[1],node.box[1]),node.box[2],Math.max(box[3],node.box[3])];
    }
    return {...start,text,box};
  }
  function fullValue(start,key,right){
    let value=completeLine(start,right);
    if(['party','plaintiff'].includes(key)&&valid(key,value.text)&&value.text.split(/\s+/).length<=5){
      const h=Math.max(8,value.box[3]-value.box[1]);
      const next=nodes.filter(node=>node.source===start.source&&node.box[1]>=value.box[3]&&node.box[1]-value.box[3]<h*1.2&&Math.abs(node.box[0]-start.box[0])<20&&!classified(node)).sort((a,b)=>a.box[1]-b.box[1])[0];
      if(next){const continuation=completeLine(next,right);if(valid(key,continuation.text)&&!street.test(continuation.text)&&!isAddressContinuation(continuation.text)&&!/[!?:]/.test(continuation.text)&&continuation.text===continuation.text.toUpperCase())value={...value,text:value.text+' '+continuation.text,box:[value.box[0],value.box[1],Math.max(value.box[2],continuation.box[2]),continuation.box[3]]};}
    }
    return value;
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
      const complete=fullValue(node,key,Math.min(c.right,right?nextLabel:1000));
      if(!valid(key,complete.text))continue;
      const score=right?Math.max(0,node.box[0]-anchor.box[2]):Math.abs(node.box[1]-anchor.box[1])*2+Math.abs(node.box[0]-anchor.box[0])*.3;
      matches.push({node:complete,score});
    }
    matches.sort((a,b)=>a.score-b.score);return matches[0]?.node;
  }
  function addressAt(start,local,right=1000){
    start=completeLine(start,right);
    if(!street.test(start.text))return '';
    const parts=[start.text];let bottom=start.box[3];
    const seen=new Set([normalized(start.text)]);
    for(const original of local.filter(node=>node.source===start.source&&node.box[1]>=start.box[3]-3).sort((a,b)=>a.box[1]-b.box[1])){
      const node=completeLine(original,right);if(seen.has(normalized(node.text)))continue;
      const h=Math.max(8,node.box[3]-node.box[1]);if(node.box[1]-bottom>h*2.5)break;
      if(Math.abs(node.box[0]-start.box[0])>55&&!(start.inlineValue&&node.box[0]>=start.box[0]-25&&node.box[0]<=start.box[2]+20))continue;
      if(isAddressContinuation(node.text)){parts.push(node.text);bottom=node.box[3];seen.add(normalized(node.text));}
      else if(node.box[1]>bottom+3)break;
      if(parts.length>=7)break;
    }
    return parts.join('\n');
  }
  for(const field of page.formFields||[]){const found=label(field.label);if(found&&canonical[found.key]){if(found.key==='state'&&!found.jurisdiction&&field.box&&scope(field)?.field.role)continue;add(found.key,field.value,field,'PDF form field',5);}}
  for(const match of text.matchAll(/^\s*(?:THE )?(?:STATE|COMMONWEALTH) OF ([\p{L} ]{2,40})\s*$/gimu))if(/\bcourt\b/i.test(text))add('state',match[1].trim(),null,'Court caption',3);
  for(const match of text.matchAll(/^\s*IN THE .{0,80}?COURT\s+(?:OF|FOR|IN)\s+.{0,60}?COUNTY,\s*([\p{L} ]{2,30}?)(?:\s+COUNTY,.*)?\s*$/gimu))add('state',match[1].trim(),null,'Court caption',3);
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
    const inlineNode=completeLine(node,column(node).right),fullInline=field.inline?(classified(inlineNode)?.inline||field.inline):'';
    if(fullInline)add(key,key==='address'?addressAt({...inlineNode,text:fullInline,inlineValue:true},nodes,column(node).right):fullInline,inlineNode,'Complete labeled line',priority(node));
    const value=field.inline&&valid(key,field.inline)?null:nearby(node,key);
    if(value)add(key,key==='address'?addressAt(value,nodes,column(node).right):value.text,value,'Complete field position',priority(value));
    if(field.role==='party'&&field.key==='party'){
      const c=column(node),h=Math.max(8,node.box[3]-node.box[1]);
      const end=Math.min(node.box[3]+Math.max(150,h*14),...roles.filter(entry=>entry.node!==node&&entry.node.box[1]>node.box[3]&&entry.node.box[0]>=c.left&&entry.node.box[0]<c.right).map(entry=>entry.node.box[1]));
      const local=nodes.filter(item=>item.box[1]>=node.box[1]-3&&item.box[1]<end&&item.box[0]>=c.left&&item.box[0]<c.right);
      const first=local.find(item=>street.test(item.text));if(first)add('address',addressAt(first,local,c.right),first,'Respondent address block',priority(first));
    }
  }
  if(context.serviceInstrument){
    const directedLines=text.split('\n');
    for(let i=0;i<directedLines.length;i++)if(directedLabel.test(directedLines[i].trim())&&!/^NOTICE TO\s*[:：]/i.test(directedLines[i].trim())){
      const block=directedLines.slice(i,i+7).join('\n').replace(directedLabel,'Respondent: ').replace(/Respondent: \((?:name(?: and address)? of (?:the )?defendant|person to be served)\)\s*/i,'Respondent: ');
      const target=extractCaseFields(block,true);
      for(const key of ['party','address'])if(target.suggested[key]&&!target.conflicts.includes(key))add(key,target.suggested[key],null,'Directed summons recipient',5);
      if(target.suggested.party&&!target.conflicts.includes('party'))add('servedUpon',target.suggested.party,null,'Directed summons recipient',5);
      const caption=extractCaseFields(directedLines.slice(0,i).join('\n')).suggested.party;
      if(caption&&target.suggested.party&&normalized(caption)!==normalized(target.suggested.party)){
        if(!candidates.has('captionDefendant'))candidates.set('captionDefendant',[]);
        candidates.get('captionDefendant').push({value:caption,priority:5,evidence:{page:page.page,method:'Labeled court caption',text:caption}});
      }
    }
    add('documentType',context.serviceInstrument,null,'Service instrument title',6);
    // The notice recipient may differ from the defendant named in the caption.
    // Match the actual service block, including centered labels below filled lines.
    const anchors=nodes.filter(node=>directedLabel.test(node.text)||classified(node)?.key==='servedUpon'||label(node.text)?.combined&&label(node.text)?.role==='party');
    function pair(value){const fields=extractCaseFields('Respondent: '+value).suggested;return fields.party&&fields.address&&valid('party',fields.party)?fields:null;}
    for(const anchor of anchors){
      const h=Math.max(8,anchor.box[3]-anchor.box[1]);
      const inline=(directedLabel.test(anchor.text)?anchor.text.replace(directedLabel,''):null)||classified(anchor)?.inline;
      const values=nodes.filter(node=>node!==anchor&&(
        node.box[0]>=anchor.box[2]-3&&Math.abs((node.box[1]+node.box[3]-anchor.box[1]-anchor.box[3])/2)<h*.75||
        label(anchor.text)?.combined&&node.box[3]<=anchor.box[1]+3&&anchor.box[1]-node.box[3]<h*2.5&&node.box[2]>anchor.box[0]&&node.box[0]<anchor.box[2]
      ));
      if(inline)values.push({...anchor,text:inline,inlineValue:true});
      for(const fragment of values){const node=completeLine(fragment,column(anchor).right);let fields=pair(node.text);
        if(!fields&&valid('party',node.text)){
          const below=nodes.filter(item=>item.box[1]>=node.box[3]-3&&item.box[1]-node.box[3]<h*6&&(Math.abs(item.box[0]-node.box[0])<55||node.inlineValue&&item.box[0]>=node.box[0]&&item.box[0]<=node.box[2]+30));
          const first=below.find(item=>street.test(item.text));
          if(first)fields=pair(node.text+'\n'+addressAt(first,below));
        }
        if(!fields)continue;
        fields.address=addressAt({...node,text:fields.address,inlineValue:true},nodes,column(anchor).right)||fields.address;
        const rank=node.source==='pdf-text'?8:node.source==='pdf-form'?9:6;
        for(const key of ['party','address'])add(key,fields[key],node,'Service recipient block',rank);
        add('servedUpon',fields.party,node,'Service recipient block',rank);
      }
    }
    if(page.embeddedText&&/NOTICE TO\s*[:：]/i.test(page.embeddedText)&&/name and address of (?:the )?defendant/i.test(page.embeddedText)){
      const exact=new Map();for(const value of page.embeddedText.split('\n')){const fields=pair(value.replace(/^NOTICE TO\s*[:：]\s*/i,''));if(fields)exact.set(normalized(fields.party+'|'+fields.address),fields);}
      if(exact.size===1){const fields=exact.values().next().value;for(const key of ['party','address','servedUpon'])add(key,key==='servedUpon'?fields.party:fields[key],{source:'pdf-text'},'Embedded service text',7);}
    }
    // A PDF can have header positions but no bounds for its filled service line.
    // Recover the combined value only when explicit service labels and one unique
    // name/address pair exist; duplicate embedded/OCR copies count as one pair.
    if(!candidates.get('servedUpon')?.length&&/NOTICE TO\s*[:：]/i.test(text)&&/name and address of (?:the )?defendant/i.test(text)){
      const pairs=new Map();
      for(const value of text.split('\n')){const fields=pair(value.replace(/^NOTICE TO\s*[:：]\s*/i,''));if(fields)pairs.set(normalized(fields.party+'|'+fields.address),fields);}
      const lines=text.split('\n').map(line=>line.trim()).filter(Boolean);
      for(let i=0;i<lines.length;i++)if(/^NOTICE TO\s*[:：]\s*$/i.test(lines[i])){
        const fields=pair(lines.slice(i+1,i+5).join('\n'));if(fields)pairs.set(normalized(fields.party+'|'+fields.address),fields);
      }
      if(pairs.size===1){const fields=pairs.values().next().value;for(const key of ['party','address','servedUpon'])add(key,key==='servedUpon'?fields.party:fields[key],null,'Service text with incomplete positions',5);}
    }
    if(!candidates.has('caseNumber')&&/court case number/i.test(text)&&context.caseReferences.length===1)add('caseNumber',context.caseReferences[0],null,'Service instrument case number',5);
    const captionNodes=[...nodes,...(page.embeddedText||'').split('\n').map(text=>({text,source:'pdf-text'})),...(page.text||'').split('\n').map(text=>({text,source:page.engine==='pdf-text'?'pdf-text':undefined}))];
    for(const node of captionNodes){
      if(node.box&&node.box[1]>300)continue;
      const caption=node.text.match(/^(.{3,100}?)\s+(?:VS\.?|VERSUS|V\.)\s+(.{3,100}?)$/i);
      if(!caption||!valid('party',caption[1])||!valid('party',caption[2]))continue;
      const rank=node.source==='pdf-text'?8:node.source==='ocr'?4:5;
      add('plaintiff',caption[1],node,'Case caption',rank);
      // Caption fields are separate from the person to serve throughout review/save.
      for(const [key,value]of [['captionPlaintiff',caption[1]],['captionDefendant',caption[2]]]){
        if(!candidates.has(key))candidates.set(key,[]);
        candidates.get(key).push({value,priority:rank,evidence:{page:page.page,method:'Case caption',text:value,...(node.box?{box:node.box}:{}),...(node.source?{source:node.source}:{})}});
      }
    }
  }
  const suggested={},conflicts=[],evidence={};
  for(const key of new Set([...Object.keys(baseline.suggested),...baseline.conflicts,...candidates.keys()])){
    const found=candidates.get(key)||[];
    if(!found.length){
      if(['party','plaintiff'].includes(key)&&baseline.suggested[key]&&!valid(key,baseline.suggested[key]))continue;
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
  const alternatives={};
  for(const [key,items]of candidates)alternatives[key]=items.map(item=>({...item,source:page.engine||item.evidence.source||'ocr'}));
  for(const [key,value]of Object.entries(baseline.suggested))if(value&&(!canonical[key]||valid(key,value))){(alternatives[key]??=[]).push({value,priority:1,evidence:{page:page.page,method:'Labeled text',text:value},source:page.engine||'ocr'});}
  for(const [key,values]of Object.entries(baseline.alternatives||{}))for(const value of values)if(value&&(!canonical[key]||valid(key,value)))(alternatives[key]??=[]).push({value,priority:1,evidence:{page:page.page,method:'Labeled text alternative',text:value},source:page.engine||'ocr'});
  return {suggested,conflicts,evidence,alternatives,...context};
}
