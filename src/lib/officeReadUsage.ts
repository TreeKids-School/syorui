import {collection,doc,getDocsFromServer,serverTimestamp,setDoc} from './meteredFirestore';
import {auth,db} from './firebase';
import {addReadTotals,emptyReadTotals,measureRead,setReadDiagnosticsRecorder,type ReadTotals} from './readDiagnostics';

type Scope={uid:string;officeId:string;name:string};
export type OfficeReadUsageRow=ReadTotals&{uid:string;name:string};
const sessionId=crypto.randomUUID();
const scheduled=new Map<string,{scope:Scope;day:string;counts:ReadTotals;version:number;sent:number}>();
const delay=120_000;
let timer:ReturnType<typeof setTimeout>|undefined;
let activeFlush:Promise<void>|undefined;
const path=(officeId:string,day:string)=>['officeReadUsage',officeId,'days',day,'accounts'] as const;

function schedule(){
  if(timer===undefined)timer=setTimeout(()=>{timer=undefined;void flushOfficeReadUsage();},delay);
}

export function bindOfficeReadUsage(scope:Scope){
  setReadDiagnosticsRecorder((day,delta)=>{
    if(auth.currentUser?.uid!==scope.uid)return;
    const key=JSON.stringify([scope.uid,scope.officeId,day]);
    const entry=scheduled.get(key)||{scope,day,counts:emptyReadTotals(),version:0,sent:0};
    addReadTotals(entry.counts,delta);
    entry.version++;
    scheduled.set(key,entry);
    schedule();
  });
  const hidden=()=>{if(document.visibilityState==='hidden')void flushOfficeReadUsage();};
  document.addEventListener('visibilitychange',hidden);
  return ()=>{
    document.removeEventListener('visibilitychange',hidden);
    setReadDiagnosticsRecorder();
  };
}

/** Each browser tab overwrites its own cumulative numbers, including on retry. */
export function flushOfficeReadUsage(){
  if(activeFlush)return activeFlush;
  if(timer!==undefined){clearTimeout(timer);timer=undefined;}
  const uid=auth.currentUser?.uid;
  const pending=[...scheduled.values()].filter(entry=>entry.scope.uid===uid&&entry.version>entry.sent);
  if(!pending.length)return Promise.resolve();
  activeFlush=Promise.all(pending.map(async entry=>{
    const {scope,day,version,counts}=entry;
    try{
      await setDoc(doc(db,...path(scope.officeId,day),scope.uid),{
        name:scope.name.slice(0,120),updatedAt:serverTimestamp(),sessions:{[sessionId]:{...counts}},
      },{merge:true});
      entry.sent=version;
    }catch{/* Local diagnostics remain available. Retry on the next activity. */}
  })).then(()=>undefined).finally(()=>{activeFlush=undefined;});
  return activeFlush;
}

export async function readOfficeReadUsage(officeId:string,day:string):Promise<OfficeReadUsageRow[]>{
  if(!officeId||!/^\d{4}-\d{2}-\d{2}$/.test(day))throw new Error('事業所と日付を指定してください。');
  const owner=auth.currentUser;
  if(!owner)throw new Error('ログイン状態を確認してください。');
  const snapshot=await measureRead('スタッフ別の読み取り履歴',getDocsFromServer(collection(db,...path(officeId,day))));
  if(auth.currentUser!==owner)throw new Error('ログイン状態が変わりました。');
  return snapshot.docs.map(item=>{
    const value=item.data(),totals=emptyReadTotals();
    for(const session of Object.values(value.sessions||{}) as Partial<ReadTotals>[]){
      if(!session||typeof session!=='object')continue;
      const read=(key:keyof ReadTotals)=>Number.isSafeInteger(session[key])&&session[key]!>=0?session[key]!:0;
      addReadTotals(totals,{documents:read('documents'),requests:read('requests'),reused:read('reused'),failures:read('failures')});
    }
    return {uid:item.id,name:typeof value.name==='string'&&value.name.trim()?value.name:'名称未登録',...totals};
  }).sort((a,b)=>b.documents-a.documents||a.name.localeCompare(b.name,'ja'));
}
