import {supportDateKey} from './supportOfficeAttendance';
import {excelExportOfficePriority} from './excelExportOfficeScope';
import type {DailyReport} from '../types/supportPlan';

/** 本文は捨てず、同日の全記録を残す。一覧の採用解除もこの全件を対象にする。 */
export function groupSupportDailyRecords(records:{id:string;data:any}[],child:{id?:string;offices?:string[]},office:string,month:string) {
  const grouped:Record<string,any[]>={};
  for(const record of records){
    if(!excelExportOfficePriority(record.data,record.id,child,office,month))continue;
    const date=supportDateKey(record.data.date,month);if(!date)continue;
    (grouped[date] ||= []).push({...record.data,id:record.id,date,archived:record.data.archived===true});
  }
  return grouped;
}

export function supportDateIsVisible(date:string,excluded:string[],records:{archived?:boolean}[]) {
  // 行削除後に一覧で再採用した記録を、古い除外設定で隠さない。
  return !excluded.includes(date)||records.some(row=>row.archived!==true);
}

/** 同日の保存では変更項目だけを送る。別画面で変更された採用状態や予定を巻き戻さない。 */
export function supportDailyUpdate(payload:Record<string,any>,row:DailyReport,baseline?:DailyReport):Record<string,any> {
  if(!baseline||baseline.date!==row.date)return payload;
  const {content,externalInfo,archived,...patch}=payload;
  for(const key of Object.keys(content)) {
    if(JSON.stringify(row.content[key as keyof DailyReport['content']])!==JSON.stringify(baseline.content[key as keyof DailyReport['content']]))patch['content.'+key]=content[key];
  }
  if(row.content.externalInfo!==baseline.content.externalInfo)patch.externalInfo=externalInfo;
  if(row.archived!==baseline.archived)patch.archived=archived;
  return patch;
}
