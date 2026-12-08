/** Mounted document boundaries register their real transaction verifier. */
const verifiers=new Map<string,(transaction:any)=>Promise<void>>();
const key=(officeId:string,childId:string)=>officeId+':'+childId+':implementation';
export function registerDocumentSaveAccess(officeId:string,childId:string,book:string,verify:(transaction:any)=>Promise<void>){
  const identity=officeId+':'+childId+':'+book;verifiers.set(identity,verify);
  return()=>{if(verifiers.get(identity)===verify)verifiers.delete(identity);};
}
export async function verifySharedDocumentSave(transaction:any,scope:{officeId:string;childId:string},makeRef:(officeId:string,childId:string)=>any){
  const mounted=verifiers.get(key(scope.officeId,scope.childId));
  if(mounted){await mounted(transaction);return;}
  // Batch tools outside an editor cannot bypass another session's lease. The
  // read participates in the same transaction, including a concurrent acquire.
  const snapshot=await transaction.get(makeRef(scope.officeId,scope.childId)),lease=snapshot.data();
  if(lease&&lease.expiresAt>Date.now())throw Object.assign(new Error((lease.name||'別の端末')+'が同じ書類を開いています。一括保存を停止しました。'),{code:'clinical-access',details:{scope}});
}
