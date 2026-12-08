import {useEffect,useRef,useState} from 'react';
import {syncFuturePlanTasks} from '../lib/syncFuturePlanTasks';
import type {FuturePlanTaskScope} from '../lib/sharedFuturePlanTasks';

export function useFuturePlanTaskSharing(requests:FuturePlanTaskScope[],ready:boolean){
  const signature=JSON.stringify(requests);
  const current=useRef(signature);current.current=signature;
  const [error,setError]=useState(''),[retry,setRetry]=useState(0);
  useEffect(()=>{
    if(!ready)return;
    let cancelled=false;
    const timer=setTimeout(()=>{
      const queue:FuturePlanTaskScope[]=JSON.parse(signature);
      const worker=async()=>{while(queue.length&&!cancelled&&current.current===signature){await syncFuturePlanTasks(queue.shift()!);}};
      void Promise.all(Array.from({length:Math.min(3,queue.length)},worker)).then(()=>{if(!cancelled)setError('');},()=>{
        if(!cancelled)setError('今後の予定の共有タスクを更新できませんでした。');
      });
    },500);
    return()=>{cancelled=true;clearTimeout(timer);};
  },[signature,ready,retry]);
  return {error,retry:()=>setRetry(value=>value+1)};
}
