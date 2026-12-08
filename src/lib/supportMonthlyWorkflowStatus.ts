import type {DailyReport} from '../types/supportPlan';
import {supportDateKey} from './supportOfficeAttendance';
export function supportMonthlyWorkflowStatus(rows:DailyReport[],childId:string,month:string,attendance:Set<string>,printed:boolean,completed:boolean):readonly boolean[]{
  const adopted=rows.filter(row=>row.childId===childId&&row.planMonth===month&&row.archived!==true&&attendance.has(supportDateKey(row.date,month)||''));
  const filled=(value:unknown)=>typeof value==='string'&&value.trim().length>0;
  const results=adopted.length>0&&adopted.every(row=>filled(row.content?.resultInfo));
  return [results,results&&adopted.every(row=>row.content?.isVerified===true),
    adopted.length>0&&adopted.every(row=>row.content?.supportContent?.some(filled)===true),
    adopted.length>0&&adopted.every(row=>filled(row.content?.futurePlan)),printed,completed];
}
