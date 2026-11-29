/** Pure data rules shared by the UI and Node tests. No client secrets or networking. */
export const SCHEMA = 1;
export const TYPES = ['Detainer', 'DCS', 'Civil', 'Other'];
export const OUTCOMES = ['No answer', 'Served', 'Refused', 'Unable to serve', 'Other'];
export const CASE_STATES = ['Pending', 'Attempted', 'Served', 'Unable', 'Return submitted'];
export const emptyData = () => ({ schema: SCHEMA, clients: [], batches: [], cases: [], updatedAt: new Date().toISOString() });
export const localDate = (date = new Date()) => {
  const d = new Date(date); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
};
export const shiftDate = (days, start = new Date()) => {
  const d = new Date(start); d.setDate(d.getDate()+days); return localDate(d);
};
export const daysUntil = (iso, now = new Date()) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) return null;
  const [y,m,d] = iso.split('-').map(Number);
  const date = new Date(y,m-1,d);
  if (date.getFullYear()!==y || date.getMonth()!==m-1 || date.getDate()!==d) return null;
  const a = new Date(now.getFullYear(),now.getMonth(),now.getDate());
  return Math.round((date.getTime()-a.getTime())/86400000);
};
export const isDueSoon = (c, now = new Date()) => {
  if (c.returnSubmitted) return false;
  const days = daysUntil(c.deadline,now);
  return days !== null && days <= 3;
};
export const hasUnreported = c => (c.attempts || []).some(a => !a.reported);
export const caseState = c => c.returnSubmitted ? 'Return submitted' : c.status || 'Pending';
export const needsReturn = c => !c.returnSubmitted && ['Served','Unable'].includes(c.status);
export const activeCases = data => data.cases.filter(c=>!c.returnSubmitted);
export const caseMatches = (c,query,clientId='all') => (clientId==='all'||c.clientId===clientId) &&
    [c.caseNumber,c.party,c.address,c.type,c.notes].join(' ').toLowerCase().includes((query||'').trim().toLowerCase());
export const openActions = (data, now = new Date()) => {
  const clients = new Map(data.clients.map(c=>[c.id,c.name]));
  const actions=[];
  for (const c of data.cases) {
    if (c.returnSubmitted) continue;
    const days = daysUntil(c.deadline,now);
    let rank=99,label='';
    if (days!==null && days<0) {rank=0;label='Overdue '+Math.abs(days)+'d';}
    else if (days!==null && days<=1) {rank=1;label=days===0?'Due today':'Due tomorrow';}
    else if (days!==null && days<=3) {rank=2;label='Due in '+days+'d';}
    if (hasUnreported(c) && rank>2) {rank=3;label='Attempt not reported';}
    if (needsReturn(c) && rank>3) {rank=4;label='Return outstanding';}
    if (c.status==='Pending' && rank>4) {rank=5;label='Awaiting first attempt';}
    if (rank!==99) actions.push({caseId:c.id,caseNumber:c.caseNumber,client:clients.get(c.clientId)||'Unassigned',party:c.party,rank,label,days});
  }
  return actions.sort((a,b)=>a.rank-b.rank||a.caseNumber.localeCompare(b.caseNumber));
};
export const stats = (data, now = new Date()) => ({
  active:activeCases(data).length,
  due:activeCases(data).filter(c=>isDueSoon(c,now)).length,
  returns:activeCases(data).filter(needsReturn).length,
  unreported:activeCases(data).filter(hasUnreported).length
});
export const batchStatus = (batch,data) => {
  const cases=data.cases.filter(c=>c.batchId===batch.id);
  const expected=Math.max(0,Number(batch.expected)||0);
  const pages=Number(batch.pdfPages)||0;
  return { actual:cases.length, expected, closed:cases.filter(c=>c.returnSubmitted).length,
    pageMismatch:pages>0 && expected>0 && pages!==expected*2,
    countMismatch:expected>0 && cases.length!==expected,
    progress:cases.length?Math.round(cases.filter(c=>c.returnSubmitted).length/cases.length*100):0 };
};
export const duplicateCase = (data,clientId,caseNumber,exceptId='') => data.cases.some(c => c.id!==exceptId && c.clientId===clientId && c.caseNumber.trim().toLowerCase()===caseNumber.trim().toLowerCase());
export const parseBulkRows = raw => raw.split(/\r?\n/).map((row,index)=>({line:index+1,parts:row.split('|').map(x=>x.trim())})).filter(x=>x.parts.some(Boolean)).map(({line,parts})=>{
  if (parts.length>4 || !parts[0]) throw new Error(`Line ${line}: expected case number | party | address | deadline`);
  if (parts[3] && daysUntil(parts[3])===null) throw new Error(`Line ${line}: invalid deadline; use YYYY-MM-DD`);
  return {caseNumber:parts[0],party:parts[1]||'',address:parts[2]||'',deadline:parts[3]||''};
});
export const validateData = data => {
  if(!data||data.schema!==SCHEMA || !Array.isArray(data.clients)||!Array.isArray(data.batches)||!Array.isArray(data.cases)) throw new Error('Unsupported or damaged MTCS data format');
  if (data.cases.length>20000 || data.batches.length>2000 || data.clients.length>2000) throw new Error('Archive too large for this starter version');
  const ids=new Set();
  for (const [collection,records] of [['client',data.clients],['batch',data.batches],['case',data.cases]]) for (const r of records) {
    if(!r||typeof r.id!=='string'||!r.id||ids.has(r.id))throw new Error(`Invalid or duplicate ${collection} identifier`);
    ids.add(r.id);
    if (collection==='case' && (!Array.isArray(r.attempts)||typeof r.caseNumber!=='string'))throw new Error('Invalid case record');
  }
  return data;
};
