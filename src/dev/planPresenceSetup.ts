import {onAuthStateChanged} from 'firebase/auth';
import {auth,db} from '../lib/firebase';
import {doc,getDocFromServer,runTransaction} from '../lib/meteredFirestore';
import {planPresenceMaintenanceIO} from '../lib/planPresenceMaintenance';
import {preparePlanPresenceBootstrap,localPlanPresencePreview} from '../lib/planPresenceBootstrap';
import {summaryPlanPresencePath} from '../lib/summaryReadSession';
import type {PlanPresenceIndex} from '../lib/planPresenceIndex';
if(!import.meta.env.DEV)throw Error('ローカル専用です。');
const button=document.getElementById('prepare') as HTMLButtonElement,status=document.getElementById('status')!,link=document.getElementById('table')!;
const scope={officeId:'LNrWc8f6G703aUYRZ5e2',month:'2026-12'};
onAuthStateChanged(auth,user=>{
  button.disabled=true;
  if(!user){status.textContent='ローカルの書類アプリでログインしてください。';return;}
  void getDocFromServer(doc(db,...summaryPlanPresencePath(scope.officeId,scope.month))).then(snapshot=>{
    if(auth.currentUser!==user)return;
    const value=snapshot.data();
    if(value?.localPreview?.complete){status.textContent=`初回一覧は作成済みです。書類の記録${value.localPreview.documentCount}件・日誌候補${value.localPreview.submissionCount}件。`;link.hidden=false;}
    else {button.disabled=false;status.textContent='準備できます。';}
  }).catch(error=>{status.textContent=error instanceof Error?error.message:String(error);});
});
button.addEventListener('click',async()=>{
  button.disabled=true;status.textContent='初回の記録を確認しています。この取得は初回だけです。';
  const owner=auth.currentUser;
  try{
    if(!owner)throw Error('ログイン状態を確認してください。');
    const prepared=await preparePlanPresenceBootstrap(planPresenceMaintenanceIO(),scope);
    if(auth.currentUser!==owner)throw Error('ログイン状態が変わりました。');
    const backupKey='syorui-plan-presence-before-local:'+scope.officeId+':'+scope.month;
    if(localStorage.getItem(backupKey)===null){
      localStorage.setItem(backupKey,prepared.before);
      if(localStorage.getItem(backupKey)!==prepared.before)throw Error('変更前の一覧を端末に保持できません。');
    }
    const ref=doc(db,...summaryPlanPresencePath(scope.officeId,scope.month));
    await runTransaction(db,async tx=>{
      const latest=await tx.get(ref);
      if(auth.currentUser!==owner)throw Error('ログイン状態が変わりました。');
      tx.set(ref,localPlanPresencePreview(latest.data() as PlanPresenceIndex|undefined,prepared,new Date().toISOString()));
    });
    const confirmed=await getDocFromServer(ref);
    const value=confirmed.data();
    if(!value?.localPreview?.complete||value.initialized!==false||value.generation!==prepared.index.generation)throw Error('保存後の一覧を確認してください。');
    status.textContent=`初回一覧を作成しました。書類の記録${prepared.documentCount}件・日誌候補${prepared.submissionCount}件を確認しました。本文は変更していません。`;
    link.hidden=false;
  }catch(error){status.textContent=error instanceof Error?error.message:String(error);button.disabled=false;}
});
