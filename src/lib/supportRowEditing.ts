import type {DailyReport} from '../types/supportPlan';
import {supportDateKey} from './supportOfficeAttendance';
export function updateSupportRowContent(rows:DailyReport[],target:Pick<DailyReport,'localKey'|'date'>,field:keyof DailyReport['content'],value:any):DailyReport[]{
  if(!target.localKey)return rows;
  return rows.map(row=>row.localKey===target.localKey&&row.date===target.date?{...row,content:{...row.content,[field]:value}}:row);
}
/** 行の位置から日付を推測せず、同じ日付の不足項目だけを補完する。 */
export function syncSupportRowsByDate(rows:DailyReport[],month:string,newsletters:Record<string,string>,futurePlans:Record<string,string>):DailyReport[]{
  return rows.map(row=>{const date=supportDateKey(row.date,month);if(!date)return row;
    return {...row,date,content:{...row.content,externalInfo:row.content.externalInfo?.trim()?row.content.externalInfo:newsletters[date]||'',futurePlan:row.content.futurePlan?.trim()?row.content.futurePlan:futurePlans[date]||''}};
  });
}

/** 完成した日付だけを確定する。元日の通信・予定を変更先へ複製しない。 */
export function moveSupportRowDate(rows:DailyReport[],target:Pick<DailyReport,'localKey'|'date'>,value:string,month:string,attendance:Set<string>,newsletters:Record<string,string>,futurePlans:Record<string,string>):{rows:DailyReport[];error?:string} {
  const date=supportDateKey(value,month);
  if(!date||!attendance.has(date))return {rows,error:'対象月の出席日を指定してください。'};
  const row=rows.find(row=>row.localKey===target.localKey&&row.date===target.date);
  if(!row)return {rows,error:'行が変更されています。もう一度開いてください。'};
  if(date===row.date)return {rows};
  const destination=rows.filter(item=>item.localKey!==row.localKey&&item.date===date);
  if(destination.some(item=>item.id||!item.archived||item.content.resultInfo?.trim()||item.content.futurePlan?.trim()||item.content.supportContent?.length))return {rows,error:'変更先に記録があります。日付を重ねず、変更先の行を編集してください。'};
  return {rows:rows.filter(item=>!destination.includes(item)).map(item=>item===row?{...item,date,content:{...item.content,externalInfo:newsletters[date]||'',futurePlan:futurePlans[date]||''}}:item)};
}
