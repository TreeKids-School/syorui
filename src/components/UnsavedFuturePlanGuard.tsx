import {useEffect} from 'react';
import {useBlocker} from 'react-router-dom';
import {ViewportModal} from './ViewportModal';

export function UnsavedFuturePlanGuard({when}:{when:boolean}){
  const blocker=useBlocker(({currentLocation,nextLocation})=>when&&(currentLocation.pathname!==nextLocation.pathname||currentLocation.search!==nextLocation.search));
  useEffect(()=>{
    if(!when)return;
    const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};
    window.addEventListener('beforeunload',warn);
    return()=>window.removeEventListener('beforeunload',warn);
  },[when]);
  if(blocker.state!=='blocked')return null;
  return <ViewportModal className="fixed inset-0 z-[21000] flex items-center justify-center bg-slate-900/50 p-4"><section role="dialog" aria-modal="true" aria-labelledby="unsaved-plan-title" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
    <h2 id="unsaved-plan-title" className="font-bold text-slate-800">未保存の「今後の予定」があります</h2>
    <p className="mt-3 text-sm leading-relaxed text-slate-600">保存せずに移動しますか？ 入力はこのアプリを開いている間、下書きとして残します。再読み込みすると失われる場合があります。</p>
    <div className="mt-5 flex flex-wrap justify-end gap-3"><button autoFocus type="button" onClick={()=>blocker.reset()} className="min-h-10 rounded-xl bg-primary px-4 text-sm font-semibold text-white">入力に戻る</button><button type="button" onClick={()=>blocker.proceed()} className="min-h-10 rounded-xl border border-slate-200 px-4 text-sm text-slate-700">保存せずに移動</button></div>
  </section></ViewportModal>;
}
