import {doc,runTransaction,type DocumentData,type DocumentReference,type DocumentSnapshot,type Firestore,type Transaction,type TransactionOptions} from './meteredFirestore';
import {applyMonitoringChanges,emptyMonitoringIndex,MONITORING_CHANGED,monitoringIndexPath,monitoringPlan,type MonitoringChange,type MonitoringIndex} from './monitoringPlanIndex';
import {measureRead} from './readDiagnostics';
import {auth} from './firebase';
import {applyPlanPresenceChanges,type PlanPresenceChange,type PlanPresenceIndex} from './planPresenceIndex';
import {prepareDailyUniqueness} from './supportDailyUniqueness';
import {noteSummaryMonitoring,noteSummaryWrite,recordSummaryDailyChanges,SUMMARY_SAVED,summaryDailyRevisionPath,summaryPlanPresencePath,type SummaryDailyRevision,type SummaryWriteChange} from './summaryReadSession';

type Write={
  ref:DocumentReference;
  apply:()=>unknown;
  merge?:boolean;
  kind?:'update';
  data?:DocumentData;
};

/** Keep the derived index in the same transaction as guarded plan saves and imports. */
export async function runTransactionWithMonitoring<T>(
  db:Firestore,callback:(tx:Transaction)=>Promise<T>,options?:TransactionOptions
):Promise<T>{
  const owner=auth.currentUser;
  const {result,indexWrites,summaryWrites}=await runTransaction(db,async tx=>{
    const reads=new Map<string,Promise<DocumentSnapshot>>();
    const writes:Write[]=[];
    // Local to this transaction attempt. Never replace an existing acceptance
    // timestamp or author when the same diary candidate is selected again.
    const preservedReceipts=new Set<string>();
    const read=(ref:DocumentReference)=>{
      if(!['professionalPlans','daily_reports','communicationRecords'].includes(ref.parent.id))return tx.get(ref);
      const pending=reads.get(ref.path);
      if(pending)return pending;
      const request=tx.get(ref);
      reads.set(ref.path,request);
      return request;
    };
    const staged={
      get:read,
      preserveDiaryReceipt(id:string){preservedReceipts.add(id);},
      set(ref:DocumentReference,data:DocumentData,options?:{merge?:boolean;mergeFields?:string[]}){
        if(ref.parent.id==='futurePlanSubmissionReceipts'&&preservedReceipts.has(ref.id))return staged;
        const patch=options?.mergeFields?Object.fromEntries(options.mergeFields.filter(field=>typeof field==='string'&&Object.hasOwn(data,field)).map(field=>[field,data[field]])):data;
        writes.push({ref,data:patch,merge:options?.merge||!!options?.mergeFields,
          apply:()=>options?tx.set(ref,data,options):tx.set(ref,data)});
        return staged;
      },
      update(ref:DocumentReference,data:DocumentData|string,...fields:unknown[]){
        const patch=typeof data==='string'
          ?Object.fromEntries([data,...fields].flatMap((field,index,args)=>index%2===0&&typeof field==='string'?[[field,args[index+1]]]:[]))
          :data;
        writes.push({ref,data:patch,merge:true,kind:'update',apply:()=>Reflect.apply(tx.update,tx,[ref,data,...fields])});
        return staged;
      },
      delete(ref:DocumentReference){writes.push({ref,apply:()=>tx.delete(ref)});return staged;},
    };
    const result=await callback(staged as unknown as Transaction);
    const plans=new Map<string,Write[]>();
    const daily=new Map<string,Write[]>();
    const summary=new Map<string,SummaryWriteChange>();
    const planned=new Map<SummaryWriteChange,PlanPresenceChange[]>();
    const communications=new Map<string,Write[]>();
    const summarize=(officeId:unknown,month:unknown)=>{
      if(typeof officeId!=='string'||!officeId||typeof month!=='string'||!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))return;
      const key=JSON.stringify([officeId,month]);
      let scope=summary.get(key);
      if(!scope){scope={officeId,month,dailyIds:[],completionChanged:false,communicationChanged:false};summary.set(key,scope);}
      return scope;
    };
    for(const write of writes){
      const collection=write.ref.parent.id;
      if(collection==='communicationRecords'){
        const [officeId,childId,date]=write.ref.id.split('~');
        const scope=summarize(officeId,date?.slice(0,7));
        if(scope)scope.communicationChanged=true;
        if(scope&&childId){const group=communications.get(write.ref.path)||[];group.push(write);communications.set(write.ref.path,group);}
      }
      if(collection==='futurePlanSubmissions'){
        const value=write.data;
        if(!value)throw new Error('日誌の送信記録は通常の保存操作では削除できません。');
        const {officeId,childId,date,futurePlan}=value;
        if(value.schemaVersion!==1||value.sourceApp!=='diary'||typeof childId!=='string'||!childId||typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||typeof futurePlan!=='string'||!futurePlan.trim())throw new Error('日誌からの予定の対象を確認できません。');
        const scope=summarize(officeId,date.slice(0,7));
        if(!scope)throw new Error('日誌からの予定の対象を確認できません。');
        scope.communicationChanged=true;
        const changes=planned.get(scope)||[];
        changes.push({childId,date,source:'diary',present:true});
        planned.set(scope,changes);
      }
      if(collection==='monthly_implementation_completion'){
        const [,officeId]=write.ref.path.split('/');
        const scope=summarize(officeId,write.ref.id);
        if(scope)scope.completionChanged=true;
      }
      if(collection!=='professionalPlans'&&collection!=='daily_reports')continue;
      const groups=collection==='professionalPlans'?plans:daily;
      const group=groups.get(write.ref.path)||[];
      group.push(write);
      groups.set(write.ref.path,group);
    }
    for(const group of communications.values()){
      const {ref}=group[0],before=(await read(ref)).data();
      let future=before?.fields?.futurePlan,revision=before?.revision;
      for(const write of group){
        if(!write.data)throw new Error('共有記録の削除は通常の保存操作では行えません。');
        if(Object.hasOwn(write.data,'fields.futurePlan'))future=write.data['fields.futurePlan'];
        else if(Object.hasOwn(write.data,'fields')){
          if(!write.merge||write.kind==='update'||Object.hasOwn(write.data.fields||{},'futurePlan'))future=write.data.fields?.futurePlan;
        }else if(!write.merge)future=undefined;
        if(Object.hasOwn(write.data,'revision'))revision=write.data.revision;
        else if(!write.merge)revision=undefined;
      }
      if(future!==undefined&&typeof future!=='string')throw new Error('保存する今後の予定の形式を確認してください。');
      const [officeId,childId,date]=ref.id.split('~'),scope=summarize(officeId,date?.slice(0,7));
      if(scope){const changes=planned.get(scope)||[];changes.push({childId,date,source:'document',present:!!future?.trim(),revision});planned.set(scope,changes);}
    }
    const dailyChanges=await Promise.all([...daily.values()].map(async group=>{
      const {ref}=group[0],existing=(await read(ref)).data();
      const updated=group.reduce<DocumentData|undefined>((value,write)=>write.merge?{...value,...write.data}:write.data,existing);
      for(const value of [existing,updated]){
        const scope=summarize(value?.officeId,value?.planMonth);
        if(scope&&!scope.dailyIds.includes(ref.id))scope.dailyIds.push(ref.id);
      }
      return {ref,before:existing,after:updated};
    }));
    const dailyIdentityWrites=await prepareDailyUniqueness(db,staged as unknown as Transaction,dailyChanges);
    const changes=new Map<string,MonitoringChange[]>();
    const deltas=await Promise.all([...plans.values()].map(async group=>{
      const {ref}=group[0];
      const snapshot=await (reads.get(ref.path)||measureRead('個別支援計画・保存前の期限確認',read(ref)));
      const existing=snapshot.data();
      const updated=group.reduce<DocumentData|undefined>((value,write)=>write.merge?{...value,...write.data}:write.data,existing);
      return {before:monitoringPlan(ref.id,existing),after:monitoringPlan(ref.id,updated)};
    }));
    for(const {before,after} of deltas){
      if(JSON.stringify(before)===JSON.stringify(after))continue;
      for(const officeId of new Set([before?.officeId,after?.officeId])){
        if(!officeId)continue;
        const group=changes.get(officeId)||[];
        group.push({before:before?.officeId===officeId?before:null,after:after?.officeId===officeId?after:null});
        changes.set(officeId,group);
      }
    }
    const indexWrites=await Promise.all([...changes].map(async ([officeId,deltas])=>{
      const ref=doc(db,...monitoringIndexPath(officeId));
      const snapshot=await measureRead('個別支援計画・期限一覧の更新',tx.get(ref));
      return {officeId,ref,value:applyMonitoringChanges((snapshot.data() as MonitoringIndex|undefined)??emptyMonitoringIndex(),deltas)};
    }));
    const summaryWrites=[...summary.values()];
    const revisions=await Promise.all(summaryWrites.filter(scope=>scope.dailyIds.length).map(async scope=>{
      const ref=doc(db,...summaryDailyRevisionPath(scope.officeId,scope.month));
      const snapshot=await measureRead('実施状況・日報の変更記録',tx.get(ref));
      return {ref,value:recordSummaryDailyChanges(snapshot.data() as SummaryDailyRevision|undefined,scope.dailyIds)};
    }));
    const presenceWrites=await Promise.all([...planned].map(async ([scope,changes])=>{
      const ref=doc(db,...summaryPlanPresencePath(scope.officeId,scope.month));
      const snapshot=await measureRead('実施状況・予定一覧の更新確認',tx.get(ref));
      return {ref,value:applyPlanPresenceChanges(snapshot.data() as PlanPresenceIndex|undefined,changes)};
    }));
    if((indexWrites.length||summaryWrites.length)&&auth.currentUser!==owner)throw new Error('保存確認中にアカウントが変わりました。');
    for(const write of writes)write.apply();
    for(const {ref,value} of indexWrites)tx.set(ref,value);
    for(const {ref,value} of revisions)tx.set(ref,value);
    for(const {ref,value} of presenceWrites)tx.set(ref,value);
    for(const operation of dailyIdentityWrites){if(operation.data)tx.set(operation.ref,operation.data);else tx.delete(operation.ref);}
    return {result,indexWrites,summaryWrites};
  },options);
  if(owner&&auth.currentUser===owner)for(const {officeId,value} of indexWrites){
    noteSummaryMonitoring(owner,officeId,value.months,value.generation);
    if(typeof window!=='undefined')window.dispatchEvent(new CustomEvent(MONITORING_CHANGED,{detail:{officeId,index:value}}));
  }
  if(owner&&auth.currentUser===owner)for(const change of summaryWrites){
    noteSummaryWrite(owner,change);
    if(typeof window!=='undefined')window.dispatchEvent(new CustomEvent(SUMMARY_SAVED,{detail:change}));
  }
  return result;
}
