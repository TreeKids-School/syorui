import {doc,runTransaction,serverTimestamp} from './clinicalFirestore';
import {auth,db} from './firebase';
import {implementationDueDate} from './accountTasks';
import {implementationCompletionPath,completedImplementationChildren} from './implementationCompletion';

type Child={id?:string;fullName:string;archived?:boolean};
type Entry={staffId:string;childName:string;dueDate:string;status:'pending'|'completed'|'cancelled'};
const sameEntry=(a:Entry|undefined,b:Entry)=>!!a&&a.staffId===b.staffId&&a.childName===b.childName&&a.dueDate===b.dueDate&&a.status===b.status;
/** 月の仕上げタスク。日別のfuture_plan_requiredとは別ID・別種別。本文は読み書きしない。 */
export async function syncImplementationCompletionTasks(officeId:string,month:string,children:Child[],targetStaffId?:string){
  const uid=auth.currentUser?.uid;
  if(!uid||!officeId||!implementationDueDate(month))throw new Error('タスクの事業所・対象月を確認してください。');
  return runTransaction(db,async tx=>{
    if(auth.currentUser?.uid!==uid)throw new Error('ログインが切り替わりました。');
    const assignmentRef=doc(db,'offices',officeId,'monthly_staff_assignments',month),completionRef=doc(db,...implementationCompletionPath(officeId,month)),settingsRef=doc(db,'officeSummarySettings',officeId),indexRef=doc(db,'offices',officeId,'implementation_task_index',month);
    const [assignment,completion,settings,index]=await Promise.all([tx.get(assignmentRef),tx.get(completionRef),tx.get(settingsRef),tx.get(indexRef)]);
    const assignments=assignment.data()?.assignments||{},completed=completedImplementationChildren(completion.data()),deadlineDay=settings.data()?.implementationDeadlineDay;
    const dueDate=implementationDueDate(month,deadlineDay),previous=(index.data()?.entries||{}) as Record<string,Entry>,next:Record<string,Entry>={};
    const byId=new Map(children.filter(child=>child.id).map(child=>[child.id!,child]));
    for(const childId of new Set([...Object.keys(previous),...Object.keys(assignments)])){
      const old=previous[childId],child=byId.get(childId),staffId=typeof assignments[childId]==='string'?assignments[childId]:'';
      if(targetStaffId&&staffId!==targetStaffId&&old?.staffId!==targetStaffId)continue;
      // A temporarily incomplete child list must not cancel another child's work.
      if(!child&&staffId){if(old)next[childId]=old;continue;}
      const childName=child?.fullName||old?.childName||'',status=child?.archived||!staffId?'cancelled':completed.has(childId)?'completed':'pending';
      const entry:Entry={staffId,childName,dueDate,status};
      if(!old&&(!staffId||status==='cancelled'))continue;
      next[childId]=entry;
      const taskId='document_implementation_completion_'+encodeURIComponent(officeId)+'_'+encodeURIComponent(childId)+'_'+month;
      if(old?.staffId&&old.staffId!==staffId)tx.set(doc(db,'staff',old.staffId,'tasks',taskId),{status:'cancelled',updatedAt:serverTimestamp()},{merge:true});
      if(staffId&&!sameEntry(old,entry))tx.set(doc(db,'staff',staffId,'tasks',taskId),{
        schemaVersion:1,sourceApp:'document_management',type:'implementation_completion_required',staffId,officeId,childId,childName,planMonth:month,date:dueDate,dueDate,status,
        title:childName+'の専門的支援実施計画を完了する',href:'https://test-syorui.web.app/children/'+encodeURIComponent(childId)+'/support-plan/'+month,updatedAt:serverTimestamp(),
      },{merge:true});
    }
    if(auth.currentUser?.uid!==uid)throw new Error('ログインが切り替わりました。');
    const changedEntries=Object.fromEntries(Object.entries(next).filter(([id,entry])=>!sameEntry(previous[id],entry)));
    if(Object.keys(changedEntries).length)tx.set(indexRef,{entries:changedEntries},{merge:true});
    const individualDaysOfWeek=Array.isArray(settings.data()?.individualDaysOfWeek)?settings.data()!.individualDaysOfWeek.filter((day:unknown)=>typeof day==='number'&&Number.isInteger(day)&&day>=0&&day<=6) as number[]:[];
    return {assignments,completed,deadlineDay,individualDaysOfWeek};
  });
}
