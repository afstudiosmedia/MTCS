/* Runs in Chrome's isolated content-script world after an explicit toolbar click. */
async function mtcsScanListedJobs() {
 const origin=location.origin;
 if(location.hostname!=='www.servemanager.com'&&location.hostname!=='app.servemanager.com')throw new Error('Open the ServeManager desktop Jobs list first.');
 if(!/^\/jobs\/?$/.test(location.pathname))throw new Error('Open the Jobs list, rather than an individual job, before scanning.');
 const parser=new DOMParser(),controller=new AbortController();
 const clean=value=>String(value||'').replace(/\u00a0/g,' ').replace(/[ \t]+/g,' ').trim();
 const text=node=>{const visit=item=>!item?'':item.nodeType===3?item.textContent:item.nodeType!==1?'':/^(SCRIPT|STYLE|INPUT|TEXTAREA|SELECT)$/.test(item.tagName)?'':item.tagName==='BR'?'\n':[...item.childNodes].map(visit).join('')+(/^(DIV|P|LI|DT|DD|TR|TD|SPAN)$/.test(item.tagName)?' ': '');return clean(visit(node));};
 const date=value=>{
  const raw=clean(value);if(!raw||raw==='—')return '';
  const short=raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);
  if(short)return `${short[3].length===2?'20'+short[3]:short[3]}-${short[1].padStart(2,'0')}-${short[2].padStart(2,'0')}`;
  const months=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const named=raw.match(/^([A-Za-z]{3})[a-z]*\s+(\d{1,2}),\s*(\d{4})/);
  return named&&months.includes(named[1])?`${named[3]}-${String(months.indexOf(named[1])+1).padStart(2,'0')}-${named[2].padStart(2,'0')}`:'';
 };
 const localUrl=(raw,kind)=>{const url=new URL(raw,origin);if(url.origin!==origin||!(kind==='job'?/^\/jobs\/\d+\/?$/:/^\/jobs\/?$/).test(url.pathname))throw new Error('The job list contains an unexpected destination.');url.hash='';if(kind==='job')url.search='';return url;};
 const read=async url=>{
  const timer=setTimeout(()=>controller.abort(),20000);
  try{const response=await fetch(url.href,{credentials:'same-origin',cache:'no-store',redirect:'error',signal:controller.signal,headers:{Accept:'text/html'}});if(!response.ok)throw new Error('A job page could not be read. No complete batch was created.');
   const html=await response.text();if(html.length>3000000)throw new Error('A page exceeded the scanner limit.');const doc=parser.parseFromString(html,'text/html');if(doc.querySelector('input[type=password]')||doc.querySelector('form[action*="/login"]'))throw new Error('The sign-in session ended. Sign in and scan again.');return doc;
  }finally{clearTimeout(timer);}
 };
 const jobs=new Map(),pages=new Set();let current=document,next=localUrl(location.href,'list');let expected=null;
 while(next){
  if(pages.has(next.href)||pages.size>=50)throw new Error('Pagination could not be completed. No complete batch was created.');pages.add(next.href);
  const table=[...current.querySelectorAll('table')].find(candidate=>[...candidate.querySelectorAll('a[href]')].some(a=>/^\/jobs\/\d+\/?$/.test(new URL(a.getAttribute('href'),origin).pathname)));if(!table)throw new Error('No readable jobs table was found.');
  const summary=text(current.querySelector('#the_table_header'));
  const count=summary.match(/\bof\s+([\d,]+)\s+Jobs\b/i);if(expected===null&&count)expected=Number(count[1].replaceAll(',',''));
  for(const a of table.querySelectorAll('a[href]')){
   const href=new URL(a.getAttribute('href'),origin);if(!/^\/jobs\/\d+\/?$/.test(href.pathname))continue;
   const url=localUrl(href.href,'job'),jobId=text(a);if(!/^\d+$/.test(jobId))continue;
   if(jobs.has(url.href)&&jobs.get(url.href).jobId!==jobId)throw new Error('Job identity changed while scanning.');
   jobs.set(url.href,{url:url.href,jobId,listText:text(a.closest('tr'))});
  }
  if(jobs.size>200)throw new Error('More than 200 jobs matched. Narrow the list using ServeManager filters.');
  const link=current.querySelector('a[rel="next"],.pagination a.next_page:not(.disabled),a.next_page:not(.disabled)');
  if(!link){next=null;break;}next=localUrl(link.getAttribute('href'),'list');current=await read(next);
 }
 if(!jobs.size)throw new Error('No assigned jobs were found in the current list.');
 if(expected===null)throw new Error('The job total could not be verified. No complete batch was created.');
 if(expected!==jobs.size)throw new Error('The listed job count does not match the scan. Narrow the filter or retry; no complete batch was created.');
 const result=[];
 for(const entry of jobs.values()){
  const doc=await read(new URL(entry.url));
  const header=text(doc.querySelector('h1'));if(header!==entry.jobId)throw new Error('A job page did not match its original job number.');
  const pairs=new Map();for(const dt of doc.querySelectorAll('dl dt')){const dd=dt.nextElementSibling;if(dd?.tagName==='DD')pairs.set(text(dt).replace(/:$/,''),text(dd));}
  const court=doc.querySelector('dl.court_case'),courtValues=new Map();for(const dt of court?.querySelectorAll('dt')||[]){const dd=dt.nextElementSibling;if(dd?.tagName==='DD')courtValues.set(text(dt),text(dd));}
  const address=doc.querySelector('[id^="address_"] a[href*="maps.google.com"]');
  const afterHeading=label=>{const heading=[...doc.querySelectorAll('h4')].find(node=>text(node)===label);let node=heading?.nextElementSibling,parts=[];while(node&&!/^H[1-6]$/.test(node.tagName)&&!node.querySelector('h1,h2,h3,h4,h5,h6')){if(node.tagName==='DL'&&text(node.querySelector('dt'))==='Received')break;if(node.tagName!=='DL'&&text(node))parts.push(text(node));node=node.nextElementSibling;}return parts.join('\n');};
  const docs=afterHeading('Docs to Be Served').split(/\bReceived\b/)[0].trim();
  const caseNumber=courtValues.get('Case')||'';
  const fields={caseNumber:/^\[?not provided\]?$/i.test(caseNumber)?'':caseNumber,party:pairs.get('Recipient')||'',address:text(address).replace(/\s*\*\s*/g,', ').replace(/\s+/g,' '),plaintiff:courtValues.get('Plaintiff')||'',court:courtValues.get('Court')||'',county:courtValues.get('County')==='—'?'':courtValues.get('County')||'',documentType:docs,notes:afterHeading('Service Instructions'),deadline:date(pairs.get('Due')),courtDate:date(courtValues.get('Court Date')),assignedOn:date(pairs.get('Assigned On')||pairs.get('Assignment Date')),type:/\bDCS\b/.test(entry.listText)?'DCS':/detainer/i.test(docs)?'Detainer':'Civil'};
  if(!fields.party||!fields.address)throw new Error('A job is missing a readable recipient or primary address. No complete batch was created.');
  for(const key of Object.keys(fields))fields[key]=fields[key].slice(0,key==='notes'?4000:400);
  result.push({jobId:entry.jobId,url:entry.url,fields});
 }
 return {format:'mtcs-portal-batch-v1',source:'ServeManager',sourceOrigin:origin,scope:'current-filtered-list',expectedJobs:expected??result.length,jobs:result,createdAt:new Date().toISOString()};
}
