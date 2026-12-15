import {supportDateKey} from './supportOfficeAttendance';
export type FuturePlanConflict={id:string;officeId:string;childId:string;childName:string;month:string;date:string;documentPlan:string;journalPlan:string;field?:'treeCommunication'};
export type FuturePlanResolution={source:'document'|'journal';documentPlan:string;journalPlan:string};
const normalized=(value:unknown)=>typeof value==='string'?value.replace(/\r\n?/g,'\n').trim():'';
/** 通知の比較だけで使用する。保存する本文や保存時の版チェックは変更しない。 */
export const sameConflictText=(left:unknown,right:unknown)=>{
  const key=(value:unknown)=>normalized(value).normalize('NFC').replace(/[\u200b\ufeff\u00ad]/gu,'')
    .replace(/\s+/gu,(space,offset,text)=>/[\p{Script=Latin}\p{N}]/u.test(text[offset-1]||'')&&/[\p{Script=Latin}\p{N}]/u.test(text[offset+space.length]||'')?' ':'');
  return key(left)===key(right);
};
type PlanRow={date:unknown;id?:string;localKey?:string;content:{futurePlan?:string;futurePlanResolution?:FuturePlanResolution}};
/** 表示用に補完した日誌の予定を、入力済みの書類側の予定と取り違えない。 */
export function futurePlanComparisonRows(rows:PlanRow[],baseline:PlanRow[],saved:Map<string,string>){
  return rows.map(row=>{const key=row.localKey||row.id;
    const old=key?baseline.find(item=>(item.localKey||item.id)===key&&item.date===row.date):undefined;
    const futurePlan=old&&old.content.futurePlan===row.content.futurePlan?(row.id?saved.get(row.id)||'':''):row.content.futurePlan;
    return {date:row.date,content:{futurePlan,futurePlanResolution:row.content.futurePlanResolution}};
  });
}
export function futurePlanConflicts(rows:{date:unknown;content?:{futurePlan?:string;futurePlanResolution?:FuturePlanResolution}}[],sources:Record<string,string>,context:{officeId:string;childId:string;childName:string;month:string}):FuturePlanConflict[]{
  const result=new Map<string,FuturePlanConflict>();
  for(const row of rows){const date=supportDateKey(row.date,context.month);if(!date)continue;
    const documentPlan=normalized(row.content?.futurePlan),journalPlan=normalized(sources[date]);
    if(sameConflictText(documentPlan,'')||sameConflictText(journalPlan,'')||sameConflictText(documentPlan,journalPlan))continue;
    const id=[context.officeId,context.childId,context.month,date].join(':');
    if(!result.has(id))result.set(id,{...context,id,date,documentPlan,journalPlan});
  }
  return [...result.values()];
}

/** 未取得の通信は比較しない。書類に実際に保存された本文とだけ照合する。 */
export function treeCommunicationConflicts(rows:{date:unknown;content?:{externalInfo?:string};externalInfo?:string}[],sources:Record<string,string>,context:{officeId:string;childId:string;childName:string;month:string}):FuturePlanConflict[]{
  return futurePlanConflicts(rows.map(row=>({date:row.date,content:{futurePlan:row.content?.externalInfo||row.externalInfo||''}})),sources,context).map(item=>({...item,id:item.id+':tree',field:'treeCommunication' as const}));
}

/** 両アプリを同じ予定へ統一するための書類側の更新。 */
export function resolveFuturePlanConflict<T extends PlanRow>(rows:T[],conflict:FuturePlanConflict,source:FuturePlanResolution['source']):T[]{
  let changed=false;
  const next=rows.map(row=>{if(supportDateKey(row.date,conflict.month)!==conflict.date||normalized(row.content.futurePlan)!==conflict.documentPlan)return row;
    changed=true;const futurePlan=source==='journal'?conflict.journalPlan:row.content.futurePlan||'';
    return {...row,content:{...row.content,futurePlan,futurePlanResolution:{source,documentPlan:normalized(futurePlan),journalPlan:normalized(futurePlan)}}};
  });
  if(!changed)throw new Error('予定の内容が変更されています。最新の内容を確認して選び直してください。');
  return next;
}

/** Once a canonical record exists, draft/base conflicts belong to the shared
 * revision gateway. Comparing a local draft to an earlier projection would
 * mistake the user's own edit for a disagreement between two legacy copies. */
export function legacySourcePlans(sources:Record<string,string>,month:string,hasCanonical:(date:string)=>boolean){
  return Object.fromEntries(Object.entries(sources).filter(([value])=>{const date=supportDateKey(value,month),day=date?.match(/月(\d+)日/)?.[1];return !!day&&!hasCanonical(month+'-'+day.padStart(2,'0'));}));
}
