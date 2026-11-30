import {isClosed,daysUntil,hasUnreported,needsReturn} from './model.mjs';
export const DEFAULT_REMINDERS={enabled:false,documents:true,court:true,deadlines:true,attempts:true,returns:true,hour:9};
export function nextReminder(data,now=new Date()){
 const options={...DEFAULT_REMINDERS,...data.reminderOptions};if(!options.enabled)return 0;
 const dates=[];
 if(options.documents&&data.pendingNativeJobs?.some(job=>!job.reviewed))dates.push(0);
 for(const item of data.cases){
  if(options.attempts&&hasUnreported(item)||options.returns&&needsReturn(item))dates.push(0);
  if(isClosed(item))continue;
  if(options.deadlines&&!item.returnSubmitted){const days=daysUntil(item.deadline,now);if(days!==null)dates.push(Math.max(0,days-3));}
  if(options.court){const days=daysUntil(item.courtDate,now);if(days!==null&&days>=0)dates.push(Math.max(0,days-3));}
 }
 if(!dates.length)return 0;
 const next=new Date(now);next.setDate(next.getDate()+Math.min(...dates));next.setHours(Math.max(0,Math.min(23,Number(options.hour)||0)),0,0,0);
 if(+next<=+now)next.setDate(next.getDate()+1);return +next;
}
