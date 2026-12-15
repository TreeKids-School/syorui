import {doc,type Transaction} from './clinicalFirestore';
import {clinicalRuntime} from './clinicalFirestore';
import {db} from './firebase';
import type {FuturePlanConflict} from './futurePlanConflicts';
import {sameConflictText} from './futurePlanConflicts';
import {supportDateKey} from './supportOfficeAttendance';
const normalize=(value:unknown)=>typeof value==='string'?value.replace(/\r\n?/g,'\n').trim():'';
/** Explicit choice updates the canonical field only; legacy copies are evidence. */
export async function unifyFuturePlan(conflict:FuturePlanConflict,source:'document'|'journal',child:{id?:string;offices?:string[]},records:{id:string;expected:string}[],verify:(tx:Transaction)=>Promise<void>,audit:(tx:Transaction)=>void,expectedRevision?:number,documentBases:Map<string,unknown>=new Map()){
  const day=conflict.date.match(/^(\d+)月(\d+)日$/);
  if(!day||Number(day[1])!==Number(conflict.month.slice(5))||child.id!==conflict.childId||!records.length)throw new Error('児童・事業所・日付を確認できません。');
  const date=conflict.month+'-'+day[2].padStart(2,'0'),scope={officeId:conflict.officeId,childId:conflict.childId,date};
  const chosen=source==='document'?conflict.documentPlan:conflict.journalPlan,isTree=conflict.field==='treeCommunication';
  const bases=new Map(documentBases);
  const relatedOperations:any[]=isTree?[]:records.map(record=>({method:'update',ref:doc(db,'daily_reports',record.id),data:{'content.futurePlanResolution':{source,documentPlan:chosen,journalPlan:chosen}},...(bases.has('daily_reports/'+record.id)?{documentBase:bases.get('daily_reports/'+record.id)}:{})}));
  // verify is read-only. Stage audit writes alongside the related row state,
  // rather than writing them before the gateway has completed its reads.
  audit({set:(ref:any,data:any,options?:any)=>relatedOperations.push({method:'set',ref,data,options}),update:(ref:any,data:any)=>relatedOperations.push({method:'update',ref,data}),delete:(ref:any)=>relatedOperations.push({method:'delete',ref})} as unknown as Transaction);
  const field=isTree?'body':'futurePlan';
  let result;
  try{result=await clinicalRuntime.saveShared(scope,{[field]:chosen},expectedRevision??clinicalRuntime.baseRevision(scope),async(tx:Transaction)=>{
    await verify(tx);
    for(const record of records){const snapshot=await tx.get(doc(db,'daily_reports',record.id)),data=snapshot.data();
      if(!data||data.childId!==scope.childId||data.officeId!==scope.officeId||supportDateKey(data.date,conflict.month)!==conflict.date)throw new Error('保存先が一致しません。');
      const canonical=clinicalRuntime.record(scope),actual=canonical?(isTree?canonical.fields.body:canonical.fields.futurePlan):isTree?(data.content?.externalInfo||data.externalInfo):data.content?.futurePlan;
      if(normalize(actual)!==normalize(record.expected))throw new Error('比較元が更新されています。再確認してください。');
    }
  },relatedOperations);}catch(error){
    const failure=error as {code?:string;details?:any},details=failure.details;
    // The user has already selected this exact field from the two displayed
    // texts. Submit that choice through the runtime's revalidated resolution
    // API instead of repeatedly starting another ordinary initial save.
    const shown=[conflict.documentPlan,conflict.journalPlan];
    const candidates=details?.candidates;
    if(failure.code!=='clinical-initial-choice'||details?.field!==field||details?.editedField!==true
      ||details?.reason==='source-changed'||details?.scope?.officeId!==scope.officeId||details?.scope?.childId!==scope.childId||details?.scope?.date!==scope.date
      ||typeof details?.requestId!=='string'||details?.draft?.[field]!==chosen||!Array.isArray(candidates)||!candidates.length
      ||candidates.some((candidate:any)=>!shown.some(value=>sameConflictText(value,candidate.fields?.[field]))))throw error;
    result=await clinicalRuntime.resolve(details.requestId,'draft');
    if(typeof window!=='undefined')window.dispatchEvent(new CustomEvent('clinical-resolution-saved',{detail:{requestId:details.requestId}}));
  }
  for(const operation of relatedOperations){const handle=bases.get(operation.ref.path);if(handle&&documentBases.get(operation.ref.path)===handle)documentBases.set(operation.ref.path,clinicalRuntime.advanceDocumentBase(handle,result));}
  return chosen;
}
