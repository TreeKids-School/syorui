// @ts-expect-error The one-file shared runtime is JavaScript without TypeScript declarations.
import {applyPlanPresenceChanges as sharedApplyPlanPresenceChanges} from '../../shared-records/clinicalRuntime.mjs';
export type PlanPresenceChange={childId:string;date:string;source:'document'|'diary';present:boolean;revision?:number};
// Operational rollout relies on staff reloading both apps, not a server-side ban on old writers.
export type ReloadedMonth={staffRollout?:{version:1;officeId:string;month:string;generation:number;checkedAt:string}};
export function hasCheckedMonth(index:Partial<PlanPresenceIndex>&ReloadedMonth,officeId:string,month:string){
  const mark=index.staffRollout;
  return index.schemaVersion===2&&index.initialized===false&&mark?.version===1&&mark.officeId===officeId&&mark.month===month
    &&Number.isSafeInteger(mark.generation)&&mark.generation>0&&Number.isSafeInteger(index.generation)&&index.generation!>=mark.generation
    &&Number.isFinite(Date.parse(mark.checkedAt))&&!!index.sources&&typeof index.sources==='object'&&!Array.isArray(index.sources);
}
export type PlanPresenceIndex={schemaVersion:2;initialized:boolean;generation:number;sources:Record<string,Record<string,{document?:boolean;diary?:boolean;documentRevision?:number}>>};
export function applyPlanPresenceChanges(previous:Partial<PlanPresenceIndex>|undefined,changes:PlanPresenceChange[]):PlanPresenceIndex{
  return sharedApplyPlanPresenceChanges(previous,changes) as PlanPresenceIndex;
}
export function planPresenceChildren(index:Partial<PlanPresenceIndex>|undefined){
  const children:Record<string,Record<string,boolean>>={};
  if(index?.schemaVersion!==2)return children;
  for(const [childId,dates] of Object.entries(index.sources||{})){
    children[childId]=Object.fromEntries(Object.entries(dates).map(([date,value])=>[date,value.document===true||value.diary===true]));
  }
  return children;
}
/** Pure bootstrap builder. Running this never reads or writes Firestore. */
export function buildPlanPresenceIndex(changes:PlanPresenceChange[]):PlanPresenceIndex{
  return changes.length?{...applyPlanPresenceChanges(undefined,changes),initialized:true}:{schemaVersion:2,initialized:true,generation:1,sources:{}};
}
