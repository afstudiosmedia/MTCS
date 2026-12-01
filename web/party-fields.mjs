// Service recipients must come from identified party/service sections, never
// an arbitrary address elsewhere on a court form.
const ROLE = String.raw`(?:defendant|respondent|recipient)(?:\s*\(s\)|s)?`;
const ROLES = `${ROLE}(?:\s*[/&]\s*${ROLE})?`;
const NAME_LABEL = `(?:(?:person|party)\\s+to\\s+(?:be\\s+)?serve(?:d)?|name\\s+of\\s+(?:the\\s+)?${ROLES}|${ROLES}(?:['’]s)?(?:\\s+(?:full\\s+)?name)?)`;
const COMBINED_LABEL = `(?:name\\s*(?:and|&|/)\\s*address\\s+of\\s+(?:the\\s+)?${ROLES}|${ROLES}(?:['’]s)?\\s+(?:\\(?name\\s*(?:and|&|/)\\s*address\\)?|information|details)|${ROLES}\\s*[/,]\\s*address)`;
const ADDRESS_LABEL = `(?:(?:service|physical|residential|last\\s+known)\\s+address|address\\s+for\\s+service|${ROLES}(?:['’]s)?\\s+(?:(?:service|mailing|physical|residential)\\s+)?address|address\\s+of\\s+(?:the\\s+)?${ROLES})`;
const OTHER_ROLE = /\b(?:plaintiff|petitioner|attorney|counsel|clerk|sheriff|process server)\b/i;
const BOUNDARY = /^(?:plaintiff|petitioner|attorney|counsel|clerk|sheriff|process server|court\b|in the\b|case\b|docket\b|county\b|state of\b|hearing\b|return of\b|certificate\b|signature\b|telephone\b|phone\b|email\b|date\b|you are\b|to the\b|notice\b|summons\b|detainer\b|page\b)/i;
export const STATES='Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming|District of Columbia|Puerto Rico';
const CITY = new RegExp(String.raw`^[\p{L}][\p{L} .’'-]*(?:,?\s+(?:[A-Z]{2}|${STATES})\s+\d{5}(?:-\d{4})?|,\s*(?:[A-Z]{2}|${STATES}))$`,'iu');
const UNIT = /^(?:apt\.?|apartment|unit|suite|ste\.?|building|bldg\.?|floor|fl\.?|lot|#)\s*[-\w]+(?:\s+[-\w]+){0,3}$/i;
const STREET = /^(?:\d+[A-Z]?(?:[-/]\d+)?\s+\S|P\.?\s*O\.?\s+Box\s+\w|Post Office Box\s+\w|(?:RR|Rural Route|HC)\s+\w)/i;
const EMPTY = /^[_ .—–-]*$/;
const clean = value => String(value||'').replace(/^[\s:：=|]+|[\s|]+$/g,'').replace(/\s+/g,' ').trim();
const key = value => clean(value).toLowerCase().replace(/[.,]/g,'');
export function isAddressContinuation(value){return UNIT.test(value)||CITY.test(value)||/^\d{5}(?:-\d{4})?$/.test(value)||/^(?:city|state|zip(?: code)?|postal code)\s*[:：]/i.test(value);}

function heading(line, source) {
  const match=line.match(new RegExp(`^(?:${source})(?:\\s*[:：=]\\s*|\\s+[-–—]\\s+|\\s*$)(.*)$`,'i'));
  if(match)return clean(match[1]);
  // OCR often drops the colon on an otherwise legible field. Values still
  // have to pass name/street validation; prose such as "must appear" is rejected.
  const missingSeparator=line.match(new RegExp(`^(?:${source})\\s+(.+)$`,'i'));
  return missingSeparator ? clean(missingSeparator[1]) : null;
}
function name(value) {
  value=clean(value).replace(/[,;:]$/,'').trim();
  if (!value || value.length>200 || EMPTY.test(value) || STREET.test(value) || CITY.test(value) || UNIT.test(value)) return '';
  if (BOUNDARY.test(value) || /^(?:address|defendant|respondent|recipient)\b/i.test(value)) return '';
  if (/^(?:must|shall|is|are|was|were|has|have|will|may|not|to|the|and|unknown|N\/?A|failed|fails|did|does|should|can|cannot|being)\b/i.test(value)) return '';
  return /^[\p{L}\d][\p{L}\d .,'’&()/#-]*$/u.test(value) ? value : '';
}
function readAddress(lines, start, initial='') {
  let first=clean(initial),next=start;
  if (!first) {first=clean(lines[next]);next++;}
  if (!STREET.test(first) || first.length>400 || EMPTY.test(first)) return '';
  const parts=[first];
  let city='',state='',zip='';
  for(let count=0;count<6 && next<lines.length;count++,next++) {
    const value=clean(lines[next]);
    const component=value.match(/^(city|state|zip(?: code)?|postal code)\s*[:：=]\s*(.+)$/i);
    if(component){
      if(/^city$/i.test(component[1])&&/^[\p{L} .'-]{2,80}$/u.test(component[2]))city=component[2];
      else if(/^state$/i.test(component[1])&&/^[\p{L} ]{2,30}$/u.test(component[2]))state=component[2];
      else if(/^(zip|postal)/i.test(component[1])&&/^\d{5}(?:-\d{4})?$/.test(component[2]))zip=component[2];
      else break;
      continue;
    }
    if (UNIT.test(value) || CITY.test(value) || (/^\d{5}(?:-\d{4})?$/.test(value) && CITY.test(parts.at(-1)))) parts.push(value);
    else break;
  }
  if(city||state||zip)parts.push([city,state,zip].filter(Boolean).join(' '));
  return parts.join(', ').slice(0,400);
}
function combined(value) {
  const match=value.match(/^(.+?)[,;]?\s+((?:\d+[A-Z]?(?:[-/]\d+)?\s+\S|P\.?\s*O\.?\s+Box\s+\w|Post Office Box\s+\w).*)$/i);
  return match && name(match[1]) ? {party:name(match[1]),address:match[2]} : null;
}

export function extractPartyFields(raw,includeAlternatives=false) {
  const splitLabel=`(?:${COMBINED_LABEL}|${ADDRESS_LABEL}|${NAME_LABEL}|plaintiff|petitioner|address|court|county|state|case(?: no\\.?)?|docket|phone|email)`;
  const lines=String(raw||'').slice(0,120000).replace(/\r\n?/g,'\n').replace(/\u00a0/g,' ')
    .split('\n').flatMap(line=>{
      const matches=[...line.matchAll(new RegExp(`(?:^|[ \\t]+)${splitLabel}\\s*[:：=]\\s*`,'gi'))];
      const starts=[0,...matches.map(match=>match.index).filter(index=>index>0)];
      return starts.map((start,index)=>line.slice(start,starts[index+1]??line.length));
    }).map(clean).filter(Boolean);
  const candidates={party:new Map(),address:new Map()};
  const add=(field,value)=>{if(value)candidates[field].set(key(value),value);};
  let active=false, expectName=false;
  for(let i=0;i<lines.length;i++) {
    const line=lines[i];
    let value=heading(line,COMBINED_LABEL);
    if(value!==null){
      active=true;expectName=true;
      const pair=combined(value);
      if(pair){add('party',pair.party);add('address',readAddress(lines,i+1,pair.address));expectName=false;}
      else if(name(value)){add('party',name(value));expectName=false;}
      else if(STREET.test(value))add('address',readAddress(lines,i+1,value));
      continue;
    }
    value=heading(line,ADDRESS_LABEL);
    if(value!==null){add('address',readAddress(lines,i+1,value));expectName=false;active=true;continue;}
    value=heading(line,NAME_LABEL);
    if(value!==null){
      active=true;expectName=!value;
      const pair=combined(value);
      if(pair){add('party',pair.party);add('address',readAddress(lines,i+1,pair.address));}
      else if(value)add('party',name(value));
      // Some captions print the role below the name after a versus marker.
      if(!value && !name(lines[i+1]) && name(lines[i-1]) &&
          lines.slice(Math.max(0,i-4),i-1).some(row=>/^(?:v\.?|vs\.?|versus)$/i.test(row))) {
        add('party',name(lines[i-1]));expectName=false;
      }
      continue;
    }
    value=active?heading(line,'(?:full\\s+)?name'):null;
    if(value!==null){if(name(value))add('party',name(value));else expectName=true;continue;}
    value=active?heading(line,'(?:(?:street|mailing)\\s+)?address'):null;
    if(value!==null){add('address',readAddress(lines,i+1,value));expectName=false;continue;}
    const suffix=line.match(new RegExp(`^(.+?),?\\s+\\(?(?:${ROLES})\\)?[.,:]?$`,'i'));
    if(suffix && name(suffix[1])){add('party',name(suffix[1]));active=true;expectName=false;continue;}
    if(/^(?:phone|telephone|email)\b/i.test(line))continue;
    if(BOUNDARY.test(line) || OTHER_ROLE.test(line) || /^(?:v\.?|vs\.?|versus)$/i.test(line)) {active=false;expectName=false;continue;}
    if(active && expectName){const found=name(line);if(found){add('party',found);expectName=false;continue;}}
    if(active && STREET.test(line))add('address',readAddress(lines,i+1,line));
  }
  const suggested={},conflicts=[];
  for(const [field,values] of Object.entries(candidates)) {
    if(values.size===1)suggested[field]=values.values().next().value;
    else if(values.size>1)conflicts.push(field);
  }
  return {suggested,conflicts,...(includeAlternatives?{alternatives:Object.fromEntries(Object.entries(candidates).map(([key,values])=>[key,[...values.values()]]))}:{})};
}
