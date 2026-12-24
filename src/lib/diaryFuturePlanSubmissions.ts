import {auth,db} from './firebase';
import {collection,query,where,getDocsFromServer,getDocFromServer,doc,serverTimestamp,type Transaction} from './clinicalFirestore';
export type DiarySubmission={id:string;schemaVersion:1;sourceApp:'diary';officeId:string;childId:string;date:string;futurePlan:string;senderUid:string;createdAt:string;accepted?:boolean};
export type DiaryScope={officeId:string;childId:string;date:string};
export function diaryPlanDisplay(items:DiarySubmission[],current:string,manual:'diary'|'documents'|null=null,previewId=''){
  const unique=[...new Map(items.map(item=>[item.futurePlan,item])).values()];
  const preview=unique.find(item=>item.id===previewId)||(unique.length===1?unique[0]:undefined);
  return {unique,preview,source:manual??(current.trim()?'documents':preview?'diary':'documents')};
}
const cache=new Map<string,Promise<DiarySubmission[]>>();
export function validateDiarySubmission(id:string,value:any,scope:DiaryScope):DiarySubmission{
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)||value?.schemaVersion!==1||value.sourceApp!=='diary'||value.officeId!==scope.officeId||value.childId!==scope.childId||value.date!==scope.date||!/^\d{4}-\d{2}-\d{2}$/.test(value.date)||!Number.isFinite(Date.parse(value.date+'T00:00:00Z'))||new Date(value.date+'T00:00:00Z').toISOString().slice(0,10)!==value.date||typeof value.futurePlan!=='string'||!value.futurePlan.trim()||value.futurePlan.length>4000||typeof value.senderUid!=='string'||!value.senderUid||typeof value.createdAt!=='string'||!Number.isFinite(Date.parse(value.createdAt)))throw new Error('受信した予定の形式・対象を確認できません。');
  return {id,schemaVersion:1,sourceApp:'diary',officeId:value.officeId,childId:value.childId,date:value.date,futurePlan:value.futurePlan,senderUid:value.senderUid,createdAt:value.createdAt};
}
export const diarySubmissionSignature=(value:DiarySubmission)=>JSON.stringify([value.schemaVersion,value.sourceApp,value.officeId,value.childId,value.date,value.futurePlan,value.senderUid,value.createdAt]);
export function readDiarySubmissions(scope:DiaryScope,refresh=false,includeReceipts=true){
  const owner=auth.currentUser;if(!owner)throw Error('ログインを確認してください。');
  const key=JSON.stringify([owner.uid,scope.officeId,scope.childId,scope.date,includeReceipts]);if(refresh)cache.delete(key);const previous=cache.get(key);if(previous)return previous;
  const request=getDocsFromServer(query(collection(db,'futurePlanSubmissions'),where('officeId','==',scope.officeId),where('childId','==',scope.childId),where('date','==',scope.date))).then(async snapshot=>{
    const values=snapshot.docs.map(item=>validateDiarySubmission(item.id,item.data(),scope));
    const result=includeReceipts?await Promise.all(values.map(async value=>{const receipt=await getDocFromServer(doc(db,'futurePlanSubmissionReceipts',value.id));return {...value,accepted:receipt.exists()&&receipt.data()?.submissionSignature===diarySubmissionSignature(value)};})):values;
    if(auth.currentUser!==owner)throw Error('ログインが切り替わりました。');return result;
  });cache.set(key,request);void request.catch(()=>{if(cache.get(key)===request)cache.delete(key);});return request;
}
export function diaryReceiptOperation(value:DiarySubmission,text:string){return {method:'set',ref:doc(db,'futurePlanSubmissionReceipts',value.id),data:{schemaVersion:1,status:'accepted',officeId:value.officeId,childId:value.childId,date:value.date,submissionSignature:diarySubmissionSignature(value),acceptedText:text,acceptedBy:auth.currentUser?.uid||'',acceptedAt:serverTimestamp()}};}
export async function verifyDiarySubmission(tx:Transaction,value:DiarySubmission){
  const [source,receipt]=await Promise.all([tx.get(doc(db,'futurePlanSubmissions',value.id)),tx.get(doc(db,'futurePlanSubmissionReceipts',value.id))]);
  if(!source.exists()||diarySubmissionSignature(validateDiarySubmission(value.id,source.data(),value))!==diarySubmissionSignature(value))throw Error('日誌から届いた予定が変更されました。再取得してください。');
  if(!receipt.exists())return;
  const saved=receipt.data();
  if(saved.schemaVersion!==1||saved.status!=='accepted'||saved.officeId!==value.officeId||
    saved.childId!==value.childId||saved.date!==value.date||saved.submissionSignature!==diarySubmissionSignature(value)){
    throw Object.assign(Error('日誌の取り込み記録が一致しません。'),{code:'diary-receipt-mismatch'});
  }
  // Keep the original receipt. The common runtime still checks the editor's
  // baseline and the current canonical text, including after a concurrent edit.
  const staged=tx as Transaction & {preserveDiaryReceipt?:(id:string)=>void};
  if(!staged.preserveDiaryReceipt)throw Error('この予定はすでに採用済みです。候補を再取得してください。');
  staged.preserveDiaryReceipt(value.id);
}
