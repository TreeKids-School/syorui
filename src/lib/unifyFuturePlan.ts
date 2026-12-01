import {doc,runTransaction,serverTimestamp,type Transaction} from 'firebase/firestore';
import {db} from './firebase';
import {excelExportOfficePriority} from './excelExportOfficeScope';
import {collectOfficeFuturePlans} from './supportFuturePlans';
import {collectOfficeTreeTexts} from './deferredTreeCommunications';
import {supportDateKey} from './supportOfficeAttendance';
import type {FuturePlanConflict} from './futurePlanConflicts';
const normalize=(value:unknown)=>typeof value==='string'?value.replace(/\r\n?/g,'\n').trim():'';

/** 明示選択した1項目・1日・1児童だけを統一。他の項目や児童は送信しない。 */
export async function unifyFuturePlan(conflict:FuturePlanConflict,source:'document'|'journal',child:{id?:string;offices?:string[]},records:{id:string;expected:string}[],verify:(tx:Transaction)=>Promise<void>,audit:(tx:Transaction)=>void){
  const day=conflict.date.match(/^(\d+)月(\d+)日$/);
  if(!day||Number(day[1])!==Number(conflict.month.slice(5))||!records.length||!normalize(conflict.documentPlan)||!normalize(conflict.journalPlan))throw new Error('対象日・比較する内容を確認できません。');
  const date=conflict.month+'-'+day[2].padStart(2,'0');
  if(new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date||child.id!==conflict.childId)throw new Error('対象の児童・日付を確認できません。');
  const ids=[date,conflict.officeId+'_'+date];
  const reportRefs=ids.map(id=>doc(db,'reports',id));
  const treeRefs=ids.map(id=>doc(db,'children',conflict.childId,'app_categories','書類管理','tree_communications',id));
  const ownRefs=records.map(record=>doc(db,'daily_reports',record.id));
  const chosen=source==='document'?conflict.documentPlan:conflict.journalPlan;
  const isTree=conflict.field==='treeCommunication',label=isTree?'ツリー通信':'予定';
  await runTransaction(db,async tx=>{
    await verify(tx);
    const snapshots=await Promise.all([...reportRefs,...treeRefs,...ownRefs].map(ref=>tx.get(ref)));
    const accepted=(snapshot:typeof snapshots[number])=>{const data=snapshot.data();return !!data&&(!data.date||supportDateKey(data.date,conflict.month)===conflict.date)&&excelExportOfficePriority(data,snapshot.id,child,conflict.officeId,conflict.month)>0;};
    const reports=snapshots.slice(0,2).filter(snapshot=>{const data=snapshot.data(),result=data?.results?.[conflict.childId];return accepted(snapshot)&&result&&(!(result.officeId||result.office)||excelExportOfficePriority(result,snapshot.id,child,conflict.officeId,conflict.month)>0);});
    const trees=snapshots.slice(2,4).filter(accepted);
    const journal=(isTree?collectOfficeTreeTexts:collectOfficeFuturePlans)(reports.map(s=>({id:s.id,data:s.data()})),trees.map(s=>({id:s.id,data:s.data()})),child,conflict.officeId,conflict.month,new Set([conflict.date]));
    if(normalize(journal[conflict.date])!==conflict.journalPlan)throw new Error('日誌の'+label+'が更新されています。再取得して選び直してください。');
    snapshots.slice(4).forEach((snapshot,index)=>{
      const data=snapshot.data();
      const value=isTree?(data?.content?.externalInfo||data?.externalInfo):data?.content?.futurePlan;
      if(!data||data.childId!==conflict.childId||!excelExportOfficePriority(data,snapshot.id,child,conflict.officeId,conflict.month)||data.planMonth!==conflict.month||supportDateKey(data.date,conflict.month)!==conflict.date||normalize(value)!==normalize(records[index].expected))throw new Error('書類の'+label+'が更新されています。再取得して選び直してください。');
    });
    const resolution={source,documentPlan:chosen,journalPlan:chosen};
    ownRefs.forEach(ref=>tx.update(ref,isTree?{'content.externalInfo':chosen,externalInfo:chosen,updatedAt:serverTimestamp()}:{'content.futurePlan':chosen,'content.futurePlanResolution':resolution,updatedAt:serverTimestamp()}));
    for(const snapshot of reports)tx.update(snapshot.ref,isTree?{[`results.${conflict.childId}.D`]:chosen}:{[`results.${conflict.childId}.futurePlan`]:chosen,[`results.${conflict.childId}.future_plan`]:chosen});
    const treePatch=isTree?{tree_comm_text:chosen}:{future_plan:chosen,futurePlan:chosen};
    for(const snapshot of trees)tx.update(snapshot.ref,treePatch);
    // 事業所付きの共有先も揃え、別事業所の旧形式データは変更しない。
    const canonical=snapshots[3];
    if(canonical.exists()&&!accepted(canonical))throw new Error('共有先の事業所が一致しません。');
    if(!canonical.exists())tx.set(treeRefs[1],{officeId:conflict.officeId,childId:conflict.childId,date,...treePatch});
    audit(tx);
  });
  return chosen;
}
