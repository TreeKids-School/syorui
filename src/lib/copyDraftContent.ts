import {shiftCalendarMonth} from './calendarMonth';
import {professionalPlanDraft} from './professionalPlanDraft';
import type {ProfessionalPlanDoc} from '../types/professionalPlan';
import {doc,runTransaction,serverTimestamp,type Transaction} from './clinicalFirestore';
import {db} from './firebase';
import {auditDocumentWrite} from './documentAudit';
type Plan=ProfessionalPlanDoc&{officeId?:string};
const fields=['familyIntention','overallPolicy','longTermGoal','shortTermGoal','serviceHours','supportRows','confirmation'] as const;
/** 初期書式の達成期間・順位・提供機関だけでは入力済みとしない。 */
export function hasProfessionalPlanContent(plan:ProfessionalPlanDoc){
  return fields.some(field=>field!=='supportRows'&&typeof plan[field]==='string'&&plan[field].trim())||
    (plan.supportRows||[]).some(row=>[row.supportGoal,row.supportContent,row.notes].some(value=>value?.trim()));
}
export function draftCopySourceMonth(kind:'final'|'draft',month:string){return kind==='final'?month:shiftCalendarMonth(month,-1);}
export function planContentSignature(plan:Plan){return JSON.stringify(fields.map(field=>plan[field]));}
export function copyDraftContent(source:Plan,target:Plan,officeId:string):Plan{
  const month=target.startMonth||'';
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||!['final','draft'].includes(target.status||'')||source.status!=='draft'||source.archived||target.archived||source.childId!==target.childId||source.officeId!==officeId||(target.officeId&&target.officeId!==officeId)||(source.startMonth||source.createdAt?.slice(0,7))!==draftCopySourceMonth(target.status as 'final'|'draft',month))throw new Error('同じ児童・事業所の対象月の案を選択してください。');
  return {...target,...Object.fromEntries(fields.map(field=>[field,field==='supportRows'?(source.supportRows||[]).map(row=>({...row,fiveAreas:[...(row.fiveAreas||[])]})):source[field]??''])),reviewNotes:[]};
}
/** 原案は変更せず、編集権と両本文の一致を確認した上で対象書類の内容だけ保存する。 */
export async function saveDraftContentCopy(source:Plan,target:Plan,officeId:string,verify:(tx:Transaction)=>Promise<void>){
  if(!source.id)throw new Error('コピー元の案を確認できません。');
  copyDraftContent(source,target,officeId);
  const draft=professionalPlanDraft(target,target.childId,officeId,target.startMonth!,target.status as 'final'|'draft');
  const result=await runTransaction(db,async tx=>{
    await verify(tx);
    const sourceRef=doc(db,'professionalPlans',source.id!),targetRef=doc(db,draft.collection,draft.id);
    const [sourceSnap,targetSnap]=await Promise.all([tx.get(sourceRef),tx.get(targetRef)]);
    const latestSource=sourceSnap.data() as Plan|undefined,latestTarget=targetSnap.data() as Plan|undefined;
    if(!latestSource||planContentSignature(latestSource)!==planContentSignature(source))throw new Error('コピー元の案が更新されています。選び直してください。');
    if((target.id&&!latestTarget)||(latestTarget&&(latestTarget.childId!==target.childId||latestTarget.officeId!==officeId||latestTarget.status!==target.status||(latestTarget.startMonth||latestTarget.createdAt?.slice(0,7))!==target.startMonth||planContentSignature(latestTarget)!==planContentSignature(target))))throw new Error('コピー先が更新されています。最新の内容を確認してください。');
    const copied=copyDraftContent(latestSource,latestTarget?{...latestTarget,startMonth:target.startMonth}:target,officeId);
    if(latestTarget)tx.update(targetRef,{...Object.fromEntries(fields.map(field=>[field,copied[field]])),reviewNotes:[],updatedAt:serverTimestamp()});
    else tx.set(targetRef,{...draft.data,...Object.fromEntries(fields.map(field=>[field,copied[field]])),reviewNotes:[],updatedAt:serverTimestamp()});
    auditDocumentWrite(tx,{officeId,book:'professional',childId:target.childId,month:target.startMonth!,documentId:draft.id,operation:target.status==='final'?'案から本案へコピー':'先月の案からコピー'},latestTarget||null,copied);
    return {...copied,id:draft.id};
  });
  return result;
}
