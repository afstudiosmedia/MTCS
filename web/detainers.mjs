import { extractScannedFields } from './layout-fields.mjs';
import {fieldReadChoices,chooseAgreedRead} from './read-choices.mjs';
const CASE_NUMBER = /\b(?:case|docket)[ \t]*(?:number|no\.?|#)?[ \t]*[:#]?[ \t]*([A-Z0-9][A-Z0-9:./-]{2,79})(?![A-Z0-9:./-])/gi;
const FRONT = /\bpage\s*1\s*(?:of|\/)\s*2\b|\bdetainer (?:warrant|summons)\b/i;
const BACK = /\bpage\s*2\s*(?:of|\/)\s*2\b|\breturn of (?:service|process)\b/i;

export function recognizePage(page) {
  const numbers = [...page.text.matchAll(CASE_NUMBER)]
    .map(match => match[1].replace(/\.$/, '').toUpperCase())
    .filter(number => /\d/.test(number));
  const unique = [...new Set(numbers)];
  const front = FRONT.test(page.text), back = BACK.test(page.text);
  const parsed=extractScannedFields(page),{suggested,conflicts,evidence,serviceInstrument,pageRole,caseReferences}=parsed;
  const fieldChoices=fieldReadChoices(page,parsed);
  for(const [key,items]of Object.entries(fieldChoices)){const chosen=chooseAgreedRead(items,suggested[key]);if(chosen&&!conflicts.includes(key)){suggested[key]=chosen.value;evidence[key]=chosen.evidence;}}
  return {
    ...page,
    ...suggested,
    caseNumber: conflicts.includes('caseNumber')?'':suggested.caseNumber||(unique.length === 1 ? unique[0] : ''),
    side: front === back ? '' : front ? 'front' : 'back',
    party: suggested.party || '',
    address: suggested.address || '',
    conflicts,
    evidence,
    fieldChoices,
    serviceInstrument,pageRole,caseReferences,
    instrumentCaseNumber:serviceInstrument?suggested.caseNumber||'':'',
    ignored: false,
  };
}

export function reconcilePages(pages, expected) {
  const issues = [], groups = new Map(), fingerprints = new Map();
  for (const row of pages) {
    if (row.ignored) continue;
    const previous = fingerprints.get(row.fingerprint);
    if (row.fingerprint && previous) {
      issues.push({kind:'duplicate-page', pages:[previous,row.page]});
    } else if (row.fingerprint) {
      fingerprints.set(row.fingerprint,row.page);
    }
    const number = row.caseNumber.trim().toUpperCase();
    if (!number || !['front','back'].includes(row.side)) {
      issues.push({kind:'unassigned-page', pages:[row.page]});
      continue;
    }
    if (!groups.has(number)) groups.set(number,{front:[],back:[]});
    groups.get(number)[row.side].push(row.page);
  }

  const packets = [];
  for (const [caseNumber,{front,back}] of groups) {
    const pageNumbers = [...front,...back];
    if (front.length !== 1 || back.length !== 1) {
      if (!front.length || !back.length) issues.push({kind:'missing-side', caseNumber, pages:pageNumbers});
      if (front.length > 1 || back.length > 1) issues.push({kind:'duplicate-side', caseNumber, pages:pageNumbers});
      continue;
    }
    const frontRow=pages.find(row=>row.page===front[0]),backRow=pages.find(row=>row.page===back[0]);
    for(const field of ['party','address','court','county','state','plaintiff','courtDate','deadline','assignedOn']){
      const a=String(frontRow?.[field]||'').trim().replace(/\s+/g,' ').toLowerCase();
      const b=String(backRow?.[field]||'').trim().replace(/\s+/g,' ').toLowerCase();
      if(a&&b&&a!==b)issues.push({kind:'conflicting-field',caseNumber,field,pages:pageNumbers});
    }
    if (back[0] !== front[0]+1) issues.push({kind:'out-of-order', caseNumber, pages:pageNumbers});
    packets.push({caseNumber,pages:pageNumbers});
  }
  if (groups.size !== expected) issues.push({kind:'case-count', expected, found:groups.size});
  const assigned = pages.filter(page=>!page.ignored).length;
  if (assigned !== expected*2) issues.push({kind:assigned<expected*2?'missing-pages':'extra-pages', expected:expected*2, found:assigned});
  return {packets,issues};
}
