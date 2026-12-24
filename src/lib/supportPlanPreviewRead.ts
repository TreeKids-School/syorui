import {auth,db} from './firebase';
import {measureRead} from './readDiagnostics';
import {measureProjectedRead} from './firestoreReadMeter';

type PlanFields={
  officeId?:{stringValue?:string};
  childId?:{stringValue?:string};
  date?:{stringValue?:string};
  revision?:{integerValue?:string};
  fields?:{mapValue?:{fields?:{futurePlan?:{stringValue?:string}}}};
};
type PlanResponse={document?:{name:string;fields?:PlanFields};error?:unknown};
type SavedPlan={text:string;revision:number};

/** Read just the plan fields. The same documents can contain Tree Communication bodies. */
export async function readSavedSupportPlans(officeId:string,childId:string,dates:string[]){
  const plans=new Map<string,SavedPlan>();
  if(!dates.length)return plans;
  const owner=auth.currentUser,projectId=db.app.options.projectId;
  if(!owner||!projectId)throw new Error('ログイン状態を確認してください。');
  const token=await owner.getIdToken();
  if(auth.currentUser!==owner)throw new Error('ログイン状態が変わりました。');
  const parent=`projects/${projectId}/databases/(default)/documents`;
  const collectionPath=parent+'/communicationRecords/';
  const uniqueDates=[...new Set(dates)];
  const signal=AbortSignal.timeout(10_000);
  for(let offset=0;offset<uniqueDates.length;offset+=30){
    const chunk=uniqueDates.slice(offset,offset+30);
    const names=new Map(chunk.map(date=>[collectionPath+[officeId,childId,date].join('~'),date]));
    const result=await measureRead('今後の予定・表示分',measureProjectedRead('予定の表示確認',fetch('https://firestore.googleapis.com/v1/'+parent+':runQuery',{
      method:'POST',signal,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:JSON.stringify({structuredQuery:{
        select:{fields:['officeId','childId','date','revision','fields.futurePlan'].map(fieldPath=>({fieldPath}))},
        from:[{collectionId:'communicationRecords'}],
        where:{fieldFilter:{field:{fieldPath:'__name__'},op:'IN',value:{arrayValue:{values:[...names.keys()].map(referenceValue=>({referenceValue}))}}}},
      }}),
    }).then(async response=>{
      if(!response.ok)throw new Error('今後の予定を確認できませんでした。');
      const entries=(await response.json()) as PlanResponse[];
      if(!Array.isArray(entries)||entries.some(entry=>entry.error))throw new Error('今後の予定を確認できませんでした。');
      const docs=entries.flatMap(entry=>entry.document?[entry.document]:[]);
      return {docs};
    })));
    if(auth.currentUser!==owner)throw new Error('ログイン状態が変わりました。');
    for(const {name,fields} of result.docs){
      const date=names.get(name),revision=Number(fields?.revision?.integerValue);
      if(!date||fields?.date?.stringValue!==date||fields.officeId?.stringValue!==officeId
        ||fields.childId?.stringValue!==childId||!Number.isSafeInteger(revision)||revision<1){
        throw new Error('今後の予定の対象が一致しません。');
      }
      plans.set(date,{text:fields.fields?.mapValue?.fields?.futurePlan?.stringValue||'',revision});
    }
  }
  return plans;
}
