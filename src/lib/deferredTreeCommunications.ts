import {excelExportOfficePriority} from './excelExportOfficeScope';
import {supportDateKey} from './supportOfficeAttendance';
export type TreeSourceRecord={id:string;data:any};
/** 画面内で取得済みの日付を保持し、連打・重複する範囲も同じ要求にまとめる。 */
export function createDeferredTreeReader(read:(childId:string,officeId:string,month:string,dates:string[])=>Promise<{docs:{id:string;data:()=>any}[]}>){
  const scopes=new Map<string,{loaded:Set<string>;pending:Map<string,Promise<void>>;records:Map<string,TreeSourceRecord>}>();
  return {async load(childId:string,officeId:string,month:string,dates:string[]){
    const key=JSON.stringify([childId,officeId,month]);let state=scopes.get(key);if(!state){state={loaded:new Set(),pending:new Map(),records:new Map()};scopes.set(key,state);}const target=state;
    const unique=[...new Set(dates)],missing=unique.filter(date=>!target.loaded.has(date)&&!target.pending.has(date));
    if(missing.length){const request=read(childId,officeId,month,missing).then(snapshot=>{for(const doc of snapshot.docs)target.records.set(doc.id,{id:doc.id,data:doc.data()});for(const date of missing)target.loaded.add(date);}).finally(()=>{for(const date of missing)target.pending.delete(date);});for(const date of missing)target.pending.set(date,request);}
    await Promise.all([...new Set(unique.flatMap(date=>target.pending.has(date)?[target.pending.get(date)!]:[]))]);return [...target.records.values()];
  },cached(childId:string,officeId:string,month:string){
    return [...(scopes.get(JSON.stringify([childId,officeId,month]))?.records.values()||[])];
  },clear(){scopes.clear();}};
}
/** 日報から既に取得した情報と、明示取得した通信を事業所・日付・更新時刻で照合する。 */
export function collectOfficeTreeTexts(reports:TreeSourceRecord[],trees:TreeSourceRecord[],child:{id?:string;offices?:string[]},officeId:string,month:string,attendance:Set<string>){
  const result:Record<string,string>={},latest:Record<string,{priority:number;time:number}>={};
  const add=(record:TreeSourceRecord,text:unknown,childData?:any)=>{const date=supportDateKey(record.id.match(/(\d{4}-\d{2}-\d{2})$/)?.[1],month),priority=excelExportOfficePriority(record.data,record.id,child,officeId,month);if(!date||!attendance.has(date)||!priority||typeof text!=='string'||!text.trim())return;
    if((childData?.officeId||childData?.office)&&!excelExportOfficePriority(childData,record.id,child,officeId,month))return;
    const value=record.data.updatedAt||record.data.createdAt,time=value?.toMillis?.()||(typeof value==='string'?Date.parse(value)||0:0),old=latest[date];if(old&&(old.priority>priority||(old.priority===priority&&old.time>time)))return;result[date]=text;latest[date]={priority,time};};
  for(const record of reports){const value=record.data.results?.[child.id!];if(value)add(record,value.D,value);}
  for(const record of trees)add(record,record.data.tree_comm_text||record.data.results?.[child.id!]?.D);
  return result;
}
export function treeRequestDates(month:string,dates:Iterable<string>){return [...new Set([...dates].flatMap(value=>{const date=supportDateKey(value,month),day=date?.match(/月(\d+)日/)?.[1];return day?[month+'-'+day.padStart(2,'0')]:[];}))].sort();}
