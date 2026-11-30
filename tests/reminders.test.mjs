import test from 'node:test';import assert from 'node:assert/strict';
import {nextReminder,DEFAULT_REMINDERS} from '../web/reminders.mjs';
const now=new Date(2026,10,29,10,30),data=()=>({cases:[],reminderOptions:{...DEFAULT_REMINDERS,enabled:true}});
test('disabled reminders stay disabled and new drafts do not get invented dates',()=>{const d=data();d.reminderOptions.enabled=false;d.pendingNativeJobs=[{id:'one'}];assert.equal(nextReminder(d,now),0);d.reminderOptions.enabled=true;d.pendingNativeJobs=[];d.cases=[{status:'Pending',attempts:[]}];assert.equal(nextReminder(d,now),0);});
test('unreviewed, unreported, and unfinished work each schedule a generic next-day reminder',()=>{
 for(const fields of [{pendingNativeJobs:[{id:'one',reviewed:false}]},{cases:[{attempts:[{reported:false}],closedAt:'closed'}]},{cases:[{status:'Served',attempts:[],returnSubmitted:false}]}]){const d={...data(),...fields};const next=new Date(nextReminder(d,now));assert.equal(next.getDate(),30);assert.equal(next.getHours(),9);}
});
test('court and service deadline reminder categories can be configured independently',()=>{const d=data();d.cases=[{courtDate:'2026-12-10',deadline:'2026-12-05',attempts:[]}];const deadline=new Date(nextReminder(d,now));assert.equal(deadline.getDate(),2);d.reminderOptions.deadlines=false;assert.equal(new Date(nextReminder(d,now)).getDate(),7);d.reminderOptions.court=false;assert.equal(nextReminder(d,now),0);});
