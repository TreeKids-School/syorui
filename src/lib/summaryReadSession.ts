import type {DocumentData,QueryDocumentSnapshot} from 'firebase/firestore';

export type SummaryDailyDocument=Pick<QueryDocumentSnapshot<DocumentData>,'id'|'data'>;
export type SummaryDailyRevision={revision:number;rows:Record<string,number>};
export const SUMMARY_SAVED='syorui-summary-saved';

export function summaryDailyRevisionPath(officeId:string,month:string){
  return ['offices',officeId,'summary_daily_revisions',month] as const;
}
export function summaryPlanPresencePath(officeId:string,month:string){
  return ['offices',officeId,'summary_plan_presence',month] as const;
}

export function recordSummaryDailyChanges(previous:SummaryDailyRevision|undefined,ids:Iterable<string>):SummaryDailyRevision{
  const revision=(previous?.revision??0)+1;
  return {revision,rows:{...previous?.rows,...Object.fromEntries([...ids].map(id=>[id,revision]))}};
}

export function changedSummaryDailyIds(previous:number,latest:SummaryDailyRevision){
  return Object.entries(latest.rows).filter(([,revision])=>revision>previous).map(([id])=>id);
}

export function patchSummaryDaily<T extends {id:string}>(previous:readonly T[],changes:ReadonlyMap<string,T|null>){
  const docs=new Map(previous.map(item=>[item.id,item]));
  for(const [id,item] of changes){
    if(item)docs.set(id,item);else docs.delete(id);
  }
  return [...docs.values()].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
}

export type SummaryWriteChange={
  officeId:string;
  month:string;
  dailyIds:string[];
  completionChanged:boolean;
  communicationChanged:boolean;
};

type SourceKey='attendance-legacy'|'attendance-office'|'completion'|'monitoring'|'settings'|'plan-presence'|'saved-plans'|'saved-plans-v2'|'saved-plans-local-preview';
export type SummaryReadSession={
  daily?:{docs:SummaryDailyDocument[];revision:number};
  waitingDaily:Map<string,number>;
  waitingCompletion:number;
  waitingCommunication:number;
  sources:Map<SourceKey,unknown>;
  lastUpdated:number;
};
const accounts=new WeakMap<object,Map<string,SummaryReadSession>>();
let version=0;

export function summaryReadSession(owner:object,officeId:string,month:string){
  let sessions=accounts.get(owner);
  if(!sessions){sessions=new Map();accounts.set(owner,sessions);}
  const key=JSON.stringify([officeId,month]);
  let session=sessions.get(key);
  if(!session){
    session={waitingDaily:new Map(),waitingCompletion:0,waitingCommunication:0,sources:new Map(),lastUpdated:0};
    sessions.set(key,session);
    if(sessions.size>12)sessions.delete(sessions.keys().next().value!);
  }
  return session;
}

export function noteSummaryWrite(owner:object,change:SummaryWriteChange){
  const session=accounts.get(owner)?.get(JSON.stringify([change.officeId,change.month]));
  if(!session)return;
  const written=++version;
  for(const id of change.dailyIds)session.waitingDaily.set(id,written);
  if(change.completionChanged)session.waitingCompletion=written;
  if(change.communicationChanged)session.waitingCommunication=written;
}

export function noteSummaryMonitoring(owner:object,officeId:string,months:Record<string,string[]>,generation:number){
  const sessions=accounts.get(owner);
  if(!sessions)return;
  for(const [key,session] of sessions){
    const [office,month]=JSON.parse(key);
    if(office===officeId&&Object.hasOwn(months,month))session.sources.set('monitoring',{ids:new Set(months[month]),generation});
  }
}
