// Service instruments establish the assignment; pleadings may cite older filings.
const structuredNumber=/\b\d{1,3}-[A-Z]{1,5}-\d{4}-\d{3,}(?:\.\d{1,4})?\b/gi;
// Titles are recognized independently of state/county templates. A mention in
// a letter, return, or pleading is not itself a service instrument.
const serviceTitle=/^(?:(?:amended|alias|pluries|civil|civil action|original|supplemental|reissued|third[- ]party|family|juvenile|domestic relations|uniform|magistrate|small claims|eviction|dispossessory|residential)\s+)*(?:statement of claim and summons|complaint and summons|civil warrant|notice of small claim|summons(?:\s+(?:and|&)\s+(?:complaint|notice|petition))?|subpoena(?:\s+(?:duces tecum|to (?:appear|testify)|for (?:documents|testimony)))?|citation(?:\s+(?:in|for|to|and)\s+.{1,65})?|original notice|notice to (?:appear|defend)|notice of (?:hearing|garnishment)|detainer (?:warrant|summons)|unlawful detainer summons|writ of (?:summons|garnishment|possession|execution|attachment|restitution)|order to show cause|rule to show cause|garnishment summons|small claims (?:summons|notice)|dispossessory summons)(?:\s*[-–—(,:].{0,90}|\s+(?:in a civil action|in a civil case|to answer|for .{1,60}))?$/i;
const coverTitle=/^(?:cover(?:ing)? (?:letter|sheet)|transmittal(?: letter| sheet)?|assignment (?:letter|instructions)|service instructions|notice to filer|alafile e-notice|e-?filing (?:notice|confirmation)|electronic filing (?:notice|confirmation)|letter of (?:transmittal|instruction))\b/i;
const returnTitle=/^(?:(?:affidavit|declaration|certificate|proof|return) of (?:service|non[- ]?service|process)|(?:sheriff['’]s? )?return(?: of summons)?|process server['’]s? return)\b/i;
const supportingTitle=/^(?:(?:verified|amended|first amended|second amended)\s+)?(?:complaint|petition|motion|memorandum|verification|exhibit|affidavit in support|answer)(?:\s|$)/i;
export function pageContext(text){
  const all=String(text||''),lines=all.split('\n').map(line=>line.trim().replace(/\s+/g,' ')).filter(Boolean);
  const header=lines.slice(0,45);
  const coverHeading=header.find(line=>coverTitle.test(line));
  const letter=header.some(line=>/^Dear\s+.{2,70}[:;,]$/i.test(line))&&header.some(line=>/\b(?:enclosed|please (?:serve|find)|forwarding|attached for service)\b/i.test(line));
  const returned=header.find(line=>returnTitle.test(line));
  // A summons followed by its return/instructions on one page remains a summons.
  const title=header.find(line=>serviceTitle.test(line.replace(/^(?:form|ao)\s+[\w-]+\s*[:–—-]\s*/i,'')));
  const cover=letter||coverHeading&&(!title||header.indexOf(coverHeading)<header.indexOf(title));
  const supporting=header.find(line=>supportingTitle.test(line));
  const serviceInstrument=!cover&&title&&(!returned||header.indexOf(title)<header.indexOf(returned))?title:'';
  const pageRole=serviceInstrument?'service':cover?'cover':returned?'return':supporting?'supporting':'unknown';
  return {serviceInstrument,pageRole,caseReferences:[...new Set((all.match(structuredNumber)||[]).map(value=>value.toUpperCase()))]};
}
// Do not fill summons identity/jurisdiction from an attorney cover letter,
// historic pleading or completed return when the summons omits that field.
const identityFields=new Set(['caseNumber','party','servedUpon','address','court','county','state','plaintiff','captionPlaintiff','captionDefendant','documentType','courtDate']);
export function preferredFieldRows(rows,key){
  const context=packetContext(rows),active=rows.filter(row=>!row.ignored);
  const edited=active.filter(row=>row.editedFields?.includes(key));if(edited.length)return edited;
  if(!context.single||!context.service.length)return active.filter(row=>!['cover','return'].includes(row.pageRole));
  const candidates=context.service.filter(row=>String(row[key]||'').trim()||row.conflicts?.includes(key));
  if(candidates.length){const priority=Math.max(...candidates.map(instrumentPriority));return candidates.filter(row=>instrumentPriority(row)===priority);}
  // Explicitly labeled details on untitled continuation pages may supplement
  // missing summons fields, provided they do not introduce another case.
  if(identityFields.has(key))return active.filter(row=>row.pageRole==='unknown'&&(!row.caseNumber||!context.primary||row.caseNumber.toUpperCase()===context.primary));
  return active.filter(row=>row.pageRole!=='return');
}
export function instrumentPriority(row){return !row.serviceInstrument?0:/summons|citation|civil warrant|original notice/i.test(row.serviceInstrument)?3:/subpoena|writ|order|rule/i.test(row.serviceInstrument)?2:1;}
export function fieldPagePriority(row,key){return row.serviceInstrument?instrumentPriority(row)*10:identityFields.has(key)&&['cover','supporting','return'].includes(row.pageRole)?-20:0;}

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
