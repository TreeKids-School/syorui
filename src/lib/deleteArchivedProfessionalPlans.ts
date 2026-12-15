import {doc,runTransaction,type Transaction} from './clinicalFirestore';
import {db} from './firebase';
import {appendDocumentAudit} from './documentAudit';

export type ArchivedProfessionalTarget={collection:string;id:string;data:Record<string,any>};
const signature=(value:unknown)=>JSON.stringify(value,(_key,value)=>value&&typeof value==='object'&&!Array.isArray(value)?Object.fromEntries(Object.keys(value).sort().map(key=>[key,value[key]])):value);
/** 削除確認時の書類と編集権を再確認し、選択したアーカイブだけを削除する。 */
export async function deleteArchivedProfessionalPlans(targets:ArchivedProfessionalTarget[],scope:{officeId:string;childId:string;month:string},verify:(transaction:Transaction)=>Promise<void>){
  if(!targets.length||targets.length>200||!scope.officeId||!scope.childId||!scope.month||!verify)throw new Error('削除する書類と編集権を確認してください。');
  if(new Set(targets.map(target=>target.collection+'/'+target.id)).size!==targets.length)throw new Error('削除対象が重複しています。');
  return runTransaction(db,async transaction=>{
    await verify(transaction);
    if(targets.some(target=>!['professionalPlans','serviceHoursPlans'].includes(target.collection)))throw new Error('削除対象の書類を確認してください。');
    const refs=targets.map(target=>doc(db,target.collection,target.id));
    const snapshots=await Promise.all(refs.map(ref=>transaction.get(ref)));
    snapshots.forEach((snapshot,index)=>{
      const data=snapshot.data();
      if(!snapshot.exists()||data?.archived!==true||data.officeId!==scope.officeId||data.childId!==scope.childId||(data.startMonth||data.createdAt?.slice(0,7))!==scope.month||signature(data)!==signature(targets[index].data))throw new Error('確認後に書類が変更されました。閉じて、削除する書類を選び直してください。');
    });
    targets.forEach((target,index)=>{
      transaction.delete(refs[index]);
      appendDocumentAudit(transaction,{...scope,book:'professional',documentId:target.id,label:target.collection==='serviceHoursPlans'?'利用時間':target.data.status==='draft'?'案':'本案',operation:'アーカイブから削除'},[{field:'書類',action:'削除'}]);
    });
    return targets.length;
  });
}
