import {doc,runTransaction,serverTimestamp} from './clinicalFirestore';
import {auth,db} from './firebase';
import {futurePlanTaskChanges,futurePlanTaskId,type FuturePlanTaskIndex,type FuturePlanTaskScope} from './sharedFuturePlanTasks';

const queues=new Map<string,Promise<void>>();
const synced=new Map<string,{signature:string;at:number}>();
/** 通信本文や日報を更新しない。担当変更・完了・採用解除も同じトランザクションで共有する。 */
export function syncFuturePlanTasks(scope:FuturePlanTaskScope):Promise<void>{
  const uid=auth.currentUser?.uid;
  if(!uid||!scope.officeId||!scope.childId||!/^\d{4}-(0[1-9]|1[0-2])$/.test(scope.month))return Promise.resolve();
  const key=JSON.stringify([uid,scope.officeId,scope.childId,scope.month]),signature=JSON.stringify(scope);
  const work=(queues.get(key)||Promise.resolve()).catch(()=>{}).then(async()=>{
    if(auth.currentUser?.uid!==uid)return;
    const cached=synced.get(key);
    if(cached?.signature===signature&&Date.now()-cached.at<60_000)return;
    await runTransaction(db,async tx=>{
      if(auth.currentUser?.uid!==uid)throw new Error('ログイン中のアカウントが変わりました。');
      const indexRef=doc(db,'offices',scope.officeId,'document_task_index',scope.childId+'_'+scope.month);
      const assignmentRef=doc(db,'offices',scope.officeId,'monthly_staff_assignments',scope.month);
      const [index,assignment]=await Promise.all([tx.get(indexRef),tx.get(assignmentRef)]);
      const previous=index.exists()?index.data() as FuturePlanTaskIndex:null;
      const assigned=assignment.data()?.assignments?.[scope.childId];
      const staffId=typeof assigned==='string'?assigned:'';
      const ids=[...new Set([...(scope.recordIds||[]),...Object.keys((previous as any)?.recordDates||{})])];
      const sourceRows=await Promise.all(ids.map(id=>tx.get(doc(db,'daily_reports',id))));
      const recordDates:Record<string,string>={};
      const legacyFilledDates=new Set<string>();
      for(const row of sourceRows){const value=row.data();if(value?.officeId===scope.officeId&&value.childId===scope.childId&&value.planMonth===scope.month&&value.archived!==true&&typeof value.date==='string')recordDates[row.id]=value.date.slice(0,10);}
      for(const row of sourceRows){const value=row.data();if(recordDates[row.id]&&typeof value?.content?.futurePlan==='string'&&value.content.futurePlan.trim())legacyFilledDates.add(recordDates[row.id]);}
      const child=await tx.get(doc(db,'children',scope.childId));
      const adoptedDates:string[]=[];
      for(const date of new Set(Object.values(recordDates))){
        let report=await tx.get(doc(db,'reports',scope.officeId+'_'+date));
        if(!report.exists())report=await tx.get(doc(db,'reports',date));
        const value=report.data(),entry=value?.children?.find((item:any)=>item.id===scope.childId),table=value?.dailyTable?.[scope.childId];
        const savedFuture=value?.results?.[scope.childId]?.futurePlan??value?.results?.[scope.childId]?.future_plan;
        if(typeof savedFuture==='string'&&savedFuture.trim())legacyFilledDates.add(date);
        if(child.data()?.archived!==true&&value&&(value.officeId===scope.officeId||report.id===scope.officeId+'_'+date)&&entry&&!entry.isAbsent&&!entry.isWaitlist&&!table?.isAbsent&&!table?.isWaitlist)adoptedDates.push(date);
      }
      const canonical=await Promise.all(adoptedDates.map(date=>tx.get(doc(db,'communicationRecords',scope.officeId+'~'+scope.childId+'~'+date))));
      // A blank newly adopted day needs a task before its first canonical save.
      // An existing legacy ◎ is not a new input request, but cannot silently
      // complete an already pending task before the canonical source is chosen.
      const missingDates=adoptedDates.filter((date,index)=>{
        const value=canonical[index].data();
        if(!value)return previous?.pendingDates?.includes(date)===true||!legacyFilledDates.has(date);
        if(value.scope?.officeId!==scope.officeId||value.scope?.childId!==scope.childId||value.scope?.date!==date)throw new Error('正本の対象が一致しません。');
        return typeof value.fields?.futurePlan!=='string'||!value.fields.futurePlan.trim();
      });
      const {next,changes,changed}=futurePlanTaskChanges({...scope,adoptedDates,missingDates},staffId,previous);
      if(!previous&&!next.pendingDates.length)return;
      for(const change of changes){
        const ref=doc(db,'staff',change.staffId,'tasks',futurePlanTaskId(scope,change.date));
        tx.set(ref,{schemaVersion:1,sourceApp:'document_management',type:'future_plan_required',
          staffId:change.staffId,officeId:scope.officeId,childId:scope.childId,childName:scope.childName,
          date:change.date,planMonth:scope.month,status:change.status,
          title:scope.childName+'の'+Number(change.date.slice(5,7))+'月'+Number(change.date.slice(8))+'日の今後の予定を入力',
          href:'https://test-syorui.web.app/children/'+encodeURIComponent(scope.childId)+'/support-plan/'+scope.month,
          updatedAt:serverTimestamp()}, {merge:true});
      }
      if(changed||JSON.stringify((previous as any)?.recordDates)!==JSON.stringify(recordDates))tx.set(indexRef,{...next,recordDates});
    });
    synced.set(key,{signature,at:Date.now()});
  });
  queues.set(key,work);
  void work.finally(()=>{if(queues.get(key)===work)queues.delete(key);}).catch(()=>{});
  return work;
}
