/** Pure data rules shared by the UI and Node tests. No client secrets or networking. */
export const SCHEMA = 1;
export const TYPES = ['Detainer', 'DCS', 'Civil', 'Other'];
export const SUCCESSFUL_OUTCOMES = ['Authorized', 'Business', 'Corporation', 'Government Agency', 'Mail', 'Personal/Individual', 'Posted', 'Registered Agent', 'Secretary of State', 'Substitute Service - Abode', 'Substitute Service - Business', 'Substitute Service - Personal'];
export const UNSUCCESSFUL_OUTCOMES = ['Bad Address', 'Non-Service', 'Unsuccessful Attempt'];
// Keep legacy result values so existing attempts remain editable without migration.
export const LEGACY_OUTCOMES = ['No answer', 'Served', 'Refused', 'Unable to serve', 'Other'];
export const OUTCOMES = [...UNSUCCESSFUL_OUTCOMES, ...SUCCESSFUL_OUTCOMES, ...LEGACY_OUTCOMES];
export const isServedOutcome = outcome => outcome === 'Served' || SUCCESSFUL_OUTCOMES.includes(outcome);
export const isUnableOutcome = outcome => ['Unable to serve', 'Bad Address', 'Non-Service'].includes(outcome);
export function attemptCaseStatus(attempts = []) {
  const ordered = [...attempts].sort((a,b)=>Date.parse(a.when)-Date.parse(b.when));
  return ordered.some(a=>isServedOutcome(a.outcome)) ? 'Served'
    : isUnableOutcome(ordered.at(-1)?.outcome) ? 'Unable' : ordered.length ? 'Attempted' : 'Pending';
}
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
  if (isClosed(c) || c.returnSubmitted) return false;
  const days = daysUntil(c.deadline,now);
  return days !== null && days <= 3;
};
export const hasUnreported = c => (c.attempts || []).some(a => !a.reported);
export const isClosed = c => c.closedAt === undefined ? !!c.returnSubmitted : !!c.closedAt;
export const caseState = c => isClosed(c) ? 'Closed' : c.returnSubmitted ? 'Return submitted' : c.status || 'Pending';
export const needsReturn = c => !c.returnSubmitted && ['Served','Unable'].includes(c.status);
export const activeCases = data => data.cases.filter(c=>!isClosed(c));
export const ATTEMPT_REPORTING = ['Local only', 'Entered; unconfirmed', 'Confirmed'];
export const reportingState = attempt => attempt.reported ? ATTEMPT_REPORTING[2]
  : attempt.enteredAt ? ATTEMPT_REPORTING[1] : ATTEMPT_REPORTING[0];
export function updateReporting(attempt, stage, now) {
  if (stage === 'entered' && !attempt.reported) attempt.enteredAt ??= now;
  else if (stage === 'confirmed') {
    attempt.enteredAt ??= now;
    attempt.reported = true;
    attempt.reportedAt ??= now;
  }
}

export function parseAttemptTime(input, disambiguation) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input)) throw new Error('Enter a valid attempt date and time.');
  const base = new Date(input);
  const local = date => localDate(date)+'T'+String(date.getHours()).padStart(2,'0')+':'+String(date.getMinutes()).padStart(2,'0');
  if (!Number.isFinite(+base) || local(base)!==input) throw new Error('That local time does not exist. Check the date and daylight-saving transition.');
  const nextDay = new Date(+base+24*60*60*1000);
  const shift = nextDay.getTimezoneOffset()-base.getTimezoneOffset();
  const later = new Date(+base+shift*60*1000);
  if (shift > 0 && local(later)===input) {
    if (disambiguation==='later') return later.toISOString();
    if (disambiguation!=='earlier') throw new Error('This time occurs twice. Select the earlier or later occurrence.');
  }
  return base.toISOString();
}

export const caseLabel = item => item.caseNumber || (item.portalSource?.jobId ? 'Job '+item.portalSource.jobId : 'Case number not entered');
export const clientLabel = client => client.account ? client.name+' · '+client.account : client.name;
export const caseMatches = (c,query,clientId='all') => (clientId==='all'||c.clientId===clientId) &&
    [c.caseNumber,c.portalSource?.jobId,c.party,c.address,c.type,c.court,c.notes].join(' ').toLowerCase().includes((query||'').trim().toLowerCase());
export const openActions = (data, now = new Date()) => {
  const clients = new Map(data.clients.map(c=>[c.id,clientLabel(c)]));
  const actions=[];
  for (const c of data.cases) {
    if (isClosed(c) && !hasUnreported(c)) continue;
    const days = c.returnSubmitted ? null : daysUntil(c.deadline,now);
    let rank=99,label='';
    if (days!==null && days<0) {rank=0;label='Overdue '+Math.abs(days)+'d';}
    else if (days!==null && days<=1) {rank=1;label=days===0?'Due today':'Due tomorrow';}
    else if (days!==null && days<=3) {rank=2;label='Due in '+days+'d';}
    if (hasUnreported(c) && rank>2) {rank=3;label='Attempt not reported';}
    if (needsReturn(c) && rank>3) {rank=4;label='Return outstanding';}
    if (c.status==='Pending' && rank>4) {rank=5;label='Awaiting first attempt';}
    if (rank!==99) actions.push({caseId:c.id,caseNumber:caseLabel(c),client:clients.get(c.clientId)||'Unassigned',party:c.party,rank,label,days});
  }
  return actions.sort((a,b)=>a.rank-b.rank||a.caseNumber.localeCompare(b.caseNumber));
};
export const stats = (data, now = new Date()) => ({
  active:activeCases(data).length,
  due:activeCases(data).filter(c=>isDueSoon(c,now)).length,
  returns:activeCases(data).filter(needsReturn).length,
  unreported:data.cases.filter(hasUnreported).length,
  completed:data.cases.filter(isClosed).length,
});
export const batchStatus = (batch,data) => {
  const cases=data.cases.filter(c=>c.batchId===batch.id);
  const expected=Math.max(0,Number(batch.expected)||0);
  const pages=Number(batch.pdfPages)||0;
  const closed=cases.filter(isClosed).length;
  return { actual:cases.length, expected, closed,
    pageMismatch:pages>0 && expected>0 && (pages-(batch.nativeIgnoredPages?.length||0))!==expected*2,
    countMismatch:expected>0 && cases.length!==expected,
    progress:cases.length?Math.round(closed/cases.length*100):0 };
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
    if (collection==='case' && (!Array.isArray(r.attempts)||typeof r.caseNumber!=='string'
        || r.attempts.some(attempt=>!attempt || typeof attempt.id!=='string' || typeof attempt.when!=='string'
          || typeof attempt.outcome!=='string' || !Number.isFinite(Date.parse(attempt.when)))))throw new Error('Invalid case record');
  }
  return data;
};
