// @ts-expect-error The one-file shared runtime is JavaScript without TypeScript declarations.
import {applyPlanPresenceChanges as sharedApplyPlanPresenceChanges} from '../../shared-records/clinicalRuntime.mjs';
export type PlanPresenceChange={childId:string;date:string;source:'document'|'diary';present:boolean;revision?:number};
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
