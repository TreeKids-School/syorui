import {collection,doc,getDocFromServer,getDocsFromServer,query,runTransaction,where} from './meteredFirestore';
import {auth,db} from './firebase';
import {measureRead,markReadReuse} from './readDiagnostics';
import {emptyMonitoringIndex,indexedMonitoringPlans,initializeMonitoringIndex,monitoringIndexPath,monitoringPlan,registeredMonitoringMonth,type MonitoringIndex} from './monitoringPlanIndex';

const label='個別支援計画・期限一覧';
const pending=new Map<string,Promise<MonitoringIndex>>();

function getMonitoringIndex(officeId:string):Promise<MonitoringIndex>{
  const owner=auth.currentUser;
  if(!owner||!officeId)return Promise.reject(new Error('事業所とログイン状態を確認してください。'));
  const key=JSON.stringify([owner.uid,officeId]);
  const previous=pending.get(key);
  if(previous){markReadReuse(label);return previous;}
  const ref=doc(db,...monitoringIndexPath(officeId));
  const checkAccount=()=>{if(auth.currentUser!==owner)throw new Error('読込中にアカウントが変わりました。');};
  const request=(async()=>{
    const snapshot=await measureRead(label,getDocFromServer(ref));
    checkAccount();
    const existing=snapshot.data() as MonitoringIndex|undefined;
    if(existing?.initialized)return existing;
    return runTransaction(db,async tx=>{
      const current=await measureRead(label,tx.get(ref));
      checkAccount();
      const index=(current.data() as MonitoringIndex|undefined)??emptyMonitoringIndex();
      if(index.initialized)return index;
      const finals=await measureRead('個別支援計画・期限一覧の初期作成',getDocsFromServer(query(
        collection(db,'professionalPlans'),where('officeId','==',officeId),where('status','==','final'),
      )));
      checkAccount();
      const plans=finals.docs.flatMap(item=>{
        const plan=monitoringPlan(item.id,item.data());
        return plan?[plan]:[];
      });
      const initialized=initializeMonitoringIndex(index,plans);
      tx.set(ref,initialized);
      return initialized;
    });
  })();
  pending.set(key,request);
  const cleanup=()=>{if(pending.get(key)===request)pending.delete(key);};
  void request.then(cleanup,cleanup);
  return request;
}

export async function getMonitoringPlans(officeId:string){
  return indexedMonitoringPlans(await getMonitoringIndex(officeId));
}

export async function getRegisteredMonitoringMonth(officeId:string,month:string){
  const owner=auth.currentUser;
  const index=await getMonitoringIndex(officeId);
  if(index.months[month])return {ids:new Set(index.months[month]),generation:index.generation};
  // A month is built once from the small index, even when two accounts visit together.
  const ref=doc(db,...monitoringIndexPath(officeId));
  return runTransaction(db,async tx=>{
    const snapshot=await measureRead('実施状況・期限一覧の月初作成',tx.get(ref));
    if(auth.currentUser!==owner)throw new Error('読込中にアカウントが変わりました。');
    const latest=snapshot.data() as MonitoringIndex|undefined;
    if(!latest?.initialized)throw new Error('個別支援計画の期限一覧を再取得してください。');
    const existing=latest.months[month];
    const registered=existing??registeredMonitoringMonth(latest,month);
    if(!existing)tx.set(ref,{months:{[month]:registered}},{merge:true});
    return {ids:new Set(registered),generation:latest.generation};
  });
}
