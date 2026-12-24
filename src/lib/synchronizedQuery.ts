import {decorateClinicalSnapshot} from './clinicalFirestore';
import {onSnapshot,queryEqual,type Query,type QuerySnapshot,type DocumentData} from './clinicalFirestore';
import {onAuthStateChanged} from 'firebase/auth';
import {auth,db} from './firebase';
import {onSnapshot as onRawSnapshot} from './meteredFirestore';

export type IncrementalReadUsage={serverReads:number;cacheDocuments:number;resumed:boolean};
const pending=new Map<string,{query:Query;request:Promise<QuerySnapshot>}>();
const MAX_RESUME_AGE=25*60_000;
// 日時のみ保存。本文や日付別の独自コピーを作らず、同期・削除の判定はSDKに任せる。
function lastSync(key:string){try{return Number(localStorage.getItem(key))||0;}catch{return 0;}}
function markSync(key:string){try{localStorage.setItem(key,String(Date.now()));}catch{/* 保存不可なら次回は全件として計測 */}}

/** 永続キャッシュを利用して同期し、サーバー確認済みの結果だけを返す。 */
export function getSynchronizedDocs<T extends DocumentData>(scope:string,request:Query<T>,raw=false):Promise<QuerySnapshot<T>>{
  const uid=auth.currentUser?.uid;
  if(!uid)return Promise.reject(new Error('ログイン状態を確認してください。'));
  const key='syorui-query-sync-v1:'+db.app.options.projectId+':'+uid+':'+(raw?'raw:':'')+scope;
  const existing=pending.get(key);
  if(existing){if(!queryEqual(existing.query,request))return Promise.reject(new Error('読み取り範囲が一致しません。'));return existing.request as Promise<QuerySnapshot<T>>;}
  const previous=lastSync(key),age=Date.now()-previous;
  const canResume=typeof indexedDB!=='undefined'&&previous>0&&age>=0&&age<MAX_RESUME_AGE;
  const promise=new Promise<QuerySnapshot<T>>((resolve,reject)=>{
    let done=false,stop=()=>{},stopAuth=()=>{},sawCache=false;
    const changed=new Set<string>();
    const finish=(error?:unknown,snapshot?:QuerySnapshot<T>)=>{
      if(done)return;done=true;clearTimeout(timer);stop();stopAuth();
      if(error)reject(error);else if(raw)resolve(snapshot!);else decorateClinicalSnapshot(snapshot!).then(resolve,reject);
    };
    const timer=setTimeout(()=>finish(new Error('最新データを確認できませんでした。通信状態を確認して再試行してください。')),20_000);
    try{
    stopAuth=onAuthStateChanged(auth,user=>{if(user?.uid!==uid)finish(new Error('アカウントが変わりました。再取得してください。'));});
    stop=(raw?onRawSnapshot:onSnapshot)(request,{includeMetadataChanges:true},snapshot=>{
      if(done)return;
      if(auth.currentUser?.uid!==uid){finish(new Error('アカウントが変わりました。'));return;}
      if(sawCache)for(const change of snapshot.docChanges())if(!change.doc.metadata.hasPendingWrites)changed.add(change.doc.id);
      if(snapshot.metadata.fromCache){sawCache=true;return;}
      if(snapshot.metadata.hasPendingWrites)return;
      const resumed=canResume&&sawCache;
      const serverReads=Math.max(1,resumed?changed.size:snapshot.size);
      Object.defineProperty(snapshot,'incrementalReadUsage',{value:{serverReads,cacheDocuments:resumed?Math.max(0,snapshot.size-changed.size):0,resumed},configurable:true});
      markSync(key);finish(undefined,snapshot);
    },error=>finish(error));
    if(done){stop();stopAuth();}
    }catch(error){finish(error);}
  });
  pending.set(key,{query:request,request:promise});
  const cleanup=()=>{if(pending.get(key)?.request===promise)pending.delete(key);};
  void promise.then(cleanup,cleanup);
  return promise;
}
