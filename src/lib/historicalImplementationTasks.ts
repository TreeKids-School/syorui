import {collection,query,where,documentId} from './clinicalFirestore';
import {auth,db} from './firebase';
import {getSynchronizedDocs} from './synchronizedQuery';
import {completedImplementationChildren} from './implementationCompletion';
import {syncImplementationCompletionTasks} from './syncImplementationCompletionTasks';

type Child={id?:string;fullName:string;archived?:boolean};
export type HistoricalImplementationMonth={month:string;assignments:Record<string,string>;completed:Set<string>;deadlineDay?:unknown};
const synchronized=new Map<string,{signature:string;childIds:string[]}>();

/** Read only small assignment/completion documents; never load old diary bodies. */
export async function historicalImplementationMonths(officeId:string,currentMonth:string,staffId:string,children:Child[],deadlineDay:unknown){
  const uid=auth.currentUser?.uid;
  if(!uid||!officeId||!staffId)return [];
  const verify=()=>{if(auth.currentUser?.uid!==uid)throw new Error('ログインが切り替わりました。');};
  const [assignmentDocs,completionDocs]=await Promise.all([
    getSynchronizedDocs(officeId+':historical-assignments:'+currentMonth,query(collection(db,'offices',officeId,'monthly_staff_assignments'),where(documentId(),'<',currentMonth))),
    getSynchronizedDocs(officeId+':historical-completion:'+currentMonth,query(collection(db,'offices',officeId,'monthly_implementation_completion'),where(documentId(),'<',currentMonth))),
  ]);
  verify();
  const completed=new Map(completionDocs.docs.map(item=>[item.id,completedImplementationChildren(item.data())]));
  const months=assignmentDocs.docs.filter(item=>/^20\d{2}-(0[1-9]|1[0-2])$/.test(item.id)&&item.id<currentMonth);
  const results:HistoricalImplementationMonth[]=[];
  const queue=[...months];
  const worker=async()=>{while(queue.length){
    verify();const item=queue.shift()!;if(!item)break;
    const assignments=item.data().assignments||{},done=completed.get(item.id)||new Set<string>();
    const key=JSON.stringify([uid,officeId,staffId,item.id]),previous=synchronized.get(key);
    const own=children.filter(child=>child.id&&assignments[child.id]===staffId);
    if(!own.length&&!previous)continue;
    const ids=new Set([...own.map(child=>child.id!),...(previous?.childIds||[])]);
    const tracked=children.filter(child=>child.id&&ids.has(child.id));
    const signature=JSON.stringify([deadlineDay,tracked.map(child=>[child.id,child.fullName,!!child.archived,assignments[child.id!]||'',done.has(child.id!)]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])))]);
    let value:HistoricalImplementationMonth={month:item.id,assignments,completed:done,deadlineDay};
    const pending=own.some(child=>!child.archived&&!done.has(child.id!));
    // Sync only changed months with unfinished work (or previously synced work
    // that must now be completed/cancelled). Never backfill unrelated staff.
    if(previous?.signature!==signature&&(pending||previous)){
      verify();const saved=await syncImplementationCompletionTasks(officeId,item.id,tracked,staffId);verify();
      value={month:item.id,...saved};
      synchronized.set(key,{signature,childIds:own.map(child=>child.id!)});
    }
    results.push(value);
  }};
  await Promise.all([worker(),worker(),worker()]);verify();
  return results.sort((a,b)=>a.month.localeCompare(b.month));
}
