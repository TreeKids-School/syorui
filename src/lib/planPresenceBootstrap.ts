import {buildPlanPresenceIndex,type PlanPresenceChange,type PlanPresenceIndex} from './planPresenceIndex';

export type PresenceScope={officeId:string;month:string};
export type PresenceEvidence={id:string;data:Record<string,any>};
export type PresenceWriters={protocolVersion:2;documents:boolean;diary:boolean;legacyWritesBlocked:boolean};
export type PresenceBootstrapIO={
  readIndex:(scope:PresenceScope)=>Promise<Partial<PlanPresenceIndex>|undefined>;
  readDocuments:(scope:PresenceScope)=>Promise<PresenceEvidence[]>;
  readSubmissions:(scope:PresenceScope)=>Promise<PresenceEvidence[]>;
  // The callback must run in a native transaction. It returns only the derived index.
  commitIndex:(scope:PresenceScope,prepare:(latest:Partial<PlanPresenceIndex>|undefined,writers:PresenceWriters)=>PlanPresenceIndex)=>Promise<void>;
};
function assertScope(scope:PresenceScope){
  if(!scope.officeId||scope.officeId.includes('/')||!/^\d{4}-(0[1-9]|1[0-2])$/.test(scope.month))throw Error('事業所・対象月を確認してください。');
}
function assertDay(scope:PresenceScope,value:any){
  if(typeof value.childId!=='string'||!value.childId||value.childId.includes('/')||value.officeId!==scope.officeId
    ||typeof value.date!=='string'||value.date.slice(0,7)!==scope.month||!/^\d{4}-\d{2}-\d{2}$/.test(value.date)
    ||!Number.isFinite(Date.parse(value.date+'T00:00:00Z'))||new Date(value.date+'T00:00:00Z').toISOString().slice(0,10)!==value.date)throw Error('一覧の対象が一致しません。本文は変更していません。');
}
function assertWriters(writers:PresenceWriters){
  if(writers?.protocolVersion!==2||!writers.documents||!writers.diary||!writers.legacyWritesBlocked)throw Error('日誌・書類の保存対応と旧保存経路の停止を先に確認してください。');
}
const stamp=(value:Partial<PlanPresenceIndex>|undefined)=>JSON.stringify(value??null,(_key,item)=>item&&typeof item==='object'&&!Array.isArray(item)?Object.fromEntries(Object.keys(item).sort().map(key=>[key,item[key]])):item);
const unchanged=(latest:Partial<PlanPresenceIndex>|undefined,before:string)=>stamp(latest)===stamp(JSON.parse(before)??undefined);

/** Read-only preparation. Never write canonical text, submissions, tasks or the index. */
export async function preparePlanPresenceBootstrap(io:PresenceBootstrapIO,scope:PresenceScope){
  assertScope(scope);
  const before=await io.readIndex(scope);
  if(before&&before.schemaVersion!==2)throw Error('旧形式の予定一覧があります。自動変換せず、先に変換方法を確認してください。');
  const [documents,submissions]=await Promise.all([io.readDocuments(scope),io.readSubmissions(scope)]);
  const changes:PlanPresenceChange[]=[],ids=new Set<string>();
  for(const {id,data} of documents){
    assertDay(scope,data);
    if(id!==[scope.officeId,data.childId,data.date].join('~')||ids.has(id)||!Number.isSafeInteger(data.revision)||data.revision<1
      ||(data.fields?.futurePlan!==undefined&&typeof data.fields.futurePlan!=='string'))throw Error('保存済みの予定を検証できません。一覧の作成を停止しました。');
    ids.add(id);changes.push({childId:data.childId,date:data.date,source:'document',present:!!data.fields?.futurePlan?.trim(),revision:data.revision});
  }
  ids.clear();
  for(const {id,data} of submissions){
    assertDay(scope,data);
    if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)||ids.has(id)
      ||data.schemaVersion!==1||data.sourceApp!=='diary'||typeof data.futurePlan!=='string'||!data.futurePlan.trim()
      ||data.futurePlan.length>4000||typeof data.senderUid!=='string'||!data.senderUid
      ||typeof data.createdAt!=='string'||!Number.isFinite(Date.parse(data.createdAt)))throw Error('日誌から届いた予定を検証できません。一覧の作成を停止しました。');
    ids.add(id);changes.push({childId:data.childId,date:data.date,source:'diary',present:true});
  }
  const index={...buildPlanPresenceIndex(changes),generation:(before?.generation||0)+1};
  return {scope:{...scope},before:stamp(before),index,documentCount:documents.length,submissionCount:submissions.length};
}

/** Explicit maintenance operation. The caller supplies trusted writer readiness in the transaction. */
export async function commitPlanPresenceBootstrap(io:PresenceBootstrapIO,prepared:Awaited<ReturnType<typeof preparePlanPresenceBootstrap>>){
  assertScope(prepared.scope);
  await io.commitIndex(prepared.scope,(latest,writers)=>{
    assertWriters(writers);
    if(!unchanged(latest,prepared.before))throw Error('一覧を確認している間に予定が保存されました。再取得してください。');
    return structuredClone(prepared.index);
  });
}

/** Rebuild the derived month only. Never assert that legacy writes are blocked. */
export function checkedStaffMonth(latest:Partial<PlanPresenceIndex>|undefined,prepared:Awaited<ReturnType<typeof preparePlanPresenceBootstrap>>){
  assertScope(prepared.scope);
  if(latest?.initialized===true||!unchanged(latest,prepared.before))throw Error('確認中に予定が変更されました。表を更新してください。');
  const {officeId,month}=prepared.scope;
  const value={...latest,...prepared.index,initialized:false,staffRollout:{version:1 as const,officeId,month,
    generation:prepared.index.generation,checkedAt:new Date().toISOString()}};
  if(new TextEncoder().encode(JSON.stringify(value)).byteLength>700000)throw Error('予定一覧の容量上限を超えています。');
  return value;
}

/** Explicit DEV-only experiment: do not declare readiness for public clients. */
export function localPlanPresencePreview(latest:Partial<PlanPresenceIndex>|undefined,prepared:Awaited<ReturnType<typeof preparePlanPresenceBootstrap>>,capturedAt:string){
  assertScope(prepared.scope);
  if(!Number.isFinite(Date.parse(capturedAt)))throw Error('確認時刻を確認してください。');
  if(!unchanged(latest,prepared.before))throw Error('一覧の確認中に予定が保存されました。再取得してください。');
  if(latest?.initialized===true)throw Error('完成済みの一覧を検証用に置き換えることはできません。');
  return {...latest,...prepared.index,initialized:false,localPreview:{complete:true,officeId:prepared.scope.officeId,month:prepared.scope.month,capturedAt,documentCount:prepared.documentCount,submissionCount:prepared.submissionCount}};
}
