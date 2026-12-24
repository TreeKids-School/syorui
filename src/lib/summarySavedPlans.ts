import {auth,db} from './firebase';
import {measureProjectedRead} from './firestoreReadMeter';

/** The table needs saved plan presence, never Tree Communication bodies. */
export function readSummarySavedPlans(officeId:string,month:string){
  return measureProjectedRead('表の予定確認',readSavedPlanDocuments(officeId,month));
}
async function readSavedPlanDocuments(officeId:string,month:string){
  const owner=auth.currentUser,projectId=db.app.options.projectId;
  if(!owner||!projectId)throw new Error('ログイン状態を確認してください。');
  const token=await owner.getIdToken();
  if(auth.currentUser!==owner)throw new Error('ログイン状態が変わりました。');
  const parent=`projects/${projectId}/databases/(default)/documents`;
  const response=await fetch('https://firestore.googleapis.com/v1/'+parent+':runQuery',{
    method:'POST',signal:AbortSignal.timeout(15_000),
    headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:JSON.stringify({structuredQuery:{
      select:{fields:['officeId','childId','date','fields.futurePlan'].map(fieldPath=>({fieldPath}))},
      from:[{collectionId:'communicationRecords'}],
      where:{compositeFilter:{op:'AND',filters:Object.entries({officeId,month}).map(([fieldPath,stringValue])=>({fieldFilter:{field:{fieldPath},op:'EQUAL',value:{stringValue}}}))}},
    }}),
  });
  if(!response.ok)throw new Error('保存済みの今後の予定を確認できませんでした。');
  const entries=await response.json();
  if(auth.currentUser!==owner)throw new Error('ログイン状態が変わりました。');
  if(!Array.isArray(entries)||entries.some(entry=>entry.error))throw new Error('保存済みの今後の予定を確認できませんでした。');
  const docs=entries.flatMap(entry=>entry.document?[entry.document]:[]);
  const children:Record<string,Record<string,boolean>>={};
  for(const record of docs){
    const value=record.fields,childId=value?.childId?.stringValue,date=value?.date?.stringValue;
    if(value?.officeId?.stringValue!==officeId||!childId||typeof date!=='string'||date.slice(0,7)!==month
      ||record.name!==parent+'/communicationRecords/'+[officeId,childId,date].join('~'))throw new Error('今後の予定の対象が一致しません。');
    (children[childId]??={})[date]=!!value.fields?.mapValue?.fields?.futurePlan?.stringValue?.trim();
  }
  return {docs,children};
}
