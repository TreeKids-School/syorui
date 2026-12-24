export type ReadKind='get'|'listen'|'transaction'|'projection';
export type ReadEntry={kind:ReadKind;label:string;documents:number;cached:boolean;failed:boolean;code:string;time:number};
export type ReadCounterSnapshot={received:number;cached:number;requests:number;errors:number;entries:ReadEntry[];startedAt:number;epoch:number};
const categories:Record<string,string>={reports:'日誌・出席',communicationRecords:'通信・今後の予定',daily_reports:'書類の日別記録',tree_communications:'旧共有記録',children:'児童一覧',staff:'スタッフ',tasks:'担当タスク',offices:'事業所',meta:'設定',communicationOperations:'保存結果の確認',futurePlanSubmissions:'日誌からの予定',futurePlanSubmissionReceipts:'取込の確認',summary_plan_presence:'月別の予定一覧',summary_daily_revisions:'日報の変更確認',document_view_sessions:'書類の編集権',professionalPlans:'個別支援計画書',supportPlans:'専門的支援実施計画',officeSummarySettings:'表の設定'};
const allowedLabels=new Set([...Object.values(categories),'一覧取得','その他の取得','保存・編集権の確認','予定の表示確認','表の予定確認']);
const errorCodes=new Set(['permission-denied','unauthenticated','unavailable','resource-exhausted','deadline-exceeded','aborted','failed-precondition','invalid-argument','not-found','cancelled','unknown','internal','unimplemented','data-loss','already-exists','out-of-range']);
const category=(ref:any)=>categories[ref?.type==='document'?ref.parent?.id:ref?.id]||(ref?.type==='query'?'一覧取得':'その他の取得');
export function createFirestoreReadMeter({now=Date.now,limit=40}:{now?:()=>number;limit?:number}={}){
  let actor='',epoch=0;
  const empty=():ReadCounterSnapshot=>({received:0,cached:0,requests:0,errors:0,entries:[],startedAt:now(),epoch});
  let state=empty();const listeners=new Set<()=>void>();
  const publish=(value:ReadCounterSnapshot)=>{state=value;for(const listener of listeners)try{listener();}catch{/* diagnostics never interrupt work */}};
  return {
    getSnapshot:()=>state,
    owner:()=>({actor,epoch}),
    subscribe:(listener:()=>void)=>{listeners.add(listener);return()=>{listeners.delete(listener);};},
    setActor:(value:string)=>{if(value!==actor){actor=value;epoch++;publish(empty());}},
    record:(entry:Partial<ReadEntry>,owner={actor,epoch})=>{
      if(owner.actor!==actor||owner.epoch!==epoch)return;
      const rawCode=String(entry.code||'').replace(/^firestore\//,'');
      const safe:ReadEntry={kind:['get','listen','transaction','projection'].includes(entry.kind||'')?entry.kind!:'get',label:allowedLabels.has(entry.label||'')?entry.label!:'その他の取得',documents:Number.isSafeInteger(entry.documents)&&entry.documents!>=0?entry.documents!:0,cached:entry.cached===true,failed:entry.failed===true,code:entry.failed?(errorCodes.has(rawCode)?rawCode:'unknown'):'',time:now()};
      publish({...state,received:state.received+(!safe.cached&&!safe.failed?safe.documents:0),cached:state.cached+(safe.cached&&!safe.failed?safe.documents:0),requests:state.requests+1,errors:state.errors+Number(safe.failed),entries:[safe,...state.entries].slice(0,Math.max(1,limit))});
    },
  };
}
export const firestoreReadMeter=createFirestoreReadMeter();
export type FirestoreReadMeter=ReturnType<typeof createFirestoreReadMeter>;
const wrapped=Symbol('passive-firestore-meter');
/** Wrap the native SDK exactly once. No queries, writes or account lookups are added. */
export function createMeteredFirestore<T extends Record<string,any>>(sdk:T,meter:FirestoreReadMeter):T{
  if((sdk as any)[wrapped]===meter)return sdk;
  const measured:Record<string,any>={...sdk};
  const count=(snapshot:any,reference:any,kind:ReadKind,owner:ReturnType<FirestoreReadMeter['owner']>)=>{
    try{
      if(snapshot?.metadata?.hasPendingWrites)return;
      const changes=kind==='listen'&&Array.isArray(snapshot?.docs)&&typeof snapshot.docChanges==='function'?snapshot.docChanges():null;
      if(changes&&!changes.length)return;
      const documents=changes?changes.filter((change:any)=>(change.type==='added'||change.type==='modified')&&!change.doc?.metadata?.hasPendingWrites).length:Array.isArray(snapshot?.docs)?snapshot.docs.length:snapshot?.exists?.()?1:0;
      meter.record({kind,label:category(reference),documents,cached:snapshot?.metadata?.fromCache===true},owner);
    }catch{/* a counter must not turn successful work into a failure */}
  };
  const failure=(error:any,ref:any,kind:ReadKind,owner:ReturnType<FirestoreReadMeter['owner']>)=>{try{meter.record({kind,label:category(ref),failed:true,code:error?.code},owner);}catch{/* passive */}};
  for(const method of ['getDoc','getDocFromServer','getDocs','getDocsFromServer','getDocFromCache','getDocsFromCache'])if(sdk[method])measured[method]=async function(reference:any,...args:any[]){
    const owner=meter.owner();try{const result=await Reflect.apply(sdk[method],sdk,[reference,...args]);count(result,reference,'get',owner);return result;}catch(error){failure(error,reference,'get',owner);throw error;}
  };
  if(sdk.onSnapshot)measured.onSnapshot=(reference:any,...args:any[])=>{
    const index=args.findIndex(value=>typeof value==='function'||value&&typeof value.next==='function');
    if(index<0)return Reflect.apply(sdk.onSnapshot,sdk,[reference,...args]);
    const owner=meter.owner(),original=args[index],next=typeof original==='function'?original:original.next.bind(original),failed=typeof original==='function'?args[index+1]:original.error?.bind(original);
    let active=true;
    const current=()=>{const latest=meter.owner();return active&&latest.actor===owner.actor&&latest.epoch===owner.epoch;};
    const receive=(snapshot:any)=>{if(!current())return;count(snapshot,reference,'listen',owner);next(snapshot);};
    const reject=(error:any)=>{if(!current())return;failure(error,reference,'listen',owner);failed?.(error);};
    if(typeof original==='function'){args[index]=receive;args[index+1]=reject;}else args[index]={next:receive,error:reject,complete:original.complete?.bind(original)};
    const stop=Reflect.apply(sdk.onSnapshot,sdk,[reference,...args]) as ()=>void;return()=>{active=false;stop();};
  };
  if(sdk.runTransaction)measured.runTransaction=(db:any,callback:any,...options:any[])=>{
    const owner=meter.owner();let readFailed=false;
    return (Reflect.apply(sdk.runTransaction,sdk,[db,(transaction:any)=>{
      const proxy:any=new Proxy(transaction,{get(target,key){
        if(key==='get')return async(reference:any)=>{try{const result=await target.get(reference);count(result,reference,'transaction',owner);return result;}catch(error){readFailed=true;failure(error,reference,'transaction',owner);throw error;}};
        const value=Reflect.get(target,key,target);return typeof value==='function'?(...args:any[])=>{const result=Reflect.apply(value,target,args);return result===target?proxy:result;}:value;
      }});return callback(proxy);
    },...options]) as Promise<any>).catch((error:any)=>{if(!readFailed)failure(error,null,'transaction',owner);throw error;});
  };
  Object.defineProperty(measured,wrapped,{value:meter});return measured as T;
}
/** Firestore REST field projections bypass the SDK and are counted only here. */
export async function measureProjectedRead<T extends {docs:unknown[]}>(label:'予定の表示確認'|'表の予定確認',request:Promise<T>):Promise<T>{
  const owner=firestoreReadMeter.owner();try{const value=await request;firestoreReadMeter.record({kind:'projection',label,documents:value.docs.length},owner);return value;}catch(error){firestoreReadMeter.record({kind:'projection',label,failed:true,code:(error as any)?.code},owner);throw error;}
}
