import {useEffect,useState} from 'react';
import {diaryPlanDisplay,readDiarySubmissions,type DiarySubmission,type DiaryScope} from '../lib/diaryFuturePlanSubmissions';
import {ViewportModal} from './ViewportModal';
import {DropdownPanel} from './ui/DropdownPanel';

export function DiaryFuturePlanCandidates({scope,current,disabled,ready,onOpen,onSelect,onPreview,autoRead=true}:{
  scope:DiaryScope;current:string;disabled:boolean;ready:boolean;
  onOpen:()=>Promise<void>;onSelect:(value:DiarySubmission)=>void;
  onPreview:(text:string|null)=>void;autoRead?:boolean;
}){
  const [items,setItems]=useState<DiarySubmission[]>([]),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [manual,setManual]=useState<'diary'|'documents'|null>(null);
  const [selected,setSelected]=useState<DiarySubmission|null>(null),[queued,setQueued]=useState<DiarySubmission|null>(null);
  const {unique,preview,source}=diaryPlanDisplay(items,current,manual);
  const scopeKey=JSON.stringify([scope.officeId,scope.childId,scope.date]);
  useEffect(()=>{
    if(!autoRead)return;
    let active=true;setBusy(true);setError('');
    void readDiarySubmissions(scope,false,false).then(values=>{if(active)setItems(values);},e=>{if(active)setError(e instanceof Error?e.message:'取得できませんでした。');}).finally(()=>{if(active)setBusy(false);});
    return()=>{active=false;};
  },[scopeKey,autoRead]);
  useEffect(()=>{onPreview(source==='diary'?(preview?.futurePlan??''):null);},[source,preview?.futurePlan,onPreview]);
  useEffect(()=>{
    if(!queued||!ready)return;
    setQueued(null);
    if(current.trim()&&current!==queued.futurePlan)setSelected(queued);
    else{onSelect(queued);setManual('documents');}
  },[queued,ready,current,onSelect]);
  const reload=async()=>{setBusy(true);setError('');try{setItems(await readDiarySubmissions(scope,true,false));}catch(e){setError(e instanceof Error?e.message:'取得できませんでした。');}finally{setBusy(false);}};
  const usePlan=async(item:DiarySubmission)=>{
    setError('');try{await onOpen();setQueued(item);}catch(e){setError(e instanceof Error?e.message:'確認できませんでした。');}
  };
  const button='min-h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 disabled:opacity-50';
  return <>
    <div role="group" aria-label="今後の予定の表示元" className="inline-flex shrink-0 items-center rounded-lg bg-slate-100 p-0.5 print:hidden">
      <DropdownPanel label="日誌から届いた予定" variant="compact" selected={source==='diary'} preferredHeight={420} mobileBottom onOpen={()=>setManual('diary')}
        triggerContent="日誌">
        {close=><div className="space-y-3 p-3">
          <div className="flex items-center justify-between gap-2"><span className="text-xs text-slate-500">{scope.date}</span><button type="button" className={button} disabled={busy} onClick={()=>void reload()}>再取得</button></div>
          {busy&&<p role="status" className="text-sm">読込中…</p>}
          {error&&<p role="alert" className="text-sm text-rose-700">{error}</p>}
          {!busy&&!error&&!unique.length&&<p className="text-sm text-slate-500">届いている予定はありません。</p>}
          {unique.length>1&&<p className="text-xs text-slate-500">取り込む予定を選んでください。</p>}
          {unique.map(item=><section key={item.id} className="space-y-2 rounded-xl bg-slate-50 p-3">
            <p className="whitespace-pre-wrap break-words text-sm">{item.futurePlan}</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={button} disabled={disabled||busy} onClick={()=>{void usePlan(item);close();}}>書類に取り込む</button>
            </div>
          </section>)}
        </div>}
      </DropdownPanel>
      <button type="button" aria-pressed={source==='documents'} className={'min-h-7 rounded-lg px-2 py-0.5 text-sm '+(source==='documents'?'bg-white text-primary shadow-sm':'text-slate-700 hover:bg-white/60')} onClick={()=>setManual('documents')}>書類</button>
    </div>
    {selected&&<ViewportModal className="fixed inset-0 z-[20000] flex items-center justify-center bg-slate-900/50 p-4"><section role="dialog" aria-modal="true" aria-label="入力する予定を確認" className="max-h-[85dvh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-2xl bg-white p-6"><h2 className="text-lg font-bold">入力する予定を確認</h2><div className="grid gap-4 md:grid-cols-2"><div><h3>現在の入力内容</h3><p className="whitespace-pre-wrap break-words rounded-xl bg-slate-50 p-3">{current}</p></div><div><h3>日誌から届いた予定</h3><p className="whitespace-pre-wrap break-words rounded-xl bg-slate-50 p-3">{selected.futurePlan}</p></div></div><p className="text-sm">入力欄に入れた後、「保存」で確定します。</p><div className="flex justify-end gap-3"><button type="button" className={button} onClick={()=>setSelected(null)}>入力を残す</button><button type="button" disabled={disabled||!ready} className="min-h-10 rounded-xl bg-primary px-4 text-sm text-white disabled:opacity-50" onClick={()=>{onSelect(selected);setSelected(null);setManual('documents');}}>届いた予定を入力欄に入れる</button></div></section></ViewportModal>}
  </>;
}
