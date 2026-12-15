import {clinicalCandidateGroups,clinicalFieldLabel,clinicalBusinessChanges,clinicalBusinessItems,enqueueClinicalConflict} from '../lib/clinicalConflictView';
import {OfficeNavigationContext} from './OfficeNavigationContext';
import {settleManualFutureDraft,migrateManualFutureDraft} from '../lib/manualFutureDraftStore';
import {useContext,useEffect,useState,useRef} from 'react';
import {clinicalRuntime} from '../lib/clinicalFirestore';
import {ViewportModal} from './ViewportModal';
type Conflict={id:string;code:string;message:string;details:any};
export function ClinicalSaveConflicts(){
  const officeNavigation=useContext(OfficeNavigationContext);
  const [queue,setQueue]=useState<Conflict[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [open,setOpen]=useState(false);
  const conflict=queue[0],reviewedId=useRef<string|null>(null);
  useEffect(()=>{const receive=(event:Event)=>{const next=(event as CustomEvent).detail as Conflict;setQueue(previous=>enqueueClinicalConflict(previous,next,reviewedId.current));};window.addEventListener('clinical-conflict',receive);return()=>window.removeEventListener('clinical-conflict',receive);},[]);
  useEffect(()=>{const saved=(event:Event)=>{const id=(event as CustomEvent).detail?.requestId;if(typeof id!=='string')return;setQueue(previous=>previous.filter(item=>item.id!==id));if(reviewedId.current===id){reviewedId.current=null;setOpen(false);setError('');}};window.addEventListener('clinical-resolution-saved',saved);return()=>window.removeEventListener('clinical-resolution-saved',saved);},[]);
  if(!conflict)return null;
  if(!open)return <aside role="status" aria-live="polite" title="入力内容は保持しています。同じ項目の更新を確認するまで保存を待っています。" className="fixed bottom-20 right-4 z-40 flex max-w-[calc(100vw-2rem)] items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950 shadow-sm print:hidden"><span>保存待ち{queue.length>1?'（'+queue.length+'件）':''}</span><button type="button" onClick={()=>{reviewedId.current=conflict.id;setError('');setOpen(true);}} className="min-h-10 rounded-xl border border-amber-300 bg-white px-3 font-semibold">内容を確認</button><span className="sr-only">入力は続けられます。入力内容はこの端末に保持しています。</span></aside>;
  const resolve=async(choice:string,index?:number)=>{setBusy(true);setError('');try{await clinicalRuntime.resolve(conflict.id,choice,index);settleManualFutureDraft(conflict.id);setQueue(current=>current.filter(item=>item.id!==conflict.id));reviewedId.current=null;setOpen(false);window.dispatchEvent(new CustomEvent('clinical-refresh',{detail:{scope:conflict.details.scope,choice,requestId:conflict.id}}));}catch(error){if((error as any)?.details?.requestId&&(error as any).details.requestId!==conflict.id){
    migrateManualFutureDraft(conflict.id,(error as any).details.requestId);
    window.dispatchEvent(new CustomEvent('clinical-retry',{detail:{previousId:conflict.id,requestId:(error as any).details.requestId}}));
    setQueue(current=>current.filter(item=>item.id!==conflict.id));
  }setError(error instanceof Error?error.message:'保存できませんでした。下書きは保持しています。');}finally{setBusy(false);}};
  const scope=conflict.details.scope,initial=conflict.code==='clinical-initial-choice',editedInitial=initial&&conflict.details.editedField===true;
  const childName=officeNavigation?.children.find(child=>child.id===scope?.childId)?.fullName||'対象児童';
  const groups=clinicalCandidateGroups(conflict.details.candidates||[],conflict.details.field);
  const changes=clinicalBusinessChanges(conflict.details.draft,conflict.details.latest?.fields||conflict.details.latest);
  const sourceTitle=(sources:string[])=>sources.includes('業務管理日誌の文章')?'業務管理日誌の文章':sources.includes('書類アプリの文章')?'書類アプリの文章':'以前の文章';
  const show=(value:unknown)=><dl className="space-y-3">{clinicalBusinessItems(value).map(item=><div key={item.field}><dt className="mb-1 text-xs font-semibold text-slate-500">{item.label}</dt><dd className="whitespace-pre-wrap break-words">{item.text}</dd></div>)}</dl>;
  const title=initial&&conflict.details.field?'この日の「'+clinicalFieldLabel(conflict.details.field)+'」は、どちらを使いますか？':!initial&&changes.length===1?'この日の「'+changes[0].label+'」は、どちらを使いますか？':'更新された内容を確認してください';
  return <ViewportModal className="fixed inset-0 z-[20000] flex items-center justify-center bg-slate-900/50 p-4"><div role="dialog" aria-modal="true" aria-label="保存内容の確認" className="flex max-h-[85dvh] w-full max-w-3xl flex-col rounded-2xl bg-white shadow-xl">
    <header className="border-b border-slate-200 px-6 py-4"><h2 className="font-bold text-slate-800">{title}</h2><p className="mt-1 text-sm text-slate-500">{childName} · {scope?.date}</p></header>
    <div className="space-y-4 overflow-y-auto p-6 text-sm text-slate-700">
      <p>{initial?'保存されている文章に違いがあります。使いたい文章を選んでください。':changes.length?'同じ項目が別の画面で更新されました。内容を見比べて、残すほうを選んでください。':'文章や入力項目の違いはありません。入力を保持したまま、最新の保存状態を確認し直してください。'}</p>
      {initial?<div className="grid items-start gap-4 md:grid-cols-2">
        {editedInitial&&<section className="space-y-4 rounded-xl border border-emerald-300 bg-emerald-50/30 p-4"><h3 className="font-semibold">今回入力した文章</h3>{show(conflict.details.draft)}<button type="button" disabled={busy} onClick={()=>void resolve('draft')} className="min-h-10 rounded-xl bg-emerald-600 px-4 font-semibold text-white disabled:opacity-50">今回入力した文章を使う</button></section>}
        {groups.map(group=><section key={group.index} className="space-y-4 rounded-xl border border-slate-200 p-4"><h3 className="font-semibold">{sourceTitle(group.sources)}</h3>{show(group.fields)}<button type="button" disabled={busy} onClick={()=>void resolve('candidate',group.index)} className="min-h-10 rounded-xl border border-emerald-300 bg-emerald-50 px-4 font-semibold text-emerald-700 disabled:opacity-50">{sourceTitle(group.sources)}を使う</button></section>)}
      </div>:changes.length>0&&<div className="grid items-start gap-4 md:grid-cols-2">
        <section aria-label="いま保存されている内容" className="space-y-4 rounded-xl border border-slate-200 p-4">
          <h3 className="font-semibold">いま保存されている内容</h3>
          {changes.map(change=><div key={change.field}><h4 className="mb-1 text-xs font-semibold text-slate-500">{change.label}</h4><p className="whitespace-pre-wrap break-words">{change.latest}</p></div>)}
          <button type="button" disabled={busy} onClick={()=>void resolve('latest')} className="min-h-10 w-full rounded-xl border border-slate-300 px-4 font-semibold disabled:opacity-50">保存済みの内容を残す</button>
        </section>
        <section aria-label="今回入力した内容" className="space-y-4 rounded-xl border border-slate-200 p-4">
          <h3 className="font-semibold">今回入力した内容（未保存）</h3>
          {changes.map(change=><div key={change.field}><h4 className="mb-1 text-xs font-semibold text-slate-500">{change.label}</h4><p className="whitespace-pre-wrap break-words">{change.draft}</p></div>)}
          <button type="button" disabled={busy} onClick={()=>void resolve('draft')} className="min-h-10 w-full rounded-xl border border-slate-300 px-4 font-semibold disabled:opacity-50">今回の入力を保存する</button>
        </section>
      </div>}
      {initial&&!editedInitial&&clinicalBusinessItems(conflict.details.draft).length>0&&<section className="rounded-xl bg-slate-50 p-4"><h3 className="mb-2 font-semibold">今回の入力は、どちらを選んでも残します</h3>{show(conflict.details.draft)}</section>}
      <p className="text-xs text-slate-500">選ばなかった入力も、この端末に保持します。</p>
      {error&&<p role="alert" className="text-rose-600">{error}</p>}
    </div><footer className="flex flex-wrap justify-end gap-3 border-t border-slate-200 p-4"><button type="button" disabled={busy} onClick={()=>{reviewedId.current=null;setOpen(false);}} className="min-h-10 rounded-xl border border-slate-200 px-4">後で</button>{!initial&&changes.length===0&&<button type="button" disabled={busy} onClick={()=>void resolve('latest')} className="min-h-10 rounded-xl border border-slate-200 px-4">最新の保存状態を確認</button>}</footer>
  </div></ViewportModal>;
}
