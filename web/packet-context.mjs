// Service instruments establish the assignment; pleadings may cite older filings.
const structuredNumber=/\b\d{1,3}-[A-Z]{1,5}-\d{4}-\d{3,}(?:\.\d{1,4})?\b/gi;
export function pageContext(text){
  const lines=String(text||'').split('\n').map(line=>line.trim());
  const title=lines.find(line=>/^(?:(?:alias|civil|civil action)\s+)?(?:summons|subpoena)(?:\s*[-–(].{0,60})?$|^detainer (?:warrant|summons)$/i.test(line));
  return {serviceInstrument:title||'',caseReferences:[...new Set((String(text||'').match(structuredNumber)||[]).map(value=>value.toUpperCase()))]};
}
function family(value){
  return /^\d{1,3}-[A-Z]{1,5}-\d{4}-\d{3,}(?:\.\d{1,4})?$/i.test(value)?value.toUpperCase().replace(/\.\d+$/,''):'';
}
export function packetContext(rows){
  const active=rows.filter(row=>!row.ignored),service=active.filter(row=>row.serviceInstrument);
  const primary=[...new Set(service.map(row=>(row.editedFields?.includes('caseNumber')?row.caseNumber:row.instrumentCaseNumber||row.caseNumber)?.trim().toUpperCase()).filter(Boolean))];
  const numbers=[...new Set(active.map(row=>row.caseNumber?.trim().toUpperCase()).filter(Boolean))];
  const references=[...new Set(active.flatMap(row=>row.caseReferences||[]))];
  const root=primary.length===1?family(primary[0]):'';
  const related=!!root&&[...numbers,...references].every(number=>family(number)===root);
  // Never collapse two explicitly numbered summonses, even within one case family.
  return {service,primary:primary.length===1?primary[0]:'',references,
    single:primary.length<=1&&(numbers.length<=1||related)&&(!root||related)};
}
