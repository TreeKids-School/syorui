import {doc,getDocFromServer,runTransaction,serverTimestamp} from './clinicalFirestore';
import type {Transaction} from './clinicalFirestore';
import {monthlySettingsRef} from './monthlySettings';
import {measureRead} from './readDiagnostics';
import {auditDocumentWrite} from './documentAudit';

function readAuthor(data:Record<string,unknown>|undefined,officeId:string,month:string):string|undefined {
  if(data&&(data.officeId!==officeId||data.month!==month))throw new Error('作成者の設定先を確認できませんでした。');
  return typeof data?.forceCreator==='string'?data.forceCreator.trim():undefined;
}

function forceAuthorRef(officeId:string,month:string) {
  const monthlyRef=monthlySettingsRef(officeId,month);
  return doc(monthlyRef.parent,monthlyRef.id+'_force_author');
}

export async function loadForceAuthor(officeId:string,month:string) {
  const ref=forceAuthorRef(officeId,month);
  const snapshot=await measureRead('強行シートの共通作成者',getDocFromServer(ref));
  return readAuthor(snapshot.exists()?snapshot.data():undefined,officeId,month);
}

export function saveForceAuthor(officeId:string,month:string,name:string,baseline:string|undefined,verify?:(transaction:Transaction)=>Promise<void>) {
  const ref=forceAuthorRef(officeId,month);
  const forceCreator=name.trim();
  return runTransaction(ref.firestore,async transaction=>{
    await verify?.(transaction);
    const snapshot=await transaction.get(ref);
    const before=readAuthor(snapshot.exists()?snapshot.data():undefined,officeId,month);
    if(before===forceCreator||before===undefined&&!forceCreator)return before;
    if(before!==baseline)throw new Error('作成者が更新されました。設定を読み直してから登録してください。');
    const changes={forceCreator};
    transaction.set(ref,{...changes,officeId,month,updatedAt:serverTimestamp()},{merge:true});
    auditDocumentWrite(transaction,{officeId,book:'force',childId:'',month,label:'事業所共通の作成者',operation:'設定変更'},
      {forceCreator:before},changes);
    return forceCreator;
  });
}
