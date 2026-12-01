import {supportDateKey} from './supportOfficeAttendance';
import {excelExportOfficePriority} from './excelExportOfficeScope';
import type {TreeSourceRecord} from './deferredTreeCommunications';
const normalize=(value:unknown)=>typeof value==='string'?value.normalize('NFKC').replace(/【[^】]*】/g,'').replace(/[\s\p{P}\p{Z}]/gu,''):'';
export type TreeDateCheck={date:string;status:'date-mismatch'|'suspected'|'matched'|'unconfirmed';sourceDates:string[];otherDates:string[];duplicateDates:string[];sameDayEvidence:number;reason:string};
/** 日付ラベルと本文の根拠は別々に調べる。文章だけから正しい日付を断定しない。 */
export function checkTreeDates(rows:{date:unknown;content?:{externalInfo?:string}}[],texts:Record<string,string>,reports:TreeSourceRecord[],trees:TreeSourceRecord[],context:{childId:string;officeId:string;month:string;child:{id?:string;offices?:string[]}}):TreeDateCheck[]{
  const evidence=new Map<string,Set<string>>(),priority=new Map<string,number>(),sourceDates=new Map<string,Set<string>>();
  for(const record of reports){const date=supportDateKey(record.id.match(/(\d{4}-\d{2}-\d{2})$/)?.[1],context.month),rank=excelExportOfficePriority(record.data,record.id,context.child,context.officeId,context.month);if(!date||!rank)continue;
    if(rank<(priority.get(date)||0))continue;
    if(rank>(priority.get(date)||0)){evidence.set(date,new Set());priority.set(date,rank);}
    const messages=record.data.messages?.[context.childId];
    const candidates=(Array.isArray(messages)?messages:[]).filter((message:any)=>/学習|宿題|プリント|プログラム/.test(String(message?.tag||'')+String(message?.text||''))).map((message:any)=>message.text);
    if(record.data.children?.some?.((child:any)=>child?.id===context.childId)||record.data.results?.[context.childId])candidates.push(record.data.globalLog?.programSummary||'');
    for(const candidate of candidates){const normalized=normalize(candidate);if(normalized.length>=20){if(!evidence.has(date))evidence.set(date,new Set());evidence.get(date)!.add(normalized);}}
  }
  for(const record of [...reports,...trees]){const idDate=supportDateKey(record.id.match(/(\d{4}-\d{2}-\d{2})$/)?.[1],context.month);if(!idDate||!excelExportOfficePriority(record.data,record.id,context.child,context.officeId,context.month))continue;
    if(record.data.date!==undefined){const raw=record.data.date,full=typeof raw==='string'?raw.match(/^(\d{4})[-/年](\d{1,2})/):null;
      const month=full?full[1]+'-'+full[2].padStart(2,'0'):context.month;
      const declared=supportDateKey(raw,month);if(declared&&(month!==context.month||declared!==idDate)){if(!sourceDates.has(idDate))sourceDates.set(idDate,new Set());sourceDates.get(idDate)!.add(month===context.month?declared:month.slice(0,4)+'年'+declared);}}
  }
  const owners=new Map<string,Set<string>>();for(const [date,items] of evidence)for(const text of items){if(!owners.has(text))owners.set(text,new Set());owners.get(text)!.add(date);}
  const candidates=new Map(Object.entries(texts).map(([date,text])=>[date,normalize(text)]));
  for(const row of rows){const date=supportDateKey(row.date,context.month);if(date&&!candidates.has(date))candidates.set(date,normalize(row.content?.externalInfo));}
  return [...new Set(rows.flatMap(row=>{const date=supportDateKey(row.date,context.month);return date?[date]:[];}))].sort((a,b)=>Number(a.match(/月(\d+)日/)?.[1])-Number(b.match(/月(\d+)日/)?.[1])).map(date=>{
    const text=candidates.get(date)||'',same=[...(evidence.get(date)||[])].filter(item=>text.includes(item));
    const otherDates=[...evidence].filter(([other,items])=>other!==date&&[...items].some(item=>owners.get(item)?.size===1&&text.includes(item))).map(([other])=>other);
    const duplicateDates=text.length<80?[]:[...candidates].filter(([other,value])=>other!==date&&value===text).map(([other])=>other);
    const mismatches=[...(sourceDates.get(date)||[])];
    const status=mismatches.length?'date-mismatch':otherDates.length||duplicateDates.length?'suspected':same.length?'matched':'unconfirmed';
    const reason=mismatches.length?'保存先の日付とデータ内の日付が異なります。':otherDates.length?'別の日の学習メモ・プログラムの文章が含まれています。':duplicateDates.length?'別の日と長い本文が同一です。繰り返し活動の場合もあるため確認が必要です。':same.length?'同日の学習メモ・プログラムとの一致を確認しました。':'日付を裏付ける十分な一致材料がありません。';
    return {date,status,sourceDates:mismatches,otherDates,duplicateDates,sameDayEvidence:same.length,reason};
  });
}
