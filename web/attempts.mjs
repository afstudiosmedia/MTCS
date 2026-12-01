import {OUTCOMES,isServedOutcome} from './model.mjs';
export const SERVICE_METHODS=[['','Choose method…'],['personal','Personal service'],['sub','Sub service'],['posting','Posting'],['mail','Certified mail'],['other','Other service method']];
export const ATTEMPT_NOTE_PRESETS = ['Bad Address', 'No Answer at Door - Left Card', 'No Answer at Door - Previous Card Still Present', 'Personal Hand Delivery', 'Posted / Third Attempt', 'Returned Not Served'];
export function notePresetFor(notes = '') {
 return ATTEMPT_NOTE_PRESETS.find(preset=>notes===preset||notes.startsWith(preset+'\n'))||'';
}
export function applyNotePreset(notes = '', previous = '', next = '') {
 if(next&&!ATTEMPT_NOTE_PRESETS.includes(next))throw new Error('Choose a valid attempt note.');
 const remaining=previous&&notes===previous?'':previous&&notes.startsWith(previous+'\n')?notes.slice(previous.length+1):notes;
 return [next,remaining].filter(Boolean).join('\n');
}
export const outcomeServiceMethod = outcome => outcome==='Personal/Individual'?'personal'
 : outcome==='Posted'?'posting' : outcome?.startsWith('Substitute Service - ')?'sub' : '';
const clean=(value,max=400)=>String(value||'').trim().slice(0,max);
export function attemptDefaults(item){return {recipient:clean(item.servedUpon||item.party,200),address:clean(item.address),caseNumber:item.caseNumber||'',court:item.court||'',documentType:item.documentType||item.type||''};}
export function attemptDetails(item,form){
 const defaults=attemptDefaults(item),outcome=clean(form.outcome),serviceMethod=clean(form.serviceMethod||outcomeServiceMethod(outcome),30),recipient=clean(form.recipient,200),relationship=clean(form.relationship,200);
 if(!OUTCOMES.includes(outcome))throw new Error('Choose an attempt result.');
 if(!SERVICE_METHODS.some(([key])=>key===serviceMethod))throw new Error('Choose a valid service method.');
 if(serviceMethod&&!isServedOutcome(outcome))throw new Error('A service method requires a Served result. Clear the service method for an unsuccessful attempt.');
 if(outcomeServiceMethod(outcome)&&serviceMethod!==outcomeServiceMethod(outcome))throw new Error('The service method does not match the selected attempt result.');
 if(['personal','sub'].includes(serviceMethod)&&!recipient)throw new Error(serviceMethod==='sub'?'Enter the substitute recipient’s name.':'Confirm the person served.');
 if(serviceMethod==='sub'&&!relationship)throw new Error('Enter the substitute recipient’s relationship or capacity.');
 const label=SERVICE_METHODS.find(([key])=>key===serviceMethod)?.[1]||'',detail=clean(form.method,300);
 const method=[serviceMethod?label:'',detail&&detail.toLowerCase()!==label.toLowerCase()?detail:'',serviceMethod==='sub'?'Relationship / capacity: '+relationship:''].filter(Boolean).join(' · ');
 return {outcome,serviceMethod,recipient:!isServedOutcome(outcome)&&recipient===defaults.recipient&&['No answer','Bad Address','Unsuccessful Attempt','Non-Service'].includes(outcome)?'':recipient,relationship:serviceMethod==='sub'?relationship:'',method,details:detail,address:clean(form.attemptAddress),intendedRecipient:defaults.recipient,caseNumber:defaults.caseNumber,court:defaults.court,documentType:defaults.documentType,notes:clean(form.notes,4000)};
}
