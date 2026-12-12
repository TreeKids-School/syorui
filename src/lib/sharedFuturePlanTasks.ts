import {supportDateKey} from './supportOfficeAttendance';

/** 本文を含めず、緑枠の日のうち◎未入力の日を担当タスクとして共有する。採用数の完了実績とは別に扱う。 */
export interface FuturePlanTaskScope {
  officeId:string;
  childId:string;
  childName:string;
  month:string;
  staffIdHint?:string;
  adoptedDates:string[];
  missingDates:string[];
  recordIds?:string[];
}
export interface FuturePlanTaskIndex {
  staffId:string;
  childName:string;
  pendingDates:string[];
  adoptedDates:string[];
}
export function canonicalTaskDates(values:readonly string[],month:string):string[]{
  return [...new Set(values.flatMap(value=>{
    const key=supportDateKey(value,month),day=key?.match(/月(\d+)日$/)?.[1];
    return day?[month+'-'+day.padStart(2,'0')]:[];
  }))].sort();
}
export function futurePlanTaskScope(input:{officeId:string;childId:string;childName:string;month:string;staffIdHint?:string;
  rows:readonly {id?:string;date:unknown;archived?:boolean;content?:{futurePlan?:unknown}}[];
  attendance:Set<string>;adoptedDates?:readonly string[];futures?:Record<string,string>}):FuturePlanTaskScope{
  const byDate=new Map<string,typeof input.rows[number][]>();
  for(const row of input.rows){const date=supportDateKey(row.date,input.month);if(date){const list=byDate.get(date)||[];list.push(row);byDate.set(date,list);}}
  const selected=input.adoptedDates??input.rows.filter(row=>row.archived!==true).map(row=>supportDateKey(row.date,input.month)||'');
  const adopted=selected.filter(date=>input.attendance.has(date));
  const missing=adopted.filter(date=>!byDate.get(date)?.some(row=>row.archived!==true&&typeof row.content?.futurePlan==='string'&&row.content.futurePlan.trim())&&!input.futures?.[date]?.trim());
  return {officeId:input.officeId,childId:input.childId,childName:input.childName,month:input.month,staffIdHint:input.staffIdHint,
    adoptedDates:canonicalTaskDates(adopted,input.month),missingDates:canonicalTaskDates(missing,input.month),recordIds:input.rows.flatMap(row=>row.id?[row.id]:[]).sort()};
}
export const futurePlanTaskId=(scope:Pick<FuturePlanTaskScope,'officeId'|'childId'>,date:string)=>
  'document_future_plan_'+encodeURIComponent(scope.officeId)+'_'+encodeURIComponent(scope.childId)+'_'+date;
export function futurePlanTaskChanges(scope:FuturePlanTaskScope,staffId:string,previous:FuturePlanTaskIndex|null){
  const adoptedDates=canonicalTaskDates(scope.adoptedDates,scope.month);
  const missingDates=canonicalTaskDates(scope.missingDates,scope.month).filter(date=>adoptedDates.includes(date));
  const next:FuturePlanTaskIndex={staffId,childName:scope.childName,adoptedDates,pendingDates:staffId?missingDates:[]};
  const changes:{staffId:string;date:string;status:'pending'|'completed'|'cancelled'}[]=[];
  for(const date of previous?.pendingDates||[]){
    if(previous!.staffId&&(previous!.staffId!==staffId||!next.pendingDates.includes(date)))
      changes.push({staffId:previous!.staffId,date,status:previous!.staffId===staffId&&adoptedDates.includes(date)?'completed':'cancelled'});
  }
  for(const date of next.pendingDates){
    if(previous?.staffId!==staffId||previous.childName!==scope.childName||!previous.pendingDates.includes(date))
      changes.push({staffId,date,status:'pending'});
  }
  const changed=!previous||previous.staffId!==next.staffId||previous.childName!==next.childName
    ||JSON.stringify(previous.adoptedDates)!==JSON.stringify(next.adoptedDates)
    ||JSON.stringify(previous.pendingDates)!==JSON.stringify(next.pendingDates);
  return {next,changes,changed};
}
